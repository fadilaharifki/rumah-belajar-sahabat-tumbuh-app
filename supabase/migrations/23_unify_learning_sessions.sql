BEGIN;

LOCK TABLE public.session_logs, public.group_meetings, public.group_meeting_students,
    public.attendance_records, public.teachers IN ACCESS EXCLUSIVE MODE;

ALTER TABLE public.session_logs RENAME TO learning_sessions;
ALTER TABLE public.learning_sessions
    ADD COLUMN kind TEXT NOT NULL DEFAULT 'journal',
    ADD COLUMN meeting_title TEXT,
    ADD COLUMN honor_amount NUMERIC(12, 2),
    ALTER COLUMN student_id DROP NOT NULL,
    ALTER COLUMN session_number DROP NOT NULL,
    ALTER COLUMN end_time DROP NOT NULL,
    ALTER COLUMN activities DROP NOT NULL,
    ALTER COLUMN results_recommendations DROP NOT NULL,
    ALTER COLUMN session_fee DROP NOT NULL,
    ADD CONSTRAINT learning_sessions_kind_fields_check CHECK (
        (kind = 'journal' AND student_id IS NOT NULL AND session_number IS NOT NULL
            AND end_time IS NOT NULL AND activities IS NOT NULL
            AND results_recommendations IS NOT NULL AND session_fee IS NOT NULL
            AND meeting_title IS NULL AND honor_amount IS NULL)
        OR
        (kind = 'group_meeting' AND student_id IS NULL AND attendance_id IS NULL
            AND session_number IS NULL AND end_time IS NULL AND activities IS NULL
            AND results_recommendations IS NULL AND session_fee IS NULL
            AND meeting_title IS NOT NULL AND length(btrim(meeting_title)) BETWEEN 1 AND 100
            AND honor_amount IS NOT NULL AND honor_amount >= 0
            AND approval_status IS NOT NULL
            AND ((approval_status = 'Valid' AND approved_at IS NOT NULL)
                OR (approval_status = 'PendingApproval' AND approved_at IS NULL)))
    );

DROP TRIGGER trg_sync_session_log_to_attendance ON public.learning_sessions;
CREATE TRIGGER trg_sync_session_log_to_attendance
    AFTER INSERT OR UPDATE OF approval_status ON public.learning_sessions
    FOR EACH ROW WHEN (NEW.kind = 'journal')
    EXECUTE FUNCTION public.handle_sync_session_log_to_attendance();

CREATE UNIQUE INDEX learning_sessions_group_teacher_date_time
    ON public.learning_sessions (teacher_id, session_date, start_time)
    WHERE kind = 'group_meeting';
CREATE INDEX learning_sessions_group_date ON public.learning_sessions (session_date)
    WHERE kind = 'group_meeting';

-- Preserve IDs so existing attendance, rosters and approval links keep pointing to the same records.
INSERT INTO public.learning_sessions (
    id, teacher_id, session_date, start_time, kind, meeting_title, honor_amount,
    approved_at, approval_status, session_number, end_time, session_fee, verified,
    created_at, updated_at
)
SELECT id, teacher_id, meeting_date, start_time, 'group_meeting', title, honor_amount,
    approved_at, CASE WHEN approved_at IS NULL THEN 'PendingApproval'::public.session_log_status
                      ELSE 'Valid'::public.session_log_status END,
    NULL, NULL, NULL, NULL, NULL, NULL
FROM public.group_meetings;

ALTER TABLE public.attendance_records
    DROP CONSTRAINT attendance_records_group_meeting_id_fkey,
    ADD CONSTRAINT attendance_records_group_meeting_id_fkey
        FOREIGN KEY (group_meeting_id) REFERENCES public.learning_sessions(id) ON DELETE RESTRICT;

ALTER TABLE public.group_meeting_students
    DROP CONSTRAINT group_meeting_students_meeting_id_fkey,
    ADD CONSTRAINT group_meeting_students_meeting_id_fkey
        FOREIGN KEY (meeting_id) REFERENCES public.learning_sessions(id) ON DELETE CASCADE;

-- Renaming the table preserves its existing policies. Limit them to journal rows
-- regardless of their names, and keep group records behind the authorized RPCs.
ALTER TABLE public.learning_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY learning_sessions_journal_rows ON public.learning_sessions
    AS RESTRICTIVE FOR ALL TO PUBLIC
    USING (kind = 'journal') WITH CHECK (kind = 'journal');

