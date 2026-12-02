BEGIN;

CREATE TEMP TABLE permission_key_mapping ON COMMIT DROP AS
SELECT
    permission.key AS old_key,
    resource.new_prefix || substring(permission.key FROM length(resource.old_prefix) + 1) AS new_key
FROM public.permissions AS permission
JOIN (VALUES
    ('guru', 'teachers'),
    ('wali', 'parents'),
    ('siswa', 'students'),
    ('jadwal', 'schedules'),
    ('kelompok', 'groups'),
    ('presensi', 'attendance'),
    ('penggajian', 'payroll')
) AS resource(old_prefix, new_prefix)
    ON split_part(permission.key, ':', 1) = resource.old_prefix
WHERE strpos(permission.key, ':') > 0;

INSERT INTO public.permissions (key, label, group_name)
SELECT mapping.new_key, permission.label, permission.group_name
FROM permission_key_mapping AS mapping
JOIN public.permissions AS permission ON permission.key = mapping.old_key
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT grant_row.role_id, mapping.new_key
FROM public.role_permissions AS grant_row
JOIN permission_key_mapping AS mapping ON mapping.old_key = grant_row.permission_key
ON CONFLICT (role_id, permission_key) DO NOTHING;

COMMIT;
