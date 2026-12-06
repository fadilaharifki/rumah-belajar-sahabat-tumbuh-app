# Panduan proyek Rumah Belajar Sahabat Tumbuh

Aplikasi ini mengelola data siswa, wali, guru, dan staf, serta jadwal belajar, presensi, evaluasi sesi, dan honor guru. Halaman dan API memakai Next.js App Router. Data aplikasi, login, dan penyimpanan foto memakai Supabase. Di sisi klien, TanStack Query menangani pengambilan data dan mutasi, sementara Zustand menyimpan state seperti pengguna dan peran aktif.

Mulai dari baris fitur yang sedang dikerjakan. Ikuti halaman dan hook ke API, lalu cek tabel, constraint, dan trigger yang terlibat. Lihat versi Next.js di [package.json](../package.json) dan ikuti petunjuk dokumentasi lokal di [AGENTS.md](../AGENTS.md) sebelum mengubah kode Next.js.

## Peta fitur

| Fitur | Halaman dan kode klien | API dan tabel |
| --- | --- | --- |
| Login dan profil | [login](../app/login/page.tsx), [useAuth](../src/hooks/useAuth.ts), [useAuthStore](../src/stores/useAuthStore.ts) | [API auth](../app/api/auth), `auth.users`, `auth.identities`, `public.users` |
| Pengguna dan peran | [data pengguna](../app/users/page.tsx), [manajemen peran](../app/roles/page.tsx), [useAbility](../src/hooks/useAbility.ts) | [API users](../app/api/users), [API roles](../app/api/roles), [Dropdown peran](../app/api/dropdown/roles/route.ts), `users`, `roles`, `permissions`, `role_permissions` |
| Data siswa, wali, guru, dan staf | [siswa](../app/students/page.tsx), [wali](../app/parents/page.tsx), [guru](../app/teachers/page.tsx), [staf](../app/staff/page.tsx) | [API siswa](../app/api/students), [API wali](../app/api/parents), [API guru](../app/api/teachers), [API staf](../app/api/staff), `students`, `parents`, `teachers`, `staff` |
| Jadwal | [jadwal](../app/schedules/page.tsx), [useJadwalQueries](../src/hooks/queries/useJadwalQueries.ts) | [API jadwal](../app/api/schedules), `schedules`, `learning_groups`, `learning_group_members` |
| Kelompok | [kelompok](../app/groups/page.tsx) | [API kelompok](../app/api/groups), `learning_groups`, `learning_group_members` |
| Presensi dan jurnal | [presensi](../app/attendance/page.tsx), [usePresensiQueries](../src/hooks/queries/usePresensiQueries.ts) | [`/api/attendance`](../app/api/attendance/route.ts), [`/api/session-logs`](../app/api/session-logs/route.ts), `attendance_records`, `learning_sessions`, `schedules` |
| Persetujuan evaluasi | [approval](../app/approval/page.tsx), [useApprovalQueries](../src/hooks/queries/useApprovalQueries.ts) | [`GET /api/approval`](../app/api/approval/route.ts), [`PUT /api/attendance/[id]`](../app/api/attendance/%5Bid%5D/route.ts), [`PATCH /api/attendance`](../app/api/attendance/route.ts), `learning_sessions`, `attendance_records`, `teachers` |
| Honor guru | [penggajian](../app/payroll/page.tsx), [useGuruQueries](../src/hooks/queries/useGuruQueries.ts) | [detail guru](../app/api/teachers/%5Bid%5D/detail/route.ts), [`/api/payroll`](../app/api/payroll/route.ts), `payrolls`, `attendance_records`, `teachers` |

Endpoint Approval, Guru, Dropdown, Pengguna, Staf, dan Peran memakai pesan API berbahasa Inggris. Status akun di kontrak API adalah `active` dan `inactive`. Filter kategori akun menerima `owner`, `teacher`, `staff`, dan `guardian`. Data yang tersimpan serta kunci izin RBAC tetap memakai skema saat ini.

## Autentikasi dan profil

Login, sesi dan perubahan kata sandi memakai Supabase Auth. `GET /api/auth/me` membaca profil, relasi guru atau wali, dan izin melalui Drizzle berdasarkan sesi. `PUT /api/auth/profile` mengubah profil akun aktif dari sesi dan menyinkronkan tabel terkait dalam satu transaksi. Perubahan email mengikuti konfirmasi Supabase Auth. Setelah dikonfirmasi, profil aplikasi disinkronkan pada login atau pemeriksaan sesi berikutnya.

Migrasi `37` membatasi RPC pengelolaan email dan reset kata sandi lama ke jalur server. API admin yang memakai koneksi PostgreSQL server tetap menggunakan fungsi tersebut.

