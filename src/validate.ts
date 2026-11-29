import fs from 'node:fs';

/* ---------- Types ---------- */

export interface Activity {
  name: string;
  brand: string | null;
  brandAliases?: string[];
  aliases?: string[];
  group: string;
}

export interface Rules {
  expenseType: string;
  currency: string;
  maxSubmitDays: number;
  dga: Record<string, string[]>;
  activities: Activity[];
  supportingDocs: string[];
}

export interface RawRow {
  row: number; // nomor baris di Excel
  date?: unknown;
  purpose?: unknown;
  vendor?: unknown;
  city?: unknown;
  amount?: unknown;
  currency?: unknown;
}

/** Bagian tetap Business Purpose per run, diisi di UI: Brand/Jenis DGA/Nama Kegiatan/Actual Month. */
export interface Prefix {
  brand: string;
  dga: string;
  kegiatan: string;
  month: string;
}
export interface PrefixCheck extends FieldCheck {
  prefix: Prefix;
}

export interface Item {
  date: string; // YYYY-MM-DD
  purpose: string;
  vendor: string;
  city: string;
  amount: number;
  currency: string;
  expenseType: string;
  businessPurpose: string;
}

export interface Issue {
  level: 'error' | 'warning';
  field: string;
  message: string;
}
export interface Change {
  field: string;
  from: string;
  to: string;
}
export interface RowResult {
  row: number;
  status: 'ok' | 'corrected' | 'error';
  item: Item | null;
  changes: Change[];
  issues: Issue[];
}
export interface FieldCheck {
  value: string;
  changes: Change[];
  issues: Issue[];
}

export function loadRules(file: string): Rules {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Rules;
}

/* ---------- Helpers ---------- */

export const MONTH_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_ID = ['januari', 'februari', 'maret', 'april', 'mei', 'juni', 'juli', 'agustus', 'september', 'oktober', 'november', 'desember'];

const str = (v: unknown): string => (v == null || v instanceof Date ? '' : String(v)).replace(/\s+/g, ' ').trim();
const key = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const pad = (n: number): string => String(n).padStart(2, '0');

/** Hanya ubah kapitalisasi jika user menulis seluruhnya huruf kecil atau seluruhnya huruf besar. */
function titleCaseIfUniform(s: string): string {
  if (s !== s.toLowerCase() && s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

/** Index bulan 0-11 dari nama Inggris/Indonesia, singkatan, atau angka 1-12. */
export function parseMonth(input: string): number | null {
  const s = input.toLowerCase().replace(/\./g, '').trim();
  if (!s) return null;
  if (/^\d{1,2}$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= 12 ? n - 1 : null;
  }
  for (let i = 0; i < 12; i++) {
    const names = [MONTH_FULL[i]!.toLowerCase(), MONTH_ID[i]!, MONTH_LABEL[i]!.toLowerCase()];
    if (names.includes(s) || names.some((n) => n.slice(0, 3) === s)) return i;
  }
  if (s === 'agt' || s === 'agu') return 7;
  if (s === 'okt') return 9;
  if (s === 'des') return 11;
  return null;
}

function isoFromParts(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Terima Date (exceljs), serial Excel, ISO, dd/mm/yyyy, atau "9 Nov 2026". Hasil YYYY-MM-DD. */
export function parseDate(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'number') return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86_400_000).toISOString().slice(0, 10);
  const s = str(v);
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(s);
  if (m) return isoFromParts(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (m) return isoFromParts(m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]), Number(m[2]), Number(m[1]));
  m = /^(\d{1,2}) ([A-Za-z.]+) (\d{4})$/.exec(s);
  if (m) {
    const mi = parseMonth(m[2]!);
    return mi == null ? null : isoFromParts(Number(m[3]), mi + 1, Number(m[1]));
  }
  return null;
}

