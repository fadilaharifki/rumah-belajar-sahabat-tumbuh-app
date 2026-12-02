BEGIN;

-- Register scoped permissions before the module APIs start enforcing them.
-- Existing role assignments stay in place until each module switches its read scope.
INSERT INTO public.permissions (key, label, group_name)
VALUES
    ('parents:read_own', 'Melihat profil wali sendiri', 'Data Wali Siswa'),
    ('students:read_own', 'Melihat siswa yang terkait', 'Data Siswa'),
    ('staff:read_own', 'Melihat profil staf sendiri', 'Data Staff Management'),
    ('schedules:read_own', 'Melihat jadwal yang terkait', 'Jadwal Ngajar & Sesi'),
    ('payroll:read_own', 'Melihat rekap honor sendiri', 'Penggajian & Keuangan'),
    ('attendance:read_own', 'Melihat presensi yang terkait', 'Presensi & Check-In AI')
ON CONFLICT (key) DO NOTHING;

COMMIT;
