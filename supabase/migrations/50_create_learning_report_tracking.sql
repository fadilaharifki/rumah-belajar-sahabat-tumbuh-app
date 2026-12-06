BEGIN;

CREATE VIEW public.learning_report_tracking WITH (security_invoker = true) AS
SELECT
    r.id AS report_id,
    r.report_type,
    r.session_log_id,
    r.period_month,
    r.version,
    r.student_id,
    s.name AS student_name,
    CASE WHEN latest.id IS NULL THEN s.parent_id ELSE latest.parent_id END AS parent_id,
    p.name AS parent_name,
    CASE WHEN latest.id IS NULL THEN p.phone ELSE latest.recipient_phone END AS recipient_phone,
    r.status AS report_status,
    r.draft_state,
    r.draft_error,
    r.delivery_mode,
    r.final_text,
    r.created_at AS report_created_at,
    r.updated_at AS report_updated_at,
    latest.id AS delivery_id,
    coalesce(latest.attempt_count, 0) AS attempt_count,
    CASE
        WHEN latest.id IS NULL THEN 'not_sent'
        WHEN latest.status = 'sending' AND latest.updated_at < now() - interval '2 minutes' THEN 'unknown'
        ELSE latest.status
    END AS delivery_status,
    CASE
        WHEN latest.status = 'sending' AND latest.updated_at < now() - interval '2 minutes' THEN 'unconfirmed'
        ELSE latest.error_code
    END AS delivery_error,
    latest.created_at AS last_attempt_at,
    latest.sent_at,
    latest.delivered_at,
    latest.read_at,
    latest.provider_message_id
FROM public.learning_reports r
JOIN public.students s ON s.id = r.student_id
LEFT JOIN LATERAL (
    SELECT d.id, d.parent_id, d.recipient_phone, d.status, d.error_code,
           d.created_at, d.updated_at, d.sent_at, d.delivered_at, d.read_at,
           d.provider_message_id, count(*) OVER () AS attempt_count
    FROM public.learning_report_deliveries d
    WHERE d.report_id = r.id
    ORDER BY d.created_at DESC, d.id DESC
    LIMIT 1
) latest ON true
LEFT JOIN public.parents p
    ON p.id = CASE WHEN latest.id IS NULL THEN s.parent_id ELSE latest.parent_id END;

REVOKE ALL ON public.learning_report_tracking FROM PUBLIC, anon, authenticated;

COMMIT;