/** "Rp 1.000.000", "1,000,000.50", "1.000.000,5", 1000000 -> number. */
export function parseAmount(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = str(v).replace(/rp\.?|idr/gi, '').replace(/\s/g, '');
  if (!/^-?[\d.,]+$/.test(s)) return null;
  const dots = (s.match(/\./g) ?? []).length;
  const commas = (s.match(/,/g) ?? []).length;
  if (dots && commas) {
    const dec = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    const thousands = dec === '.' ? ',' : '.';
    s = s.split(thousands).join('').replace(dec, '.');
  } else if (dots + commas > 1) {
    s = s.replace(/[.,]/g, '');
  } else if (dots + commas === 1) {
    const sep = dots ? '.' : ',';
    const [before = '', after = ''] = s.split(sep);
    const isThousands = after.length === 3 && before.replace('-', '').length >= 1 && before.replace('-', '').length <= 3;
    s = isThousands ? before + after : `${before}.${after}`;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/* ---------- Report name ---------- */

export function checkReportName(input: string): FieldCheck {
  const raw = str(input);
  const changes: Change[] = [];
  const issues: Issue[] = [];
  const fail = (message: string): FieldCheck => ({ value: raw, changes: [], issues: [{ level: 'error', field: 'reportName', message }] });

  const parts = raw.split('/').map((p) => p.trim());
  if (parts.length !== 4) return fail('Format harus FA/Squad/Territory/Bulan Tahun, contoh FA/CJ/Semarang/Nov 2026.');
  const [fa = '', squad = '', territory = '', period = ''] = parts;
  if (fa.toUpperCase() !== 'FA') return fail('Report name harus diawali "FA/".');
  if (!/^[A-Za-z]{2,3}$/.test(squad)) return fail('Squad harus 2-3 huruf, contoh CJ, EJ, NS.');
  if (!territory) return fail('Territory wajib diisi.');
  const pm = /^([A-Za-z.]+)\s+(\d{4})$/.exec(period);
  const mi = pm ? parseMonth(pm[1]!) : null;
  if (!pm || mi == null) return fail('Bagian terakhir harus "Bulan Tahun", contoh January 2026.');

  const value = `FA/${squad.toUpperCase()}/${titleCaseIfUniform(territory)}/${MONTH_FULL[mi]} ${pm[2]}`;
  if (value !== raw) changes.push({ field: 'reportName', from: raw, to: value });
  return { value, changes, issues };
}

/* ---------- Prefix Business Purpose (diisi di UI) ---------- */

export function checkPrefix(input: Partial<Record<keyof Prefix, unknown>>, rules: Rules): PrefixCheck {
  const changes: Change[] = [];
  const issues: Issue[] = [];
  const err = (field: string, message: string) => issues.push({ level: 'error', field, message });
  const warn = (field: string, message: string) => issues.push({ level: 'warning', field, message });
  const set = (field: string, from: string, to: string): string => {
    if (from !== to) changes.push({ field, from, to });
    return to;
  };

  // Nama kegiatan -> acuan brand
  const kegiatanIn = str(input.kegiatan);
  let kegiatan = kegiatanIn;
  let activity: Activity | undefined;
  if (!kegiatanIn) err('kegiatan', 'Nama kegiatan wajib diisi.');
  else {
    const k = key(kegiatanIn);
    for (const a of rules.activities) {
      const hit = [a.name, ...(a.aliases ?? [])].find((n) => key(n) === k);
      if (hit) {
        activity = a;
        kegiatan = set('kegiatan', kegiatanIn, hit);
        break;
      }
    }
    if (!activity) warn('kegiatan', `"${kegiatanIn}" tidak ada di daftar kegiatan; brand tidak terisi otomatis, isi sendiri.`);
  }

  // Brand (1 brand per kegiatan)
  const brandIn = str(input.brand);
  let brand = brandIn;
  const refBrand = activity?.brand ?? null;
  if (refBrand) {
    const matches = (b: string) => key(b) === key(refBrand) || (activity?.brandAliases ?? []).some((x) => key(x) === key(b));
    if (!brandIn || matches(brandIn)) brand = set('brand', brandIn, refBrand);
    else warn('brand', `Brand "${brandIn}" berbeda dari acuan untuk ${activity!.name} ("${refBrand}"). Isian Anda yang dipakai.`);
  } else if (!brandIn) err('brand', 'Brand wajib diisi (kegiatan ini tidak punya brand acuan).');
  else brand = set('brand', brandIn, titleCaseIfUniform(brandIn));

  // Jenis DGA
  const dgaIn = str(input.dga);
  let dga = dgaIn;
  const dgaHit = Object.entries(rules.dga).find(([canon, aliases]) => [canon, ...aliases].some((n) => key(n) === key(dgaIn)));
  const dgaList = Object.keys(rules.dga).join(', ');
  if (!dgaIn) err('dga', `Jenis DGA wajib diisi (${dgaList}).`);
  else if (!dgaHit) err('dga', `Jenis DGA "${dgaIn}" tidak dikenal. Isi salah satu: ${dgaList}.`);
  else dga = set('dga', dgaIn, dgaHit[0]);

  // Actual month
  const monthIn = str(input.month);
  let month = monthIn;
  const mi = monthIn ? parseMonth(monthIn) : null;
  if (!monthIn) err('month', 'Actual Month wajib dipilih.');
  else if (mi == null) err('month', `Bulan "${monthIn}" tidak dikenali.`);
  else month = set('month', monthIn, MONTH_LABEL[mi]!);

  const prefix: Prefix = { brand, dga, kegiatan, month };
  const hasError = issues.some((i) => i.level === 'error');
  const value = hasError ? '' : [brand, dga, kegiatan, month].map((s) => s.replace(/\//g, '-')).join('/');
  return { value, prefix, changes, issues };
}

/* ---------- Rows (dari Excel) ---------- */

/** `prefix` = hasil checkPrefix().value; kosong jika prefix belum valid (item tetap divalidasi). */
export function validateRows(rows: RawRow[], rules: Rules, prefix: string, now: Date = new Date()): RowResult[] {
  return rows.map((r) => validateRow(r, rules, prefix, now));
}

function validateRow(r: RawRow, rules: Rules, prefix: string, now: Date): RowResult {
  const changes: Change[] = [];
  const issues: Issue[] = [];
  const err = (field: string, message: string) => issues.push({ level: 'error', field, message });
  const warn = (field: string, message: string) => issues.push({ level: 'warning', field, message });
  const set = (field: string, from: string, to: string): string => {
    if (from !== to) changes.push({ field, from, to });
    return to;
  };

  // Tanggal nota
  const date = parseDate(r.date);
  if (!date) err('date', 'Tanggal nota kosong atau tidak valid (pakai dd/mm/yyyy).');
  else {
    const diffDays = Math.floor((now.getTime() - Date.parse(date)) / 86_400_000);
    if (diffDays < 0) warn('date', 'Tanggal nota di masa depan.');
    else if (diffDays > rules.maxSubmitDays) warn('date', `Nota sudah lebih dari ${rules.maxSubmitDays} hari. Laporan kegiatan harus dikirim maksimal ${rules.maxSubmitDays} hari setelah kegiatan.`);
  }

  // Tujuan transaksi; "/" memisahkan segmen Business Purpose sehingga tidak boleh ada di dalamnya
  const purposeIn = str(r.purpose);
  let purpose = purposeIn;
  if (!purposeIn) err('purpose', 'Tujuan transaksi wajib diisi (mis. Konsumsi, Sewa Tenda).');
  else purpose = set('purpose', purposeIn, purposeIn.replace(/\s*\/\s*/g, '-'));

  // Kota
  const cityIn = str(r.city);
  let city = cityIn;
  if (!cityIn) err('city', 'Kota/kabupaten kegiatan wajib diisi.');
  else city = set('city', cityIn, titleCaseIfUniform(cityIn));

  // Nominal
  const amountParsed = parseAmount(r.amount);
  let amount = 0;
  if (amountParsed == null || amountParsed <= 0) err('amount', 'Nominal kosong, bukan angka, atau tidak lebih dari 0.');
  else {
    amount = Math.round(amountParsed * 100) / 100;
    if (str(r.amount) !== '' && typeof r.amount !== 'number' && String(amount) !== str(r.amount)) set('amount', str(r.amount), String(amount));
  }

  // Mata uang
  const currencyIn = str(r.currency);
  let currency = rules.currency;
  if (currencyIn) {
    if (!/^[A-Za-z]{3}$/.test(currencyIn)) err('currency', `Mata uang "${currencyIn}" tidak valid (3 huruf, mis. IDR).`);
    else {
      currency = set('currency', currencyIn, currencyIn.toUpperCase());
      if (currency !== rules.currency) warn('currency', `Mata uang bukan ${rules.currency}.`);
    }
  }

  const businessPurpose = prefix && purpose ? `${prefix}/${purpose}` : '';
  if (businessPurpose.length > 500) err('purpose', 'Business Purpose melebihi 500 karakter.');

  const hasError = issues.some((i) => i.level === 'error');
  return {
    row: r.row,
    status: hasError ? 'error' : changes.length ? 'corrected' : 'ok',
    item: hasError ? null : { date: date!, purpose, vendor: str(r.vendor), city, amount, currency, expenseType: rules.expenseType, businessPurpose },
    changes,
    issues,
  };
}

export interface Summary {
  total: number;
  ok: number;
  corrected: number;
  error: number;
  canRun: boolean;
}

export function summarize(results: RowResult[]): Summary {
  const count = (s: RowResult['status']) => results.filter((r) => r.status === s).length;
  return { total: results.length, ok: count('ok'), corrected: count('corrected'), error: count('error'), canRun: results.length > 0 && count('error') === 0 };
}
