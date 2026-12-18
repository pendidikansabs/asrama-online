# Asrama Online Al-Qur'an Sulthon Aulia Boarding School

Website streaming statis untuk GitHub Pages. Video dari YouTube, hanya bisa diputar pada jam sesi (pagi, siang, malam).

## Deploy ke GitHub Pages
1. Buat repository baru di GitHub (misal `asrama-online`), lalu upload semua file di folder ini ke branch `main`.
2. Buka Settings, lalu Pages. Pilih Source: Deploy from a branch, Branch: `main`, folder `/ (root)`. Simpan.
3. Tunggu 1 sampai 2 menit. Alamat website: `https://USERNAME.github.io/asrama-online/`

## Mengubah jadwal dan video
Buka `.../admin.html`, isi username, nama repository, dan token, lalu klik Muat data. Ubah jam, hari, dan daftar video, lalu Simpan ke GitHub.

Membuat token: GitHub, Settings, Developer settings, Fine-grained tokens. Pilih hanya repository ini, izin Contents: Read and write.

Alternatif tanpa token: edit `data.json` langsung di GitHub.

## Catatan keamanan
- Jam sesi dicek di browser memakai jam server GitHub (bukan jam HP pengguna), dan pemutaran berhenti otomatis saat sesi habis.
- Karena website statis, kunci waktu ini tidak mutlak: orang teknis yang membuka `data.json` bisa melihat link video. Agar link tidak bisa dibuka di luar jadwal, atur video YouTube sebagai Unlisted (tidak publik).
- Halaman admin hanya berfungsi dengan token. Jangan bagikan token.
