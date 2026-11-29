BEGIN;

CREATE OR REPLACE FUNCTION public.record_group_attendance(
    target_meeting UUID, present_students UUID[], check_in_time TIME
)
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
    IF check_in_time >= TIME '24:00' THEN
        RAISE EXCEPTION 'Jam check-in tidak valid.' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.attendance_records (group_meeting_id, teacher_id, student_id, date, check_in)
    SELECT meeting.id, meeting.teacher_id, id, meeting.session_date,
        coalesce(check_in_time, CASE WHEN meeting.session_date = (now() AT TIME ZONE 'Asia/Jakarta')::date
            THEN (now() AT TIME ZONE 'Asia/Jakarta')::time ELSE meeting.start_time END)
    FROM unnest(present_students) AS participants(id)
    WHERE NOT EXISTS (
        SELECT 1 FROM public.attendance_records WHERE group_meeting_id = meeting.id AND student_id = participants.id
    )
    ON CONFLICT (group_meeting_id, student_id) WHERE group_meeting_id IS NOT NULL DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    RETURN inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.record_group_attendance(UUID, UUID[], TIME) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_group_attendance(UUID, UUID[], TIME) TO authenticated;

-- Keep the original RPC available to callers that use the server-selected time.
CREATE OR REPLACE FUNCTION public.record_group_attendance(target_meeting UUID, present_students UUID[])
RETURNS INTEGER
LANGUAGE sql SECURITY DEFINER SET search_path = ''
AS $$
    SELECT public.record_group_attendance(target_meeting, present_students, NULL::time);
$$;

NOTIFY pgrst, 'reload schema';

COMMIT;
