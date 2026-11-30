BEGIN;

INSERT INTO public.permissions (key, label, group_name) VALUES
    ('kelompok:read', 'Melihat Daftar dan Detail Kelompok', 'Kelompok'),
    ('kelompok:create', 'Menambah Kelompok', 'Kelompok'),
    ('kelompok:update', 'Mengelola Anggota Kelompok', 'Kelompok'),
    ('kelompok:delete', 'Menghentikan Kelompok', 'Kelompok')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT roles.id, permissions.key FROM public.roles
CROSS JOIN public.permissions
WHERE roles.id IN ('11111111-1111-1111-1111-000000000001', '44444444-4444-4444-4444-000000000004')
  AND permissions.group_name = 'Kelompok'
ON CONFLICT DO NOTHING;

-- Keep access for custom roles that previously managed group members.
INSERT INTO public.role_permissions (role_id, permission_key)
SELECT previous.role_id, replacement.permission_key FROM public.role_permissions previous
CROSS JOIN (VALUES ('kelompok:read'), ('kelompok:update')) AS replacement(permission_key)
WHERE previous.permission_key = 'jadwal:manage_group_members'
ON CONFLICT DO NOTHING;

CREATE FUNCTION public.has_schedule_permission(access_scope TEXT, action TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users actor
        WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
          AND (
              (access_scope IN ('jadwal', 'kelompok') AND action IN ('read', 'create', 'update', 'delete'))
              OR (access_scope = 'presensi' AND action = 'read')
          )
          AND (actor.category = 'Pemilik' OR actor.role_id = '11111111-1111-1111-1111-000000000001'
              OR EXISTS (
                  SELECT 1 FROM public.role_permissions rp
                  WHERE rp.role_id = actor.role_id AND rp.permission_key = access_scope || ':' || action
              ))
    );
$$;

REVOKE ALL ON FUNCTION public.has_schedule_permission(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_schedule_permission(TEXT, TEXT) TO authenticated;

DROP POLICY IF EXISTS "Allow Insert Schedules" ON public.schedules;
DROP POLICY IF EXISTS "Allow Update Schedules" ON public.schedules;
DROP POLICY IF EXISTS "Allow Delete Schedules" ON public.schedules;

CREATE POLICY schedules_create ON public.schedules
    FOR INSERT TO authenticated WITH CHECK (public.has_schedule_permission('jadwal', 'create'));
CREATE POLICY schedules_update ON public.schedules
    FOR UPDATE TO authenticated USING (public.has_schedule_permission('jadwal', 'update'))
    WITH CHECK (public.has_schedule_permission('jadwal', 'update'));
CREATE POLICY schedules_delete ON public.schedules
    FOR DELETE TO authenticated USING (public.has_schedule_permission('jadwal', 'delete'));

DROP FUNCTION public.list_weekly_group_schedules();
DROP FUNCTION public.create_weekly_group_schedule(UUID, TEXT, INTEGER, TIME, NUMERIC, UUID[]);
DROP FUNCTION public.end_weekly_group_schedule(UUID);

CREATE OR REPLACE FUNCTION public.can_manage_group_members()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT public.has_schedule_permission('kelompok', 'update');
$$;

CREATE OR REPLACE FUNCTION public.list_weekly_group_schedules(access_scope TEXT DEFAULT 'jadwal')
RETURNS TABLE (
    id UUID, teacher_id UUID, teacher_name VARCHAR, title TEXT, weekday SMALLINT,
    start_time TIME, honor_amount NUMERIC, students JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    WITH viewer AS (
        SELECT actor.id, actor.category FROM public.users actor
        WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
          AND access_scope IN ('jadwal', 'kelompok')
          AND public.has_schedule_permission(access_scope, 'read')
    )
    SELECT schedule.id, schedule.teacher_id, teacher.name, schedule.title,
        array_position(public.schedule_weekdays(), schedule.day_of_week::text)::smallint AS weekday,
        schedule.start_time,
        CASE WHEN permissions.can_record OR permissions.can_approve THEN schedule.honor_amount END,
        coalesce(roster.students, '[]'::jsonb)
    FROM viewer
    CROSS JOIN public.schedules schedule
    JOIN public.teachers teacher ON teacher.id = schedule.teacher_id AND teacher.status = 'Aktif'
    CROSS JOIN LATERAL public.group_meeting_permissions(schedule.teacher_id) permissions
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
            'id', student.id, 'name', student.name,
            'starts_on', CASE WHEN isfinite(member.effective_from) THEN member.effective_from::date END,
            'ends_on', member.effective_until::date,
            'active', member.effective_from <= now() AT TIME ZONE 'Asia/Jakarta'
        ) ORDER BY student.name, student.id, member.effective_from) AS students
        FROM public.group_schedule_students member
        JOIN public.students student ON student.id = member.student_id AND NOT student.is_deleted
        WHERE member.schedule_id = schedule.id AND (
            member.effective_until IS NULL OR member.effective_until > now() AT TIME ZONE 'Asia/Jakarta'
        ) AND (
            access_scope = 'kelompok' OR (
                student.status = 'Aktif' AND (viewer.category <> 'Wali' OR EXISTS (
                    SELECT 1 FROM public.parents parent
                    WHERE parent.id = student.parent_id AND parent.user_id = viewer.id
                ))
            )
        )
    ) roster
    WHERE schedule.category = 'group' AND schedule.ends_on IS NULL
      AND (access_scope = 'kelompok' OR (
          (viewer.category <> 'Guru' OR teacher.user_id = viewer.id)
          AND (viewer.category <> 'Wali' OR roster.students IS NOT NULL)
      ))
    ORDER BY weekday, schedule.start_time, schedule.id;