Pemeriksaan sesi membaca `auth.session_version` dari `app_settings`. Di Vercel production, ID deploy ikut dipakai ketika System Environment Variables aktif. Perubahan salah satunya meminta pengguna dengan sesi lama login ulang. Untuk menguji, login, ubah nilai setting dari JSON string `"1.0.0"` ke `"1.0.1"` di database pengembangan, lalu muat ulang halaman. Cookie ditandatangani dengan `SESSION_SIGNING_SECRET` bila disetel, atau dengan `DATABASE_URL`.


## Pengaturan aplikasi

[Migrasi `38`](../supabase/migrations/38_create_app_settings.sql) menyiapkan tabel `app_settings` dengan satu baris per key. Backend memakai [`getAppSetting`](../src/lib/app-settings.ts) untuk membaca dan memvalidasi nilai JSON lewat koneksi Drizzle. Nilai bawaan mematikan pembuatan draf AI dan menetapkan masa berlaku tautan laporan baru selama tujuh hari, dan menyimpan `auth.session_version` dengan nilai awal `"1.0.0"`. Terapkan migrasi ini sebelum menjalankan versi aplikasi yang membaca setting sesi. Kredensial tetap di environment server.

Menu **Setting → Pengaturan Aplikasi** memerlukan izin `settings:manage` dari migrasi `44`. API membaca pengaturan lewat `GET /api/settings/app` dan menyimpan satu nilai tervalidasi lewat `PATCH /api/settings/app/[key]`. Setiap perubahan mencatat profil pengubah. Versi sesi hanya dapat dinaikkan dengan konfirmasi. Provider dan model AI diisi sebagai teks. Pengaktifan memerlukan provider yang dikonfigurasi. API key provider aktif disimpan terenkripsi di `app_settings.value.api_key` untuk `ai.report_generation`. Set `AI_SETTINGS_ENCRYPTION_KEY` di environment server dan pertahankan nilainya ketika memindahkan database. Izin `settings:manage_ai_credentials` berasal dari migrasi `46`. Key lama di Vault masih bisa dipakai hingga diganti melalui panel. `OPENAI_API_KEY` di env tetap menjadi alternatif untuk provider OpenAI. Panel hanya membaca status konfigurasi. Migrasi `45` menambahkan `reports.delivery` dengan nilai awal `{"mode":"manual"}`. Panel menyimpan pilihan Manual atau Otomatis. Pembuatan draf dan pengiriman laporan dikerjakan pada task berikutnya.

[Migrasi `49`](../supabase/migrations/49_use_registered_phone_for_whatsapp_reports.sql) menghapus penyimpanan konfirmasi WhatsApp. Pengiriman manual dan otomatis memakai nomor wali di `parents.phone`. Pendaftaran wali dianggap sudah mencakup persetujuan untuk menerima laporan lewat WhatsApp. Pengiriman otomatis tetap mencocokkan wali dan nomor yang tercatat saat laporan dibuat. Terapkan migrasi bersama rilis API pengiriman. Jika draf migrasi 49 sebelumnya sudah diterapkan, jalankan SQL migrasi 49 terbaru secara manual.

[Migrasi `50`](../supabase/migrations/50_create_learning_report_tracking.sql) menyediakan view `public.learning_report_tracking` untuk Table Editor Supabase. Setiap baris mewakili satu versi laporan dan memuat siswa, wali, nomor tujuan, status kirim terakhir, jumlah percobaan, dan waktu kirim, sampai, atau dibaca. Setelah ada percobaan kirim, nomor yang ditampilkan berasal dari percobaan terakhir. View ini mengikuti izin tabel sumber dan aksesnya dibatasi dari klien publik.

Menu **Pengiriman Laporan** menampilkan antrean WhatsApp di halaman tersendiri. Tab **Belum Dikirim** memuat draf aktif dan status kesiapan, tab **Perlu Dicek** memuat kiriman gagal atau belum terkonfirmasi, dan tab **Riwayat** memuat kiriman yang sedang diproses atau sudah tercatat terkirim. API `GET /api/report-deliveries` memakai Drizzle, view dari migrasi `50`, dan pagination server. Detail menampilkan teks dan percobaan kirim. Aksi edit, buat draf, dan kirim manual memakai API draf yang sama dengan cakupan semua laporan untuk Pemilik, laporan guru binaan untuk supervisor, dan laporan sesi yang diajar sendiri untuk guru. [Migrasi `51`](../supabase/migrations/51_register_report_delivery_permissions.sql) menambahkan izin `report_deliveries:read` untuk membuka menu dan detail serta `report_deliveries:manage` untuk mengubah draf dan membuat ulang dengan AI. [Migrasi `52`](../supabase/migrations/52_register_report_delivery_send_permission.sql) memisahkan aksi kirim manual ke izin `report_deliveries:send` dan memberikannya ke role yang sebelumnya bisa kelola. Kelola dan Kirim memerlukan izin Lihat. Migrasi memberikan kedua izin kepada Pemilik dan role yang sudah memiliki `attendance:approve`. Pengiriman otomatis tetap berjalan melalui proses persetujuan jurnal.

