BEGIN;

INSERT INTO public.permissions (key, label, group_name)
VALUES
  ('guru:list', 'Melihat daftar guru', 'Data Guru / Pengajar'),
  ('guru:read_own', 'Melihat profil guru sendiri', 'Data Guru / Pengajar')
ON CONFLICT (key) DO UPDATE SET label = EXCLUDED.label, group_name = EXCLUDED.group_name;

UPDATE public.permissions
SET label = 'Melihat detail guru'
WHERE key = 'guru:read';

-- Existing roles with directory access keep it, except the standard teaching role.
INSERT INTO public.role_permissions (role_id, permission_key)
SELECT role_id, 'guru:list'
FROM public.role_permissions
WHERE permission_key = 'guru:read'
  AND role_id <> '22222222-2222-2222-2222-000000000002'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT id, 'guru:read_own'
FROM public.roles
WHERE id = '22222222-2222-2222-2222-000000000002'
ON CONFLICT DO NOTHING;

DELETE FROM public.role_permissions
WHERE role_id = '22222222-2222-2222-2222-000000000002'
  AND permission_key IN ('guru:read', 'guru:list');

COMMIT;
