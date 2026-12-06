# Backlog Laporan Belajar WhatsApp dan AI

Rujukan [PRD Laporan Belajar Orang Tua](./PRD_LAPORAN_BELAJAR_WA_AI.md). Backlog ini menetapkan urutan pengerjaan terbaru. MVP fokus pada laporan teks per pertemuan. Foto, tautan web, dan rekap bulanan dikerjakan setelah alur teks stabil.

## Alur MVP

Setelah evaluasi disetujui, backend menjadwalkan satu draf AI per jurnal siswa. Untuk evaluasi kelompok, setiap jurnal siswa yang disetujui diproses sendiri. Jika AI gagal atau dinonaktifkan, approval tetap berlaku dan draf bisa diisi manual.

| Mode | Setelah draf dibuat |
| --- | --- |
| Manual (default) | Draf menunggu staf yang berwenang untuk meninjau, mengedit bila perlu, dan menekan **Kirim ke WhatsApp**. |
| Otomatis | Draf yang berasal dari approval baru bisa dikirim setelah lulus pemeriksaan isi dan penerima. Kasus yang meragukan masuk antrean tinjauan. |

Mode otomatis berlaku untuk approval baru setelah pengaturan diaktifkan. Jika mode kembali ke Manual, draf yang belum diserahkan ke WAHA menunggu tinjauan. Request yang sudah diserahkan tetap dilacak statusnya.

## Urutan pengerjaan

**Task 04–10 telah diimplementasikan.** Terapkan migrasi `45`–`48` dan konfigurasi AI serta WAHA. Task berikutnya adalah **11 — Uji ujung ke ujung dan rilis laporan teks**.

| Task | Pekerjaan | Prasyarat | Selesai ketika |
| --- | --- | --- | --- |
| 01 | Siapkan `app_settings` untuk AI, tautan, dan versi sesi | — | Pengaturan punya default dan validasi. API key AI disimpan terenkripsi di `ai.report_generation.api_key`. |
| 02 | Siapkan tabel laporan dan pengiriman | — | Laporan, jurnal, siswa, wali, dan akun yang bertindak tercatat. Versi laporan dan ID pesan WAHA punya aturan keunikan. |
| 03 | Uji koneksi WAHA dengan nomor internal | WAHA dan nomor internal | QR bisa discan, sesi terhubung, dan teks sampai ke nomor internal. Media diuji pada task 14. |
| 04 | Tambahkan Mode Pengiriman Laporan di Pengaturan Aplikasi | 01 | Key `reports.delivery` menyimpan `{"mode":"manual"}` atau `{"mode":"automatic"}`. Default Manual. Pengaturan dibaca dan diperbarui melalui API dengan izin `settings:manage`. |
| 05 | Catat pekerjaan pembuatan draf saat approval | 02, 04 | Approval perorangan dan kelompok mencatat satu pekerjaan draf per jurnal siswa dalam transaksi approval. Klik ganda atau retry tidak membuat pekerjaan ganda. Pekerjaan menyimpan versi sumber dan mode saat dibuat. |
| 06 | Generate draf AI dari evaluasi yang disetujui | 01, 05, konfigurasi provider dan model | Proses latar belakang menyimpan hasil dalam format tetap berdasarkan catatan siswa. Nama dan tanggal diisi backend. Nomor WA dan data akses tidak dikirim ke AI. Kegagalan tercatat dan draf bisa dilanjutkan manual. Generate ulang membutuhkan konfirmasi jika draf sudah diedit. |
| 07 | Tampilkan draf dan status di Approval | 05, 06 | Staf yang berwenang dapat melihat sumber evaluasi, teks draf, wali dan tujuan kirim, serta mengedit atau mencoba generate ulang. Perubahan sumber atau tujuan meminta tinjauan ulang. |
| 08 | Kirim teks secara manual lewat WAHA | 03, 07, keputusan penerima dan persetujuan | Server mengecek izin, versi approval, wali, dan persetujuan menerima laporan sebelum mengirim. Percobaan dicatat sebelum request. Klik ganda tidak mengirim ulang. Timeout dicatat sebagai status belum diketahui. |
| 09 | Catat status dan riwayat pengiriman | 08 | Event `message.ack` yang terverifikasi dicocokkan dengan ID pesan. Event duplikat atau terlambat tidak menurunkan status. Retry tersedia setelah gagal terkonfirmasi. |
| 10 | Aktifkan pengiriman otomatis dengan antrean tinjauan | 04–09 dan hasil uji internal draf AI | Hanya approval baru yang memenuhi syarat dikirim otomatis. Catatan ambigu, topik sensitif, hasil meragukan, atau penerima belum valid ditahan. Sebelum kirim, server memeriksa ulang mode, approval dan penerima. Draf lama tetap menunggu tinjauan. |
| 11 | Uji ujung ke ujung dan rilis laporan teks | 08–10 | Uji Manual dan Otomatis untuk evaluasi privat dan kelompok ke nomor internal. Cakup hasil AI yang menyimpang, perubahan wali, approval batal, klik ganda, timeout, dan perubahan mode saat pekerjaan masih antre. |
| 12 | Tambahkan kamera dan upload foto evaluasi | Setelah MVP teks | Foto divalidasi, disimpan sebagai WebP ke bucket privat `evaluation-photos`, dan path disimpan di jurnal. Guru bisa preview, ganti, atau hapus foto sebelum menyimpan. Atasan bisa melihat foto di Approval. |
| 13 | Buat tautan laporan privat tanpa login | Setelah MVP teks dan keputusan akses wali | Publikasi mengunci isi versi yang dibagikan. Tautan kedaluwarsa atau dicabut berhenti memberi akses. Respons privat tidak masuk cache publik atau offline PWA. |
| 14 | Bagikan foto yang sudah ditinjau | 12, 13, keputusan izin foto | Wali hanya melihat foto yang diizinkan untuk versi laporan itu. Uji WebP sebagai foto WhatsApp dengan caption dan gunakan JPEG saat kirim jika diperlukan. Uji juga kamera ditolak dan upload gagal. |
| 15 | Tambahkan rekap bulanan per siswa | Alur per pertemuan stabil | Rekap mencakup jurnal yang disetujui pada bulan WIB yang dipilih. Jumlah sesi dihitung dari data dan kasus tanpa jurnal ditangani. Alur tinjauan dan pengiriman memakai mekanisme yang sama. |

