BEGIN;

CREATE TABLE public.group_schedules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),
    start_time TIME NOT NULL,
    honor_amount NUMERIC(12, 2) NOT NULL CHECK (honor_amount >= 0),
    starts_on DATE NOT NULL,
    ends_on DATE CHECK (ends_on >= starts_on)
);

CREATE UNIQUE INDEX group_schedules_active_teacher_slot
    ON public.group_schedules (teacher_id, weekday, start_time) WHERE ends_on IS NULL;

CREATE TABLE public.group_schedule_students (
    schedule_id UUID NOT NULL REFERENCES public.group_schedules(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    PRIMARY KEY (schedule_id, student_id)
);

ALTER TABLE public.group_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_schedule_students ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_schedules, public.group_schedule_students FROM PUBLIC, anon, authenticated;

ALTER TABLE public.learning_sessions
    ADD COLUMN group_schedule_id UUID REFERENCES public.group_schedules(id) ON DELETE RESTRICT,
    ADD CONSTRAINT learning_sessions_group_schedule_kind
        CHECK (group_schedule_id IS NULL OR kind = 'group_meeting');

CREATE UNIQUE INDEX learning_sessions_group_schedule_date
    ON public.learning_sessions (group_schedule_id, session_date) WHERE group_schedule_id IS NOT NULL;

CREATE FUNCTION public.create_weekly_group_schedule(
    target_teacher UUID, meeting_title TEXT, target_weekday INTEGER, target_time TIME,
    amount NUMERIC, roster UUID[]
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    new_id UUID;
BEGIN
    IF NOT public.can_manage_session_honor() THEN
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

    INSERT INTO public.group_schedules (teacher_id, title, weekday, start_time, honor_amount, starts_on)
    VALUES (target_teacher, btrim(meeting_title), target_weekday, target_time, amount,
        (now() AT TIME ZONE 'Asia/Jakarta')::date)
    RETURNING id INTO new_id;

    INSERT INTO public.group_schedule_students (schedule_id, student_id)
    SELECT new_id, unnest(roster);
    RETURN new_id;
END;
$$;

CREATE FUNCTION public.list_weekly_group_schedules()
RETURNS TABLE (
    id UUID, teacher_id UUID, teacher_name VARCHAR, title TEXT, weekday SMALLINT,
    start_time TIME, honor_amount NUMERIC, students JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT schedule.id, schedule.teacher_id, teacher.name, schedule.title, schedule.weekday,
        schedule.start_time,
        CASE WHEN permissions.can_record OR permissions.can_approve THEN schedule.honor_amount END,
        roster.students
    FROM public.group_schedules schedule
    JOIN public.teachers teacher ON teacher.id = schedule.teacher_id AND teacher.status = 'Aktif'
    CROSS JOIN LATERAL public.group_meeting_permissions(schedule.teacher_id) permissions
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id', student.id, 'name', student.name) ORDER BY student.name, student.id) AS students
        FROM public.group_schedule_students member
        JOIN public.students student ON student.id = member.student_id
        WHERE member.schedule_id = schedule.id AND student.status = 'Aktif' AND NOT student.is_deleted AND (
            permissions.can_record OR permissions.can_approve OR EXISTS (
                SELECT 1 FROM public.parents parent
                JOIN public.users viewer ON viewer.id = parent.user_id
                WHERE parent.id = student.parent_id AND viewer.auth_user_id = auth.uid() AND viewer.status = 'Aktif'
            )
        )
    ) roster
    WHERE schedule.ends_on IS NULL AND roster.students IS NOT NULL
    ORDER BY schedule.weekday, schedule.start_time, schedule.id;
$$;

CREATE FUNCTION public.end_weekly_group_schedule(target_schedule UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.can_manage_session_honor() THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk menghentikan jadwal kelompok.' USING ERRCODE = '42501';
    END IF;
    UPDATE public.group_schedules
    SET ends_on = coalesce(ends_on, (now() AT TIME ZONE 'Asia/Jakarta')::date)
    WHERE id = target_schedule;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Jadwal kelompok tidak ditemukan.' USING ERRCODE = 'P0002';
    END IF;
END;
$$;

CREATE FUNCTION public.prepare_group_meetings(target_month DATE)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    today DATE := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
    IF target_month IS NULL OR extract(day FROM target_month) <> 1 THEN
        RAISE EXCEPTION 'Pilih bulan yang valid.' USING ERRCODE = '22023';
    END IF;

    WITH eligible AS MATERIALIZED (
        SELECT schedule.*
        FROM public.group_schedules schedule
        JOIN public.teachers teacher ON teacher.id = schedule.teacher_id AND teacher.status = 'Aktif'
        CROSS JOIN LATERAL public.group_meeting_permissions(schedule.teacher_id) permissions
        WHERE permissions.can_record AND schedule.starts_on <= today
            AND schedule.starts_on < target_month + interval '1 month'
            AND (schedule.ends_on IS NULL OR schedule.ends_on >= target_month)
        FOR SHARE OF schedule, teacher
    ),
    roster AS MATERIALIZED (
        SELECT schedule.id AS schedule_id, array_agg(student.id) AS students
        FROM eligible schedule
        JOIN public.group_schedule_students member ON member.schedule_id = schedule.id
        JOIN public.students student ON student.id = member.student_id AND student.status = 'Aktif' AND NOT student.is_deleted
        GROUP BY schedule.id
        HAVING count(*) >= 2
    ),
    occurrences AS (
        INSERT INTO public.learning_sessions (
            kind, group_schedule_id, teacher_id, meeting_title, session_date, start_time, honor_amount,
            session_number, end_time, session_fee, verified
        )
        SELECT 'group_meeting', schedule.id, schedule.teacher_id, schedule.title,
            occurrence.day::date, schedule.start_time, schedule.honor_amount, NULL, NULL, NULL, NULL
        FROM eligible schedule
        JOIN roster ON roster.schedule_id = schedule.id
        CROSS JOIN LATERAL generate_series(
            greatest(schedule.starts_on, target_month)::timestamp,
            least(coalesce(schedule.ends_on, today), today, (target_month + interval '1 month')::date - 1)::timestamp,
            interval '1 day'
        ) occurrence(day)
        WHERE extract(isodow FROM occurrence.day) = schedule.weekday
        ORDER BY schedule.teacher_id, occurrence.day, schedule.start_time,
            schedule.starts_on, schedule.ends_on NULLS LAST, schedule.id
        ON CONFLICT DO NOTHING
        RETURNING id, group_schedule_id
    )
    INSERT INTO public.group_meeting_students (meeting_id, student_id)
    SELECT occurrence.id, unnest(roster.students)
    FROM occurrences occurrence
    JOIN roster ON roster.schedule_id = occurrence.group_schedule_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_weekly_group_schedule(UUID, TEXT, INTEGER, TIME, NUMERIC, UUID[]),
    public.list_weekly_group_schedules(), public.end_weekly_group_schedule(UUID),
    public.prepare_group_meetings(DATE) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_weekly_group_schedule(UUID, TEXT, INTEGER, TIME, NUMERIC, UUID[]),
    public.list_weekly_group_schedules(), public.end_weekly_group_schedule(UUID),
    public.prepare_group_meetings(DATE) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
