BEGIN;

CREATE FUNCTION public.group_attendance_has_evaluation(attendance public.attendance_records)
RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.learning_sessions journal
        WHERE journal.kind = 'journal' AND journal.attendance_id = attendance.id
          AND journal.student_id = attendance.student_id AND journal.teacher_id = attendance.teacher_id
          AND journal.session_date = attendance.date
          AND public.group_evaluation_has_content(journal.activities)
          AND public.group_evaluation_has_content(journal.results_recommendations)
    );
$$;

CREATE FUNCTION public.refresh_group_evaluation_honor(target_meeting UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.learning_sessions;
    period DATE;
    all_valid BOOLEAN;
BEGIN
    SELECT * INTO meeting FROM public.learning_sessions
    WHERE id = target_meeting AND kind = 'group_meeting' FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;

    period := date_trunc('month', meeting.session_date)::date;
    PERFORM pg_advisory_xact_lock(hashtextextended(meeting.teacher_id::text || ':' || to_char(period, 'YYYY-MM'), 0));
    IF EXISTS (SELECT 1 FROM public.payrolls WHERE teacher_id = meeting.teacher_id
        AND period_month = to_char(period, 'YYYY-MM') AND status = 'Lunas') THEN RETURN; END IF;

    SELECT count(*) > 0 AND coalesce(bool_and(
        attendance.status IN ('Valid', 'ManualVerified') AND public.group_attendance_has_evaluation(attendance)
    ), false) INTO all_valid
    FROM public.attendance_records attendance WHERE attendance.group_meeting_id = target_meeting;

    IF all_valid = (meeting.approved_at IS NOT NULL) THEN RETURN; END IF;
    UPDATE public.learning_sessions
    SET approved_at = CASE WHEN all_valid THEN now() END,
        approval_status = CASE WHEN all_valid THEN 'Valid'::public.session_log_status ELSE 'PendingApproval'::public.session_log_status END
    WHERE id = target_meeting;
    PERFORM public.recalculate_session_honor(meeting.teacher_id, period);
END;
$$;

CREATE FUNCTION public.sync_group_evaluation_honor()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        IF OLD.group_meeting_id IS NOT NULL THEN PERFORM public.refresh_group_evaluation_honor(OLD.group_meeting_id); END IF;
    ELSIF NEW.group_meeting_id IS NOT NULL THEN
        PERFORM public.refresh_group_evaluation_honor(NEW.group_meeting_id);
    END IF;
    RETURN NULL;
END;
$$;

CREATE TRIGGER trg_sync_group_evaluation_honor
    AFTER INSERT OR UPDATE OF status OR DELETE ON public.attendance_records
    FOR EACH ROW EXECUTE FUNCTION public.sync_group_evaluation_honor();

CREATE FUNCTION public.review_group_evaluations(
    target_meeting UUID, target_attendances UUID[], review_status public.attendance_status, review_notes TEXT DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.learning_sessions;
    reviewer UUID;
    updated INTEGER;
BEGIN
    SELECT actor.id INTO reviewer FROM public.users actor
    WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
      AND (actor.category = 'Pemilik' OR actor.role_id = '11111111-1111-1111-1111-000000000001'
          OR EXISTS (SELECT 1 FROM public.role_permissions WHERE role_id = actor.role_id AND permission_key = 'presensi:approve'));
    IF reviewer IS NULL THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin meninjau evaluasi.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO meeting FROM public.learning_sessions WHERE id = target_meeting AND kind = 'group_meeting' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Pertemuan kelompok tidak ditemukan.' USING ERRCODE = 'P0002'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_approve)
      OR EXISTS (SELECT 1 FROM public.teachers WHERE id = meeting.teacher_id AND user_id = reviewer) THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin meninjau kelas ini.' USING ERRCODE = '42501';
    END IF;
    IF review_status IS NULL OR review_status NOT IN ('Valid', 'NeedRevision', 'Invalid')
      OR (review_status = 'NeedRevision' AND nullif(btrim(review_notes), '') IS NULL) THEN
        RAISE EXCEPTION 'Pilih tindakan yang valid dan isi catatan untuk revisi.' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(meeting.teacher_id::text || ':' || to_char(meeting.session_date, 'YYYY-MM'), 0));
    IF EXISTS (SELECT 1 FROM public.payrolls WHERE teacher_id = meeting.teacher_id
        AND period_month = to_char(meeting.session_date, 'YYYY-MM') AND status = 'Lunas') THEN
        RAISE EXCEPTION 'Rekap honor periode ini sudah lunas.' USING ERRCODE = '22023';
    END IF;

    PERFORM 1 FROM public.attendance_records WHERE group_meeting_id = target_meeting ORDER BY id FOR UPDATE;
    IF coalesce(cardinality(target_attendances), 0) = 0 OR cardinality(target_attendances) <> (
        SELECT count(*) FROM public.attendance_records WHERE group_meeting_id = target_meeting AND id = ANY(target_attendances)
    ) THEN RAISE EXCEPTION 'Pilih presensi peserta dari kelas ini.' USING ERRCODE = '22023'; END IF;
    IF EXISTS (SELECT 1 FROM public.attendance_records attendance WHERE group_meeting_id = target_meeting
        AND NOT public.group_attendance_has_evaluation(attendance)) THEN
        RAISE EXCEPTION 'Lengkapi evaluasi semua peserta yang hadir terlebih dahulu.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.attendance_records
    SET status = review_status, approved_by = reviewer, approved_at = now(),
        approval_notes = CASE WHEN review_status <> 'Valid' THEN nullif(btrim(review_notes), '') END
    WHERE group_meeting_id = target_meeting AND id = ANY(target_attendances) AND status IS DISTINCT FROM review_status;
    GET DIAGNOSTICS updated = ROW_COUNT;

    UPDATE public.learning_sessions journal
    SET verified = (review_status = 'Valid'), approver_id = reviewer, approved_at = now(),
        rejection_reason = CASE WHEN review_status <> 'Valid' THEN nullif(btrim(review_notes), '') END
    WHERE journal.kind = 'journal' AND journal.attendance_id = ANY(target_attendances);
    PERFORM public.refresh_group_evaluation_honor(target_meeting);
    RETURN updated;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_group_attendance(target_meeting UUID, target_attendance UUID)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
    meeting public.learning_sessions;
    target_period TEXT;
    removed INTEGER;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.users actor
        WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
          AND (actor.category = 'Pemilik' OR actor.role_id = '11111111-1111-1111-1111-000000000001'
              OR EXISTS (
                  SELECT 1 FROM public.role_permissions permission
                  WHERE permission.role_id = actor.role_id AND permission.permission_key = 'presensi:delete'
              ))
    ) THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin menghapus presensi.' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO meeting FROM public.learning_sessions
    WHERE id = target_meeting AND kind = 'group_meeting' FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pertemuan kelompok tidak ditemukan.' USING ERRCODE = 'P0002';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_record) THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin menghapus presensi pertemuan ini.' USING ERRCODE = '42501';
    END IF;

    target_period := to_char(meeting.session_date, 'YYYY-MM');
    PERFORM pg_advisory_xact_lock(hashtextextended(meeting.teacher_id::text || ':' || target_period, 0));
    IF EXISTS (
        SELECT 1 FROM public.payrolls
        WHERE teacher_id = meeting.teacher_id AND period_month = target_period AND status = 'Lunas'
    ) THEN
        RAISE EXCEPTION 'Presensi tidak bisa dihapus karena rekap honor periode ini sudah lunas.' USING ERRCODE = '22023';
    END IF;

    PERFORM 1 FROM public.attendance_records WHERE group_meeting_id = meeting.id AND (target_attendance IS NULL OR id = target_attendance) ORDER BY id FOR UPDATE;
    DELETE FROM public.learning_sessions journal
    USING public.attendance_records attendance
    WHERE journal.kind = 'journal' AND journal.attendance_id = attendance.id
      AND attendance.group_meeting_id = meeting.id
      AND (target_attendance IS NULL OR attendance.id = target_attendance);

    DELETE FROM public.attendance_records WHERE group_meeting_id = meeting.id
      AND (target_attendance IS NULL OR id = target_attendance);
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed;
END;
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
            PERFORM pg_advisory_xact_lock(hashtextextended(meeting.teacher_id::text || ':' || to_char(meeting.session_date, 'YYYY-MM'), 0));
            IF EXISTS (SELECT 1 FROM public.payrolls WHERE teacher_id = meeting.teacher_id
                AND period_month = to_char(meeting.session_date, 'YYYY-MM') AND status = 'Lunas') THEN
                RAISE EXCEPTION 'Presensi tidak bisa dihapus karena rekap honor periode ini sudah lunas.' USING ERRCODE = '22023';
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
        IF OLD.group_meeting_id IS NOT NULL AND NEW.status IS DISTINCT FROM OLD.status
          AND NEW.status IN ('Valid', 'ManualVerified', 'NeedRevision', 'Invalid') THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.users actor
                JOIN public.teachers teacher ON teacher.id = NEW.teacher_id
                WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
                  AND teacher.user_id IS DISTINCT FROM actor.id
                  AND (actor.category = 'Pemilik' OR actor.role_id = '11111111-1111-1111-1111-000000000001'
                      OR EXISTS (SELECT 1 FROM public.role_permissions WHERE role_id = actor.role_id AND permission_key = 'presensi:approve'))
            ) OR NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(NEW.teacher_id) WHERE can_approve) THEN
                RAISE EXCEPTION 'Anda tidak memiliki izin meninjau evaluasi kelompok ini.' USING ERRCODE = '42501';
            END IF;
        END IF;
    ELSIF NEW.group_meeting_id IS NOT NULL THEN
        SELECT * INTO STRICT meeting FROM public.learning_sessions WHERE id = NEW.group_meeting_id AND kind = 'group_meeting' FOR UPDATE;
        IF NOT EXISTS (SELECT 1 FROM public.group_meeting_permissions(meeting.teacher_id) WHERE can_record) THEN
            RAISE EXCEPTION 'Anda tidak memiliki izin untuk mencatat presensi kelompok.' USING ERRCODE = '42501';
        END IF;
        IF NEW.status IS DISTINCT FROM 'CheckIn'::public.attendance_status OR
           meeting.approved_at IS NOT NULL OR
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

-- Existing clients get a clear error instead of modifying honor separately.
CREATE OR REPLACE FUNCTION public.set_group_meeting_approval(target_meeting UUID, approve BOOLEAN)
RETURNS VOID LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
    RAISE EXCEPTION 'Honor kelompok mengikuti status evaluasi peserta.' USING ERRCODE = '22023';
END;
$$;

REVOKE ALL ON FUNCTION public.group_attendance_has_evaluation(public.attendance_records),
    public.refresh_group_evaluation_honor(UUID), public.sync_group_evaluation_honor(),
    public.review_group_evaluations(UUID, UUID[], public.attendance_status, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_group_evaluations(UUID, UUID[], public.attendance_status, TEXT) TO authenticated;

DO $$
DECLARE meeting_id UUID;
BEGIN
    FOR meeting_id IN SELECT id FROM public.learning_sessions WHERE kind = 'group_meeting' ORDER BY teacher_id, session_date, id
    LOOP
        PERFORM public.refresh_group_evaluation_honor(meeting_id);
    END LOOP;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
