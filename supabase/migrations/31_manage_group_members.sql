BEGIN;

INSERT INTO public.permissions (key, label, group_name)
VALUES ('jadwal:manage_group_members', 'Kelola anggota kelompok', 'Jadwal Ngajar & Sesi')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT id, 'jadwal:manage_group_members' FROM public.roles
WHERE id IN ('11111111-1111-1111-1111-000000000001', '44444444-4444-4444-4444-000000000004')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT id, 'jadwal:read' FROM public.roles
WHERE id = '44444444-4444-4444-4444-000000000004'
ON CONFLICT DO NOTHING;

CREATE FUNCTION public.can_manage_group_members()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users actor
        WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
          AND (actor.category = 'Pemilik' OR actor.role_id = '11111111-1111-1111-1111-000000000001'
              OR EXISTS (SELECT 1 FROM public.role_permissions rp
                         WHERE rp.role_id = actor.role_id AND rp.permission_key = 'jadwal:manage_group_members'))
    );
$$;
REVOKE ALL ON FUNCTION public.can_manage_group_members() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.group_schedule_students
    ADD COLUMN effective_from TIMESTAMP NOT NULL DEFAULT '-infinity',
    ADD COLUMN effective_until TIMESTAMP,
    ADD CONSTRAINT group_membership_dates CHECK (effective_until IS NULL OR effective_until > effective_from),
    DROP CONSTRAINT group_schedule_students_pkey,
    ADD PRIMARY KEY (schedule_id, student_id, effective_from);

CREATE OR REPLACE FUNCTION public.list_weekly_group_schedules()
RETURNS TABLE (
    id UUID, teacher_id UUID, teacher_name VARCHAR, title TEXT, weekday SMALLINT,
    start_time TIME, honor_amount NUMERIC, students JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT schedule.id, schedule.teacher_id, teacher.name, schedule.title,
        array_position(public.schedule_weekdays(), schedule.day_of_week::text)::smallint AS weekday,
        schedule.start_time,
        CASE WHEN permissions.can_record OR permissions.can_approve THEN schedule.honor_amount END,
        coalesce(roster.students, '[]'::jsonb)
    FROM public.schedules schedule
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
        ) AND (public.can_manage_group_members() OR
            (student.status = 'Aktif' AND (permissions.can_record OR permissions.can_approve OR EXISTS (
                SELECT 1 FROM public.parents parent
                JOIN public.users viewer ON viewer.id = parent.user_id
                WHERE parent.id = student.parent_id AND viewer.auth_user_id = auth.uid() AND viewer.status = 'Aktif'
            )))
        )
    ) roster
    WHERE schedule.category = 'group' AND schedule.ends_on IS NULL
      AND (public.can_manage_group_members() OR permissions.can_record OR permissions.can_approve OR roster.students IS NOT NULL)
    ORDER BY weekday, schedule.start_time, schedule.id;
$$;

