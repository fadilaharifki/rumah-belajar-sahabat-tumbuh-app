# Panduan proyek Rumah Belajar Sahabat Tumbuh

Aplikasi ini mengelola data siswa, wali, guru, dan staf, serta jadwal belajar, presensi, evaluasi sesi, dan honor guru. Halaman dan API memakai Next.js App Router. Data aplikasi, login, dan penyimpanan foto memakai Supabase. Di sisi klien, TanStack Query menangani pengambilan data dan mutasi, sementara Zustand menyimpan state seperti pengguna dan peran aktif.

Mulai dari baris fitur yang sedang dikerjakan. Ikuti halaman dan hook ke API, lalu cek tabel, constraint, dan trigger yang terlibat. Lihat versi Next.js di [package.json](../package.json) dan ikuti petunjuk dokumentasi lokal di [AGENTS.md](../AGENTS.md) sebelum mengubah kode Next.js.

## Peta fitur

| Fitur | Halaman dan kode klien | API dan tabel |
| --- | --- | --- |
| Login dan profil | [login](../app/login/page.tsx), [useAuth](../src/hooks/useAuth.ts), [useAuthStore](../src/stores/useAuthStore.ts) | [API auth](../app/api/auth), `auth.users`, `auth.identities`, `public.users` |
| Pengguna dan peran | [data pengguna](../app/data-pengguna/page.tsx), [manajemen peran](../app/manajemen-peran/page.tsx), [useAbility](../src/hooks/useAbility.ts) | [API users](../app/api/users), [API roles](../app/api/roles), `users`, `roles`, `permissions`, `role_permissions` |
| Data siswa, wali, guru, dan staf | [siswa](../app/data-siswa/page.tsx), [wali](../app/data-wali/page.tsx), [guru](../app/data-guru/page.tsx), [staf](../app/data-staff/page.tsx) | [API siswa](../app/api/siswa), [API wali](../app/api/wali), [API guru](../app/api/guru), [API staf](../app/api/staff), `students`, `parents`, `teachers`, `staff` |
| Jadwal | [jadwal](../app/jadwal/page.tsx), [useJadwalQueries](../src/hooks/queries/useJadwalQueries.ts) | [API jadwal](../app/api/jadwal), `schedules`, `students`, `teachers` |
| Presensi dan jurnal | [presensi](../app/presensi/page.tsx), [usePresensiQueries](../src/hooks/queries/usePresensiQueries.ts) | [`/api/presensi`](../app/api/presensi/route.ts), [`/api/session-logs`](../app/api/session-logs/route.ts), `attendance_records`, `session_logs`, `schedules` |
| Persetujuan evaluasi | [approval](../app/approval/page.tsx), [useApprovalQueries](../src/hooks/queries/useApprovalQueries.ts) | [`GET /api/approval`](../app/api/approval/route.ts), [`PUT /api/presensi/[id]`](../app/api/presensi/%5Bid%5D/route.ts), `session_logs`, `attendance_records`, `teachers` |
| Honor guru | [penggajian](../app/penggajian/page.tsx), [useGuruQueries](../src/hooks/queries/useGuruQueries.ts) | [detail guru](../app/api/guru/%5Bid%5D/detail/route.ts), [`/api/payroll`](../app/api/payroll/route.ts), `payrolls`, `attendance_records`, `teachers` |

## Alur login dan hak akses

Form login mengirim email dan kata sandi ke `POST /api/auth/login`. Handler memeriksa kredensial lewat Supabase Auth, mencari profil aplikasi di `public.users`, dan menolak profil berstatus `Nonaktif`. Responsnya berisi profil yang disimpan Zustand di `localStorage`. [Handler login](../app/api/auth/login/route.ts) · [Penyimpanan profil](../src/stores/useAuthStore.ts)

`useAuth` memuat ulang profil dan izin dari `GET /api/auth/me` menggunakan email yang tersimpan. `AuthGuard` dan `useAbility` memakai state tersebut untuk mengatur akses di UI. Saat mengubah fitur yang dibatasi peran, telusuri juga bagaimana handler API mengidentifikasi pengguna dan memeriksa izin sebelum mengakses database. [Sinkronisasi profil](../src/hooks/useAuth.ts) · [API profil dan izin](../app/api/auth/me/route.ts) · [Pembatasan halaman](../src/components/organisms/AuthGuard.tsx)

## Alur presensi sampai honor

