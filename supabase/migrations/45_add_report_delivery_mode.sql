BEGIN;

INSERT INTO public.app_settings (key, value)
VALUES ('reports.delivery', '{"mode":"manual"}'::jsonb)
ON CONFLICT (key) DO NOTHING;

COMMIT;
