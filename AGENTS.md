# Panduan untuk agent AI

Aplikasi lokal: isi laporan Kegiatan di SAP Concur dari file Excel, berhenti di status Draft. Aplikasi tidak pernah mengirim (Submit) laporan.

## Peta file

| Path | Isi |
|------|-----|
| `src/server.ts` | Server Fastify (127.0.0.1). Route: `/api/state`, `/api/template`, `/api/preview`, `/api/run`, `/api/login`, `/api/login/code`, `/api/events` |
| `src/run.ts` | Job per proses (login, run). Event ke UI lewat SSE |
| `src/validate.ts` | Aturan nama laporan, prefix Business Purpose, validasi baris Excel |
| `src/excel.ts` | Baca Excel dan buat template |
| `src/config.ts` | Membaca `.env` dan path folder `.data/` |
| `src/cli.ts` | `npm run login` dan `npm run explore` |
| `src/concur/session.ts` | Login (password + 2FA, headless) dan buka sesi dengan profil Edge di `.data/edge-profile` |
| `src/concur/flow.ts` | Alur Concur: buat laporan, Add Expense, isi form. `click()` menolak elemen Submit |
| `src/concur/selectors.ts` | **Semua** selector Concur dan Microsoft. Ubah di sini saja jika tampilan berubah |
| `rules/kegiatan.json` | Aturan Kegiatan: jenis DGA, daftar kegiatan dan brand, mata uang, batas hari |
| `public/` | UI (HTML, JS, CSS tanpa framework). Elemen dibuat dengan DOM, bukan innerHTML |
| `tests/` | Tes validasi, tes flow dan login terhadap mock (`fixtures/`). Tidak menyentuh Concur asli |
| `Mulai Concur Automation.bat` | Launcher Windows (cek Node, `npm install`, buat `.env`, jalankan server) |
| `Document/UIUX Concur Init/` | Screenshot UI Concur (referensi awal; UI sekarang sudah berubah sebagian) |
| `Document/Regulasi 2026/` | PDF aturan Concur (halaman 6-10 untuk Kegiatan) |
| `Document/session/` | Log sesi pengembangan. **Gitignored**, bukan untuk README |

## Perintah

- `npm start`: jalankan server di `http://127.0.0.1:3000`
- `npm run login`: login sekali dari terminal
- `npm test`: semua tes (membutuhkan Edge; tes browser dilewati jika tidak ada)
- `npm run typecheck`: cek tipe TypeScript

## Aturan yang harus dijaga

1. **Jangan pernah mengklik Submit.** Semua klik lewat `click()` di `flow.ts`. Jangan tambah klik langsung ke `locator.click()`.
2. **Kredensial hanya di `.env`** (`CONCUR_USERNAME`, `CONCUR_PASSWORD`, gitignored). Jangan tulis password ke log, pesan UI, atau file lain. Password dari UI hanya di memori.
3. **Sesi di `.data/`** (gitignored): profil Edge dan `auth.json`. Cookie sesi Concur dipulihkan dari `auth.json` saat dibuka.
4. **Pesan ke user dalam Bahasa Indonesia yang sederhana.** Pengguna bukan developer.
5. **README** mengikuti standar Bayer: singkat, tanpa diskusi atau detail implementasi. Diskusi pengembangan masuk ke `Document/session/`.
6. **Tambah selector**: cari dulu dengan `ariaSnapshot` (teks), bukan screenshot, supaya hemat token.

## Mengubah sesuatu

- Aturan kegiatan, daftar brand, atau jenis DGA: edit `rules/kegiatan.json`. Tidak perlu ubah kode.
- Selector Concur berubah: edit `src/concur/selectors.ts`, lalu jalankan `npm test`.
- Urutan langkah isi Concur: `src/concur/flow.ts`.
- Teks UI: `public/index.html` dan `public/app.js`.
- Status pengembangan dan langkah berikutnya: lihat `Document/session/progress.md` (lokal).
