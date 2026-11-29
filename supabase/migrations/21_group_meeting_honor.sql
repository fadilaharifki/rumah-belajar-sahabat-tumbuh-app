BEGIN;

CREATE TABLE public.group_meetings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES public.teachers(id) ON DELETE RESTRICT,
    title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    meeting_date DATE NOT NULL,
    start_time TIME NOT NULL,
    honor_amount NUMERIC(12, 2) NOT NULL CHECK (honor_amount >= 0),
    approved_at TIMESTAMPTZ,
    UNIQUE (teacher_id, meeting_date, start_time)
);

CREATE TABLE public.group_meeting_students (
    meeting_id UUID NOT NULL REFERENCES public.group_meetings(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE RESTRICT,
    PRIMARY KEY (meeting_id, student_id)
);

ALTER TABLE public.group_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_meeting_students ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.group_meetings, public.group_meeting_students FROM PUBLIC, anon, authenticated;

ALTER TABLE public.attendance_records
    ADD COLUMN group_meeting_id UUID REFERENCES public.group_meetings(id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX attendance_one_per_group_student
    ON public.attendance_records (group_meeting_id, student_id)
    WHERE group_meeting_id IS NOT NULL;

CREATE FUNCTION public.group_meeting_permissions(target_teacher UUID)
RETURNS TABLE (can_record BOOLEAN, can_approve BOOLEAN)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT
        public.can_manage_session_honor() OR coalesce(bool_or(t.user_id = u.id), false),
        public.can_manage_session_honor() OR coalesce(bool_or(
            t.supervisor_id = u.id AND t.user_id IS DISTINCT FROM u.id AND EXISTS (
                SELECT 1 FROM public.role_permissions
                WHERE role_id = u.role_id AND permission_key = 'presensi:approve'
            )
        ), false)
    FROM public.teachers t
    JOIN public.users u ON u.auth_user_id = auth.uid() AND u.status = 'Aktif'
    WHERE t.id = target_teacher;
$$;

CREATE FUNCTION public.create_group_meeting(
    target_teacher UUID, meeting_title TEXT, target_date DATE, target_time TIME,
    amount NUMERIC, roster UUID[]
)
RETURNS UUID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    new_id UUID;
BEGIN
    IF NOT public.can_manage_session_honor() THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk membuat pertemuan kelompok.' USING ERRCODE = '42501';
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

    INSERT INTO public.group_meetings (teacher_id, title, meeting_date, start_time, honor_amount)
    VALUES (target_teacher, btrim(meeting_title), target_date, target_time, amount)
    RETURNING id INTO new_id;
    INSERT INTO public.group_meeting_students (meeting_id, student_id)
    SELECT new_id, unnest(roster);
    RETURN new_id;
END;
$$;

CREATE FUNCTION public.list_group_meetings(target_month DATE, target_teacher UUID DEFAULT NULL)
RETURNS TABLE (
    id UUID, teacher_id UUID, teacher_name VARCHAR, title TEXT, meeting_date DATE,
    start_time TIME, honor_amount NUMERIC, approved_at TIMESTAMPTZ, paid BOOLEAN,
    can_record BOOLEAN, can_approve BOOLEAN, students JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT m.id, m.teacher_id, t.name, m.title, m.meeting_date,
        m.start_time,
        CASE WHEN perms.can_record OR perms.can_approve THEN m.honor_amount END,
        CASE WHEN perms.can_record OR perms.can_approve THEN m.approved_at END,
        (perms.can_record OR perms.can_approve) AND coalesce(p.status = 'Lunas', false),
        perms.can_record, perms.can_approve, roster.students
    FROM public.group_meetings m
    JOIN public.teachers t ON t.id = m.teacher_id
    CROSS JOIN LATERAL public.group_meeting_permissions(m.teacher_id) perms
    LEFT JOIN public.payrolls p ON p.teacher_id = m.teacher_id AND p.period_month = to_char(m.meeting_date, 'YYYY-MM')
    CROSS JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'attendance_id', att.id) ORDER BY s.name, s.id) AS students
        FROM public.group_meeting_students member
        JOIN public.students s ON s.id = member.student_id
        LEFT JOIN public.attendance_records att ON att.group_meeting_id = m.id AND att.student_id = s.id
        WHERE member.meeting_id = m.id AND (
            perms.can_record OR perms.can_approve OR EXISTS (
                SELECT 1 FROM public.parents parent
                JOIN public.users viewer ON viewer.id = parent.user_id
                WHERE parent.id = s.parent_id AND viewer.auth_user_id = auth.uid() AND viewer.status = 'Aktif'
            )
        )
    ) roster
    WHERE roster.students IS NOT NULL
      AND m.meeting_date >= target_month AND m.meeting_date < target_month + interval '1 month'
      AND (target_teacher IS NULL OR m.teacher_id = target_teacher)
    ORDER BY m.meeting_date DESC, m.start_time DESC, m.id;
