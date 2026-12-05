BEGIN;

UPDATE public.permissions
SET label = 'Kelola draf laporan WhatsApp'
WHERE key = 'report_deliveries:manage';

INSERT INTO public.permissions (key, label, group_name)
VALUES ('report_deliveries:send', 'Kirim laporan ke WhatsApp', 'Pengiriman Laporan')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_key)
SELECT role_id, 'report_deliveries:send'
FROM public.role_permissions
WHERE permission_key = 'report_deliveries:manage'
ON CONFLICT (role_id, permission_key) DO NOTHING;

COMMIT;
