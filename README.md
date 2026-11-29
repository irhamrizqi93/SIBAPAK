# Concur Automation (Kegiatan)

Buat expense report Concur dari Excel. Aplikasi lokal dengan UI sederhana: kamu isi **Report Name**, upload **Excel per item**, sistem memvalidasi dan mengoreksi otomatis sesuai aturan Concur SFA, lalu Playwright mengisi Concur sampai status **Not Submitted (Draft)**.

- Tidak pernah menekan Submit (dijaga di kode, lihat `click()` di `src/concur/flow.ts`).
- Berjalan di laptop masing-masing. Tidak ada password di repo atau server; yang disimpan hanya cookie sesi di `.data/` (gitignored).
- Fase 1: jenis **Kegiatan** (Trade Fairs & Exhibition). MER menyusul.

## Mulai cepat

Butuh Node 20.12+ dan Microsoft Edge (sudah ada di Windows).

```bash
git clone <url-repo> && cd concur-automation
npm install
cp .env.example .env        # isi CONCUR_URL dengan URL home Concur Bayer
npm start                   # buka http://127.0.0.1:3000
```

1. Klik **Login SSO** (sekali). Browser terbuka, selesaikan SSO/MFA sampai home Concur. Sesi tersimpan.
2. Isi **Report Name**, contoh `FA/CJ/Semarang/November 2026`, lalu kotak **Brand / Jenis DGA / Nama Kegiatan / Actual Month**. Brand terisi otomatis dari kegiatan. Kotak ini membentuk awal Business Purpose untuk semua item, contoh `Vayego/Mission/Vayego Festival/Sept`.
3. **Download template**, isi per item (Tanggal Nota, **Tujuan Transaksi**, Vendor, Kota, Nominal), upload, klik **Periksa**. Business Purpose di Concur = kotak di atas + `/` + Tujuan Transaksi dari Excel. Perbaiki baris `error`; baris `dikoreksi` menampilkan before dan after.
4. **Jalankan**. Coba **Dry run** dulu (mengisi item pertama tanpa menyimpan) dan **Tampilkan browser** untuk melihat prosesnya.
5. Buka Concur, review, upload dokumen pendukung, lalu Submit manual.

Browser lain: set `BROWSER_CHANNEL=chrome`, atau `chromium` lalu `npm run setup`.

## Aturan yang divalidasi

Sumber: `Document/Regulasi 2026/Concur SFA Reporting 2026-2027 way forwards.pdf` (hal. 6-10). Aturan ada di `rules/kegiatan.json` dan `src/validate.ts`.

| Aturan | Perlakuan |
|---|---|
| Report name `FA/Squad/Territory/Bulan Tahun` | Dinormalisasi (huruf besar/kecil, spasi, bulan Indonesia); salah format = error |
| Expense Type `Trade Fairs & Exhibition / Entry Fees / Material` | Otomatis |
| Business Purpose `Brand/Jenis DGA/Nama Kegiatan/Actual Month/Tujuan` | Empat bagian pertama dari kotak di UI, `Tujuan` dari Excel |
| Jenis DGA: Reg, Mission, Comm | Dropdown; alias dikoreksi; lainnya error |
| Brand diturunkan dari kegiatan; 1 brand per kegiatan | Kosong diisi otomatis; beda dari acuan tabel = warning (nilai kamu dipakai). Satu run = satu kegiatan, jadi otomatis 1 brand |
| Actual Month | Dropdown (default bulan berjalan); "September" jadi `Sept` |
| Tanggal, Nominal | `dd/mm/yyyy`, serial Excel, `Rp 1.000.000`, dll. dinormalisasi |
| Settlement maksimal 14 hari | Warning, tidak memblokir |
| Allocate cost center | Tidak dilakukan |

Catatan asumsi: contoh PDF memakai brand `Vayego` (bukan "Anakan Super Vayego" dari tabel hal. 9), jadi `rules/kegiatan.json` memakai `Vayego` dan nama panjang menjadi alias. Ubah file itu bila acuan berbeda.

## Verifikasi selector (penting saat pertama kali)

Selector di `src/concur/selectors.ts` disusun dari screenshot di `Document/UIUX Concur Init` dan diuji terhadap tiruan UI (`tests/fixtures/mock-concur.html`), belum terhadap Concur nyata. Langkah verifikasi:

1. `npm run login`, lalu `npm run explore`.
2. Klik manual sampai tiap layar (Create Report, dialog Itinerary, Manually Create Expense, form New Expense, menu Save and Add Another), tekan Enter di terminal untuk menyimpan ARIA snapshot (semua frame) dan screenshot ke `.data/explore/`.
3. Cocokkan dengan `selectors.ts` (satu-satunya tempat locator). Lalu `npm start`, jalankan **Dry run** dengan **Tampilkan browser**.

Jika gagal saat Run, screenshot disimpan di `.data/screens/`.

## Struktur

```
rules/kegiatan.json     aturan sebagai data (tabel kegiatan-brand, DGA, batas hari)
src/validate.ts         validasi + auto-correct: report name, prefix Business Purpose, baris Excel
src/excel.ts            baca Excel + buat template dari rules
src/concur/             session (login), selectors, flow (isi form)
src/run.ts              orkestrasi + event progres
src/server.ts           Fastify (127.0.0.1 saja) + UI di public/
tests/                  npm test (aturan, Excel, dan flow terhadap mock)
```

Perintah: `npm start`, `npm run login`, `npm run explore`, `npm test`, `npm run typecheck`.

## Catatan

- Tidak ada dokumentasi Bayer yang ditemukan tentang API Concur karyawan atau kebijakan otomasi UI. Konfirmasi ke Concur Technical Team / IT security sebelum dipakai luas.
- Sesi SSO kedaluwarsa: klik **Login SSO** lagi.
- Jangan commit `.env` atau `.data/` (sudah di `.gitignore`).
