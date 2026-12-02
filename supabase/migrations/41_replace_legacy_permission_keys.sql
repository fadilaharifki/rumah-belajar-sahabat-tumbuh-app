BEGIN;

-- Freeze role edits while rebuilding the English grants from the legacy source.
LOCK TABLE public.permissions, public.role_permissions IN SHARE ROW EXCLUSIVE MODE;

CREATE TEMP TABLE permission_prefix_mapping (old_prefix text, new_prefix text) ON COMMIT DROP;
INSERT INTO permission_prefix_mapping VALUES
    ('guru', 'teachers'),
    ('wali', 'parents'),
    ('siswa', 'students'),
    ('jadwal', 'schedules'),
    ('kelompok', 'groups'),
    ('presensi', 'attendance'),
    ('penggajian', 'payroll');

CREATE TEMP TABLE permission_cutover_mapping ON COMMIT DROP AS
SELECT permission.key AS old_key,
       mapping.new_prefix || substring(permission.key FROM length(mapping.old_prefix) + 1) AS new_key
FROM public.permissions AS permission
JOIN permission_prefix_mapping AS mapping ON split_part(permission.key, ':', 1) = mapping.old_prefix
WHERE strpos(permission.key, ':') > 0;

INSERT INTO public.permissions (key, label, group_name, created_at)
SELECT mapping.new_key, legacy.label, legacy.group_name, legacy.created_at
FROM permission_cutover_mapping AS mapping
JOIN public.permissions AS legacy ON legacy.key = mapping.old_key
ON CONFLICT (key) DO NOTHING;

-- The pre-cutover role editor writes legacy keys. Remove stale copied grants
-- so that a permission revoked since migration 39 does not become active again.
DELETE FROM public.role_permissions AS copied
USING permission_cutover_mapping AS mapping
WHERE copied.permission_key = mapping.new_key
  AND NOT EXISTS (
      SELECT 1
      FROM public.role_permissions AS legacy
      WHERE legacy.role_id = copied.role_id AND legacy.permission_key = mapping.old_key
  );

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT legacy.role_id, mapping.new_key
FROM public.role_permissions AS legacy
JOIN permission_cutover_mapping AS mapping ON legacy.permission_key = mapping.old_key
ON CONFLICT (role_id, permission_key) DO NOTHING;

-- Keep existing policy and RPC scope arguments compatible.
CREATE OR REPLACE FUNCTION public.has_schedule_permission(access_scope TEXT, action TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    WITH scope AS (
        SELECT CASE access_scope
            WHEN 'jadwal' THEN 'schedules'
            WHEN 'kelompok' THEN 'groups'
            WHEN 'presensi' THEN 'attendance'
            ELSE access_scope
        END AS resource
    )
    SELECT EXISTS (
        SELECT 1 FROM public.users actor CROSS JOIN scope
        WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
          AND (
              (scope.resource = 'schedules' AND action IN ('read', 'create', 'update', 'delete'))
              OR (scope.resource = 'groups' AND action IN ('read', 'create', 'update', 'soft_delete'))
              OR (scope.resource = 'attendance' AND action = 'read')
          )
          AND (actor.category = 'Pemilik' OR actor.role_id = '11111111-1111-1111-1111-000000000001'
              OR EXISTS (
                  SELECT 1 FROM public.role_permissions rp
                  WHERE rp.role_id = actor.role_id AND rp.permission_key = scope.resource || ':' || action
              ))
    );
$$;

-- Update permission literals in deployed functions while preserving ownership and grants.
DO $migration$
DECLARE
    routine record;
    mapping record;
    definition text;
BEGIN
    FOR routine IN
        SELECT pg_get_functiondef(p.oid) AS source
        FROM pg_proc AS p
        JOIN pg_namespace AS n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.prokind = 'f'
          AND p.prosrc ~ $pattern$'(guru|wali|siswa|jadwal|kelompok|presensi|penggajian):[a-z_][a-z_0-9]*'$pattern$
    LOOP
        definition := routine.source;
        FOR mapping IN SELECT old_prefix, new_prefix FROM permission_prefix_mapping
        LOOP
            definition := replace(definition, chr(39) || mapping.old_prefix || ':', chr(39) || mapping.new_prefix || ':');
        END LOOP;
        IF definition <> routine.source THEN
            EXECUTE definition;
        END IF;
    END LOOP;
END;
$migration$;

-- The foreign key cascades only the legacy grants.
DELETE FROM public.permissions AS legacy
USING permission_cutover_mapping AS mapping
WHERE legacy.key = mapping.old_key;

COMMIT;
