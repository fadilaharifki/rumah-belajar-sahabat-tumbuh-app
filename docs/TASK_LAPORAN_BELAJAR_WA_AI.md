# Backlog Laporan Belajar WAHA dan AI

Rujukan [PRD Laporan Belajar Orang Tua](./PRD_LAPORAN_BELAJAR_WA_AI.md). Urutan dimulai dari fondasi yang bisa diverifikasi dengan data contoh, lalu berlanjut ke integrasi eksternal dan rekap bulanan. Task 3 bisa berjalan paralel dengan task 1–2 supaya kendala WAHA diketahui lebih awal.

| Task | Pekerjaan | Tingkat | Prasyarat | Selesai ketika |
| --- | --- | --- | --- | --- |
| 01 | Buat migrasi `app_settings` dan pembaca setting berdasarkan key | Mudah | — | Key AI, masa berlaku tautan, dan versi sesi manual memiliki default yang valid. Backend menolak nilai dengan tipe atau rentang yang salah. Kredensial tetap di environment server. |
| 02 | Buat migrasi `learning_reports` dan `learning_report_deliveries` | Mudah–sedang | — | Relasi siswa, jurnal, wali, serta pengirim tercatat. Aturan tipe laporan, versi unik, hash tautan, dan ID pesan WAHA tervalidasi. |
| 03 | Uji koneksi WAHA dengan nomor internal | Mudah–sedang | Host, sesi, API key, dan nomor uji WAHA | Sesi terhubung. Kirim satu teks dan satu foto WebP dengan caption. Jika WebP tidak tampil sebagai foto chat, verifikasi JPEG sebagai format kirim. Catat ID pesan dan contoh event status yang diterima. |
| 04 | Tambahkan ambil foto, unggah, dan simpan foto di form evaluasi | Sedang–sulit | Form evaluasi yang sudah ada | Bucket privat `evaluation-photos` tersedia. Guru bisa memakai kamera HP atau memilih file, cek preview, hapus atau ganti lampiran, lalu simpan. Foto divalidasi, diperkecil bila perlu, dan hanya hasil WebP yang disimpan di bucket. Path foto tercatat di jurnal siswa. Atasan bisa melihat foto saat approval. Kamera ditolak atau upload gagal tetap bisa ditangani tanpa kehilangan teks evaluasi. |
| 05 | Buat API draf manual per pertemuan dan izin pengiriman | Sedang | 02 dan keputusan peran | Jurnal yang disetujui dapat dibuatkan satu draf aktif. Server memeriksa cakupan siswa, status jurnal, dan relasi wali. Evaluasi kelompok menghasilkan draf per siswa. Perubahan sumber setelah preview meminta tinjau ulang. |
| 06 | Tambahkan tombol dan preview di Approval Evaluasi | Sedang | 05 | Tombol **Siapkan Pesan WA** membuka preview yang menampilkan siswa, wali, nomor tujuan, dan teks yang bisa diedit serta disimpan. Alur ini bisa dicoba tanpa AI dan tanpa mengirim WA. |
| 07 | Buat draf AI per pertemuan | Sedang | 01, 06, serta provider, model, dan kredensial AI | Draf memakai catatan yang disetujui. Nomor WA, foto, dan token tautan tidak masuk input AI. Draf yang sudah diedit perlu konfirmasi sebelum ditimpa. Saat AI gagal atau dinonaktifkan, draf manual bisa dipakai. |
| 08 | Buat publikasi laporan dan tautan privat tanpa login | Sedang–sulit | 01, 05 dan keputusan masa berlaku | Publikasi mengunci isi versi yang dibagikan. Tautan aktif membuka laporan yang tepat di HP. Token kedaluwarsa atau dicabut gagal mengakses laporan. Respons privat tidak masuk cache publik atau cache offline PWA. |
| 09 | Pilih dan tampilkan foto jurnal di laporan wali | Sedang–sulit | 04, 06, 08 dan keputusan izin foto | Pengirim bisa memilih foto yang sudah ditinjau di preview, dan halaman wali hanya membuka foto milik versi laporan yang diizinkan. Path Storage tidak memberi akses publik ke file. |
| 10 | Sambungkan tombol kirim ke WAHA | Sulit | 03, 06, 08. Task 09 untuk pengiriman dengan foto | Kirim teks atau satu foto dengan caption setelah server memeriksa ulang izin, approval, tujuan, dan persetujuan wali. Percobaan tersimpan sebelum request ke WAHA dan klik ganda tidak menggandakan pesan. Timeout mencatat status belum diketahui. |
| 11 | Buat webhook dan riwayat pengiriman | Sulit | 03, 10 | Webhook terverifikasi memperbarui status berdasarkan ID pesan. Event ganda atau tidak berurutan tidak merusak status. Staf bisa meninjau kegagalan serta mencoba ulang setelah kegagalan terkonfirmasi. |
| 12 | Uji alur ujung ke ujung dan rilis internal | Sulit | 07–11 | Laporan privat dan kelompok berhasil dikirim ke nomor internal dengan dan tanpa foto. Uji juga izin kamera ditolak, upload gagal, foto tersimpan saat jurnal dibuka kembali, wali berubah, approval dibatalkan, AI gagal, sesi WAHA putus, timeout, klik ganda, dan tautan kedaluwarsa atau dicabut. |
| 13 | Tambahkan rekap bulanan per siswa | Sulit | 12 | Rekap mencakup jurnal yang disetujui pada bulan WIB yang dipilih. Jumlah sesi dihitung dari data dan kasus tanpa jurnal ditangani. Rekap bisa ditinjau, dipublikasikan, dan dikirim dengan proses yang sama. |

## Urutan hasil yang bisa direview

1. **Fondasi dan uji WAHA** — Task 01–03. Skema bisa ditinjau dan kemampuan kirim foto sudah dibuktikan secara terpisah.
2. **Demo internal di aplikasi** — Task 04–06. Guru bisa menyimpan foto di jurnal, atasan bisa meninjaunya, dan staf bisa menyiapkan preview manual setelah approval.
3. **MVP per pertemuan** — Task 07–12. Orang tua menerima laporan dan bisa membuka detail privat.
4. **Rekap bulanan** — Task 13. Tambahkan setelah alur per pertemuan stabil.

## Keputusan yang dibutuhkan sebelum rilis

- **Sebelum API draf** — Tentukan peran yang boleh mengirim dan cakupan siswa masing-masing.
- **Sebelum uji WAHA** — Siapkan sesi nomor operasional dan nomor penerima internal.
- **Sebelum integrasi AI** — Pilih provider, model, dan anggaran.
- **Sebelum publikasi dan pengiriman** — Sepakati masa berlaku tautan, kebutuhan OTP untuk laporan sensitif, cara mencatat persetujuan WA, dan izin berbagi foto.

Pemeriksaan sesi memakai `auth.session_version` dari database. Panel pengaturan admin bisa dibuat sebagai task terpisah. MVP membaca setting AI dan tautan lewat backend dengan nilai awal dari migrasi.