[Migrasi `54`](../supabase/migrations/54_enable_multi_session_reports.sql) menambah rangkuman dari 2–10 jurnal Valid milik siswa yang sama. Buka **Pengiriman Laporan → Buat Rangkuman**, atau gunakan pintasan dari Detail Siswa. Pilih siswa dan rentang tanggal pertemuan sebelum memilih jurnal. Petugas dengan izin Lihat dan Kelola hanya dapat memilih jurnal di cakupannya. Tanda **Sudah dilaporkan** mencakup pengiriman per sesi dan rangkuman. Sistem membuat draf AI dan mencantumkan nomor pertemuan yang dipilih. Pengiriman rangkuman memakai aksi manual dengan izin Kirim. Jika sumber berubah atau kehilangan status Valid, pengiriman rangkuman lama diblokir. Terapkan migrasi sebelum rilis karena worker dan API pengiriman memakai fungsi validasi sumbernya.

Data Pengguna, Manajemen Peran, dan Rekap Penggajian memakai `ListToolbar` dan `DataTable`. Pagination daftar utama tetap diproses di server. Form tambah dan edit peran berada di `app/roles/Components/RoleFormModal.tsx` dan pilihan izinnya berasal dari katalog DB.

## Daftar Data Pengguna

Halaman Data Pengguna membaca `GET /api/users/list`. Jika `DATABASE_URL` disetel, handler memeriksa sesi Supabase dan izin `roles:manage`, lalu membaca PostgreSQL lewat Drizzle. Pakai koneksi PostgreSQL server dengan hak baca untuk tabel pengguna, peran, guru, wali, dan staf. Nama dari tabel entitas dipakai untuk tampilan saat nama profil masih kosong atau generik. Jika koneksi belum dikonfigurasi, daftar memakai handler Supabase lama. Daftar Guru menyertakan nama supervisor dari relasi `teachers.supervisor_id`. Form Tambah dan Edit Guru memuat pilihan dari `GET /api/dropdown/supervisor` saat dibuka. [Handler daftar](../app/api/users/list/route.ts)

Endpoint daftar pengguna dan dropdown peran memakai format `{ success: true, data, meta? }` atau `{ success: false, error: { code, message } }`. Kode HTTP dan penanganan exception terpusat di [helper respons API](../src/lib/api-response.ts).

Daftar pengguna menerima `page` (mulai dari 1), `pageSize` (default 10, maksimal 100), dan `search` untuk nama atau email. Respons sukses memuat `meta.pagination` dengan halaman, ukuran halaman, total hasil setelah filter, jumlah halaman, serta penanda halaman berikutnya dan sebelumnya.

Perubahan peran dan status serta penghapusan profil aplikasi lewat `/api/users/[id]` memakai Drizzle dan memerlukan `DATABASE_URL` serta izin `roles:manage`. Perubahan profil terkait dan sinkronisasi email Supabase dijalankan dalam transaksi yang sama.

API Manajemen Peran memerlukan sesi aktif, izin `roles:manage`, dan `DATABASE_URL`. Daftar peran dan izin dibaca dari `roles` dan `role_permissions`. `GET /api/roles` menerima `page`, `pageSize`, `search` (nama atau deskripsi), dan pengurutan nama. Respons memuat `meta.pagination` dan `meta.permissions`. Form peran mengelompokkan katalog izin dari `permissions.group_name`. Peran bawaan disiapkan lewat migrasi SQL. [Migrasi `53`](../supabase/migrations/53_seed_owner_role_permissions.sql) memberi Pemilik Utama semua izin yang sudah terdaftar saat migrasi dijalankan. Penyimpanan peran dan izin berjalan dalam satu transaksi. [API roles](../app/api/roles)

[Migrasi `39`](../supabase/migrations/39_copy_permissions_to_english_keys.sql) menambahkan key izin berbahasa Inggris dan menyalin pemberian izin dari role yang sudah ada, termasuk role custom. Label dan grup menu tetap memakai nilai asal. Modul yang masih dalam transisi tetap memakai key lama di API, UI, dan RPC. Saat beralih ke key baru, selaraskan kembali perubahan izin yang terjadi setelah penyalinan agar pemberian dan pencabutan izin tetap akurat.

