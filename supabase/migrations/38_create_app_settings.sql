BEGIN;

CREATE TABLE public.app_settings (
    key text PRIMARY KEY CHECK (key = btrim(key) AND key <> ''),
    value jsonb NOT NULL,
    updated_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_settings FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_app_settings_updated_at
    BEFORE UPDATE ON public.app_settings
    FOR EACH ROW EXECUTE FUNCTION public.handle_set_updated_at();

INSERT INTO public.app_settings (key, value)
VALUES
    ('ai.report_generation', '{"enabled": false, "provider": null, "model": null}'::jsonb),
    ('reports.parent_link', '{"expiry_days": 7}'::jsonb),
    ('auth.session_version', '"1.0.0"'::jsonb);

COMMIT;
