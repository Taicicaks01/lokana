# Catatan perubahan

Semua perubahan penting di Lokana: firmware **Lokana OS**, **Aplikasi Lokana** (Android), protokol
**Lokana Link**, dan hardware. Format mengikuti [Keep a Changelog](https://keepachangelog.com/id-ID/1.1.0/);
versi firmware dan aplikasi berjalan bersama (`0.MINOR.PATCH`). Detail protokol ada di tabel Riwayat
`protocol/LOKANA_LINK.md`.

## [Belum dirilis]

### Lokana Desktop: jendela pengaturan (v0.8, langkah 1)
- Menu tray **Pengaturan…** (atau klik ganda ikon): pratinjau layar Monitor **1:1** dengan nilai langsung, pilih &
  urutkan metrik (maks 12, 4 per halaman), template cepat (Ringkas, Gamer, Jaringan, Laptop, Semua), interval kirim.
  Tersimpan otomatis, langsung berlaku di Lokana. tkinter bawaan Python, tanpa dependensi baru.
- **Suhu CPU tanpa program tambahan**: dibaca dari zona termal Windows (tanpa admin), mengikuti suhu CPU di laptop.
  LibreHardwareMonitor tetap dipakai bila berjalan (lebih presisi).
- `oled_preview.py --compare COMx`: bandingkan pratinjau dengan layar Lokana asli per piksel (0 beda di unit 1).
- Perbaikan: dijalankan dari kode di konsol Windows, nama Lokana berhuruf Dewanagari membuat log gagal dan koneksi batal.

### Monitor PC: label sendiri, dua metrik per baris, format angka (v0.8, langkah 2)
- `PC_STATS` diperluas secara kompatibel (field opsional di akhir, bit `caps` 15 `STATS_LAYOUT`): teks nilai per
  metrik, label sampai 10 huruf, dan susunan baris (dua metrik sebaris). Lokana OS 0.7 mengabaikan field baru.
- Firmware: Monitor menggambar dua metrik sebaris (`CPU  34% 61°C`), bar dibagi dua, simbol derajat asli; halaman
  dihitung per baris. `lokana_link.py`: `test_v08` (11 uji).
- Lokana Desktop: kolom **Label**, **Format** (Otomatis/0/1/2 desimal), **⤵ gabung**, dan **Pemisah desimal**
  (koma bawaan) di jendela pengaturan; `layout.py` dipakai bersama pengirim & pratinjau. Ke Lokana 0.7 tetap
  tampilan lama, dengan catatan di jendela. `oled_preview.py --compare`: 6/6 sama persis di unit 1.

### Gaya jam dari aplikasi & Desktop (v0.8, langkah 4b)
- Aplikasi: Pengaturan → Lokana → **Gaya jam** (Klasik/Mata/Kubus/Kedip), hanya tampil bila Lokana mengirim key
  `0x0A` di REPORT (Lokana OS 0.8+). Uji byte di `proto_test.dart`.
- Lokana Desktop: kotak **Lokana** → **Gaya jam** di jendela pengaturan; membaca REPORT saat tersambung dan setiap
  REPORT tanpa diminta (gaya diganti dari menu Lokana/HP), mengirim SET lewat pekerja (satu port, `LokanaUsb.lock`).
- `test_v08_clock`: + SET gaya baru membuka Jam sendiri (22 uji).

### Gaya jam animasi (v0.8, langkah 4a: firmware)
- Modul Jam punya 4 gaya: **Klasik** (bawaan), **Mata** (mata Lokana melirik mengikuti detik dan menjemput angka
  baru), **Kubus** (angka dari kubus yang jatuh dan menumpuk), **Kedip** (angka berkedip seperti mata). Orisinal,
  tanpa karakter/aset game. Tap = mode detik di semua gaya.
- Pilih dari menu Lokana (**Gaya jam**) atau SETTINGS key baru `0x0A clock_style` (nilai salah = `BAD_PAYLOAD`);
  mengganti gaya dari HP/PC langsung membuka Jam. Console `jam gaya <0-3>`, `jam anim`.
- `lokana_link.py settings --clock-style`, `test_v08_clock` (21 uji, termasuk menu dan animasi ganti menit).

### Visualizer audio PC (v0.8, langkah 3)
- Pesan baru `0x16 AUDIO_BANDS` (bit `caps` 16 `AUDIO_VIS`): 8–32 pita 0–255 ±25 fps tanpa ACK, `style` opsional.
- Firmware: modul **Visualizer** (gaya Batang dengan titik puncak / Cermin, tap = ganti gaya), membuka sendiri saat
  suara mulai dan kembali 1,5 dtk setelah pesan berhenti; console `viz` (demo tanpa PC).
- Lokana Desktop: suara PC ditangkap lewat WASAPI loopback (ctypes) dan diolah jadi pita log 50 Hz–12 kHz dengan
  FFT Python murni (`audio_capture.py`, `spectrum.py`), **tanpa dependensi baru**; berhenti mengirim setelah 10 dtk
  hening. Kotak **Visualizer audio** di jendela pengaturan + pratinjau bergerak. 24,9 fps, ±9% satu core CPU.
- `lokana_link.py audio` (demo) + `test_v08_audio` (16 uji); `oled_preview.py --compare` 9/9 sama persis.
- Perbaikan: modul yang menutup sendiri (Monitor, Visualizer, Navigasi) bisa kembali ke modul yang sudah tidak aktif
  (layar kosong). `core::back()` sekarang memakai riwayat dan melewati modul yang tidak tersedia
  (Jam → Monitor → Visualizer → Monitor → kembali ke Jam).

### Quick start untuk pembeli
- Halaman **GitHub Pages** `https://taicicaks01.github.io/lokana/` (`docs/index.html`): isi daya & nyalakan, pasang
  aplikasi, sambungkan (kode 6 digit), gerakan sentuh, fitur dengan screenshot layar asli, pembaruan firmware,
  masalah umum, tautan ke Releases. Ramah HP, mode gelap, tanpa skrip.
- QR untuk kartu paket: `brand/print/qr-quickstart.png` / `.svg`.

## [0.7.0] - 2026-11-25

**Monitor PC (Mode Meja)**: Lokana menampilkan CPU, RAM, suhu, jaringan, disk, dan baterai laptop lewat USB, dikirim
aplikasi Windows baru **Lokana Desktop** dari system tray. Rilis ini berisi Lokana OS 0.7.0, Aplikasi Lokana 0.7.0, dan
`LokanaDesktop.exe` 0.7.0, plus perbaikan layar Tertinggal dan pengaturan saat layar mati.

### Firmware: Monitor PC (v0.7, langkah 1)
- Pesan `PC_STATS` diaktifkan (bit `caps` 2): sampai 12 metrik dari PC, 4 per halaman dengan bar untuk persen & suhu.
  Modul **Monitor** hanya ikut giliran selama data masuk; layar tetap menyala dengan geser piksel anti *burn-in*;
  10 detik tanpa data → kembali.
- Alat PC `lokana_link.py pcstats`; uji `test_v07`.

### Lokana Desktop 0.7.0 (v0.7, langkah 2)
- Aplikasi Windows baru di **system tray** (`desktop/`, `LokanaDesktop.exe`): mencari Lokana di USB sendiri,
  menyinkronkan jam, lalu mengirim CPU/RAM, suhu GPU (NVIDIA) dan CPU (LibreHardwareMonitor, opsional), jaringan,
  disk, dan baterai laptop tiap 2 detik. Menu: jeda, jalankan saat Windows mulai, folder log.
- CI memeriksa sintaks kode Desktop.

### Perbaikan
- Layar **"HP-mu tertinggal?" bisa langsung tertutup sebelum terlihat (selisih waktu tanpa tanda meluap; makin
  sering sejak CPU 80 MHz). Pola yang sama diperbaiki di **Panduan** (bisa langsung selesai), **splash boot**, gulir
  teks Notif, dan sinkron jam.
- Pesan dari HP/PC saat layar Lokana mati hanya menyalakan layar: GOTO, toast, dan **pengaturan kecerahan / putar
  180°** dari aplikasi hilang. Sekarang diproses seperti biasa. Uji regresi baru di `test_v07`.
- Navigasi: saat HP diam, Google Maps bisa bolak-balik antara dua instruksi; Lokana dulu menyala dan berbunyi tiap
  kali. Sekarang bolak-balik (belokan sama dengan belokan sebelum-terakhir dalam 60 detik) hanya memperbarui layar.

## [0.6.0] - 2026-11-25

**Navigasi Google Maps** di Lokana: panah belokan, jarak, instruksi, jalan, dan waktu tiba dari notifikasi Maps di HP.
Diuji di perjalanan sungguhan dengan Lokana Cube. Butuh Lokana OS 0.6.0 **dan** Aplikasi Lokana 0.6.0.

### Firmware: penanda "mode developer" & "charging" (v0.6, langkah 1)
- USB tersambung ke komputer: toast **"mode developer"** + label **DEV** di pojok kiri atas (dan di layar Info).
- Charger dicolok: toast dan lencana **"charging"** + ikon mengisi; di Jam tanggal bergantian dengan "charging 78%".
  Toast lama "Mengisi daya" diganti "charging" supaya seragam.
- Alat PC: `lokana_link.py screen --delay N` (screenshot setelah toast HELLO hilang).

### Firmware: Navigasi (v0.6, langkah 3)
- Pesan `NAV` diaktifkan (bit `caps` 1): panah 32×32, jarak, instruksi, jalan, waktu tiba (field akhir opsional
  `eta_text`). Modul **Navigasi** hanya ikut giliran saat navigasi berjalan.
- Layar menyala sendiri saat navigasi mulai, belokan baru, atau ≤ 300 m ke belokan (lalu tetap menyala sampai
  belokan lewat); pembaruan jarak biasa tidak menyalakan layar. Berhenti saat selesai, HP terputus, atau 3 menit tanpa data.
- Label DEV hanya di layar wajah (tidak menutupi judul modul lain).
- Console `nav`; alat PC `lokana_link.py nav`; uji `test_v06` (191/191 lulus).

### Aplikasi: navigasi Google Maps ke Lokana (v0.6, langkah 4, versi pertama)
- Notifikasi navigasi Google Maps dibaca dan dikirim ke Lokana: jarak ke belokan, instruksi, jalan, waktu tiba, dan
  panah belokan (ikon Maps dikecilkan ke 32×32 1-bit). Saklar **Navigasi Google Maps** di halaman Notifikasi.
- Hanya dikirim saat isi berubah (plus ulang tiap 20 detik); navigasi berhenti di HP → layar Navigasi Lokana tertutup.
- Alat pengembangan `NavCapture` (merekam notifikasi Maps ke HP, hanya bila diaktifkan lewat adb).
- Disempurnakan dari rekaman perjalanan sungguhan: tepat di belokan tampil **"Sekarang"** (Maps menghapus jaraknya),
  "Memulai navigasi…" / "Mengubah rute…" tidak lagi menyalakan Lokana, dan saat tiba nama tujuan tampil di baris kedua.

## [0.5.7] - 2026-11-21

Rilis pertama di GitHub Releases: `lokana-os-0.5.7.bin` (firmware ESP32-C3 Super Mini, untuk OTA dari aplikasi atau
`esptool write_flash 0x10000`) dan APK Android. **Pin OLED berubah jadi SDA GPIO9 / SCL GPIO8** (lihat Hardware di bawah):
unit dengan wiring lama (SDA 8 / SCL 9) perlu build sendiri dengan `-DPIN_SDA=8 -DPIN_SCL=9`.

### Infrastruktur
- CI GitHub Actions (`.github/workflows/ci.yml`): build firmware `supermini`, `supermini-091`, `wokwi`, `flutter analyze`
  + `flutter test`, dan `lokana_link.py selftest` di setiap push/PR ke `main`.

### Firmware: manajemen daya — Lokana OS 0.5.7 (bertahap)
- CPU 80 MHz (sebelumnya 160 MHz): layar mati + HP tersambung 30 → 22 mA. Tabel ukur tiap langkah di
  `docs/ARCHITECTURE.md` §2.5. `info` menampilkan frekuensi CPU.
- BLE hemat: iklan 1 detik setelah 1 menit tanpa koneksi (cepat lagi saat layar dinyalakan), interval koneksi 125 ms +
  latency 3 saat layar mati (22 ms saat menyala/OTA/mirror). Layar mati + HP tidak tersambung 27 → 22 mA.
  Perintah `ble` menampilkan parameter koneksi.

### Firmware & aplikasi: baterai — Lokana OS 0.5.6
- Tegangan baterai dibaca di GPIO1 (env `supermini`), persen asli dikirim ke aplikasi, plus tegangan (`battery_mv`) dan
  status **mengisi** (charger di GPIO4) / **lemah**. Lokana memberi tahu aplikasi sendiri saat status baterai berubah.
- OLED: ikon baterai di Jam, lencana pojok saat lemah atau mengisi, toast "Mengisi daya" / "Baterai lemah".
- Di bawah 3,40 V Lokana menampilkan "Baterai habis" lalu tidur dalam (*deep sleep*); sentuh untuk menyalakan.
- Kalibrasi per unit lewat console `batt cal <volt>`; perintah bring-up `tone`, `sweep`, `adc`, `btnraw`.
- Aplikasi: chip baterai di Beranda dan kartu perangkat Pengaturan (ikon level, mengisi, lemah).
- Hardware: pin OLED jadi SDA GPIO9 / SCL GPIO8; nada Cari kunci 1300/1500 Hz (resonansi buzzer).
- **OTA lewat BLE dari HP diuji di Lokana Cube**: ±90 detik untuk 1,2 MB (sebelumnya ±8 menit; aplikasi menulis tanpa
  respons dan meminta koneksi prioritas tinggi selama kirim). Perbaikan: aplikasi tidak lagi melaporkan "gagal menyala"
  untuk firmware yang sehat; `END` yang terkirim ulang dibalas OK.

### Firmware & aplikasi: pembaruan firmware lewat aplikasi (OTA) — Lokana OS 0.5.5
- Pesan `OTA` diaktifkan (bit `caps` 6): firmware dikirim lewat BLE dari aplikasi atau USB dari PC, diperiksa SHA-256,
  lalu dipasang ke slot cadangan.
- **Rollback otomatis**: firmware baru diuji ±10 detik setelah restart; kalau crash, macet, atau layar tidak menyala,
  Lokana kembali sendiri ke versi lama dan memberi tahu di layar.
- Aplikasi: Pengaturan → **Pembaruan firmware** (rilis GitHub atau file `.bin`, progres, hasil berhasil/rollback).
- Alat PC: `lokana_link.py ota FILE`; uji `test_v055`.

### Aplikasi: desain baru "robot hidup" (`docs/DESIGN.md`)
- **Ikon baru** konsep kubus + gantungan dari `brand/` (adaptive icon, themed icon Android 13+, ikon notifikasi);
  warna bawaan jadi pink `#F478AA`, latar pembuka `#1A161E`.
- **Token warna & tema** (`lib/tokens.dart`): permukaan, teks, dan garis dari token; pink brand hanya untuk satu aksi
  utama per layar; judul Baloo 2; kartu radius 24, tombol pil.
- **Lokana Cube** (`lib/cube.dart`): gambar perangkat yang hidup dengan mood siaga, mencari, mengantuk, senang.
- **4 tab**: Beranda · Studio (Teks/Gambar/Ekspresi/Dadu) · Terhubung (Ketinggalan/Notifikasi/Cari HP) · Pengaturan.
- **Beranda**: hero Lokana Cube + chip sinyal dari RSSI asli, aksi cepat (Cari kunci, Sinkron jam, Layar), remote
  Tap/2×/Tahan, kisi Studio dengan thumbnail OLED asli.
- **Studio**: pratinjau OLED dengan glow, grid piksel, dan label 128×64; `SlotGrid` 4×2 untuk slot teks & gambar;
  "Kirim ke" = Tampilkan sekarang / Simpan ke slot.
- **Terhubung**: radar ketinggalan (cincin mengikuti RSSI); Cari HP + pilihan nada pindah dari Pengaturan.
- **Pengaturan**: kartu perangkat, nama Bluetooth lewat lembar bawah, kerangka abu-abu saat memuat.
- **Sambungkan**: Cube melirik saat mencari, kartu perangkat dengan bar sinyal.
- **Poles**: semua kirim berhasil = getar ringan + Lokana Cube tersenyum; Ekspresi tanpa emoji (wajah asli dari
  geometri firmware); kerangka menggantikan spinner; menghormati "kurangi animasi"; diuji mode terang + huruf 130%.

### Hardware
- **Case Lokana Cube v1.1** (`hardware/case/`): skrip Fusion parametrik, STL badan & tutup, STEP, diagram wiring,
  dan urutan rakit. Status: prototipe uji pas.

## [0.5.4] - 2026-11-17
### Ditambahkan
- **Pengingat ketinggalan dua arah.** HP berbunyi jika Lokana tertinggal (status GATT 8 + RSSI terakhir lemah,
  waktu tunggu 10–60 dtk, bunyi/getar, Matikan / Jeda 1 jam); Lokana berbunyi dan menampilkan "HP-mu tertinggal?"
  jika HP tertinggal (alasan putus `0x208`, RSSI < −70 dBm, 20 dtk).
- SETTINGS `0x09 leave_alert`; `GOTO "Tertinggal"` untuk uji; console `left`.
- Aplikasi: halaman Pengingat ketinggalan.
### Diperbaiki
- Aplikasi menyambung ulang otomatis setelah Bluetooth HP dimatikan lalu dinyalakan.

## [0.5.3] - 2026-11-17
### Ditambahkan
- Pesan `0x34 TEXT_SLOT`: aplikasi bisa membaca, menampilkan, mengubah, dan mengosongkan slot teks 1–8.
- **Panduan cara pakai** di OLED setelah splash boot (SETTINGS `0x08 boot_guide`, sub-menu Panduan, `GOTO "Panduan"`).
- Aplikasi: pratinjau teks **sama persis** dengan layar Lokana (font OLED disalin dari firmware, diuji piksel demi
  piksel), halaman Cara pakai, setelan Teks/Gambar diingat, redesain UI pertama.
### Diperbaiki
- Thumbnail galeri gambar tidak lagi keluar dari bingkai.

## [0.5.2] - 2026-11-17
### Ditambahkan
- SETTINGS `0x07 notif_popup` (lama notifikasi tampil, 0 = tidak muncul).
- `CUSTOM_TEXT` field `font`: 5 font (Piksel, Sans, Sans Tebal, Serif, Mono Tebal); teks panjang bergulir.
- Aplikasi: pilihan font, Enter = kirim, nada Cari HP (nada HP / file audio).
### Diubah
- **Cari HP** jadi modul biasa di Lokana (tap = bunyikan/hentikan HP), bukan item menu.

## [0.5.1] - 2026-11-17
### Ditambahkan
- Splash boot **लोचन** di Lokana dan aplikasi (font Baloo 2): huruf turun dari garis atas, lalu garis terbelah
  menjadi mata Lokana.
- Boot tidak lagi menunggu serial 3 detik saat USB tidak tersambung ke komputer.

## [0.5.0] - 2026-11-17
### Ditambahkan
- **Notifikasi HP** (`NOTIF`, modul Notif) dan **panggilan masuk** (`CALL`), filter per aplikasi di HP.
- `0x32 ANIM`: animasi bingkai & galeri gambar slot 1–8; halaman Emoji & Gambar (GIF, dithering, 7 efek).
- `0x33 SCREEN`: Layar Lokana langsung di HP, screenshot, gestur jarak jauh.
- `0x06 UNPAIR` + deteksi pairing lama; nama Bluetooth bawaan `Lokana_लोचन-01`; tema aplikasi.
- `FIND_KEYS` dua arah (Lokana melapor saat bunyi mulai/berhenti).

## [0.4.0] - 2026-11-16
### Ditambahkan
- **Aplikasi Lokana Android** (MVP): sambung + pairing kode 6 digit, ekspresi, teks, emoji, dadu, cari kunci, pengaturan.
- Pesan `SETTINGS`, `DICE`, `BUTTON`, `FIND_PHONE` (Cari HP), `BITMAP` (modul Gambar).

## [0.3.0] - 2026-11-16
### Ditambahkan
- **Lokana Link v1** lewat USB dan BLE (NimBLE, passkey 6 digit di OLED + bonding), dengan skrip uji PC
  `protocol/tools/lokana_link.py`.
- Pesan `HELLO`, `TIME_SYNC`, `DEVICE_INFO`, `ACK`, `FIND_KEYS`, `EXPRESSION`, `GOTO`, `CUSTOM_TEXT`.
- Modul Teks (slot 1–8 di NVS), layar Pairing dan Cari kunci.
- Fondasi dari v0.1–v0.2: sistem modul, wajah Lokana, Jam, Dadu, console, layar 128×64, tabel partisi.

[Belum dirilis]: https://github.com/Taicicaks01/lokana/compare/1b0aa28...HEAD
[0.5.4]: https://github.com/Taicicaks01/lokana/commit/1b0aa28
[0.5.3]: https://github.com/Taicicaks01/lokana/commit/d85a074
[0.5.2]: https://github.com/Taicicaks01/lokana/commit/d85a074
[0.5.1]: https://github.com/Taicicaks01/lokana/commit/5e10df6
[0.5.0]: https://github.com/Taicicaks01/lokana/commit/1ccb9d6
[0.4.0]: https://github.com/Taicicaks01/lokana/commit/3344d88
[0.3.0]: https://github.com/Taicicaks01/lokana/commit/79b179d
