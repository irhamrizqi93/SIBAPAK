# Concur Automation

Aplikasi lokal untuk mengisi laporan Concur jenis Kegiatan (Trade Fairs & Exhibition) dari file Excel. Laporan berhenti sebagai draf dan tidak pernah dikirim otomatis.

## Prasyarat

- Node.js 20.12 atau lebih baru
- Microsoft Edge
- Akses Concur Bayer

## Instalasi

```bash
git clone <url-repo>
cd concur-automation
npm install
cp .env.example .env
```

## Konfigurasi

Isi file `.env`:

| Variabel | Keterangan |
|---|---|
| `CONCUR_URL` | Alamat halaman utama Concur (wajib) |
| `PORT` | Port aplikasi, default `3000` |
| `BROWSER_CHANNEL` | `msedge` (default), `chrome`, atau `chromium` |
| `SHOW_BROWSER` | `true` untuk menampilkan browser saat berjalan |

## Penggunaan

Cara termudah: double-klik **Mulai Concur Automation.bat**. File ini memasang paket saat pertama kali dan membuka halaman aplikasi otomatis.

Atau dari terminal: `npm start`, lalu buka http://127.0.0.1:3000.

Jendela aplikasi harus tetap terbuka selama dipakai. Menutupnya akan menghentikan aplikasi.

Langkah di aplikasi:

1. Klik **Masuk ke Concur** (sekali, selesaikan login di jendela yang terbuka).
2. Isi nama laporan, brand, jenis DGA, nama kegiatan, dan bulan kegiatan.
3. Unduh template Excel, isi, unggah, lalu klik **Cek file**.
4. Klik **Mulai isi Concur**. Gunakan opsi coba dulu untuk percobaan tanpa menyimpan.
5. Buka Concur, periksa, unggah dokumen pendukung, lalu kirim sendiri.

## Pengujian

```bash
npm test
npm run typecheck
```

## Dokumentasi

- Aturan pelaporan: `Document/Regulasi 2026/`
- Aturan validasi (data): `rules/kegiatan.json`
- Tampilan Concur (acuan): `Document/UIUX Concur Init/`

## Keamanan

- Tidak ada kata sandi yang disimpan. Sesi login disimpan lokal di `.data/`.
- Jangan commit `.env` dan `.data/` (sudah di `.gitignore`).

## Pemilik

TODO: isi nama tim pemilik repository.
