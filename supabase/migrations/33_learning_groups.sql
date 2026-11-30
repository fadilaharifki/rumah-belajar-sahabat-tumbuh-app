BEGIN;

CREATE TABLE public.learning_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    honor_amount NUMERIC(12, 2) NOT NULL CHECK (honor_amount BETWEEN 0 AND 9999999999.99),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    archived_at TIMESTAMPTZ
);
ALTER TABLE public.learning_groups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_groups FROM PUBLIC, anon, authenticated;

-- Each old schedule becomes its own group. Repeated names may represent different classes.
INSERT INTO public.learning_groups (id, teacher_id, title, honor_amount, created_at, archived_at)
SELECT id, teacher_id, title, honor_amount, created_at, ends_on::timestamp AT TIME ZONE 'Asia/Jakarta'
FROM public.schedules WHERE category = 'group';

ALTER TABLE public.schedules ADD COLUMN group_id UUID REFERENCES public.learning_groups(id) ON DELETE CASCADE;
UPDATE public.schedules SET group_id = id WHERE category = 'group';
ALTER TABLE public.schedules ADD CONSTRAINT schedules_group_link CHECK ((category = 'group') = (group_id IS NOT NULL));
CREATE INDEX schedules_group_id ON public.schedules (group_id) WHERE group_id IS NOT NULL;

DROP TRIGGER trg_check_group_schedule_participant_category ON public.group_schedule_students;
ALTER TABLE public.group_schedule_students DROP CONSTRAINT group_schedule_students_schedule_id_fkey;
ALTER TABLE public.group_schedule_students RENAME TO learning_group_members;
ALTER TABLE public.learning_group_members RENAME COLUMN schedule_id TO group_id;
ALTER TABLE public.learning_group_members ADD CONSTRAINT learning_group_members_group_id_fkey
    FOREIGN KEY (group_id) REFERENCES public.learning_groups(id) ON DELETE CASCADE;
ALTER TABLE public.learning_group_members RENAME CONSTRAINT group_schedule_students_pkey TO learning_group_members_pkey;

DROP FUNCTION public.create_weekly_group_schedule(UUID, TEXT, INTEGER, TIME, NUMERIC, UUID[], TEXT);
DROP FUNCTION public.list_weekly_group_schedules(TEXT);
DROP FUNCTION public.end_weekly_group_schedule(UUID, TEXT);
DROP FUNCTION public.change_group_schedule_member(UUID, UUID, TEXT, DATE, UUID);

CREATE FUNCTION public.create_learning_group(target_teacher UUID, group_title TEXT, amount NUMERIC, roster UUID[])
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    new_id UUID;
BEGIN
    IF NOT public.has_schedule_permission('kelompok', 'create') THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk membuat kelompok.' USING ERRCODE = '42501';
    END IF;
    IF group_title IS NULL OR length(btrim(group_title)) NOT BETWEEN 1 AND 100
        OR amount IS NULL OR amount NOT BETWEEN 0 AND 9999999999.99 OR scale(amount) > 2 THEN
        RAISE EXCEPTION 'Periksa nama kelompok dan nominal honor.' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.teachers WHERE id = target_teacher AND status = 'Aktif') THEN
        RAISE EXCEPTION 'Pilih guru yang masih aktif.' USING ERRCODE = '22023';
    END IF;
    IF coalesce(cardinality(roster), 0) < 2 OR cardinality(roster) <> (
        SELECT count(*) FROM public.students WHERE id = ANY(roster) AND status = 'Aktif' AND NOT is_deleted
    ) THEN
        RAISE EXCEPTION 'Pilih minimal dua siswa aktif yang berbeda.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.learning_groups (teacher_id, title, honor_amount)
    VALUES (target_teacher, btrim(group_title), amount) RETURNING id INTO new_id;
    INSERT INTO public.learning_group_members (group_id, student_id) SELECT new_id, unnest(roster);
    RETURN new_id;
END;
$$;