$$;

CREATE FUNCTION public.guard_group_attendance()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.group_meetings;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.group_meeting_id IS NOT NULL THEN
            SELECT * INTO STRICT meeting FROM public.group_meetings WHERE id = OLD.group_meeting_id FOR UPDATE;
            IF meeting.approved_at IS NOT NULL THEN
                RAISE EXCEPTION 'Batalkan persetujuan pertemuan sebelum menghapus presensi kelompok.' USING ERRCODE = '22023';
            END IF;
            IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_record) THEN
                RAISE EXCEPTION 'Anda tidak memiliki izin untuk menghapus presensi kelompok.' USING ERRCODE = '42501';
            END IF;
        END IF;
        RETURN OLD;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF OLD.group_meeting_id IS DISTINCT FROM NEW.group_meeting_id OR (
            OLD.group_meeting_id IS NOT NULL AND
            (OLD.teacher_id, OLD.student_id, OLD.date, OLD.schedule_id) IS DISTINCT FROM
            (NEW.teacher_id, NEW.student_id, NEW.date, NEW.schedule_id)
        ) THEN
            RAISE EXCEPTION 'Pertemuan, guru, siswa, dan tanggal presensi kelompok tidak dapat dipindahkan.' USING ERRCODE = '22023';
        END IF;
    ELSIF NEW.group_meeting_id IS NOT NULL THEN
        SELECT * INTO STRICT meeting FROM public.group_meetings WHERE id = NEW.group_meeting_id FOR UPDATE;
        IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_record) THEN
            RAISE EXCEPTION 'Anda tidak memiliki izin untuk mencatat presensi kelompok.' USING ERRCODE = '42501';
        END IF;
        IF meeting.approved_at IS NOT NULL OR
           (meeting.meeting_date + meeting.start_time) > (now() AT TIME ZONE 'Asia/Jakarta') OR
           (NEW.teacher_id, NEW.date) IS DISTINCT FROM (meeting.teacher_id, meeting.meeting_date) OR
           NEW.schedule_id IS NOT NULL OR NOT EXISTS (
               SELECT 1 FROM public.group_meeting_students
               WHERE meeting_id = meeting.id AND student_id = NEW.student_id
           ) THEN
            RAISE EXCEPTION 'Pertemuan belum dimulai, sudah disetujui, atau data presensi tidak sesuai.' USING ERRCODE = '22023';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_group_attendance
    BEFORE INSERT OR UPDATE OR DELETE ON public.attendance_records
    FOR EACH ROW EXECUTE FUNCTION public.guard_group_attendance();

CREATE FUNCTION public.record_group_attendance(target_meeting UUID, present_students UUID[])
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.group_meetings;
    inserted INTEGER;
BEGIN
    SELECT * INTO STRICT meeting FROM public.group_meetings WHERE id = target_meeting FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_record) THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk mencatat presensi kelompok.' USING ERRCODE = '42501';
    END IF;
    IF coalesce(cardinality(present_students), 0) < 1 OR cardinality(present_students) <> (
        SELECT count(*) FROM public.group_meeting_students
        WHERE meeting_id = target_meeting AND student_id = ANY(present_students)
    ) THEN
        RAISE EXCEPTION 'Pilih siswa yang hadir dari daftar peserta.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.attendance_records (group_meeting_id, teacher_id, student_id, date, check_in)
    SELECT meeting.id, meeting.teacher_id, id, meeting.meeting_date,
        CASE WHEN meeting.meeting_date = (now() AT TIME ZONE 'Asia/Jakarta')::date
            THEN (now() AT TIME ZONE 'Asia/Jakarta')::time ELSE meeting.start_time END
    FROM unnest(present_students) AS participants(id)
    WHERE NOT EXISTS (
        SELECT 1 FROM public.attendance_records WHERE group_meeting_id = meeting.id AND student_id = participants.id
    )
    ON CONFLICT (group_meeting_id, student_id) WHERE group_meeting_id IS NOT NULL DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    RETURN inserted;
END;
$$;

