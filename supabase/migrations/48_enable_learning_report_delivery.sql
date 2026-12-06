BEGIN;

CREATE TABLE public.learning_report_whatsapp_consents (
    parent_id uuid PRIMARY KEY REFERENCES public.parents(id) ON DELETE CASCADE,
    phone text NOT NULL CHECK (phone ~ '^[1-9][0-9]{7,14}$'),
    confirmed_at timestamptz NOT NULL DEFAULT now(),
    confirmed_by uuid REFERENCES public.users(id) ON DELETE SET NULL
);

-- Keep consent behind the server API, independently of grants on the parents table.
ALTER TABLE public.learning_report_whatsapp_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_report_whatsapp_consents FROM PUBLIC, anon, authenticated;

ALTER TABLE public.learning_reports
    ADD COLUMN delivery_mode_revision timestamptz,
    ADD COLUMN auto_parent_id uuid REFERENCES public.parents(id) ON DELETE SET NULL,
    ADD COLUMN auto_parent_phone text,
    ADD COLUMN auto_eligible boolean NOT NULL DEFAULT false,
    ADD COLUMN auto_review_only boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.snapshot_report_delivery()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
    IF NEW.delivery_mode = 'automatic' THEN
        SELECT updated_at INTO NEW.delivery_mode_revision FROM public.app_settings
        WHERE key = 'reports.delivery' AND value ->> 'mode' = 'automatic';
        SELECT p.id, p.phone INTO NEW.auto_parent_id, NEW.auto_parent_phone
        FROM public.students s JOIN public.parents p ON p.id = s.parent_id WHERE s.id = NEW.student_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_snapshot_report_delivery BEFORE INSERT ON public.learning_reports
FOR EACH ROW EXECUTE FUNCTION public.snapshot_report_delivery();

CREATE FUNCTION public.reset_report_whatsapp_consent()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
    DELETE FROM public.learning_report_whatsapp_consents WHERE parent_id = NEW.id;
    RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reset_report_whatsapp_consent() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_reset_report_whatsapp_consent AFTER UPDATE OF phone ON public.parents
FOR EACH ROW WHEN (OLD.phone IS DISTINCT FROM NEW.phone)
EXECUTE FUNCTION public.reset_report_whatsapp_consent();

CREATE UNIQUE INDEX learning_report_deliveries_one_active_idx
    ON public.learning_report_deliveries (report_id) WHERE status <> 'failed';

CREATE TABLE public.learning_report_message_acks (
    sender_session text NOT NULL,
    provider_message_id text NOT NULL,
    ack integer NOT NULL CHECK (ack BETWEEN -1 AND 4),
    received_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (sender_session, provider_message_id)
);
ALTER TABLE public.learning_report_message_acks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_report_message_acks FROM PUBLIC, anon, authenticated;

COMMIT;
