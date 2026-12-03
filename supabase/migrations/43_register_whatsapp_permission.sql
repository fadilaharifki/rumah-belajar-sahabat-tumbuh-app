BEGIN;

INSERT INTO public.permissions (key, label, group_name)
VALUES ('whatsapp:manage', 'Kelola WhatsApp', 'WhatsApp')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT id, 'whatsapp:manage'
FROM public.roles
WHERE id = '11111111-1111-1111-1111-000000000001'
ON CONFLICT (role_id, permission_key) DO NOTHING;

COMMIT;