CREATE OR REPLACE FUNCTION public.snapshot_student_session_honor()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NEW.group_meeting_id IS NOT NULL THEN
        NEW.honor_amount := NULL;
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' THEN
        IF (OLD.student_id, OLD.teacher_id, OLD.date) IS NOT DISTINCT FROM
           (NEW.student_id, NEW.teacher_id, NEW.date) AND OLD.honor_amount IS NOT NULL THEN
            NEW.honor_amount := OLD.honor_amount;
            RETURN NEW;
        END IF;
    END IF;

    SELECT rate.honor_amount INTO NEW.honor_amount
    FROM public.student_session_rates rate
    WHERE rate.student_id = NEW.student_id
      AND (rate.teacher_id = NEW.teacher_id OR rate.teacher_id IS NULL)
      AND rate.effective_from <= NEW.date
    ORDER BY (rate.teacher_id IS NOT NULL) DESC, rate.effective_from DESC
    LIMIT 1;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_student_rate_to_unpriced_sessions()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    UPDATE public.attendance_records att
    SET honor_amount = NULL
    WHERE att.student_id = NEW.student_id AND att.date >= NEW.effective_from
      AND (NEW.teacher_id IS NULL OR att.teacher_id = NEW.teacher_id)
      AND att.honor_amount IS NULL AND att.group_meeting_id IS NULL
      AND NOT EXISTS (
          SELECT 1 FROM public.payrolls p WHERE p.teacher_id = att.teacher_id
            AND p.period_month = to_char(att.date, 'YYYY-MM') AND p.status = 'Lunas'
      );
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.recalculate_session_honor(target_teacher UUID, target_month DATE)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(hashtextextended(target_teacher::text || ':' || to_char(target_month, 'YYYY-MM'), 0));

    INSERT INTO public.payrolls (
        teacher_id, period_month, total_sessions, rate_per_session, total_amount, missing_rate_sessions
    )
    SELECT target_teacher, to_char(target_month, 'YYYY-MM'), count(entry.amount), 0,
           coalesce(sum(entry.amount), 0), count(*) - count(entry.amount)
    FROM (
        SELECT honor_amount AS amount
        FROM public.attendance_records
        WHERE teacher_id = target_teacher AND date >= target_month AND date < target_month + interval '1 month'
          AND group_meeting_id IS NULL AND status IN ('Valid', 'ManualVerified')
        UNION ALL
        SELECT honor_amount FROM public.group_meetings
        WHERE teacher_id = target_teacher AND meeting_date >= target_month AND meeting_date < target_month + interval '1 month'
          AND approved_at IS NOT NULL
    ) entry
    HAVING EXISTS (SELECT 1 FROM public.teachers WHERE id = target_teacher)
    ON CONFLICT (teacher_id, period_month) DO UPDATE
    SET total_sessions = EXCLUDED.total_sessions,
        rate_per_session = EXCLUDED.rate_per_session,
        total_amount = EXCLUDED.total_amount,
        missing_rate_sessions = EXCLUDED.missing_rate_sessions
    WHERE public.payrolls.status IS DISTINCT FROM 'Lunas';
END;
$$;

CREATE FUNCTION public.set_group_meeting_approval(target_meeting UUID, approve BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.group_meetings;
    target_month DATE;
BEGIN
    SELECT * INTO STRICT meeting FROM public.group_meetings WHERE id = target_meeting FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_approve) THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk menyetujui honor pertemuan ini.' USING ERRCODE = '42501';
    END IF;
    IF approve IS NULL THEN
        RAISE EXCEPTION 'Pilih tindakan persetujuan yang valid.' USING ERRCODE = '22023';
    END IF;
    IF (meeting.approved_at IS NOT NULL) = approve THEN
        RETURN;
    END IF;

    target_month := date_trunc('month', meeting.meeting_date::timestamp)::date;
    PERFORM pg_advisory_xact_lock(hashtextextended(meeting.teacher_id::text || ':' || to_char(target_month, 'YYYY-MM'), 0));
    IF EXISTS (
        SELECT 1 FROM public.payrolls
        WHERE teacher_id = meeting.teacher_id AND period_month = to_char(target_month, 'YYYY-MM') AND status = 'Lunas'
    ) THEN
        RAISE EXCEPTION 'Rekap honor periode ini sudah lunas.' USING ERRCODE = '22023';
    END IF;
    IF approve AND NOT EXISTS (
        SELECT 1 FROM public.attendance_records WHERE group_meeting_id = target_meeting
    ) THEN
        RAISE EXCEPTION 'Catat setidaknya satu siswa hadir sebelum menyetujui pertemuan.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.group_meetings SET approved_at = CASE WHEN approve THEN now() END
    WHERE id = target_meeting;
    PERFORM public.recalculate_session_honor(meeting.teacher_id, target_month);
END;
$$;

REVOKE ALL ON FUNCTION public.group_meeting_permissions(UUID), public.guard_group_attendance(),
    public.create_group_meeting(UUID, TEXT, DATE, TIME, NUMERIC, UUID[]), public.list_group_meetings(DATE, UUID),
    public.record_group_attendance(UUID, UUID[]), public.set_group_meeting_approval(UUID, BOOLEAN)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_group_meeting(UUID, TEXT, DATE, TIME, NUMERIC, UUID[]),
    public.list_group_meetings(DATE, UUID), public.record_group_attendance(UUID, UUID[]),
    public.set_group_meeting_approval(UUID, BOOLEAN) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