[Migrasi `40`](../supabase/migrations/40_register_own_read_permissions.sql) mendaftarkan izin baca terbatas untuk Wali, Siswa, Staf, Jadwal, Penggajian, dan Presensi. Izin `teachers:read_own` sudah berasal dari migrasi `35` dan penyalinan di migrasi `39`. Pemberian izin per role dan pembatasan baris di API/RPC diterapkan saat masing-masing modul beralih ke key baru.

[Migrasi `41`](../supabase/migrations/41_replace_legacy_permission_keys.sql) menyelesaikan penggantian key untuk Guru, Wali, Siswa, Jadwal, Kelompok, Presensi, dan Penggajian. Selama key lama masih ada, grant lama menjadi sumber penyelarasan, termasuk pencabutan izin pada role custom. Script memperbarui pemeriksaan SQL dan menghapus key lama dalam transaksi yang sama. Jika versi Guru dari migrasi `41` sudah dijalankan manual, jalankan file yang diperluas untuk menyelesaikan modul lainnya. Terapkan bersama aplikasi baru dan hentikan perubahan role selama cutover. Aplikasi lama yang memakai key lama memerlukan pemulihan grant lama untuk rollback.

Modal form Data Master berada di folder `Components` tiap fitur. Guru, Wali Siswa, dan Staf memakai React Hook Form dan Zod untuk form tambah/edit. Konfirmasi tindakan dan tampilan kredensial memakai komponen bersama.

## Data Siswa

API Siswa memakai Drizzle dan respons standar. `GET /api/students` menerima `page`, `pageSize`, `search`, dan `status` (`all`, `active`, `inactive`, atau `archived`). Respons memuat `meta.pagination` serta `meta.counts`. Detail tersedia di `/api/students/[id]/detail` dan tarif di `/api/students/[id]/rates`. Label status di UI tetap bahasa Indonesia. Migrasi `36` mengganti nilai enum PostgreSQL menjadi `active` dan `inactive`, serta memperbarui fungsi Kelompok dan sinkronisasi jadwal. Rilis perubahan backend bersama migrasi ini. Desktop memakai tabel berpaginasi dan HP memuat kartu bertahap dengan filter yang sama. Akun Wali hanya melihat siswa yang terhubung melalui `parents.user_id`. Pembuatan siswa dan wali baru berjalan dalam satu transaksi. Tarif tetap memeriksa izin lewat RPC `can_manage_session_honor` dengan sesi pengguna.

## Data Wali

`GET /api/parents` memakai Drizzle, izin `parents:read`, pagination, dan pencarian server. Form Siswa mengambil pilihan dari `GET /api/dropdown/parents`, yang mengirim ID dan nama saat form dibuka. Akun wali hanya mendapat pilihan yang terhubung ke akunnya. Penghapusan wali melepas tautan siswa melalui foreign key dan menghapus akun wali melalui trigger yang sudah ada.

## Data Staf

`GET /api/staff` memakai Drizzle dengan izin `staff:read`. Daftar Data Staf mengirim `page`, `pageSize`, dan `search`, serta memakai `meta.pagination`. Nama peran dibaca dari relasi akun. Perubahan dan reset password memakai izin `staff:create`, `staff:update`, atau `staff:delete` sesuai operasi. Pembuatan dan perubahan staf serta akun terkait memakai transaksi PostgreSQL.

## Alur login dan hak akses

Form login mengirim email dan kata sandi ke `POST /api/auth/login`. Handler memeriksa kredensial lewat Supabase Auth, mencari profil aplikasi di `public.users`, dan menolak profil berstatus `Nonaktif`. Responsnya berisi profil yang disimpan Zustand di `localStorage`. [Handler login](../app/api/auth/login/route.ts) · [Penyimpanan profil](../src/stores/useAuthStore.ts)

`AuthGuard` menjalankan `useAuth` untuk memuat ulang profil dan izin dari `GET /api/auth/me` menggunakan sesi Supabase dari cookie. `AuthGuard` dan `useAbility` memakai state tersebut untuk mengatur akses di UI. Saat mengubah fitur yang dibatasi peran, telusuri juga bagaimana handler API mengidentifikasi pengguna dan memeriksa izin sebelum mengakses database. [Sinkronisasi profil](../src/hooks/useAuth.ts) · [API profil dan izin](../app/api/auth/me/route.ts) · [Pembatasan halaman](../src/components/organisms/AuthGuard.tsx)

## Alur presensi sampai honor

