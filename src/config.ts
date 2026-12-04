import path from 'node:path';
import fs from 'node:fs';

export const ROOT = path.resolve(import.meta.dirname, '..');

try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch {
  // .env is optional; real env vars still work
}

const dataDir = path.join(ROOT, '.data');
fs.mkdirSync(dataDir, { recursive: true });

export const config = {
  concurUrl: process.env.CONCUR_URL?.trim() ?? '',
  username: process.env.CONCUR_USERNAME?.trim() ?? '',
  password: process.env.CONCUR_PASSWORD ?? '',
  /** true = login SSO di jendela Edge (tanpa kata sandi di app). */
  ssoLogin: process.env.SSO_LOGIN === 'true',
  port: Number(process.env.PORT ?? 3000),
  channel: process.env.BROWSER_CHANNEL?.trim() || 'msedge',
  showBrowser: process.env.SHOW_BROWSER === 'true',
  dataDir,
  authFile: path.join(dataDir, 'auth.json'),
  profileDir: path.join(dataDir, 'edge-profile'),
  screenDir: path.join(dataDir, 'screens'),
  exploreDir: path.join(dataDir, 'explore'),
  rulesFile: path.join(ROOT, 'rules', 'kegiatan.json'),
  publicDir: path.join(ROOT, 'public'),
};

export function requireConcurUrl(): string {
  if (!config.concurUrl) {
    throw new Error('Alamat Concur belum diatur. Salin .env.example menjadi .env, lalu isi CONCUR_URL.');
  }
  return config.concurUrl;
}

