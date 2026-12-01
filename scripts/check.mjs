#!/usr/bin/env node
/**
 * First-clone / doctor check. Prints Indonesian messages.
 * Never prints CONCUR_USERNAME or CONCUR_PASSWORD.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let errors = 0;
let warnings = 0;

function ok(msg) {
  console.log(`OK  ${msg}`);
}
function warn(msg) {
  warnings += 1;
  console.log(`!!  ${msg}`);
}
function fail(msg) {
  errors += 1;
  console.log(`XX  ${msg}`);
}

function parseEnginesNode(raw) {
  const m = String(raw ?? '').match(/>=\s*(\d+)\.(\d+)/);
  if (!m) return { major: 20, minor: 12 };
  return { major: Number(m[1]), minor: Number(m[2]) };
}

function versionAtLeast(a, b) {
  return a.major > b.major || (a.major === b.major && a.minor >= b.minor);
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const need = parseEnginesNode(pkg.engines?.node);
const have = { major: process.versions.node.split('.').map(Number)[0], minor: process.versions.node.split('.').map(Number)[1] };

if (!versionAtLeast(have, need)) {
  fail(`Node.js ${need.major}.${need.minor}+ diperlukan (sekarang ${process.version}). Unduh LTS dari https://nodejs.org`);
} else {
  ok(`Node.js ${process.version}`);
}

for (const rel of ['package-lock.json', '.env.example']) {
  if (fs.existsSync(path.join(root, rel))) ok(`Ada ${rel}`);
  else fail(`File ${rel} tidak ditemukan`);
}

const envPath = path.join(root, '.env');
if (!fs.existsSync(envPath)) {
  warn('Belum ada .env — salin dari .env.example lalu isi CONCUR_URL');
} else {
  const envText = fs.readFileSync(envPath, 'utf8');
  const urlLine = envText.split(/\r?\n/).find((l) => /^\s*CONCUR_URL\s*=/.test(l) && !/^\s*#/.test(l));
  const urlVal = urlLine ? urlLine.replace(/^\s*CONCUR_URL\s*=\s*/, '').trim() : '';
  if (!urlVal) fail('CONCUR_URL di .env masih kosong');
  else ok('CONCUR_URL di .env terisi');
}

function edgeFound() {
  const candidates = [
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  ].filter(Boolean);
  if (candidates.some((p) => fs.existsSync(p))) return true;
  try {
    execSync('where msedge', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

if (process.platform === 'win32') {
  if (edgeFound()) ok('Microsoft Edge terdeteksi');
  else warn('Microsoft Edge tidak terdeteksi. Pakai BROWSER_CHANNEL=chromium lalu npm run setup, atau pasang Edge.');
} else {
  warn('Deteksi Edge hanya di Windows. Pastikan browser di BROWSER_CHANNEL tersedia.');
}

console.log('');
if (errors) {
  console.log(`Gagal: ${errors} error, ${warnings} peringatan.`);
  process.exit(1);
}
console.log(warnings ? `Lolos dengan ${warnings} peringatan.` : 'Semua cek wajib lolos.');
process.exit(0);