1. **Check-in.** `POST /api/attendance` menentukan tanggal dan jam dalam WIB secara default, mencari jadwal aktif siswa pada hari itu dengan guru yang dipilih, lalu mencatat presensi berstatus `CheckIn`. Check-in di luar jadwal memerlukan izin server `attendance:bypass_schedule`. Presensi sesi khusus dapat tersimpan dengan `schedule_id` kosong. Form check-in dan pilihan tamu kelompok memakai `GET /api/dropdown/students`, yang mengirim ID, nama, dan jenjang siswa aktif.
2. **Isi jurnal.** `POST /api/session-logs` menyimpan atau memperbarui jurnal dan mencari presensi terkait jika `attendance_id` belum ada. Jurnal berstatus `PendingApproval`. Jurnal dan status presensi terkait diperbarui dalam satu transaksi Drizzle. Jurnal yang sudah disetujui terkunci. Daftar jurnal mendukung `page` dan `pageSize` dengan `meta.pagination`. Pengiriman normal mengikuti jam mulai jadwal dan batas hari yang sama dalam WIB. Sesi revisi dan pengguna dengan izin `attendance:bypass_schedule` dapat mengisi jurnal di luar jam dan hari jadwal, termasuk untuk sesi yang lewat.
3. **Tinjau evaluasi.** `GET /api/approval` menyusun daftar berdasarkan guru yang berada di bawah supervisor, dengan cakupan seluruh guru untuk Pemilik. Aksi setujui, minta revisi, atau tolak tersedia di menu Approval Evaluasi dan dikirim ke `PUT /api/attendance/[id]` sebagai `Valid`, `NeedRevision`, atau `Invalid`. `ManualVerified` adalah status verifikasi manual pada presensi. API dan trigger sama-sama terlibat dalam sinkronisasi presensi dengan jurnal. [Trigger sinkronisasi status](../supabase/migrations/16_add_status_revisi_dan_perlu_revisi.sql)
4. **Hitung honor.** Pemilik atau staf menambah honor lewat tombol Tarif Privat, baik dari modal Edit di daftar siswa maupun dari Detail Siswa. Tarif khusus guru berlaku jika tersedia untuk tanggal pertemuan. Trigger mencatat nominal honor pada presensi dan menjumlahkan sesi `Valid` atau `ManualVerified` yang sudah memiliki tarif per guru dan bulan. Dashboard, Penggajian, dan Detail Guru memakai rekap `payrolls` yang sama. [Pengaturan tarif](../src/components/organisms/StudentSessionRates.tsx) · [Migrasi honor per siswa](../supabase/migrations/20_student_session_honor.sql)

Daftar rekap honor memakai `GET /api/payroll` dengan izin `payroll:read` atau akun Pemilik. Parameter `month` membatasi periode. Parameter `page` dan `pageSize` mengaktifkan `meta.pagination`. API memakai status `draft`, `pending`, `calculated`, dan `paid`. Perubahan status lewat `POST /api/payroll` memakai RPC untuk memastikan tarif lengkap sebelum pelunasan dan mengunci rekap yang sudah lunas.

Daftar Approval Evaluasi memakai `DATABASE_URL` untuk membaca jurnal, presensi, serta data guru dan siswa lewat Drizzle. RPC `list_group_meetings` memakai sesi Supabase pengguna untuk menerapkan akses pertemuan kelompok. Respons daftar memuat ringkasan status di `meta.counts`.

API Guru memakai Drizzle dan format respons standar. Daftar Data Guru meminta `page` dan `pageSize` ke `GET /api/teachers` dan memakai `meta.pagination`. Pencarian nama, email, nomor HP, dan subjek diterapkan sebelum pagination. Permintaan daftar, termasuk tanpa parameter halaman, memerlukan `teachers:list`. `teachers:read` memberi akses detail guru, sedangkan `teachers:read_own` membatasi detail ke profil dengan `teachers.user_id` milik akun. Migrasi `35` menetapkan cakupan awal Guru, lalu migrasi `39` dan `41` mengalihkannya ke key Inggris. Pengajar bawaan mendapat `teachers:read_own`; peran lain yang sudah memiliki `teachers:read` mempertahankan akses daftar melalui `teachers:list`. Terapkan migrasi sebelum merilis kode ini. Halaman langsung mengarahkan pemilik izin profil sendiri ke detailnya. Form Tambah dan Edit Guru memakai modal bersama dengan React Hook Form dan validasi Zod. Dropdown Guru dan Supervisor tersedia untuk akun dengan sesi aktif. Dropdown Guru mengirim ID, nama, subjek, dan status untuk kebutuhan pilihan di formulir. Approval Evaluasi menampilkan filter guru untuk Pemilik. Perubahan guru dan akun terkait diproses dalam satu transaksi. [API Guru](../app/api/teachers) · [Dropdown Guru](../app/api/dropdown/teachers/route.ts)

### Pertemuan kelompok

Menu Data Kelompok berada di bagian Data Master. `GET /api/groups` membaca kelompok, anggota, dan jadwal aktif lewat Drizzle setelah memeriksa izin `groups:read` dengan sesi Supabase. Perubahan kelompok tetap memakai fungsi PostgreSQL yang memeriksa izin sesi. Form memilih siswa aktif lewat `GET /api/dropdown/students`.

