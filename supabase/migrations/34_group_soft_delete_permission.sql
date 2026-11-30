BEGIN;

INSERT INTO public.permissions (key, label, group_name)
VALUES ('kelompok:soft_delete', 'Arsipkan Kelompok (Soft Delete)', 'Kelompok')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT role_id, 'kelompok:soft_delete'
FROM public.role_permissions WHERE permission_key = 'kelompok:delete'
ON CONFLICT DO NOTHING;

DELETE FROM public.permissions WHERE key = 'kelompok:delete';

CREATE OR REPLACE FUNCTION public.has_schedule_permission(access_scope TEXT, action TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users actor
        WHERE actor.auth_user_id = auth.uid() AND actor.status = 'Aktif'
          AND (
              (access_scope = 'jadwal' AND action IN ('read', 'create', 'update', 'delete'))
              OR (access_scope = 'kelompok' AND action IN ('read', 'create', 'update', 'soft_delete'))
              OR (access_scope = 'presensi' AND action = 'read')
          )
          AND (actor.category = 'Pemilik' OR actor.role_id = '11111111-1111-1111-1111-000000000001'
              OR EXISTS (
                  SELECT 1 FROM public.role_permissions rp
                  WHERE rp.role_id = actor.role_id AND rp.permission_key = access_scope || ':' || action
              ))
    );
$$;

CREATE OR REPLACE FUNCTION public.archive_learning_group(target_group UUID)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
    IF NOT public.has_schedule_permission('kelompok', 'soft_delete') THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk mengarsipkan kelompok.' USING ERRCODE = '42501';
    END IF;
    UPDATE public.learning_groups SET archived_at = coalesce(archived_at, now()) WHERE id = target_group;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Kelompok tidak ditemukan.' USING ERRCODE = 'P0002';
    END IF;
    UPDATE public.schedules SET ends_on = (now() AT TIME ZONE 'Asia/Jakarta')::date, status = 'Nonaktif'
    WHERE group_id = target_group AND ends_on IS NULL;
END;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