CREATE FUNCTION public.list_learning_groups()
RETURNS TABLE (
    id UUID, teacher_name VARCHAR, title TEXT, honor_amount NUMERIC, students JSONB, weekly_slots JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT groups.id, teacher.name, groups.title, groups.honor_amount,
        coalesce(roster.students, '[]'::jsonb), coalesce(slots.weekly_slots, '[]'::jsonb)
    FROM public.learning_groups groups
    JOIN public.teachers teacher ON teacher.id = groups.teacher_id
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object(
            'id', student.id, 'name', student.name,
            'starts_on', CASE WHEN isfinite(member.effective_from) THEN member.effective_from::date END,
            'ends_on', member.effective_until::date,
            'active', member.effective_from <= now() AT TIME ZONE 'Asia/Jakarta'
        ) ORDER BY student.name, student.id, member.effective_from) AS students
        FROM public.learning_group_members member
        JOIN public.students student ON student.id = member.student_id AND NOT student.is_deleted
        WHERE member.group_id = groups.id
          AND (member.effective_until IS NULL OR member.effective_until > now() AT TIME ZONE 'Asia/Jakarta')
    ) roster
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('day', schedule.day_of_week, 'time', schedule.start_time)
            ORDER BY array_position(public.schedule_weekdays(), schedule.day_of_week::text), schedule.start_time) AS weekly_slots
        FROM public.schedules schedule WHERE schedule.group_id = groups.id AND schedule.ends_on IS NULL
    ) slots
    WHERE groups.archived_at IS NULL AND public.has_schedule_permission('kelompok', 'read')
    ORDER BY groups.title, teacher.name, groups.id;
$$;

