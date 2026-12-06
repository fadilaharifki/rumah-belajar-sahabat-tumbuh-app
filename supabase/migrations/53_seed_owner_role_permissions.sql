BEGIN;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, p.key
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.id = '11111111-1111-1111-1111-000000000001'
ON CONFLICT (role_id, permission_key) DO NOTHING;

COMMIT;