1. Buat kelompok dari menu Kelompok dengan mengisi nama, guru, honor per pertemuan, dan daftar peserta. Di Tambah Jadwal kategori Kelompok, pilih kelompok yang sudah ada, hari mingguan, dan jam mulai. Satu kelompok dapat dipakai beberapa jadwal mingguan. Hentikan Jadwal menutup pengulangan untuk satu jadwal mulai besok dan menyimpan riwayat pertemuan.
2. Di menu Presensi, form Check-In memakai pilihan tanggal dan guru yang sama untuk Privat dan Kelompok. Untuk kelompok, pilih salah satu kelas guru pada tanggal itu, lalu centang siswa yang hadir. Server menyiapkan pertemuan mingguan saat form Check-In Kelompok digunakan untuk periode yang dipilih. Setiap jadwal menghasilkan maksimal satu pertemuan per tanggal. Pertemuan lama pada slot yang sama tetap dipakai. Di tab Semua, kelas tampil sekali setelah minimal satu peserta tercatat check-in. Presensi peserta bisa dibuka lewat Lihat peserta dan tetap tampil per siswa pada filter status jurnal. [API Presensi](../app/api/attendance/route.ts)
3. Dari Lihat peserta, buka evaluasi siswa yang sudah check-in. Setelah semua peserta yang hadir mengisi evaluasi, Approval Evaluasi menampilkan satu baris per kelas. Di Tinjau evaluasi, pilih peserta yang hadir untuk menyetujui, meminta revisi, atau menolak laporan secara bersamaan. Honor masuk sekali per kelas saat seluruh evaluasi peserta valid. Perubahan status atau koreksi kehadiran menghitung ulang honor selama periode belum lunas. [Migrasi approval kelompok](../supabase/migrations/30_batch_group_evaluation_approval.sql)

`GET /api/attendance` menampilkan presensi per siswa secara default. Menu Presensi mengirim `month`, `status`, `page`, dan `pageSize` untuk memfilter dan membagi hasil di server. Desktop memakai dropdown status dan pemilih bulan. Di HP, tombol Filter membuka bottom sheet untuk menerapkan status dan periode. Desktop memakai tombol halaman dan mobile memuat halaman berikutnya saat digulir berdasarkan `meta.pagination`. Tab Semua menggabungkan presensi per siswa dan ringkasan kelompok dalam pagination yang sama. Ringkasan kelompok ikut dikirim di `meta.groupMeetings` dalam respons daftar. Query `category=group&month=YYYY-MM` mengambil pertemuan kelompok yang sudah tersimpan. `POST /api/attendance` dengan `category: 'group'` dan `month` menyiapkan pertemuan mingguan yang sudah mencapai tanggalnya. `PATCH /api/attendance` dengan `category: 'group'` mencatat kehadiran peserta atau meninjau evaluasi kelompok dengan objek `review`. Form check-in mengirim `check_in` dalam format `HH:mm` untuk peserta yang baru dicatat. Perubahan satu baris presensi siswa memakai `/api/attendance/[id]`.

ID akun Supabase Auth, `public.users.id`, dan `teachers.id` adalah ID yang berbeda. `public.users.auth_user_id` menghubungkan profil dengan akun Auth. `teachers.user_id` dan `teachers.supervisor_id` merujuk ke `public.users.id`.

Tabel `learning_sessions` menyimpan jurnal per siswa dengan `kind = 'journal'` dan pertemuan kelas dengan `kind = 'group_meeting'`. Untuk jurnal, `learning_sessions.attendance_id` menunjuk ke presensi siswa jika tersedia. Untuk pertemuan kelompok, `attendance_records.group_meeting_id` dan `group_meeting_students.meeting_id` menunjuk ke sesi yang sama. Akses pertemuan kelompok melalui RPC yang memeriksa peran. Migrasi `23` menyisakan `public.session_logs` sebagai view kompatibilitas sementara. Migrasi `24` menghapus view itu setelah aplikasi beralih ke `learning_sessions`.

Tabel `schedules` menyimpan kedua kategori jadwal mingguan. Baris `private` menunjuk langsung ke satu siswa. Baris `group` merujuk `learning_groups` melalui `group_id` dan menyalin guru, nama kelas, serta honor saat dijadwalkan. Anggota kelompok dan tanggal berlakunya tersimpan di `learning_group_members`. Pertemuan bertanggal tetap terhubung melalui `learning_sessions.group_schedule_id` dan memakai data presensi sendiri.

`GET /api/schedules?category=group` mengambil jadwal mingguan. `GET /api/schedules?category=group&view=options` memuat pilihan singkat untuk pengguna dengan izin `schedules:create`. `POST /api/schedules` dengan `category: 'group'` menerima `groupId`, `weekday`, dan `time`. `DELETE /api/schedules/[id]?category=group` menghentikan satu jadwal. [Endpoint jadwal](../app/api/schedules/route.ts)