## Keputusan sebelum pengiriman

- Tentukan peran yang bisa meninjau dan mengirim, termasuk batas cakupan siswa untuk tiap peran.
- Tentukan aturan penerima. Pilihan awal yang diusulkan adalah satu wali utama terverifikasi yang sudah setuju menerima laporan WhatsApp.
- Sepakati template pesan dan kasus yang wajib ditinjau. Uji hasil AI dengan contoh evaluasi yang beragam ke nomor internal sebelum mode Otomatis dipakai untuk wali.
- Sebelum tahap lanjutan, sepakati izin berbagi foto dan syarat akses tautan laporan privat.

## Uji WAHA dari aplikasi

1. Jalankan WAHA dengan penyimpanan sesi persisten. Untuk lokal, gunakan port host lain jika Next.js sudah memakai port 3000. [WAHA Quick Start](https://waha.devlike.pro/docs/overview/quick-start/)
2. Isi `WAHA_BASE_URL`, `WAHA_API_KEY`, `WAHA_SESSION`, dan `WAHA_TEST_PHONE` di environment server aplikasi. Nama sesi bawaan adalah `default`. Nomor uji adalah penerima internal dengan kode negara.
3. Buka **Setting → WhatsApp** dengan izin **Kelola WhatsApp** (`whatsapp:manage`). Klik **Hubungkan WhatsApp**, lalu pindai QR melalui **Perangkat tertaut** di HP pengirim.
4. Setelah terhubung, uji satu teks. Uji foto WebP dan opsi JPEG pada task 14. Cocokkan ID yang tampil di aplikasi dengan event `message.ack` di Event Monitor WAHA. Pada engine WEBJS, aktifkan `tagsEventsOn` untuk uji event ini. [Event Monitor WAHA](https://waha.devlike.pro/docs/how-to/dashboard/#event-monitor) · [Konfigurasi WEBJS](https://waha.devlike.pro/docs/engines/webjs/#session-config)

Untuk production, gunakan alamat HTTPS WAHA yang dapat dijangkau Vercel, isi variabel di environment **Production**, lalu redeploy aplikasi.


## Menjalankan draf AI

Migrasi `47` mencatat satu pekerjaan per versi evaluasi yang disetujui. Setelah approval, server mencoba menjalankan antrean di latar belakang. Membuka draf juga bisa melanjutkan pekerjaan yang masih antre atau kehilangan lease. Di Vercel, set `CRON_SECRET` untuk pemulihan antrean melalui cron harian `/api/cron/report-drafts`.

Untuk router yang kompatibel dengan `POST /chat/completions`, masukkan base URL dan model di **Setting → Pengaturan Aplikasi**. Gunakan domain HTTPS yang dapat dijangkau lewat IPv4 publik. Worker membaca base URL langsung dari `ai.report_generation.provider`. Pastikan penyedia itu diizinkan menerima catatan evaluasi. Key provider aktif dibaca dari field terenkripsi `ai.report_generation.api_key`. Key lama di Vault masih bisa dipakai. Set `AI_SETTINGS_ENCRYPTION_KEY` sebelum menyimpan key baru. Draf yang siap ditinjau bisa dikirim lewat WAHA.


## Kirim laporan lewat WAHA

Gunakan sesi WAHA yang terhubung. Di sesi itu, tambahkan webhook `message.ack` ke `https://<domain-aplikasi>/api/webhooks/waha` dengan `hmac.key` yang sama dengan `WAHA_WEBHOOK_SECRET` di environment server. Pada WEBJS, aktifkan `tagsEventsOn`. [Webhook WAHA](https://waha.devlike.pro/docs/how-to/events/#webhooks) · [Konfigurasi WEBJS](https://waha.devlike.pro/docs/engines/webjs/#session-config)

Tujuan MVP adalah wali yang terhubung di profil siswa. Pemilik atau reviewer dengan izin `parents:update` bisa mencatat bahwa nomor itu sudah diverifikasi dan wali setuju menerima laporan. Simpan konfirmasi hanya setelah verifikasi dan persetujuan benar-benar dilakukan. Perubahan nomor mencabut konfirmasi. Reviewer dengan cakupan siswa dan izin approval bisa meninjau dan mengirim teks dari detail evaluasi.

Mode Otomatis memakai versi mode dan tujuan saat approval. Untuk kirim setelah approval tanpa tombol Kirim, kegiatan dan perkembangan memakai kutipan utuh dari jurnal dan pemeriksaan sensitivitas harus lolos. Jika AI memparafrasekan jurnal yang lolos pemeriksaan, aplikasi dapat memakai catatan asli yang cukup singkat dan menambahkan saran umum. Saran di rumah memakai kutipan jurnal jika tersedia atau saran umum dari aplikasi. Hasil lain tetap bisa dikirim manual setelah ditinjau. Perubahan mode menghentikan pengiriman otomatis yang belum diambil untuk diserahkan ke WAHA. Status tidak terkonfirmasi diblokir dari retry untuk menghindari pesan ganda.
