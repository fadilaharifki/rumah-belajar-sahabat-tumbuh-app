BEGIN;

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
    IF meeting.approved_at IS NOT NULL THEN
        RAISE EXCEPTION 'Batalkan persetujuan honor pertemuan sebelum menghapus presensi kelompok.' USING ERRCODE = '22023';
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

CREATE OR REPLACE FUNCTION public.delete_group_attendance(target_meeting UUID)
RETURNS INTEGER
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
    SELECT public.delete_group_attendance(target_meeting, NULL::uuid);
$$;

CREATE FUNCTION public.group_evaluation_has_content(value TEXT)
RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE SET search_path = ''
AS $$
    SELECT regexp_replace(
        regexp_replace(coalesce(value, ''), '<[^>]*>', '', 'g'),
        '([[:space:]]|&nbsp;|&#160;|&#xA0;|' || chr(160) || ')+', '', 'gi'
    ) <> '';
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

    IF approve AND EXISTS (
        SELECT 1 FROM public.attendance_records attendance
        WHERE attendance.group_meeting_id = target_meeting AND NOT EXISTS (
            SELECT 1 FROM public.learning_sessions journal
            WHERE journal.kind = 'journal' AND journal.attendance_id = attendance.id
              AND journal.student_id = attendance.student_id AND journal.teacher_id = attendance.teacher_id
              AND journal.session_date = attendance.date
              AND public.group_evaluation_has_content(journal.activities)
              AND public.group_evaluation_has_content(journal.results_recommendations)
        )
    ) THEN
        RAISE EXCEPTION 'Lengkapi evaluasi untuk semua peserta yang hadir sebelum menyetujui pertemuan.' USING ERRCODE = '22023';
    END IF;

    UPDATE public.learning_sessions
    SET approved_at = CASE WHEN approve THEN now() END,
        approval_status = CASE WHEN approve THEN 'Valid'::public.session_log_status ELSE 'PendingApproval'::public.session_log_status END
    WHERE id = target_meeting AND kind = 'group_meeting';
    PERFORM public.recalculate_session_honor(meeting.teacher_id, target_month);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_group_attendance(UUID), public.delete_group_attendance(UUID, UUID),
    public.group_evaluation_has_content(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_group_attendance(UUID), public.delete_group_attendance(UUID, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
