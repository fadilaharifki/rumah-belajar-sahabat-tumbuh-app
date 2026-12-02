# PRD Laporan Belajar Orang Tua melalui WhatsApp dan AI

**Status** — Draf untuk ditinjau

**Produk** — Rumah Belajar Sahabat Tumbuh

## Latar belakang dan tujuan

Orang tua perlu mengetahui perkembangan anak tanpa harus masuk ke aplikasi. Laporan singkat dikirim ke WhatsApp wali. Bila ingin membaca lebih lengkap atau melihat foto, wali membuka tautan laporan privat tanpa membuat akun.

Fitur ini memakai evaluasi guru yang sudah disetujui sebagai sumber laporan. AI membantu merapikan bahasa. Staf atau atasan memeriksa isi, foto, dan tujuan sebelum mengirim.

## Pengguna dan izin

| Pengguna | Tugas |
| --- | --- |
| Guru | Mengisi evaluasi dan menambahkan foto opsional untuk siswa yang diajar. |
| Atasan | Menyetujui, meminta revisi, atau menolak evaluasi sesuai cakupan supervisi yang sudah berlaku. |
| Atasan atau staf yang diberi izin kirim | Membuat dan mengedit draf, memeriksa penerima dan foto, mengirim laporan, serta melihat riwayat pengiriman. |
| Orang tua atau wali | Membaca ringkasan di WhatsApp dan membuka laporan yang dibagikan melalui tautan privat. |

Izin kirim laporan diperiksa di server, termasuk cakupan siswa yang boleh ditangani. Persetujuan evaluasi dan pengiriman laporan adalah dua tindakan terpisah. Evaluasi boleh sudah disetujui walaupun laporannya belum dikirim.

## Alur per pertemuan

1. Guru menyimpan evaluasi dari Presensi, berisi kegiatan dan hasil pembelajaran. Dari form **Isi Laporan Belajar Siswa**, guru bisa memilih **Ambil foto** atau **Pilih dari galeri**. Foto bersifat opsional dan ikut tersimpan saat evaluasi dikirim.
2. Atasan meninjau evaluasi beserta foto yang dilampirkan melalui **Approval Evaluasi**. Tombol **Siapkan Pesan WA** tersedia setelah jurnal siswa disetujui. Evaluasi yang sedang menunggu, perlu revisi, atau ditolak belum bisa dikirim.
3. Aplikasi membuat draf AI dari evaluasi yang disetujui dan membuka preview. Untuk sesi kelompok, satu laporan dibuat untuk setiap siswa dan dikirim ke wali siswa tersebut.
4. Preview menampilkan siswa, tanggal sesi, nama dan nomor wali yang tercatat, ringkasan yang bisa diedit, serta foto yang dipilih. Pengirim dapat menyimpan draf sebelum mengirim.
5. Saat **Kirim ke WhatsApp** diklik, server memeriksa ulang izin, status persetujuan, hubungan wali dengan siswa, dan persetujuan menerima laporan. Jika tujuan berubah sejak preview, minta pengguna memeriksa ulang nomor sebelum mengirim.
6. Aplikasi mencatat isi final, tujuan, foto, waktu, pengirim, serta status pengiriman. Jika catatan sumber berubah atau persetujuannya dibatalkan sebelum dikirim, draf ditandai perlu ditinjau ulang.

**Contoh pesan**

> Halo, Bapak/Ibu. Pada pertemuan 2 Desember, anak belajar penjumlahan dua angka. Ia sudah bisa menyelesaikan soal tanpa menyimpan dan masih berlatih soal dengan menyimpan. Di rumah, Bapak/Ibu bisa mengajak anak mencoba dua soal serupa. Laporan lengkap dan foto dapat dibuka di tautan berikut.

## Foto di form evaluasi

Saat ini form evaluasi belum mendukung lampiran foto. Fitur ini menambahkan pilihan **Ambil foto** di perangkat yang mendukung kamera dan **Pilih dari galeri** untuk memilih file. Jika kamera tidak tersedia atau izin ditolak, guru masih bisa memilih file atau mengirim evaluasi tanpa foto.

