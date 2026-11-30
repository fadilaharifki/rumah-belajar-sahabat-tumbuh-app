BEGIN;

-- If migration 25 ran already, wait for its writers before moving their rows.
DO $$
BEGIN
    IF to_regclass('public.group_schedules') IS NOT NULL THEN
        LOCK TABLE public.group_schedules IN ACCESS EXCLUSIVE MODE;
    END IF;
END;
$$;

LOCK TABLE public.schedules, public.learning_sessions IN ACCESS EXCLUSIVE MODE;

CREATE FUNCTION public.schedule_weekdays()
RETURNS TEXT[]
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
    SELECT ARRAY['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
$$;

ALTER TABLE public.schedules
    ADD COLUMN category TEXT NOT NULL DEFAULT 'private',
    ADD COLUMN title TEXT,
    ADD COLUMN honor_amount NUMERIC(12, 2),
    ADD COLUMN starts_on DATE,
    ADD COLUMN ends_on DATE,
    ALTER COLUMN student_id DROP NOT NULL,
    ALTER COLUMN end_time DROP NOT NULL,
    ADD CONSTRAINT schedules_category_fields CHECK (
        (category = 'private' AND student_id IS NOT NULL AND end_time IS NOT NULL
            AND title IS NULL AND honor_amount IS NULL AND starts_on IS NULL AND ends_on IS NULL)
        OR
        (category = 'group' AND student_id IS NULL
            AND title IS NOT NULL AND length(btrim(title)) BETWEEN 1 AND 100
            AND honor_amount IS NOT NULL AND honor_amount >= 0 AND starts_on IS NOT NULL
            AND ((ends_on IS NULL AND status = 'Aktif')
                OR (ends_on >= starts_on AND ends_on IS NOT NULL AND status = 'Nonaktif')))
    );

CREATE UNIQUE INDEX schedules_active_group_teacher_slot
    ON public.schedules (teacher_id, day_of_week, start_time)
    WHERE category = 'group' AND ends_on IS NULL;

-- The old private policies still govern the private rows. Group access uses the existing authorized RPCs.
ALTER TABLE public.schedules ENABLE ROW LEVEL SECURITY;
CREATE POLICY schedules_private_rows ON public.schedules
    AS RESTRICTIVE FOR ALL TO PUBLIC
    USING (category = 'private') WITH CHECK (category = 'private');

DO $$
BEGIN
    IF to_regclass('public.group_schedules') IS NOT NULL THEN
        INSERT INTO public.schedules (
            id, category, teacher_id, day_of_week, start_time, room, status,
            title, honor_amount, starts_on, ends_on, created_at
        )
        SELECT id, 'group', teacher_id, (public.schedule_weekdays())[weekday], start_time, NULL,
            CASE WHEN ends_on IS NULL THEN 'Aktif'::public.schedule_status ELSE 'Nonaktif'::public.schedule_status END,
            title, honor_amount, starts_on, ends_on, starts_on::timestamp AT TIME ZONE 'Asia/Jakarta'
        FROM public.group_schedules;
    END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS public.group_schedule_students (
    schedule_id UUID NOT NULL,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
    PRIMARY KEY (schedule_id, student_id)
);

ALTER TABLE public.group_schedule_students ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_schedule_students FROM PUBLIC, anon, authenticated;
ALTER TABLE public.group_schedule_students
    DROP CONSTRAINT IF EXISTS group_schedule_students_schedule_id_fkey,
    ADD CONSTRAINT group_schedule_students_schedule_id_fkey
        FOREIGN KEY (schedule_id) REFERENCES public.schedules(id) ON DELETE CASCADE;

ALTER TABLE public.learning_sessions
    ADD COLUMN IF NOT EXISTS group_schedule_id UUID,
    DROP CONSTRAINT IF EXISTS learning_sessions_group_schedule_id_fkey,
    DROP CONSTRAINT IF EXISTS learning_sessions_group_schedule_kind,
    ADD CONSTRAINT learning_sessions_group_schedule_id_fkey
        FOREIGN KEY (group_schedule_id) REFERENCES public.schedules(id) ON DELETE RESTRICT,
    ADD CONSTRAINT learning_sessions_group_schedule_kind
        CHECK (group_schedule_id IS NULL OR kind = 'group_meeting');

CREATE UNIQUE INDEX IF NOT EXISTS learning_sessions_group_schedule_date
    ON public.learning_sessions (group_schedule_id, session_date) WHERE group_schedule_id IS NOT NULL;

CREATE FUNCTION public.keep_schedule_category()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION 'Kategori jadwal yang sudah dicatat tidak dapat diubah.' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER trg_keep_schedule_category
    BEFORE UPDATE OF category ON public.schedules
    FOR EACH ROW WHEN (NEW.category IS DISTINCT FROM OLD.category)
    EXECUTE FUNCTION public.keep_schedule_category();

CREATE FUNCTION public.check_schedule_reference_category()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    linked_schedule UUID;
BEGIN
    IF TG_TABLE_NAME = 'learning_sessions' THEN
        linked_schedule := NEW.group_schedule_id;
    ELSE
        linked_schedule := NEW.schedule_id;
    END IF;

    IF linked_schedule IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.schedules WHERE id = linked_schedule AND category = TG_ARGV[0]
    ) THEN
        RAISE EXCEPTION 'Kategori jadwal tidak sesuai dengan data yang dihubungkan.' USING ERRCODE = '23503';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_check_group_schedule_participant_category
    BEFORE INSERT OR UPDATE OF schedule_id ON public.group_schedule_students
    FOR EACH ROW EXECUTE FUNCTION public.check_schedule_reference_category('group');

CREATE TRIGGER trg_check_group_session_schedule_category
    BEFORE INSERT OR UPDATE OF group_schedule_id ON public.learning_sessions
    FOR EACH ROW EXECUTE FUNCTION public.check_schedule_reference_category('group');

CREATE TRIGGER trg_check_private_attendance_schedule_category
    BEFORE INSERT OR UPDATE OF schedule_id ON public.attendance_records
    FOR EACH ROW EXECUTE FUNCTION public.check_schedule_reference_category('private');

REVOKE ALL ON FUNCTION public.schedule_weekdays(), public.keep_schedule_category(),
    public.check_schedule_reference_category() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_weekly_group_schedule(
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
        roster.students
    FROM public.schedules schedule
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
    WHERE schedule.category = 'group' AND schedule.ends_on IS NULL AND roster.students IS NOT NULL
    ORDER BY weekday, schedule.start_time, schedule.id;
$$;

CREATE OR REPLACE FUNCTION public.end_weekly_group_schedule(target_schedule UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.can_manage_session_honor() THEN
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

CREATE OR REPLACE FUNCTION public.prepare_group_meetings(target_month DATE)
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
        FROM public.schedules schedule
        JOIN public.teachers teacher ON teacher.id = schedule.teacher_id AND teacher.status = 'Aktif'
        CROSS JOIN LATERAL public.group_meeting_permissions(schedule.teacher_id) permissions
        WHERE schedule.category = 'group' AND permissions.can_record AND schedule.starts_on <= today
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
        WHERE extract(isodow FROM occurrence.day) = array_position(public.schedule_weekdays(), schedule.day_of_week::text)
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

DROP TABLE IF EXISTS public.group_schedules RESTRICT;

NOTIFY pgrst, 'reload schema';

COMMIT;
