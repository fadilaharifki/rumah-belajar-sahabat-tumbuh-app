BEGIN;

INSERT INTO public.permissions (key, label, group_name)
VALUES
    ('report_deliveries:read', 'Lihat antrean dan riwayat pengiriman', 'Pengiriman Laporan'),
    ('report_deliveries:manage', 'Kelola draf dan kirim laporan WhatsApp', 'Pengiriman Laporan')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT r.id, p.key
FROM public.roles r
CROSS JOIN public.permissions p
WHERE p.key IN ('report_deliveries:read', 'report_deliveries:manage')
  AND (r.id = '11111111-1111-1111-1111-000000000001' OR EXISTS (
    SELECT 1 FROM public.role_permissions rp
    WHERE rp.role_id = r.id AND rp.permission_key = 'attendance:approve'
  ))
ON CONFLICT (role_id, permission_key) DO NOTHING;

COMMIT;