-- Keep journal access available to the preceding app version during deployment.
CREATE VIEW public.session_logs WITH (security_invoker = true) AS
SELECT id, attendance_id, teacher_id, student_id, session_number, session_date, start_time, end_time,
    activities, results_recommendations, session_fee, verified, created_at, updated_at, approver_id,
    rejection_reason, approved_at, approval_status
FROM public.learning_sessions
WHERE kind = 'journal'
WITH LOCAL CHECK OPTION;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_logs TO anon, authenticated, service_role;

CREATE FUNCTION public.protect_group_meeting_teacher()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.learning_sessions WHERE kind = 'group_meeting' AND teacher_id = OLD.id
    ) THEN
        RAISE EXCEPTION 'Guru ini masih memiliki pertemuan kelompok.' USING ERRCODE = '23503';
    END IF;
    RETURN OLD;
END;
$$;

CREATE TRIGGER trg_protect_group_meeting_teacher
    BEFORE DELETE ON public.teachers
    FOR EACH ROW EXECUTE FUNCTION public.protect_group_meeting_teacher();

CREATE FUNCTION public.check_group_meeting_roster_target()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.learning_sessions WHERE kind = 'group_meeting' AND id = NEW.meeting_id
    ) THEN
        RAISE EXCEPTION 'Peserta hanya dapat dihubungkan ke pertemuan kelompok.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_check_group_meeting_roster_target
    BEFORE INSERT OR UPDATE OF meeting_id ON public.group_meeting_students
    FOR EACH ROW EXECUTE FUNCTION public.check_group_meeting_roster_target();

CREATE FUNCTION public.keep_learning_session_kind()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION 'Jenis sesi yang sudah dicatat tidak dapat diubah.' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER trg_keep_learning_session_kind
    BEFORE UPDATE OF kind ON public.learning_sessions
    FOR EACH ROW WHEN (NEW.kind IS DISTINCT FROM OLD.kind)
    EXECUTE FUNCTION public.keep_learning_session_kind();

REVOKE ALL ON FUNCTION public.protect_group_meeting_teacher(), public.check_group_meeting_roster_target(),
    public.keep_learning_session_kind() FROM PUBLIC, anon, authenticated;