CREATE FUNCTION public.can_schedule_group_teacher(target_teacher UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT public.has_schedule_permission('jadwal', 'create') AND EXISTS (
        SELECT 1 FROM public.teachers teacher
        JOIN public.users actor ON actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
        WHERE teacher.id = target_teacher AND teacher.status = 'Aktif'
          AND (actor.category <> 'Guru' OR teacher.user_id = actor.id
              OR actor.role_id = '11111111-1111-1111-1111-000000000001')
    );
$$;

CREATE FUNCTION public.list_schedulable_learning_groups()
RETURNS TABLE (id UUID, teacher_name VARCHAR, title TEXT, student_count INTEGER, schedule_summary TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT groups.id, teacher.name, groups.title, (
        SELECT count(*)::integer
        FROM public.learning_group_members member
        JOIN public.students student ON student.id = member.student_id AND student.status = 'Aktif' AND NOT student.is_deleted
        WHERE member.group_id = groups.id
          AND member.effective_from <= now() AT TIME ZONE 'Asia/Jakarta'
          AND (member.effective_until IS NULL OR member.effective_until > now() AT TIME ZONE 'Asia/Jakarta')
    ), (
        SELECT string_agg(schedule.day_of_week || ' ' || to_char(schedule.start_time, 'HH24:MI'), ', '
            ORDER BY array_position(public.schedule_weekdays(), schedule.day_of_week::text), schedule.start_time)
        FROM public.schedules schedule WHERE schedule.group_id = groups.id AND schedule.ends_on IS NULL
    )
    FROM public.learning_groups groups
    JOIN public.teachers teacher ON teacher.id = groups.teacher_id
    WHERE groups.archived_at IS NULL AND public.can_schedule_group_teacher(groups.teacher_id)
    ORDER BY groups.title, teacher.name, groups.id;
$$;

CREATE FUNCTION public.create_weekly_group_schedule(target_group UUID, target_weekday INTEGER, target_time TIME)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    selected_group public.learning_groups;
    new_id UUID;
BEGIN
    IF NOT public.has_schedule_permission('jadwal', 'create') THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk membuat jadwal kelompok.' USING ERRCODE = '42501';
    END IF;
    IF target_weekday IS NULL OR target_weekday NOT BETWEEN 1 AND 7 OR target_time IS NULL THEN
        RAISE EXCEPTION 'Pilih hari dan jam yang valid.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO selected_group FROM public.learning_groups
    WHERE id = target_group AND archived_at IS NULL FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Kelompok aktif tidak ditemukan.' USING ERRCODE = 'P0002';
    END IF;
    IF NOT public.can_schedule_group_teacher(selected_group.teacher_id) THEN
        RAISE EXCEPTION 'Anda tidak memiliki akses untuk menjadwalkan kelompok ini atau guru sudah nonaktif.'
            USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.schedules (category, group_id, teacher_id, title, day_of_week, start_time, room, honor_amount, starts_on)
    VALUES ('group', selected_group.id, selected_group.teacher_id, selected_group.title,
        (public.schedule_weekdays())[target_weekday], target_time, NULL, selected_group.honor_amount,
        (now() AT TIME ZONE 'Asia/Jakarta')::date) RETURNING id INTO new_id;
    RETURN new_id;
END;
$$;

CREATE FUNCTION public.archive_learning_group(target_group UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_schedule_permission('kelompok', 'delete') THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk menghentikan kelompok.' USING ERRCODE = '42501';
    END IF;
    UPDATE public.learning_groups SET archived_at = coalesce(archived_at, now()) WHERE id = target_group;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Kelompok tidak ditemukan.' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.schedules SET ends_on = (now() AT TIME ZONE 'Asia/Jakarta')::date, status = 'Nonaktif'
    WHERE group_id = target_group AND ends_on IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_weekly_group_schedules()
RETURNS TABLE (
    id UUID, teacher_id UUID, teacher_name VARCHAR, title TEXT, weekday SMALLINT,
    start_time TIME, honor_amount NUMERIC, students JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    WITH viewer AS (
        SELECT actor.id, actor.category FROM public.users actor
        WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
          AND public.has_schedule_permission('jadwal', 'read')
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
        FROM public.learning_group_members member
        JOIN public.students student ON student.id = member.student_id AND NOT student.is_deleted
        WHERE member.group_id = schedule.group_id AND (
            member.effective_until IS NULL OR member.effective_until > now() AT TIME ZONE 'Asia/Jakarta'
        ) AND (
            student.status = 'Aktif' AND (viewer.category <> 'Wali' OR EXISTS (
                SELECT 1 FROM public.parents parent
                WHERE parent.id = student.parent_id AND parent.user_id = viewer.id
            ))
        )
    ) roster
    WHERE schedule.category = 'group' AND schedule.ends_on IS NULL
      AND (viewer.category <> 'Guru' OR teacher.user_id = viewer.id)
      AND (viewer.category <> 'Wali' OR roster.students IS NOT NULL)
    ORDER BY weekday, schedule.start_time, schedule.id;
$$;

CREATE OR REPLACE FUNCTION public.end_weekly_group_schedule(target_schedule UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_schedule_permission('jadwal', 'delete') THEN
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

CREATE FUNCTION public.change_learning_group_member(
    target_group UUID, target_student UUID, member_action TEXT, start_date DATE,
    destination_group UUID DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    starts_at TIMESTAMP;
    local_now TIMESTAMP;
    affected_groups UUID[];
    expected_count INTEGER;
    found_count INTEGER;
    active_from TIMESTAMP;
    effective_group UUID;
BEGIN
    IF NOT public.can_manage_group_members() THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin mengelola anggota kelompok.' USING ERRCODE = '42501';
    END IF;
    IF target_group IS NULL OR target_student IS NULL OR member_action IS NULL OR
       member_action NOT IN ('add', 'remove', 'move') OR start_date IS NULL OR NOT isfinite(start_date) OR
       (member_action = 'move' AND (destination_group IS NULL OR destination_group = target_group))
       OR (member_action <> 'move' AND destination_group IS NOT NULL) THEN
        RAISE EXCEPTION 'Periksa siswa, kelompok, dan tanggal mulai.' USING ERRCODE = '22023';
    END IF;
    affected_groups := CASE WHEN destination_group IS NULL THEN ARRAY[target_group]
        ELSE ARRAY[target_group, destination_group] END;
    expected_count := cardinality(affected_groups);
    PERFORM 1 FROM public.learning_groups WHERE id = ANY(affected_groups) AND archived_at IS NULL
      ORDER BY id FOR UPDATE;
    GET DIAGNOSTICS found_count = ROW_COUNT;
    IF found_count <> expected_count THEN
        RAISE EXCEPTION 'Salah satu kelompok sudah tidak aktif atau tidak ditemukan.' USING ERRCODE = 'P0002';
    END IF;

    local_now := clock_timestamp() AT TIME ZONE 'Asia/Jakarta';
    IF start_date < local_now::date THEN
        RAISE EXCEPTION 'Tanggal mulai paling awal adalah hari ini (WIB).' USING ERRCODE = '22023';
    END IF;
    starts_at := greatest(start_date::timestamp, local_now);
    PERFORM 1 FROM public.schedules WHERE group_id = ANY(affected_groups) AND ends_on IS NULL
      ORDER BY id FOR UPDATE;
    PERFORM 1 FROM public.learning_sessions meeting
    JOIN public.schedules schedule ON schedule.id = meeting.group_schedule_id
    WHERE schedule.group_id = ANY(affected_groups) AND schedule.ends_on IS NULL
      AND meeting.session_date + meeting.start_time >= starts_at ORDER BY meeting.id FOR UPDATE OF meeting;
    PERFORM 1 FROM public.students WHERE id = target_student AND (member_action = 'remove' OR
        (status = 'Aktif' AND NOT is_deleted)) FOR SHARE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pilih siswa aktif untuk ditambahkan atau dipindahkan.' USING ERRCODE = '22023';
    END IF;

    SELECT effective_from INTO active_from FROM public.learning_group_members
    WHERE group_id = target_group AND student_id = target_student
      AND effective_from <= starts_at AND (effective_until IS NULL OR effective_until > starts_at);
    IF member_action <> 'add' AND NOT FOUND THEN
        RAISE EXCEPTION 'Siswa bukan anggota kelompok asal pada tanggal tersebut.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.learning_group_members
        WHERE group_id = ANY(affected_groups) AND student_id = target_student
          AND (effective_from > starts_at OR effective_until > starts_at)) THEN
        RAISE EXCEPTION 'Siswa sudah memiliki perubahan anggota terjadwal setelah tanggal ini.' USING ERRCODE = '22023';
    END IF;

    effective_group := CASE WHEN member_action = 'move' THEN destination_group ELSE target_group END;
    IF member_action <> 'remove' AND EXISTS (SELECT 1 FROM public.learning_group_members
        WHERE group_id = effective_group AND student_id = target_student
          AND effective_from <= starts_at AND (effective_until IS NULL OR effective_until > starts_at)) THEN
        RAISE EXCEPTION 'Siswa sudah menjadi anggota kelompok tujuan.' USING ERRCODE = '22023';
    END IF;

    IF member_action <> 'add' THEN
        UPDATE public.learning_group_members SET effective_until = starts_at
        WHERE group_id = target_group AND student_id = target_student AND effective_from = active_from;
        DELETE FROM public.group_meeting_students roster
        USING public.learning_sessions meeting, public.schedules schedule
        WHERE roster.meeting_id = meeting.id AND roster.student_id = target_student AND meeting.kind = 'group_meeting'
          AND schedule.id = meeting.group_schedule_id AND schedule.group_id = target_group AND schedule.ends_on IS NULL
          AND meeting.session_date + meeting.start_time >= starts_at
          AND NOT EXISTS (SELECT 1 FROM public.attendance_records WHERE group_meeting_id = meeting.id)
          AND meeting.session_date + meeting.start_time > (clock_timestamp() AT TIME ZONE 'Asia/Jakarta');
    END IF;
    IF member_action <> 'remove' THEN
        INSERT INTO public.learning_group_members (group_id, student_id, effective_from)
        VALUES (effective_group, target_student, starts_at);
        INSERT INTO public.group_meeting_students (meeting_id, student_id)
        SELECT meeting.id, target_student FROM public.learning_sessions meeting
        JOIN public.schedules schedule ON schedule.id = meeting.group_schedule_id
        WHERE meeting.kind = 'group_meeting' AND schedule.group_id = effective_group AND schedule.ends_on IS NULL
          AND meeting.session_date + meeting.start_time >= starts_at
          AND meeting.session_date + meeting.start_time > (clock_timestamp() AT TIME ZONE 'Asia/Jakarta')
          AND NOT EXISTS (SELECT 1 FROM public.attendance_records WHERE group_meeting_id = meeting.id)
        ON CONFLICT DO NOTHING;
    END IF;
END;
$$;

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
            FROM public.learning_group_members member
            JOIN public.students student ON student.id = member.student_id AND student.status = 'Aktif' AND NOT student.is_deleted
            WHERE member.group_id = schedule.group_id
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

REVOKE ALL ON FUNCTION public.can_schedule_group_teacher(UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_learning_group(UUID, TEXT, NUMERIC, UUID[]),
    public.list_learning_groups(), public.list_schedulable_learning_groups(),
    public.create_weekly_group_schedule(UUID, INTEGER, TIME), public.list_weekly_group_schedules(),
    public.end_weekly_group_schedule(UUID), public.archive_learning_group(UUID),
    public.change_learning_group_member(UUID, UUID, TEXT, DATE, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_learning_group(UUID, TEXT, NUMERIC, UUID[]),
    public.list_learning_groups(), public.list_schedulable_learning_groups(),
    public.create_weekly_group_schedule(UUID, INTEGER, TIME), public.list_weekly_group_schedules(),
    public.end_weekly_group_schedule(UUID), public.archive_learning_group(UUID),
    public.change_learning_group_member(UUID, UUID, TEXT, DATE, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