- Guru dapat melihat preview, mengganti, atau menghapus foto sebelum mengirim evaluasi. Saat jurnal dibuka kembali untuk revisi, foto tersimpan ditampilkan dan bisa diperbarui.
- Validasi tipe dan ukuran file di server. Selama unggahan berjalan, tampilkan statusnya. Jika gagal, beri pilihan coba lagi atau hapus lampiran sebelum menyimpan evaluasi.
- Setelah file lolos validasi, ubah gambar ke WebP, kecilkan dimensinya bila perlu, dan simpan hasilnya sebagai `image/webp` di bucket Supabase Storage privat `evaluation-photos`. Simpan hanya hasil konversi dan catat path-nya pada jurnal siswa. Hanya pengguna yang berwenang melihat jurnal yang dapat membuka foto di area internal. Foto baru atau perubahan foto setelah revisi mengikuti approval jurnal.
- Siapkan pembersihan unggahan yang batal atau tidak pernah terhubung ke jurnal. Pertahankan foto yang masih dirujuk versi laporan yang sudah dipublikasikan.

## Rekap bulanan

- Staf memilih bulan dan siswa. Aplikasi mengambil jurnal per siswa yang disetujui untuk tanggal sesi dalam bulan tersebut berdasarkan WIB, termasuk privat dan kelompok.
- Jumlah pertemuan dihitung dari data sesi yang berbeda. AI merangkum perkembangan, materi yang masih perlu dilatih, dan fokus berikutnya jika didukung catatan. Jika tidak ada evaluasi yang memenuhi syarat, tampilkan alasan dan nonaktifkan pembuatan rekap.
- Satu rekap per siswa per bulan memakai alur preview dan pengiriman yang sama. Setelah terkirim, perubahan berikutnya disimpan sebagai versi baru dengan riwayat pengiriman tersendiri.

## Pengaturan AI

- Backend membaca status aktif, provider, dan model dari key `ai.report_generation` di `app_settings`. Provider dan model dipilih setelah menilai contoh evaluasi yang sudah disamarkan. `AI_API_KEY` disimpan di environment server.
- Gunakan dua instruksi yang dapat diberi versi, masing-masing untuk laporan per pertemuan dan bulanan. Keluaran utama adalah draf teks berbahasa Indonesia yang hangat, singkat, dan mudah dipahami wali.
- AI menerima bagian evaluasi yang relevan dengan identitas seminimal mungkin. Aplikasi menambahkan nama, tanggal, jumlah sesi hasil perhitungan, foto, dan tautan sesuai kebutuhan. Nomor wali, foto, serta token akses laporan tidak dikirim ke AI.
- AI hanya memakai fakta dari catatan guru. Jika informasinya kurang, ringkas yang tersedia. Penyusunan ulang atas permintaan staf tidak menimpa draf yang sudah diedit tanpa konfirmasi. Jika AI gagal, preview tetap bisa dipakai untuk menulis dan mengirim pesan manual.

## Integrasi pengiriman WAHA

