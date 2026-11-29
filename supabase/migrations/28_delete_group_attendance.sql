BEGIN;

CREATE OR REPLACE FUNCTION public.delete_group_attendance(target_meeting UUID)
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

    PERFORM 1 FROM public.attendance_records WHERE group_meeting_id = meeting.id ORDER BY id FOR UPDATE;
    DELETE FROM public.learning_sessions journal
    USING public.attendance_records attendance
    WHERE journal.kind = 'journal' AND journal.attendance_id = attendance.id
      AND attendance.group_meeting_id = meeting.id;

    DELETE FROM public.attendance_records WHERE group_meeting_id = meeting.id;
    GET DIAGNOSTICS removed = ROW_COUNT;
    RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_group_attendance(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_group_attendance(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;
