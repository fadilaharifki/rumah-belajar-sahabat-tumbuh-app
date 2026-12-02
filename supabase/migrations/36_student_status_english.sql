BEGIN;

-- Replace only student-status predicates so teacher, account, and schedule enums retain their labels.
-- Replacing the existing definitions preserves function ownership and grants.
DO $migration$
DECLARE
    change RECORD;
    definition TEXT;
    labels TEXT[];
BEGIN
    SELECT array_agg(enumlabel::text ORDER BY enumsortorder)
    INTO labels
    FROM pg_enum
    WHERE enumtypid = 'public.student_status'::regtype;

    IF labels = ARRAY['Aktif', 'Nonaktif'] THEN
        ALTER TYPE public.student_status RENAME VALUE 'Aktif' TO 'active';
        ALTER TYPE public.student_status RENAME VALUE 'Nonaktif' TO 'inactive';
    ELSIF labels IS DISTINCT FROM ARRAY['active', 'inactive'] THEN
        RAISE EXCEPTION 'Unexpected student_status labels: %', labels;
    END IF;

    FOR change IN
        SELECT * FROM (VALUES
            ('public.handle_sync_student_status_to_schedules()', $old$'Nonaktif'::student_status$old$, $new$'inactive'::public.student_status$new$),
            ('public.add_group_meeting_guest(uuid,uuid)', $old$status = 'Aktif' AND NOT is_deleted$old$, $new$status = 'active' AND NOT is_deleted$new$),
            ('public.change_learning_group_member(uuid,uuid,text,date,uuid)', $old$status = 'Aktif' AND NOT is_deleted$old$, $new$status = 'active' AND NOT is_deleted$new$),
            ('public.create_group_meeting(uuid,text,date,time without time zone,numeric,uuid[])', $old$status = 'Aktif' AND NOT is_deleted$old$, $new$status = 'active' AND NOT is_deleted$new$),
            ('public.create_learning_group(uuid,text,numeric,uuid[])', $old$status = 'Aktif' AND NOT is_deleted$old$, $new$status = 'active' AND NOT is_deleted$new$),
            ('public.list_schedulable_learning_groups()', $old$student.status = 'Aktif'$old$, $new$student.status = 'active'$new$),
            ('public.list_weekly_group_schedules()', $old$student.status = 'Aktif'$old$, $new$student.status = 'active'$new$),
            ('public.prepare_group_meetings(date)', $old$student.status = 'Aktif'$old$, $new$student.status = 'active'$new$)
        ) AS replacements(signature, old_predicate, new_predicate)
    LOOP
        definition := pg_get_functiondef(change.signature::regprocedure);
        IF strpos(definition, change.old_predicate) > 0 THEN
            EXECUTE replace(definition, change.old_predicate, change.new_predicate);
        ELSIF strpos(definition, change.new_predicate) = 0 THEN
            RAISE EXCEPTION 'Expected student-status predicate missing in %', change.signature;
        END IF;
    END LOOP;
END;
$migration$;

COMMIT;
