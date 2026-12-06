BEGIN;

ALTER TABLE public.learning_reports
    DROP CONSTRAINT learning_reports_report_type_check,
    DROP CONSTRAINT learning_reports_source_check,
    ADD CONSTRAINT learning_reports_report_type_check CHECK (report_type IN ('session', 'monthly', 'summary')),
    ADD CONSTRAINT learning_reports_source_check CHECK (
        (report_type = 'session' AND session_log_id IS NOT NULL AND period_month IS NULL
            AND cardinality(source_session_log_ids) = 0)
        OR (report_type = 'monthly' AND session_log_id IS NULL AND period_month IS NOT NULL
            AND isfinite(period_month) AND extract(day FROM period_month) = 1)
        OR (report_type = 'summary' AND session_log_id IS NULL AND period_month IS NULL
            AND cardinality(source_session_log_ids) BETWEEN 2 AND 10
            AND source_fingerprint IS NOT NULL AND delivery_mode = 'manual')
    );

CREATE UNIQUE INDEX learning_reports_summary_source_key
    ON public.learning_reports (student_id, source_session_log_ids, source_fingerprint)
    WHERE report_type = 'summary' AND status = 'draft';

CREATE INDEX learning_reports_summary_journals_idx
    ON public.learning_reports USING gin (source_session_log_ids)
    WHERE report_type = 'summary';

CREATE FUNCTION public.learning_report_summary_source(student uuid, journals uuid[])
RETURNS text LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT CASE WHEN count(*) = cardinality(journals) THEN
        md5(jsonb_agg(jsonb_build_array(j.id, j.session_number, public.learning_report_source(j)) ORDER BY j.id)::text)
    END
    FROM public.learning_sessions j
    WHERE j.id = ANY(journals) AND j.student_id = student AND j.kind = 'journal'
      AND j.approval_status = 'Valid';
$$;

CREATE FUNCTION public.learning_report_has_current_source(report public.learning_reports)
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
    SELECT CASE report.report_type
        WHEN 'summary' THEN coalesce(report.source_fingerprint =
            public.learning_report_summary_source(report.student_id, report.source_session_log_ids), false)
        WHEN 'session' THEN EXISTS (
            SELECT 1 FROM public.learning_sessions j
            WHERE j.id = report.session_log_id AND j.approval_status = 'Valid'
                AND report.source_fingerprint = public.learning_report_source(j)
        )
        ELSE false
    END;
$$;

REVOKE EXECUTE ON FUNCTION public.learning_report_summary_source(uuid, uuid[])
    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.learning_report_has_current_source(public.learning_reports)
    FROM PUBLIC, anon, authenticated;

COMMIT;
