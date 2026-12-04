# Concur Automation

Aplikasi lokal untuk mengisi laporan Concur jenis Kegiatan (Trade Fairs & Exhibition) dari file Excel. Laporan berhenti sebagai draf dan tidak pernah dikirim otomatis.

## Prasyarat

- Node.js 20.12 atau lebih baru
- Microsoft Edge (atau Chromium lewat `npm run setup`)
- Akses Concur

## Instalasi

```bash
git clone https://github.com/irhamrizqi93/SIBAPAK.git
cd SIBAPAK
npm install
npm run check
cp .env.example .env
```

## Konfigurasi

Isi file `.env`:

| Variabel | Keterangan |
|---|---|
| `CONCUR_URL` | Alamat halaman utama Concur (wajib) |
| `CONCUR_USERNAME` | Akun login (opsional) |
| `CONCUR_PASSWORD` | Kata sandi (opsional; boleh dikosongkan dan diisi saat login) |
| `SSO_LOGIN` | `true` = login di jendela Edge (Azure SSO), tanpa kata sandi di aplikasi |
| `PORT` | Port aplikasi, default `3000` |
| `BROWSER_CHANNEL` | `msedge` (default), `chrome`, atau `chromium` |
| `SHOW_BROWSER` | `true` untuk menampilkan browser saat berjalan |

## Penggunaan

Cara termudah: double-klik **Mulai Concur Automation.bat**. File ini memasang paket saat pertama kali, memeriksa prasyarat, dan membuka halaman aplikasi.

Atau dari terminal: `npm start`, lalu buka http://127.0.0.1:3000.

Jendela aplikasi harus tetap terbuka selama dipakai. Menutupnya akan menghentikan aplikasi.

Langkah di aplikasi:

1. Klik **Login** (sekali). Jika `SSO_LOGIN=true`, selesaikan Azure SSO di jendela Edge; jika tidak, isi kata sandi di dialog atau dari `.env`.
2. Isi nama laporan, brand, jenis DGA, nama kegiatan, dan bulan kegiatan.
3. Unduh template Excel, isi, unggah, lalu klik **Cek file**.
4. Klik **Mulai isi Concur**. Gunakan opsi coba dulu untuk percobaan tanpa menyimpan.
5. Buka Concur, periksa, unggah dokumen pendukung, lalu kirim sendiri.

## Pengujian

```bash
npm run check
npm test
npm run typecheck
```

## Dokumentasi

- Aturan pelaporan: `Document/Regulasi 2026/`
- Aturan validasi (data): `rules/kegiatan.json`
- Tampilan Concur (acuan): `Document/UIUX Concur Init/`
- Kontribusi: `CONTRIBUTING.md`

## Keamanan

- Kata sandi opsional di `.env` lokal saja. Jangan commit `.env`.
- Sesi login disimpan lokal di `.data/` (gitignored).
- Server hanya di `127.0.0.1`.

## Pemilik

Repository pribadi: [irhamrizqi93/SIBAPAK](https://github.com/irhamrizqi93/SIBAPAK).