`GET /api/groups` dan `POST /api/groups` memakai `groups:read` dan `groups:create`. Izin `groups:update` mengatur tambah, keluarkan, dan pindahkan siswa lewat `PATCH /api/groups/[id]`, serta peserta tambahan untuk satu sesi di Presensi. Perubahan anggota berlaku pada seluruh jadwal kelompok sejak tanggal yang dipilih, termasuk pertemuan yang sudah dibuat dan belum dimulai dan kehadirannya belum dicatat. Izin `groups:soft_delete` mengarsipkan kelompok dengan mengisi `learning_groups.archived_at` lewat `DELETE /api/groups/[id]` dan menghentikan seluruh jadwal mingguannya mulai besok. [Endpoint kelompok](../app/api/groups/route.ts)

Soft delete siswa memakai `is_deleted`, `deleted_at`, dan status `inactive`. Perubahan status siswa juga memicu perubahan status jadwalnya. Endpoint Siswa mengarsipkan dan memulihkan data melalui kolom ini. [API siswa per ID](../app/api/students/%5Bid%5D/route.ts) · [Trigger status jadwal](../supabase/migrations/15_status_enums_and_bidirectional_sync.sql#L495)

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
| `23` | Menyatukan jurnal dan pertemuan kelompok dalam `learning_sessions`, mempertahankan ID lama, relasi presensi, peserta dan rekap honor. |
| `24` | Menghapus view kompatibilitas `session_logs` setelah aplikasi memakai `learning_sessions`. |
| `25` | Menyimpan jadwal kelompok mingguan terpisah dari riwayat pertemuan dan menyiapkan sesi bertanggal saat Presensi dibuka. |
| `26` | Menyatukan jadwal privat dan kelompok di `schedules`, mempertahankan ID jadwal kelompok yang sudah ada, serta menghapus tabel sementara `group_schedules`. |
| `27` | Menerima jam check-in yang dipilih untuk presensi kelompok, dengan tanda tangan RPC lama tetap tersedia. |
| `28` | Menambahkan penghapusan presensi dan jurnal satu pertemuan kelompok dengan izin `presensi:delete`. Jadwal serta daftar peserta tetap tersedia untuk check-in ulang. |
| `29` | Memungkinkan koreksi check-in per peserta dan memastikan semua peserta yang hadir sudah punya evaluasi sebelum honor kelompok disetujui. |
| `30` | Meninjau evaluasi peserta secara kolektif dan memasukkan honor kelompok saat seluruh evaluasi yang hadir valid. |
| `31` | Menambah izin kelola anggota, riwayat masa berlaku anggota, dan penambahan peserta khusus satu pertemuan. |
| `32` | Memisahkan izin Kelompok dari Jadwal Ngajar dan memeriksa izin keduanya melalui API serta RPC. |
| `33` | Membuat data kelompok yang dapat dirujuk beberapa jadwal. Setiap jadwal kelompok lama mendapatkan satu kelompok sendiri agar daftar anggota dan pertemuan tersimpan tetap sesuai. |
| `34` | Memberi Arsipkan Kelompok izin `kelompok:soft_delete` dan memindahkan pemberian izin lama ke izin tersebut. |
| `35` | Memisahkan izin daftar guru, detail, dan profil sendiri. |
| `36` | Mengganti label enum status siswa ke bahasa Inggris dan memperbarui fungsi yang menggunakan nilai lama. |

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

-- Periksa tabel tarif dan skema sesi sebelum atau setelah migrasi 23 dan 24
SELECT to_regclass('public.student_session_rates'),
       to_regclass('public.group_meetings'),
       to_regclass('public.session_logs'),
       to_regclass('public.learning_sessions');

-- Periksa izin yang terdaftar dan peran yang mendapatkannya
SELECT p.key, r.name AS role_name
FROM public.permissions p
LEFT JOIN public.role_permissions rp ON rp.permission_key = p.key
LEFT JOIN public.roles r ON r.id = rp.role_id
WHERE p.key = 'presensi:bypass_schedule';
```

Cocokkan hasilnya dengan definisi di repo. Untuk verifikasi data setelah migrasi `20`, bandingkan total rekap yang belum lunas dengan jumlah `honor_amount` pada presensi valid. Periksa juga `missing_rate_sessions` untuk sesi valid yang belum memiliki nominal. Rekap yang sudah `Lunas` tetap memakai nilai yang tercatat saat pembayaran. [Migrasi 19](../supabase/migrations/19_add_presensi_bypass_schedule_permission.sql) · [Migrasi 20](../supabase/migrations/20_student_session_honor.sql)

Pada saat beralih ke migrasi `20`, masukkan tarif dengan tanggal berlaku yang mencakup sesi lama yang masih perlu dibayar. Sesi valid tanpa tarif ditandai dan menghalangi pelunasan periode. Login ulang sebagai Pemilik atau staf setelah aplikasi diperbarui agar pengaturan tarif dan pelunasan memakai sesi Supabase dari cookie. Terapkan migrasi yang masih tertunda hingga `23` sebelum merilis kode terbaru. Sesudah migrasi `23`, bandingkan jumlah jurnal dan pertemuan berdasarkan `learning_sessions.kind` dengan jumlah sebelum migrasi, serta cocokkan nominal dan status rekap payroll.

Setelah semua instance aplikasi memakai `learning_sessions`, terapkan migrasi `24`. Pemeriksaan di atas kemudian mengembalikan `NULL` untuk `public.group_meetings` dan `public.session_logs`. Daftar peserta tetap tersimpan di `group_meeting_students`, termasuk peserta yang belum tercatat hadir.

Terapkan [migrasi `26`](../supabase/migrations/26_unify_weekly_schedules.sql) sebelum merilis kode yang memakai jadwal gabungan. Migrasi ini membutuhkan `learning_sessions` dari migrasi `23`. Pada database yang dikelola manual lewat SQL Editor, migrasi `26` bisa dijalankan langsung setelah `23` atau `24` jika `25` belum pernah diterapkan. Jika `25` sudah diterapkan, `26` memindahkan data jadwal kelompok sebelum menghapus tabel lama. Untuk alat migrasi yang mencatat versi, terapkan file yang masih tertunda secara berurutan.

Terapkan [migrasi `27`](../supabase/migrations/27_group_attendance_check_in_time.sql) sebelum merilis form waktu check-in kelompok.

Terapkan [migrasi `28`](../supabase/migrations/28_delete_group_attendance.sql) sebelum merilis aksi hapus pertemuan di halaman Presensi. Persetujuan honor harus dibatalkan terlebih dahulu. Periode lunas tetap terkunci.

Terapkan [migrasi `29`](../supabase/migrations/29_group_evaluation_readiness_and_attendance_correction.sql) untuk koreksi satu peserta. Dari Lihat peserta, pengguna dengan izin hapus dapat menghapus check-in beserta jurnal siswa tersebut. Antrean Approval menunggu materi dan hasil evaluasi dari setiap peserta yang tercatat hadir. Pertemuan yang sudah disetujui sebelumnya masih tampil agar persetujuannya bisa ditinjau atau dibatalkan.

Terapkan [migrasi `30`](../supabase/migrations/30_batch_group_evaluation_approval.sql) untuk mengganti persetujuan honor manual. Migrasi menghitung ulang status honor kelompok yang belum lunas berdasarkan evaluasi peserta. Periode lunas tetap memakai rekap yang sudah dibayar.

## Temuan terbuka dari penelaahan kode

- Kebijakan RLS migrasi `10` mengizinkan akses luas pada beberapa tabel. Fungsi reset password dan sinkronisasi email berhak tinggi dan memberikan `EXECUTE` ke `anon`. Tinjau kebijakan dan izin yang efektif di lingkungan target, serta pemanggil API yang memakai klien dengan anon key. [RLS](../supabase/migrations/10_rls_policies_and_seed.sql#L27) · [Reset password](../supabase/migrations/17_fix_auth_identities_and_password_reset.sql#L207) · [Sinkronisasi email](../supabase/migrations/12_sync_user_email_function.sql#L56)

Versi migrasi yang aktif, izin yang efektif, dan hasil penerapan di Supabase masih perlu diverifikasi. Bagian ini merujuk pada kode yang ada di repo.

## Mulai bekerja dan serah terima

- Untuk menjalankan aplikasi, siapkan `.env.local` dengan nama variabel dari [`.env.example`](../.env.example), instal dependensi dengan `npm ci`, lalu jalankan `npm run dev`. Beberapa route punya respons mock saat URL Supabase belum dikonfigurasi. Pakai Supabase pengujian untuk memeriksa perubahan skema, trigger, dan akses.
- Jalankan `npm run lint` atau `npm run build` sesuai area yang berubah. Untuk perubahan status sesi, cek hasil pada presensi, jurnal, dan rekap honor. Jika sedang menyentuh hak akses, cek dari peran yang boleh dan yang seharusnya ditolak.
- Perbarui bagian panduan yang berubah bersama kodenya. Saat berpindah AI di tengah pekerjaan, tulis di issue atau PR apa yang sudah berubah, apa yang sudah diverifikasi, dan apa yang masih tersisa, termasuk target dan status penerapan jika ada migrasi.
