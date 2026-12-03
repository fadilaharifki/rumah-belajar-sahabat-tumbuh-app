BEGIN;

ALTER TABLE public.learning_reports
    ADD COLUMN source_fingerprint text,
    ADD COLUMN delivery_mode text NOT NULL DEFAULT 'manual' CHECK (delivery_mode IN ('manual', 'automatic')),
    ADD COLUMN draft_state text NOT NULL DEFAULT 'manual'
        CHECK (draft_state IN ('manual', 'queued', 'running', 'ready', 'failed', 'stale')),
    ADD COLUMN draft_lease_until timestamptz,
    ADD COLUMN draft_attempt_id uuid,
    ADD COLUMN draft_error text;

CREATE INDEX learning_reports_draft_jobs_idx
    ON public.learning_reports (created_at) WHERE draft_state IN ('queued', 'running');

CREATE FUNCTION public.learning_report_source(journal public.learning_sessions)
RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT md5(jsonb_build_array(journal.student_id, journal.session_date, journal.activities,
        journal.results_recommendations)::text);
$$;

CREATE FUNCTION public.queue_learning_report_draft()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
    fingerprint text;
    latest public.learning_reports%ROWTYPE;
    mode text;
    ai_enabled boolean;
BEGIN
    IF NEW.kind <> 'journal' THEN RETURN NEW; END IF;

    IF NEW.approval_status IS DISTINCT FROM 'Valid' THEN
        IF OLD.approval_status = 'Valid' THEN
            UPDATE public.learning_reports SET draft_state = 'stale', draft_attempt_id = NULL, draft_lease_until = NULL
            WHERE session_log_id = NEW.id AND status = 'draft' AND draft_state <> 'stale';
        END IF;
        RETURN NEW;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.users u JOIN public.teachers t ON t.id = NEW.teacher_id
        WHERE u.id = NEW.approver_id AND u.auth_user_id = auth.uid() AND u.status = 'Aktif'
          AND (t.user_id IS NULL OR t.user_id NOT IN (u.id, u.auth_user_id))
          AND (
            u.category = 'Pemilik' OR u.role_id = '11111111-1111-1111-1111-000000000001'
            OR (t.supervisor_id IN (u.id, u.auth_user_id) AND EXISTS (
                SELECT 1 FROM public.role_permissions p WHERE p.role_id = u.role_id AND p.permission_key = 'attendance:approve'
            ))
            OR (u.category = 'Staff' AND EXISTS (
                SELECT 1 FROM public.role_permissions p WHERE p.role_id = u.role_id AND p.permission_key = 'attendance:update'
            ) AND EXISTS (
                SELECT 1 FROM public.attendance_records a WHERE a.id = NEW.attendance_id AND a.status = 'ManualVerified'
            ))
          )
    ) THEN RETURN NEW; END IF;

    fingerprint := public.learning_report_source(NEW);
    SELECT * INTO latest FROM public.learning_reports
    WHERE session_log_id = NEW.id ORDER BY version DESC LIMIT 1;

    IF latest.source_fingerprint = fingerprint AND latest.draft_state <> 'stale' THEN RETURN NEW; END IF;

    SELECT value ->> 'mode' INTO mode FROM public.app_settings WHERE key = 'reports.delivery';
    SELECT value -> 'enabled' = 'true'::jsonb INTO ai_enabled
    FROM public.app_settings WHERE key = 'ai.report_generation';

    UPDATE public.learning_reports SET draft_state = 'stale', draft_attempt_id = NULL, draft_lease_until = NULL
    WHERE session_log_id = NEW.id AND status = 'draft' AND draft_state <> 'stale';

    INSERT INTO public.learning_reports (student_id, report_type, session_log_id, version,
        created_by, source_fingerprint, delivery_mode, draft_state)
    VALUES (NEW.student_id, 'session', NEW.id, coalesce(latest.version, 0) + 1,
        NEW.approver_id, fingerprint, CASE WHEN mode = 'automatic' THEN 'automatic' ELSE 'manual' END,
        CASE WHEN ai_enabled THEN 'queued' ELSE 'manual' END);
    RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.queue_learning_report_draft() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_queue_learning_report_draft
AFTER UPDATE OF approval_status, approver_id, activities, results_recommendations, session_date, student_id
ON public.learning_sessions
FOR EACH ROW WHEN (NEW.kind = 'journal')
EXECUTE FUNCTION public.queue_learning_report_draft();

COMMIT;