$$;

CREATE OR REPLACE FUNCTION public.create_weekly_group_schedule(
    target_teacher UUID, meeting_title TEXT, target_weekday INTEGER, target_time TIME,
    amount NUMERIC, roster UUID[], access_scope TEXT DEFAULT 'jadwal'
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    new_id UUID;
BEGIN
    IF access_scope IS NULL OR access_scope NOT IN ('jadwal', 'kelompok') THEN
        RAISE EXCEPTION 'Akses jadwal tidak valid.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_schedule_permission(access_scope, 'create') THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk membuat jadwal kelompok.' USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.teachers WHERE id = target_teacher AND status = 'Aktif') THEN
        RAISE EXCEPTION 'Pilih guru yang masih aktif.' USING ERRCODE = '22023';
    END IF;
    IF coalesce(cardinality(roster), 0) < 2 OR cardinality(roster) <> (
        SELECT count(*) FROM public.students
        WHERE id = ANY(roster) AND status = 'Aktif' AND NOT is_deleted
    ) THEN
        RAISE EXCEPTION 'Pilih minimal dua siswa aktif yang berbeda.' USING ERRCODE = '22023';
    END IF;

    IF target_weekday IS NULL OR target_weekday NOT BETWEEN 1 AND 7 THEN
        RAISE EXCEPTION 'Pilih hari yang valid.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.schedules (category, teacher_id, title, day_of_week, start_time, room, honor_amount, starts_on)
    VALUES ('group', target_teacher, btrim(meeting_title), (public.schedule_weekdays())[target_weekday], target_time, NULL, amount,
        (now() AT TIME ZONE 'Asia/Jakarta')::date)
    RETURNING id INTO new_id;

    INSERT INTO public.group_schedule_students (schedule_id, student_id)
    SELECT new_id, unnest(roster);
    RETURN new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.end_weekly_group_schedule(target_schedule UUID, access_scope TEXT DEFAULT 'jadwal')
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF access_scope IS NULL OR access_scope NOT IN ('jadwal', 'kelompok') THEN
        RAISE EXCEPTION 'Akses jadwal tidak valid.' USING ERRCODE = '42501';
    END IF;
    IF NOT public.has_schedule_permission(access_scope, 'delete') THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk menghentikan jadwal kelompok.' USING ERRCODE = '42501';
    END IF;
    UPDATE public.schedules
    SET ends_on = coalesce(ends_on, (now() AT TIME ZONE 'Asia/Jakarta')::date),
        status = 'Nonaktif'
    WHERE id = target_schedule AND category = 'group';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Jadwal kelompok tidak ditemukan.' USING ERRCODE = 'P0002';
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.list_weekly_group_schedules(TEXT),
    public.create_weekly_group_schedule(UUID, TEXT, INTEGER, TIME, NUMERIC, UUID[], TEXT),
    public.end_weekly_group_schedule(UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_weekly_group_schedules(TEXT),
    public.create_weekly_group_schedule(UUID, TEXT, INTEGER, TIME, NUMERIC, UUID[], TEXT),
    public.end_weekly_group_schedule(UUID, TEXT) TO authenticated;

DELETE FROM public.permissions WHERE key = 'jadwal:manage_group_members';

NOTIFY pgrst, 'reload schema';

COMMIT;
