# Lokana Web BLE

Kontrol berbasis browser ada di [`docs/ble-spike.html`](../docs/ble-spike.html).
Sesudah halaman dipublikasikan di GitHub Pages:

`https://taicicaks01.github.io/lokana/ble-spike.html`

Android memerlukan browser Chromium yang mendukung Web Bluetooth, seperti Chrome.
Di iPhone, gunakan Bluefy; Safari tidak menyediakan Web Bluetooth. Halaman harus
dibuka melalui HTTPS dan pengguna harus menyetujui pemilihan perangkat/pairing.
Saat pairing, ikuti kode yang tampil pada OLED Lokana. Pertahankan Bluefy di depan
selama penggunaan; browser dapat menangguhkan halaman atau memutus BLE di latar.

## Fitur BLE

Halaman menggunakan Lokana Link langsung dari browser tanpa server perantara:

- ekspresi, dadu, buzzer Cari kunci, gestur remote, dan buka modul;
- teks langsung/slot, gambar hitam-putih/galeri, layar langsung dan simpan frame PNG;
- pengaturan Lokana, pengiriman notifikasi/navigasi manual, serta OTA firmware.

Kontrol yang membutuhkan akses sistem atau terus berjalan di latar tetap perlu aplikasi
native: membaca notifikasi/panggilan/Google Maps, alarm HP yang andal saat browser ditutup,
sensor PC/HP, dan visualizer audio sistem. Browser hanya mengirim nilai yang pengguna isi
sendiri untuk notifikasi/navigasi manual. Koneksi browser juga tidak dapat berbagi koneksi
BLE yang sama dengan aplikasi native.

## Validasi sebelum pemakaian

Bluefy menyediakan Web Bluetooth untuk koneksi GATT, tetapi **alur Lokana di Bluefy/iPhone
belum divalidasi pada perangkat fisik**. Koneksi ke board fisik dan Chrome laptop pernah
berhasil; uji Android Chrome dan Bluefy/iPhone masih diperlukan. Jangan anggap dukungan iOS
siap produksi atau gunakan OTA sebelum uji perangkat berhasil.

### Status 23 Desember 2026

- Halaman HTTPS sudah tersedia di URL GitHub Pages di atas.
- Koneksi BLE dan perintah dasar pernah berhasil dari Chrome di laptop dengan Lokana OS 0.7.0.
- Android Chrome dan Bluefy/iPhone belum diuji secara fisik.
- Halaman menampilkan panduan khusus iPhone/iPad dan baru menyatakan tersambung setelah
  handshake `HELLO` berhasil. Ini memperjelas alur, tetapi belum membuktikan kompatibilitas
  di Bluefy.

### Langkah uji iPhone untuk melanjutkan

1. Pastikan Lokana menyala, dekat dengan iPhone, dan tidak tersambung ke laptop atau aplikasi
   Lokana lain.
2. Buka URL GitHub Pages di atas langsung melalui Bluefy, bukan Safari atau Chrome.
3. Tekan **Sambungkan**, pilih Lokana, izinkan Bluetooth, lalu ikuti pairing. Jika diminta
   kode, gunakan angka yang sedang tampil pada OLED Lokana.
4. Pastikan halaman menampilkan versi Lokana dan baterai (`DEVICE_INFO`), lalu uji ekspresi
   dan kirim teks pendek.
5. Putuskan dan sambungkan lagi. Setelah itu uji layar terkunci dan kembali ke Bluefy untuk
   mengetahui apakah koneksi bertahan atau perlu disambungkan ulang.
6. Jangan uji OTA sampai koneksi dasar stabil. Jika dilanjutkan, gunakan firmware rilis resmi,
   daya stabil, dan biarkan Bluefy tetap terbuka sampai perangkat selesai restart.

Jika gagal, buka **Log komunikasi** dan catat model iPhone, versi iOS, versi Bluefy, tahap
yang gagal (pemindaian, pairing, `HELLO`, atau perintah), dan pesan error lengkap. Jangan
menyebut dukungan iPhone siap produksi sebelum seluruh uji di atas berhasil.

Kode halaman: `docs/ble-spike.html`, `docs/lokana-web.js`, dan `docs/lokana-web.css`.