CREATE FUNCTION public.change_group_schedule_member(
    target_schedule UUID, target_student UUID, member_action TEXT, start_date DATE,
    destination_schedule UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    starts_at TIMESTAMP;
    local_now TIMESTAMP;
    affected_schedules UUID[];
    expected_count INTEGER;
    found_count INTEGER;
    active_from TIMESTAMP;
    effective_group UUID;
BEGIN
    IF NOT public.can_manage_group_members() THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin mengelola anggota kelompok.' USING ERRCODE = '42501';
    END IF;
    IF target_schedule IS NULL OR target_student IS NULL OR member_action IS NULL OR
       member_action NOT IN ('add', 'remove', 'move') OR start_date IS NULL OR NOT isfinite(start_date) OR
       (member_action = 'move' AND (destination_schedule IS NULL OR destination_schedule = target_schedule))
       OR (member_action <> 'move' AND destination_schedule IS NOT NULL) THEN
        RAISE EXCEPTION 'Periksa siswa, kelompok, dan tanggal mulai.' USING ERRCODE = '22023';
    END IF;
    affected_schedules := CASE WHEN destination_schedule IS NULL THEN ARRAY[target_schedule]
        ELSE ARRAY[target_schedule, destination_schedule] END;
    expected_count := cardinality(affected_schedules);
    PERFORM 1 FROM public.schedules WHERE id = ANY(affected_schedules) AND category = 'group'
      AND ends_on IS NULL ORDER BY id FOR UPDATE;
    GET DIAGNOSTICS found_count = ROW_COUNT;
    IF found_count <> expected_count THEN
        RAISE EXCEPTION 'Salah satu jadwal kelompok sudah tidak aktif atau tidak ditemukan.' USING ERRCODE = 'P0002';
    END IF;

    local_now := clock_timestamp() AT TIME ZONE 'Asia/Jakarta';
    IF start_date < local_now::date THEN
        RAISE EXCEPTION 'Tanggal mulai paling awal adalah hari ini (WIB).' USING ERRCODE = '22023';
    END IF;
    starts_at := greatest(start_date::timestamp, local_now);
    PERFORM 1 FROM public.learning_sessions WHERE group_schedule_id = ANY(affected_schedules)
      AND session_date + start_time >= starts_at ORDER BY id FOR UPDATE;
    PERFORM 1 FROM public.students WHERE id = target_student AND (member_action = 'remove' OR
        (status = 'Aktif' AND NOT is_deleted)) FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pilih siswa aktif untuk ditambahkan atau dipindahkan.' USING ERRCODE = '22023';
    END IF;

    SELECT effective_from INTO active_from FROM public.group_schedule_students
    WHERE schedule_id = target_schedule AND student_id = target_student
      AND effective_from <= starts_at AND (effective_until IS NULL OR effective_until > starts_at);
    IF member_action <> 'add' AND NOT FOUND THEN
        RAISE EXCEPTION 'Siswa bukan anggota kelompok asal pada tanggal tersebut.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.group_schedule_students
        WHERE schedule_id = ANY(affected_schedules) AND student_id = target_student
          AND (effective_from > starts_at OR effective_until > starts_at)) THEN
        RAISE EXCEPTION 'Siswa sudah memiliki perubahan anggota terjadwal setelah tanggal ini.' USING ERRCODE = '22023';
    END IF;

    effective_group := CASE WHEN member_action = 'move' THEN destination_schedule ELSE target_schedule END;
    IF member_action <> 'remove' AND EXISTS (SELECT 1 FROM public.group_schedule_students
        WHERE schedule_id = effective_group AND student_id = target_student
          AND effective_from <= starts_at AND (effective_until IS NULL OR effective_until > starts_at)) THEN
        RAISE EXCEPTION 'Siswa sudah menjadi anggota kelompok tujuan.' USING ERRCODE = '22023';
    END IF;

    IF member_action <> 'add' THEN
        UPDATE public.group_schedule_students SET effective_until = starts_at
        WHERE schedule_id = target_schedule AND student_id = target_student AND effective_from = active_from;
        DELETE FROM public.group_meeting_students roster
        USING public.learning_sessions meeting
        WHERE roster.meeting_id = meeting.id AND roster.student_id = target_student AND meeting.kind = 'group_meeting'
          AND meeting.group_schedule_id = target_schedule AND meeting.session_date + meeting.start_time >= starts_at
          AND meeting.session_date + meeting.start_time > (clock_timestamp() AT TIME ZONE 'Asia/Jakarta');
    END IF;
    IF member_action <> 'remove' THEN
        INSERT INTO public.group_schedule_students (schedule_id, student_id, effective_from)
        VALUES (effective_group, target_student, starts_at);
        INSERT INTO public.group_meeting_students (meeting_id, student_id)
        SELECT id, target_student FROM public.learning_sessions
        WHERE kind = 'group_meeting' AND group_schedule_id = effective_group
          AND session_date + start_time >= starts_at AND session_date + start_time > (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')
        ON CONFLICT DO NOTHING;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.change_group_schedule_member(UUID, UUID, TEXT, DATE, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_group_schedule_member(UUID, UUID, TEXT, DATE, UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.prepare_group_meetings(target_month DATE)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    today DATE := (now() AT TIME ZONE 'Asia/Jakarta')::date;
    eligible_ids UUID[];
BEGIN
    IF target_month IS NULL OR extract(day FROM target_month) <> 1 THEN
        RAISE EXCEPTION 'Pilih bulan yang valid.' USING ERRCODE = '22023';
    END IF;

    -- Separate the locking statement so roster reads see changes committed while waiting.
    SELECT array_agg(id) INTO eligible_ids FROM (
        SELECT schedule.id FROM public.schedules schedule
        CROSS JOIN LATERAL public.group_meeting_permissions(schedule.teacher_id) permissions
        WHERE schedule.category = 'group' AND permissions.can_record AND schedule.starts_on <= today
          AND schedule.starts_on < target_month + interval '1 month'
          AND (schedule.ends_on IS NULL OR schedule.ends_on >= target_month)
        ORDER BY schedule.id FOR SHARE OF schedule
    ) eligible;

    WITH candidates AS MATERIALIZED (
        SELECT schedule.*, occurrence.day::date AS meeting_date, roster.students
        FROM public.schedules schedule
        JOIN public.teachers teacher ON teacher.id = schedule.teacher_id AND teacher.status = 'Aktif'
        CROSS JOIN LATERAL generate_series(
            greatest(schedule.starts_on, target_month)::timestamp,
            least(coalesce(schedule.ends_on, today), today, (target_month + interval '1 month')::date - 1)::timestamp,
            interval '1 day'
        ) occurrence(day)
        CROSS JOIN LATERAL (
            SELECT array_agg(student.id) AS students
            FROM public.group_schedule_students member
            JOIN public.students student ON student.id = member.student_id AND student.status = 'Aktif' AND NOT student.is_deleted
            WHERE member.schedule_id = schedule.id
              AND member.effective_from <= occurrence.day::date + schedule.start_time
              AND (member.effective_until IS NULL OR member.effective_until > occurrence.day::date + schedule.start_time)
        ) roster
        WHERE schedule.id = ANY(eligible_ids)
          AND extract(isodow FROM occurrence.day) = array_position(public.schedule_weekdays(), schedule.day_of_week::text)
          AND roster.students IS NOT NULL
    ),
    occurrences AS (
        INSERT INTO public.learning_sessions (
            kind, group_schedule_id, teacher_id, meeting_title, session_date, start_time, honor_amount,
            session_number, end_time, session_fee, verified
        )
        SELECT 'group_meeting', id, teacher_id, title, meeting_date, start_time, honor_amount, NULL, NULL, NULL, NULL
        FROM candidates
        ORDER BY teacher_id, meeting_date, start_time, starts_on, ends_on NULLS LAST, id
        ON CONFLICT DO NOTHING
        RETURNING id, group_schedule_id, session_date
    )
    INSERT INTO public.group_meeting_students (meeting_id, student_id)
    SELECT occurrence.id, unnest(candidate.students)
    FROM occurrences occurrence
    JOIN candidates candidate ON candidate.id = occurrence.group_schedule_id AND candidate.meeting_date = occurrence.session_date;
END;
$$;

CREATE FUNCTION public.add_group_meeting_guest(target_meeting UUID, target_student UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.learning_sessions;
    period TEXT;
BEGIN
    IF NOT public.can_manage_group_members() THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin mengelola anggota kelompok.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO meeting FROM public.learning_sessions WHERE id = target_meeting AND kind = 'group_meeting' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Pertemuan kelompok tidak ditemukan.' USING ERRCODE = 'P0002'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_record) THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin mengelola peserta pertemuan ini.' USING ERRCODE = '42501';
    END IF;
    period := to_char(meeting.session_date, 'YYYY-MM');
    PERFORM pg_advisory_xact_lock(hashtextextended(meeting.teacher_id::text || ':' || period, 0));
    IF meeting.approved_at IS NOT NULL OR EXISTS (SELECT 1 FROM public.payrolls WHERE teacher_id = meeting.teacher_id
        AND period_month = period AND status = 'Lunas') THEN
        RAISE EXCEPTION 'Evaluasi valid atau periode lunas mengunci daftar peserta.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.students WHERE id = target_student AND status = 'Aktif' AND NOT is_deleted) THEN
        RAISE EXCEPTION 'Pilih siswa yang masih aktif.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.group_meeting_students (meeting_id, student_id)
    VALUES (target_meeting, target_student) ON CONFLICT DO NOTHING;
END;
$$;

REVOKE ALL ON FUNCTION public.add_group_meeting_guest(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_group_meeting_guest(UUID, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
