# Contributing

## Setup

```bash
git clone https://github.com/irhamrizqi93/SIBAPAK.git
cd SIBAPAK
npm install
npm run check
cp .env.example .env
```

Isi `CONCUR_URL` di `.env`. Username/password opsional.

## Sebelum pull request

```bash
npm test
npm run typecheck
```

## Jangan commit

- `.env`, `.data/`, `Document/session/`
- Kata sandi atau cookie sesi

## Aturan penting

- Aplikasi tidak pernah Submit laporan Concur. Jangan menambah klik Submit.
- Pesan ke pengguna akhir: Bahasa Indonesia yang sederhana.
- Diskusi pengembangan: `Document/session/` (gitignored), bukan README.