CREATE OR REPLACE FUNCTION public.handle_sync_attendance_to_session_log()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF pg_trigger_depth() > 1 THEN
        RETURN NEW;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
        -- Status Valid / ManualVerified -> session_logs.approval_status = 'Valid'
        IF NEW.status IN ('Valid'::public.attendance_status, 'ManualVerified'::public.attendance_status) THEN
            UPDATE public.learning_sessions
            SET approval_status = 'Valid'::public.session_log_status,
                approved_at = COALESCE(NEW.approved_at, NOW()),
                approver_id = COALESCE(NEW.approved_by, approver_id)
            WHERE kind = 'journal' AND attendance_id = NEW.id;

        -- Status NeedRevision -> session_logs.approval_status = 'NeedRevision'
        ELSIF NEW.status = 'NeedRevision'::public.attendance_status THEN
            UPDATE public.learning_sessions
            SET approval_status = 'NeedRevision'::public.session_log_status,
                rejection_reason = COALESCE(NEW.approval_notes, rejection_reason)
            WHERE kind = 'journal' AND attendance_id = NEW.id;

        -- Status Invalid -> session_logs.approval_status = 'Invalid'
        ELSIF NEW.status = 'Invalid'::public.attendance_status THEN
            UPDATE public.learning_sessions
            SET approval_status = 'Invalid'::public.session_log_status,
                rejection_reason = COALESCE(NEW.approval_notes, rejection_reason)
            WHERE kind = 'journal' AND attendance_id = NEW.id;

        -- Status PendingApproval -> session_logs.approval_status = 'PendingApproval'
        ELSIF NEW.status = 'PendingApproval'::public.attendance_status THEN
            UPDATE public.learning_sessions
            SET approval_status = 'PendingApproval'::public.session_log_status
            WHERE kind = 'journal' AND attendance_id = NEW.id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_group_meeting(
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

    INSERT INTO public.learning_sessions (
        kind, teacher_id, meeting_title, session_date, start_time, honor_amount,
        session_number, end_time, session_fee, verified
    )
    VALUES ('group_meeting', target_teacher, btrim(meeting_title), target_date, target_time, amount,
        NULL, NULL, NULL, NULL)
    RETURNING id INTO new_id;
    INSERT INTO public.group_meeting_students (meeting_id, student_id)
    SELECT new_id, unnest(roster);
    RETURN new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_group_meetings(target_month DATE, target_teacher UUID DEFAULT NULL)
RETURNS TABLE (
    id UUID, teacher_id UUID, teacher_name VARCHAR, title TEXT, meeting_date DATE,
    start_time TIME, honor_amount NUMERIC, approved_at TIMESTAMPTZ, paid BOOLEAN,
    can_record BOOLEAN, can_approve BOOLEAN, students JSONB
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT m.id, m.teacher_id, t.name, m.meeting_title, m.session_date,
        m.start_time,
        CASE WHEN perms.can_record OR perms.can_approve THEN m.honor_amount END,
        CASE WHEN perms.can_record OR perms.can_approve THEN m.approved_at END,
        (perms.can_record OR perms.can_approve) AND coalesce(p.status = 'Lunas', false),
        perms.can_record, perms.can_approve, roster.students
    FROM public.learning_sessions m
    JOIN public.teachers t ON t.id = m.teacher_id
    CROSS JOIN LATERAL public.group_meeting_permissions(m.teacher_id) perms
    LEFT JOIN public.payrolls p ON p.teacher_id = m.teacher_id AND p.period_month = to_char(m.session_date, 'YYYY-MM')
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
    WHERE m.kind = 'group_meeting' AND roster.students IS NOT NULL
      AND (target_month IS NULL OR
           (m.session_date >= target_month AND m.session_date < target_month + interval '1 month'))
      AND (target_teacher IS NULL OR m.teacher_id = target_teacher)
    ORDER BY m.session_date DESC, m.start_time DESC, m.id;
$$;

CREATE OR REPLACE FUNCTION public.guard_group_attendance()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.learning_sessions;
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.group_meeting_id IS NOT NULL THEN
            SELECT * INTO STRICT meeting FROM public.learning_sessions WHERE id = OLD.group_meeting_id AND kind = 'group_meeting' FOR UPDATE;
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
        SELECT * INTO STRICT meeting FROM public.learning_sessions WHERE id = NEW.group_meeting_id AND kind = 'group_meeting' FOR UPDATE;
        IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_record) THEN
            RAISE EXCEPTION 'Anda tidak memiliki izin untuk mencatat presensi kelompok.' USING ERRCODE = '42501';
        END IF;
        IF meeting.approved_at IS NOT NULL OR
           (meeting.session_date + meeting.start_time) > (now() AT TIME ZONE 'Asia/Jakarta') OR
           (NEW.teacher_id, NEW.date) IS DISTINCT FROM (meeting.teacher_id, meeting.session_date) OR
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

CREATE OR REPLACE FUNCTION public.record_group_attendance(target_meeting UUID, present_students UUID[])
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.learning_sessions;
    inserted INTEGER;
BEGIN
    SELECT * INTO STRICT meeting FROM public.learning_sessions WHERE id = target_meeting AND kind = 'group_meeting' FOR UPDATE;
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
    SELECT meeting.id, meeting.teacher_id, id, meeting.session_date,
        CASE WHEN meeting.session_date = (now() AT TIME ZONE 'Asia/Jakarta')::date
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
        SELECT honor_amount FROM public.learning_sessions
        WHERE kind = 'group_meeting' AND teacher_id = target_teacher
          AND session_date >= target_month AND session_date < target_month + interval '1 month'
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

CREATE OR REPLACE FUNCTION public.set_group_meeting_approval(target_meeting UUID, approve BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.learning_sessions;
    target_month DATE;
BEGIN
    SELECT * INTO STRICT meeting FROM public.learning_sessions WHERE id = target_meeting AND kind = 'group_meeting' FOR UPDATE;
    IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_approve) THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk menyetujui honor pertemuan ini.' USING ERRCODE = '42501';
    END IF;
    IF approve IS NULL THEN
        RAISE EXCEPTION 'Pilih tindakan persetujuan yang valid.' USING ERRCODE = '22023';
    END IF;
    IF (meeting.approved_at IS NOT NULL) = approve THEN
        RETURN;
    END IF;

    target_month := date_trunc('month', meeting.session_date::timestamp)::date;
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

    UPDATE public.learning_sessions
    SET approved_at = CASE WHEN approve THEN now() END,
        approval_status = CASE WHEN approve THEN 'Valid'::public.session_log_status ELSE 'PendingApproval'::public.session_log_status END
    WHERE id = target_meeting AND kind = 'group_meeting';
    PERFORM public.recalculate_session_honor(meeting.teacher_id, target_month);
END;
$$;

DROP TABLE public.group_meetings;

NOTIFY pgrst, 'reload schema';

COMMIT;
