import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { config } from './config';
import { login, openSession } from './concur/session';

/**
 * npm run login   : login kata sandi + 2FA tanpa jendela, simpan sesi.
 * npm run explore : buka Concur dengan sesi tersimpan (browser terlihat). Klik sendiri
 *                   sampai halaman yang ingin dipelajari, lalu tekan Enter di terminal untuk
 *                   menyimpan ARIA snapshot (semua frame) + screenshot ke .data/explore/.
 *                   Ketik "q" lalu Enter untuk selesai.
 */
async function explore(): Promise<void> {
  const s = await openSession(false);
  fs.mkdirSync(config.exploreDir, { recursive: true });
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let n = 0;
  console.log('Browser terbuka. Enter = simpan snapshot halaman saat ini, q = keluar.');
  try {
    for (;;) {
      const answer = (await rl.question(`[${n + 1}] > `)).trim().toLowerCase();
      if (answer === 'q') break;
      n++;
      const base = path.join(config.exploreDir, String(n).padStart(2, '0'));
      await s.page.screenshot({ path: `${base}.png`, fullPage: true });
      const parts: string[] = [];
      for (const frame of s.page.frames()) {
        const yaml = await frame.locator('body').ariaSnapshot().catch(() => '(tidak bisa dibaca)');
        parts.push(`# frame: ${frame.url()}\n${yaml}`);
      }
      fs.writeFileSync(`${base}.aria.yml`, parts.join('\n\n'));
      console.log(`Tersimpan: ${base}.png dan ${base}.aria.yml`);
    }
  } finally {
    rl.close();
    await s.close();
  }
}

/** Tanya satu baris di terminal. `hidden` = ketikan tidak ditampilkan (untuk kata sandi). */
async function ask(prompt: string, hidden = false): Promise<string> {
  const muted = { write: (s: string) => (hidden ? true : process.stdout.write(s)) };
  const rl = readline.createInterface({ input: process.stdin, output: muted as unknown as NodeJS.WritableStream, terminal: true });
  process.stdout.write(prompt);
  try {
    return (await rl.question('')).trim();
  } finally {
    rl.close();
    if (hidden) process.stdout.write('\n');
  }
}

const cmd = process.argv[2];
try {
  if (cmd === 'login') {
    const password = config.password || (await ask('Kata sandi Bayer (tidak disimpan): ', true));
    await login({
      password,
      say: (message) => console.log(message),
      askCode: () => ask('Kode 2FA: '),
    });
    console.log('Sesi tersimpan.');
  } else if (cmd === 'explore') {
    await explore();
  } else {
    console.log('Pemakaian: npm run login | npm run explore');
    process.exitCode = 1;
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
