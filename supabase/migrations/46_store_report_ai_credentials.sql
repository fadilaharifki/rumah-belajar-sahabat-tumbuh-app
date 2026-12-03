BEGIN;

CREATE EXTENSION IF NOT EXISTS supabase_vault;

REVOKE ALL ON TABLE vault.secrets, vault.decrypted_secrets FROM PUBLIC, anon, authenticated;

UPDATE public.app_settings
SET value = value - 'api_key'
WHERE key = 'ai.report_generation' AND value -> 'api_key' = 'null'::jsonb;

INSERT INTO public.permissions (key, label, group_name)
VALUES ('settings:manage_ai_credentials', 'Ganti API Key AI', 'Pengaturan Aplikasi')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT id, 'settings:manage_ai_credentials'
FROM public.roles
WHERE id = '11111111-1111-1111-1111-000000000001'
ON CONFLICT (role_id, permission_key) DO NOTHING;

COMMIT;