- Backend memakai `WAHA_BASE_URL`, `WAHA_SESSION`, dan `WAHA_API_KEY`. Uji terlebih dahulu sesi nomor operasional ke nomor internal.
- Tanpa foto, kirim ringkasan dan tautan lewat `POST /api/sendText`. Dengan foto, kirim satu foto lewat `POST /api/sendImage` dengan ringkasan dan tautan di caption. Foto tambahan ditampilkan di laporan web. [Dokumentasi pengiriman WAHA](https://waha.devlike.pro/docs/how-to/send-messages/)
- Simpan ID pesan dari WAHA. Webhook terverifikasi `message.ack` memperbarui status yang tersedia, seperti diterima server, sampai ke perangkat, terbaca, atau gagal. Tampilkan status sesuai konfirmasi yang diterima. [Dokumentasi event WAHA](https://waha.devlike.pro/docs/how-to/events/#messageack)
- Cegah klik ganda dan pengiriman berulang untuk versi laporan dan tujuan yang sama. Jika respons WAHA timeout dan hasilnya belum jelas, tandai **Status belum diketahui**. Periksa status sebelum menawarkan pengiriman ulang. Bila sesi WAHA putus, simpan draf dan tampilkan alasan ke staf. [Dokumentasi sesi WAHA](https://waha.devlike.pro/docs/how-to/sessions/)

## Akses web tanpa login dan foto

- Tautan unik mengarah ke satu versi laporan untuk satu siswa. Pakai token acak, simpan hash token di server, dan sediakan masa berlaku serta pencabutan akses. Tautan yang diteruskan bisa dipakai penerima lain selama masih aktif. OTP dapat ditambahkan bila perlu verifikasi identitas wali.
- Halaman dirancang untuk HP. Tampilkan periode atau tanggal sesi, laporan yang siap dibagikan, dan foto yang diizinkan. Catatan internal, nomor kontak, dan data siswa lain tetap di area staf. Halaman laporan tidak diindeks dan tidak dicache secara publik.
- Foto disimpan privat. Akses foto mengikuti otorisasi tautan laporan. Pengirim memilih foto yang telah diizinkan untuk dibagikan, termasuk bila foto memuat siswa lain. Untuk pengiriman ke WAHA, gunakan Base64 atau URL media berumur pendek. Uji pengiriman WebP sebagai foto chat pada sesi WAHA yang dipakai. Jika perlu JPEG untuk pengiriman, konversi sementara saat kirim tanpa menyimpan salinan tambahan di Storage.

## Rancangan data MVP

Rancangan mencakup **tiga tabel baru**. Dua tabel untuk laporan dan pengiriman serta satu tabel untuk pengaturan aplikasi. Evaluasi sumber tetap di `learning_sessions`. File foto disimpan sebagai WebP di bucket privat `evaluation-photos` dan hanya path objeknya dicatat di PostgreSQL. Avatar tetap memakai bucket `avatars`. Satu versi laporan memiliki satu tautan aktif, sehingga data tautan dapat disimpan di baris laporan.

Tambahkan kolom `evaluation_photo_paths` (`text[] NOT NULL DEFAULT '{}'`) pada tabel `learning_sessions` yang sudah ada. Kolom ini menyimpan lampiran jurnal siswa dengan `kind = 'journal'`. Foto yang dipilih untuk dibagikan dicatat di `learning_reports.photo_paths` per versi, sehingga perubahan lampiran jurnal tidak mengubah pilihan foto pada laporan yang sudah dipublikasikan.

### `learning_reports`

Satu baris menyimpan satu versi laporan untuk satu siswa. Draf laporan dibuat dari evaluasi yang sudah disetujui dan mengambil pilihan foto dari jurnal sumber.

| Kolom | Tipe PostgreSQL | Kegunaan |
| --- | --- | --- |
| `id` | `uuid`, PK | ID versi laporan. |
| `student_id` | `uuid`, FK ke `students.id` | Siswa pemilik laporan. |
| `report_type` | `text` | `session` untuk per pertemuan atau `monthly` untuk rekap bulanan. |
| `session_log_id` | `uuid`, FK ke `learning_sessions.id`, opsional | Jurnal siswa untuk laporan per pertemuan. Wajib untuk tipe `session`. |
| `period_month` | `date`, opsional | Tanggal pertama bulan laporan dalam WIB. Wajib untuk tipe `monthly`. |
| `source_session_log_ids` | `uuid[]`, default kosong | Daftar jurnal yang dipakai untuk rekap bulanan. Server memeriksa bahwa setiap jurnal milik siswa dan periode yang sesuai serta sudah disetujui. |
| `version` | `integer`, default `1` | Nomor versi dalam rangkaian laporan per jurnal atau per siswa dan bulan. |
| `status` | `text` | `draft`, `published`, atau `revoked`. |
| `ai_draft_text` | `text`, opsional | Draf terakhir yang dihasilkan AI. |
| `final_text` | `text`, opsional | Isi final yang telah ditinjau. Wajib sebelum publikasi. |
| `photo_paths` | `text[]`, default kosong | Path foto yang dipilih dari jurnal sumber untuk versi laporan ini, sesuai urutan tampil. |
| `link_token_hash` | `text`, unik, opsional | Hash token untuk mencari dan memvalidasi tautan saat dibuka wali. |
| `link_token_ciphertext` | `text`, opsional | Token terenkripsi dengan kunci server untuk memakai kembali tautan yang sama saat pengiriman diulang. |
| `link_expires_at` | `timestamptz`, opsional | Waktu kedaluwarsa tautan. |
| `link_revoked_at` | `timestamptz`, opsional | Waktu pencabutan akses tautan. |
| `created_by` | `uuid`, FK ke `users.id` | Akun pembuat draf. |
| `published_by` | `uuid`, FK ke `users.id`, opsional | Akun yang menerbitkan versi laporan. |
| `published_at` | `timestamptz`, opsional | Waktu isi dan foto versi itu dikunci untuk dibagikan. |
| `created_at`, `updated_at` | `timestamptz` | Waktu pembuatan dan pembaruan. |

Kombinasi `session_log_id` dan `version` unik untuk laporan per pertemuan. Kombinasi `student_id`, `period_month`, dan `version` unik untuk rekap bulanan. Pastikan kolom sumber sesuai tipe laporan dan jumlah versi dimulai dari satu. Setelah dipublikasikan, perubahan isi atau foto dibuat sebagai versi baru. Pencabutan dan penggantian tautan tetap bisa dilakukan pada versi yang sudah dipublikasikan.

### `learning_report_deliveries`

Satu baris mencatat satu percobaan kirim melalui WAHA. Percobaan ulang yang diizinkan dicatat sebagai baris baru.

| Kolom | Tipe PostgreSQL | Kegunaan |
| --- | --- | --- |
| `id` | `uuid`, PK | ID percobaan pengiriman yang digunakan ulang jika request yang sama dikirim ulang. |
| `report_id` | `uuid`, FK ke `learning_reports.id` | Versi laporan yang dikirim. |
| `parent_id` | `uuid`, FK ke `parents.id` | Wali penerima yang diverifikasi sebelum kirim. |
| `recipient_phone` | `text` | Salinan nomor tujuan yang dinormalisasi saat kirim, untuk audit setelah profil wali berubah. |
| `message_text` | `text` | Salinan teks atau caption yang dikirim, dengan token tautan disamarkan dalam catatan. |
| `photo_path` | `text`, opsional | Foto yang dikirim di WA. Kosong untuk pesan teks. |
| `waha_session` | `text` | Nama sesi WAHA yang dipakai. |
| `waha_message_id` | `text`, opsional | ID pesan dari WAHA untuk mencocokkan webhook. Unik bersama `waha_session` saat terisi. |
| `status` | `text` | `queued`, `sending`, `sent`, `delivered`, `read`, `failed`, atau `unknown`. |
| `error_code`, `error_message` | `text`, opsional | Kode dan ringkasan kegagalan yang aman ditampilkan ke staf. |
| `requested_by` | `uuid`, FK ke `users.id` | Akun yang menekan tombol kirim. |
| `sent_at`, `delivered_at`, `read_at` | `timestamptz`, opsional | Waktu per tahap sesuai konfirmasi yang tersedia. |
| `created_at`, `updated_at` | `timestamptz` | Waktu antre dan pembaruan terakhir. |

Server mengunci proses pengiriman per versi laporan dan wali sebelum memanggil WAHA. Percobaan baru diperbolehkan setelah kegagalan terkonfirmasi. Status `unknown` harus diperiksa karena pesan mungkin sudah sampai. Webhook berulang diproses tanpa membuat pengiriman baru atau menurunkan status yang sudah dikonfirmasi.

**Keputusan yang masih terbuka** — Persetujuan menerima WA dan izin berbagi foto harus dapat diverifikasi. Lokasi pencatatannya akan ditentukan setelah alur persetujuan wali disepakati. Dua tabel di atas mencakup laporan dan pengiriman. Tabel tautan terpisah baru diperlukan jika satu versi laporan perlu beberapa tautan aktif, misalnya satu tautan per wali.

### `app_settings`

Satu baris per pengaturan aplikasi. Backend membaca pengaturan berdasarkan `key` dan memvalidasi bentuk serta nilai `value` sesuai key sebelum menyimpan perubahan.

| Kolom | Tipe PostgreSQL | Kegunaan |
| --- | --- | --- |
| `key` | `text`, PK | Nama pengaturan, misalnya `ai.report_generation`. |
| `value` | `jsonb`, wajib | Isi pengaturan. Bisa berupa objek, angka, atau boolean sesuai key. |
| `updated_by` | `uuid`, FK ke `users.id`, opsional | Akun yang terakhir mengubah setting. Boleh kosong untuk nilai awal dari migrasi. |
| `updated_at` | `timestamptz`, wajib | Waktu perubahan terakhir. |

| Key awal | Contoh `value` | Penggunaan |
| --- | --- | --- |
| `ai.report_generation` | `{"enabled": true, "provider": "openai", "model": "MODEL_ID"}` | Menentukan apakah draf AI aktif serta provider dan model yang dipakai. Nilai model pada contoh adalah placeholder. |
| `reports.parent_link` | `{"expiry_days": 7}` | Masa berlaku tautan baru. Nilai harus bilangan bulat positif. Perubahan tidak mengubah tanggal kedaluwarsa tautan yang sudah diterbitkan. |
| `auth.session_version` | `"1.0.0"` | Versi sesi manual dalam format `major.minor.patch`. Versi ini dan ID deploy masing-masing bisa memicu login ulang. |

Perubahan hanya tersedia untuk admin yang berwenang. Backend menerima key yang terdaftar dan menolak bentuk `value` yang tidak valid. Jika AI dinonaktifkan, draf manual tetap bisa dipakai. Kredensial seperti `AI_API_KEY`, `WAHA_API_KEY`, dan kunci penandatangan sesi tetap di environment server. Panel pengaturan admin dapat ditambahkan kemudian. Logout otomatis per deploy tetap memakai ID deploy.

## Tahapan rilis

| Tahap | Cakupan |
| --- | --- |
| 1. Laporan per pertemuan | Preview AI dan edit manual, satu foto opsional di WA, halaman detail privat, pencatatan status dan pengiriman ulang yang terkendali. Uji alur privat dan kelompok dengan nomor internal. |
| 2. Rekap bulanan | Pilih siswa dan bulan, buat rangkuman dari jurnal yang disetujui, lalu tinjau dan kirim lewat alur yang sama. |

## Kriteria penerimaan

- Guru bisa mengambil foto dari kamera HP atau memilih file, melihat preview, menghapus lampiran, dan menyimpan evaluasi dengan atau tanpa foto. Foto yang tersimpan tampil saat jurnal dibuka kembali dan saat atasan meninjau.
- Evaluasi privat yang disetujui bisa dibuatkan draf dan dikirim ke nomor wali yang terhubung. Evaluasi belum disetujui dan pengguna di luar cakupan ditolak oleh server.
- Pada sesi kelompok, preview dan pengiriman hanya memuat evaluasi serta foto yang diizinkan untuk laporan siswa yang dipilih.
- Staf bisa mengedit draf, memilih pengiriman dengan atau tanpa foto, dan tetap menulis manual jika AI gagal.
- Orang tua bisa membuka laporan dari HP tanpa login. Tautan kedaluwarsa atau dicabut tidak membuka laporan maupun foto.
- Klik kirim berulang tidak menggandakan pesan. Status dari webhook dapat dicocokkan ke ID pesan WAHA.
- Rekap bulanan hanya mengambil jurnal yang disetujui untuk siswa dan bulan yang dipilih. Jumlah sesi cocok dengan data aplikasi.

## Keputusan untuk review

1. Peran siapa saja yang boleh mengirim dan menerbitkan ulang laporan.
2. Berapa lama tautan dan foto tersedia, serta kapan OTP diperlukan.
3. Provider dan model AI, serta batas anggaran yang diterima.
4. Nomor WA operasional dan mekanisme pencatatan persetujuan wali.