1. **Check-in.** `POST /api/presensi` menentukan tanggal dan jam dalam WIB secara default, mencari jadwal aktif siswa pada hari itu dengan guru yang dipilih, lalu mencatat presensi berstatus `CheckIn`. Presensi sesi khusus dapat tersimpan dengan `schedule_id` kosong.
2. **Isi jurnal.** `POST /api/session-logs` menyimpan atau memperbarui jurnal dan mencari presensi terkait jika `attendance_id` belum ada. Jurnal berstatus `PendingApproval`. API juga mencoba memperbarui status presensi yang terhubung. Pengiriman normal mengikuti jam mulai jadwal dan batas hari yang sama dalam WIB. Sesi revisi dan pengguna dengan izin `presensi:bypass_schedule` dapat mengisi jurnal di luar jam dan hari jadwal, termasuk untuk sesi yang lewat.
3. **Tinjau evaluasi.** `GET /api/approval` menyusun daftar berdasarkan guru yang berada di bawah supervisor, dengan cakupan seluruh guru untuk Pemilik. Aksi setujui, minta revisi, atau tolak dikirim ke `PUT /api/presensi/[id]` sebagai `Valid`, `NeedRevision`, atau `Invalid`. `ManualVerified` adalah status verifikasi manual pada presensi. API dan trigger sama-sama terlibat dalam sinkronisasi presensi dengan jurnal. [Trigger sinkronisasi status](../supabase/migrations/16_add_status_revisi_dan_perlu_revisi.sql)
4. **Hitung honor.** Pemilik atau staf menambah honor lewat tombol Tarif Privat, baik dari modal Edit di daftar siswa maupun dari Detail Siswa. Tarif khusus guru berlaku jika tersedia untuk tanggal pertemuan. Trigger mencatat nominal honor pada presensi dan menjumlahkan sesi `Valid` atau `ManualVerified` yang sudah memiliki tarif per guru dan bulan. Dashboard, Penggajian, dan Detail Guru memakai rekap `payrolls` yang sama. [Pengaturan tarif](../src/components/organisms/StudentSessionRates.tsx) · [Migrasi honor per siswa](../supabase/migrations/20_student_session_honor.sql)

### Pertemuan kelompok

1. Pemilik atau staf membuka Tambah Jadwal dan memilih kategori Kelompok. Setiap tanggal dan jam mulai punya satu catatan pertemuan, satu guru, satu nominal honor, dan daftar peserta.
2. Guru atau pengelola menandai siswa hadir di panel Pertemuan kelompok pada menu Presensi. Setiap siswa hadir memiliki presensi sendiri untuk mengisi jurnal dari baris presensi yang tepat.
3. Pemilik, staf, atau supervisor yang berwenang menyetujui honor kelompok secara terpisah dari jurnal siswa. Minimal satu siswa harus tercatat hadir. Honor privat dan honor kelompok dijumlahkan dalam rekap guru. Persetujuan kelompok menambah satu sesi honor, berapa pun jumlah siswa yang hadir. [API pertemuan kelompok](../app/api/pertemuan-kelompok/route.ts) · [Migrasi honor kelompok](../supabase/migrations/21_group_meeting_honor.sql)

ID akun Supabase Auth, `public.users.id`, dan `teachers.id` adalah ID yang berbeda. `public.users.auth_user_id` menghubungkan profil dengan akun Auth. `teachers.user_id` dan `teachers.supervisor_id` merujuk ke `public.users.id`. `session_logs.attendance_id` menghubungkan jurnal dengan presensi jika ada.

