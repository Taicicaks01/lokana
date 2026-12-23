# Lokana Web BLE

Kontrol berbasis browser ada di [`docs/ble-spike.html`](../docs/ble-spike.html).
Sesudah halaman dipublikasikan di GitHub Pages:

`https://taicicaks01.github.io/lokana/ble-spike.html`

Android memerlukan browser Chromium yang mendukung Web Bluetooth, seperti Chrome.
Di iPhone, gunakan Bluefy; Safari tidak menyediakan Web Bluetooth. Halaman harus
dibuka melalui HTTPS dan pengguna harus menyetujui pemilihan perangkat/pairing.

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

Kode web sudah diperiksa dengan uji JavaScript dan frame Lokana Link tiruan. **Koneksi
ke board fisik, Chrome Android, dan Bluefy/iPhone belum divalidasi.** Sebelum mengandalkan
fitur atau OTA:

1. Pastikan Lokana tidak sedang terkoneksi ke aplikasi lain.
2. Buka URL di atas, sambungkan, dan pastikan `DEVICE_INFO` terbaca.
3. Uji satu per satu perintah dasar, lalu putus-sambung dan pairing ulang.
4. Uji OTA hanya dengan rilis resmi, baterai/USB stabil, dan jangan tutup halaman.

Jika ada masalah, buka bagian **Log komunikasi** dan catat browser, versi OS, serta teks
error. Kode halaman: `docs/ble-spike.html`, `docs/lokana-web.js`, dan `docs/lokana-web.css`.
