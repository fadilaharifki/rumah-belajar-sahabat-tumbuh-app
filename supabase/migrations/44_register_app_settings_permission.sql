BEGIN;

INSERT INTO public.permissions (key, label, group_name)
VALUES ('settings:manage', 'Kelola Pengaturan Aplikasi', 'Pengaturan Aplikasi')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT id, 'settings:manage'
FROM public.roles
WHERE id = '11111111-1111-1111-1111-000000000001'
ON CONFLICT (role_id, permission_key) DO NOTHING;

COMMIT;