Soft delete siswa memakai `is_deleted`, `deleted_at`, dan status `Nonaktif`. Perubahan status siswa juga memicu perubahan status jadwalnya. Untuk pekerjaan yang menyentuh riwayat siswa, cek fallback hard delete pada API lama dan relasi `ON DELETE CASCADE`. [API siswa per ID](../app/api/siswa/%5Bid%5D/route.ts) · [Trigger status jadwal](../supabase/migrations/15_status_enums_and_bidirectional_sync.sql#L495)

## Migrasi Supabase

File SQL ada di [supabase/migrations](../supabase/migrations). Baca berurutan secara numerik untuk memahami bagaimana definisi tabel, fungsi, dan trigger berkembang.

| Migrasi | Perubahan utama |
| --- | --- |
| `01`–`07` | Skema awal RBAC, pengguna, wali, guru, siswa, staf, jadwal, presensi, dan jurnal sesi. Berisi `DROP TABLE ... CASCADE`. |
| `08`–`10` | Tabel dan trigger honor awal, bucket `avatars`, kebijakan RLS, serta seed peran dan izin. |
| `11`–`12` | Pembuatan dan penghapusan akun terkait data guru, wali, dan staf, serta sinkronisasi email. |
| `13` | Status siswa dan soft delete. |
| `14`–`16` | Supervisor, kolom approval dan audit, enum status, sinkronisasi dua arah presensi dan jurnal, serta alur `NeedRevision`. |
| `17` | Perbaikan kolom Auth, pengisian `auth.identities`, dan pembaruan fungsi reset password. |
| `18` | Trigger honor berdasarkan presensi yang valid dan rekonsiliasi rekap yang sudah ada. |
| `19` | Seed izin `presensi:bypass_schedule` untuk Pemilik. |
| `20` | Tarif belajar dan honor per siswa dengan tanggal berlaku, tarif khusus guru, snapshot honor pada presensi, dan rekap yang mengunci nominal saat lunas. |
| `21` | Pertemuan kelompok, daftar peserta, presensi per siswa, persetujuan honor per pertemuan, dan rekap gabungan privat serta kelompok. |
| `22` | Mengizinkan pengisian honor privat tanpa tarif belajar. |

Untuk database baru, uji urutan SQL di proyek Supabase terpisah. Untuk database yang sudah berisi data, cocokkan catatan penerapan dan skema aktual untuk menentukan migrasi terakhir, lalu tinjau hanya migrasi yang belum diterapkan. Menjalankan ulang `01`–`07` dapat menghapus tabel dan data. Jika SQL sebelumnya dijalankan manual dari SQL Editor, catatan migrasi CLI saja bisa tidak lengkap. [Panduan Supabase lama](../supabase/README_SUPABASE.md) masih memakai daftar nama file lama dan berhenti di `09`.

### Mengecek kondisi database sebelum upgrade

Pastikan proyek Supabase yang diperiksa sesuai dengan lingkungan tujuan. Bandingkan catatan penerapan dengan objek yang dibuat atau diubah oleh migrasi terkait. Contoh pemeriksaan baca-saja di SQL Editor untuk migrasi honor dan RBAC.

```sql
-- Periksa trigger rekap honor yang terpasang pada presensi
SELECT pg_get_triggerdef(oid)
FROM pg_trigger
WHERE tgrelid = to_regclass('public.attendance_records')
  AND tgname = 'trg_sync_payroll_on_attendance';

-- Periksa definisi fungsi yang dipanggil trigger
SELECT pg_get_functiondef(to_regprocedure('public.sync_payroll_on_attendance()'));

-- Periksa apakah tabel tarif migrasi 20 sudah ada
SELECT to_regclass('public.student_session_rates'), to_regclass('public.group_meetings');

-- Periksa izin yang terdaftar dan peran yang mendapatkannya
SELECT p.key, r.name AS role_name
FROM public.permissions p
LEFT JOIN public.role_permissions rp ON rp.permission_key = p.key
LEFT JOIN public.roles r ON r.id = rp.role_id
WHERE p.key = 'presensi:bypass_schedule';
```

Cocokkan hasilnya dengan definisi di repo. Untuk verifikasi data setelah migrasi `20`, bandingkan total rekap yang belum lunas dengan jumlah `honor_amount` pada presensi valid. Periksa juga `missing_rate_sessions` untuk sesi valid yang belum memiliki nominal. Rekap yang sudah `Lunas` tetap memakai nilai yang tercatat saat pembayaran. [Migrasi 19](../supabase/migrations/19_add_presensi_bypass_schedule_permission.sql) · [Migrasi 20](../supabase/migrations/20_student_session_honor.sql)

Pada saat beralih ke migrasi `20`, masukkan tarif dengan tanggal berlaku yang mencakup sesi lama yang masih perlu dibayar. Sesi valid tanpa tarif ditandai dan menghalangi pelunasan periode. Login ulang sebagai Pemilik atau staf setelah aplikasi diperbarui agar pengaturan tarif dan pelunasan memakai sesi Supabase dari cookie. Terapkan migrasi yang masih tertunda hingga `22` sebelum merilis kode terbaru.

## Temuan terbuka dari penelaahan kode

- Kebijakan RLS migrasi `10` mengizinkan akses luas pada beberapa tabel. Fungsi reset password dan sinkronisasi email berhak tinggi dan memberikan `EXECUTE` ke `anon`. Tinjau kebijakan dan izin yang efektif di lingkungan target, serta pemanggil API yang memakai klien dengan anon key. [RLS](../supabase/migrations/10_rls_policies_and_seed.sql#L27) · [Reset password](../supabase/migrations/17_fix_auth_identities_and_password_reset.sql#L207) · [Sinkronisasi email](../supabase/migrations/12_sync_user_email_function.sql#L56)
- Halaman presensi mengecek izin `presensi:bypass_schedule`, sementara handler check-in memakai flag dari request tanpa memeriksa izin tersebut di server. [Halaman presensi](../app/presensi/page.tsx#L90) · [Handler check-in](../app/api/presensi/route.ts#L149)

Versi migrasi yang aktif, izin yang efektif, dan hasil penerapan di Supabase masih perlu diverifikasi. Bagian ini merujuk pada kode yang ada di repo.

## Mulai bekerja dan serah terima

- Untuk menjalankan aplikasi, siapkan `.env.local` dengan nama variabel dari [`.env.example`](../.env.example), instal dependensi dengan `npm ci`, lalu jalankan `npm run dev`. Beberapa route punya respons mock saat URL Supabase belum dikonfigurasi. Pakai Supabase pengujian untuk memeriksa perubahan skema, trigger, dan akses.
- Jalankan `npm run lint` atau `npm run build` sesuai area yang berubah. Untuk perubahan status sesi, cek hasil pada presensi, jurnal, dan rekap honor. Jika sedang menyentuh hak akses, cek dari peran yang boleh dan yang seharusnya ditolak.
- Perbarui bagian panduan yang berubah bersama kodenya. Saat berpindah AI di tengah pekerjaan, tulis di issue atau PR apa yang sudah berubah, apa yang sudah diverifikasi, dan apa yang masih tersisa, termasuk target dan status penerapan jika ada migrasi.
