BEGIN;

-- A session report must refer to a journal belonging to the same student.
-- The learning_sessions kind constraint gives group meetings a NULL student_id.
ALTER TABLE public.learning_sessions
    ADD CONSTRAINT learning_sessions_id_student_key UNIQUE (id, student_id);

CREATE TABLE public.learning_reports (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id uuid NOT NULL REFERENCES public.students(id),
    report_type text NOT NULL CHECK (report_type IN ('session', 'monthly')),
    session_log_id uuid,
    period_month date,
    source_session_log_ids uuid[] NOT NULL DEFAULT '{}',
    version integer NOT NULL DEFAULT 1 CHECK (version > 0),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'revoked')),
    ai_draft_text text,
    final_text text,
    photo_paths text[] NOT NULL DEFAULT '{}',
    link_token_hash text UNIQUE CHECK (link_token_hash ~ '^[0-9a-f]{64}$'),
    link_token_ciphertext text,
    link_expires_at timestamptz,
    link_revoked_at timestamptz,
    created_by uuid NOT NULL REFERENCES public.users(id),
    published_by uuid REFERENCES public.users(id),
    published_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT learning_reports_session_student_fkey
        FOREIGN KEY (session_log_id, student_id) REFERENCES public.learning_sessions(id, student_id),
    CONSTRAINT learning_reports_source_check CHECK (
        (report_type = 'session' AND session_log_id IS NOT NULL AND period_month IS NULL
            AND cardinality(source_session_log_ids) = 0)
        OR
        (report_type = 'monthly' AND session_log_id IS NULL AND period_month IS NOT NULL
            AND isfinite(period_month) AND extract(day FROM period_month) = 1)
    ),
    CONSTRAINT learning_reports_publication_check CHECK (
        status = 'draft'
        OR (final_text IS NOT NULL AND btrim(final_text) <> ''
            AND published_by IS NOT NULL AND published_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX learning_reports_session_version_key
    ON public.learning_reports (session_log_id, version) WHERE report_type = 'session';

CREATE UNIQUE INDEX learning_reports_monthly_version_key
    ON public.learning_reports (student_id, period_month, version) WHERE report_type = 'monthly';

CREATE INDEX learning_reports_student_idx ON public.learning_reports (student_id);

CREATE TABLE public.learning_report_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id uuid NOT NULL REFERENCES public.learning_reports(id),
    parent_id uuid NOT NULL REFERENCES public.parents(id),
    recipient_phone text NOT NULL CHECK (recipient_phone ~ '^[+]?[1-9][0-9]{1,14}$'),
    message_text text NOT NULL,
    photo_path text,
    sender_session text NOT NULL CHECK (sender_session = btrim(sender_session) AND sender_session <> ''),
    provider_message_id text CHECK (provider_message_id = btrim(provider_message_id) AND provider_message_id <> ''),
    status text NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'unknown')),
    error_code text,
    error_message text,
    requested_by uuid NOT NULL REFERENCES public.users(id),
    sent_at timestamptz,
    delivered_at timestamptz,
    read_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX learning_report_deliveries_provider_message_key
    ON public.learning_report_deliveries (sender_session, provider_message_id) WHERE provider_message_id IS NOT NULL;

CREATE INDEX learning_report_deliveries_report_parent_idx
    ON public.learning_report_deliveries (report_id, parent_id);

ALTER TABLE public.learning_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_report_deliveries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.learning_reports, public.learning_report_deliveries FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_learning_reports_updated_at
    BEFORE UPDATE ON public.learning_reports
    FOR EACH ROW EXECUTE FUNCTION public.handle_set_updated_at();

CREATE TRIGGER trg_learning_report_deliveries_updated_at
    BEFORE UPDATE ON public.learning_report_deliveries
    FOR EACH ROW EXECUTE FUNCTION public.handle_set_updated_at();

COMMIT;
