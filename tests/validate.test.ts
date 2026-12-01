import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { config } from '../src/config';
import { buildTemplate, readEntries } from '../src/excel';
import { parseReportSummaryText } from '../src/concur/flow';
import { checkPrefix, checkReportName, loadRules, parseAmount, parseDate, parseMonth, summarize, validateRows, type RawRow } from '../src/validate';

const rules = loadRules(config.rulesFile);
const now = new Date('2026-11-12T00:00:00Z');
const PREFIX = 'Vayego/Mission/Vayego Festival/Nov';
const base: RawRow = { row: 2, date: '09/11/2026', purpose: 'Konsumsi', city: 'Semarang', amount: 1000000 };
const one = (over: Partial<RawRow> = {}, prefix = PREFIX) => validateRows([{ ...base, ...over }], rules, prefix, now)[0]!;
const pre = (p: Parameters<typeof checkPrefix>[0]) => checkPrefix(p, rules);

describe('parseReportSummaryText', () => {
  it('baca Expenses (n) dan total dari header nama laporan', () => {
    const body = [
      'FA/CJ/Semarang/SHG/Nov 2026 IDR 10,050,000.00',
      'Not Submitted',
      'Cash advance IDR 99,000,000.00',
      'Expenses (6)',
      'IDR 1,000,000.00',
      'Total IDR 10,050,000.00',
    ].join('\n');
    expect(parseReportSummaryText(body, 'FA/CJ/Semarang/SHG/Nov 2026')).toEqual({
      count: 6,
      total: 10_050_000,
    });
  });
  it('laporan kosong', () => {
    expect(parseReportSummaryText('No Expenses\nManually Create Expense')).toEqual({ count: 0, total: 0 });
  });
});

describe('checkReportName', () => {
  it('menerima teks bebas dan 5 segmen', () => {
    expect(checkReportName('FA/CJ/Semarang/November 2026')).toEqual({
      value: 'FA/CJ/Semarang/November 2026',
      changes: [],
      issues: [],
    });
    expect(checkReportName('FA/CJ/Semarang/SHG/Nov 2026').value).toBe('FA/CJ/Semarang/SHG/Nov 2026');
    expect(checkReportName('  laporan uji  ').value).toBe('laporan uji');
  });
  it('menolak kosong', () => {
    expect(checkReportName('').issues[0]?.level).toBe('error');
    expect(checkReportName('   ').issues[0]?.level).toBe('error');
  });
});

describe('parser', () => {
  it('tanggal', () => {
    expect(parseDate('09/11/2026')).toBe('2026-11-09');
    expect(parseDate('2026-11-09')).toBe('2026-11-09');
    expect(parseDate('9 Nov 2026')).toBe('2026-11-09');
    expect(parseDate(new Date('2026-11-09T00:00:00Z'))).toBe('2026-11-09');
    expect(parseDate(46335)).toBe('2026-11-09');
    expect(parseDate('31/02/2026')).toBeNull();
  });
  it('nominal', () => {
    expect(parseAmount('Rp 1.000.000')).toBe(1000000);
    expect(parseAmount('1,000,000.50')).toBe(1000000.5);
    expect(parseAmount('1.000.000,5')).toBe(1000000.5);
    expect(parseAmount('1.000')).toBe(1000);
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount('abc')).toBeNull();
  });
  it('bulan', () => {
    expect(parseMonth('September')).toBe(8);
    expect(parseMonth('Agu')).toBe(7);
    expect(parseMonth('Des')).toBe(11);
    expect(parseMonth('xyz')).toBeNull();
  });
});

describe('checkPrefix (kotak isian UI)', () => {
  it('merakit Brand/DGA/Kegiatan/Month dan mengisi brand dari kegiatan', () => {
    const r = pre({ brand: '', dga: 'Mission', kegiatan: 'Vayego Festival', month: 'Nov' });
    expect(r.value).toBe('Vayego/Mission/Vayego Festival/Nov');
    expect(r.changes.map((c) => c.field)).toContain('brand');
  });
  it('sudah benar tidak ada koreksi', () => {
    const r = pre({ brand: 'Vayego', dga: 'Mission', kegiatan: 'Vayego Festival', month: 'Nov' });
    expect(r.changes).toEqual([]);
    expect(r.issues).toEqual([]);
  });
  it('contoh PDF: Sept, alias SFED, brand sendiri hanya warning', () => {
    const r = pre({ brand: 'Council Complete', dga: 'reg', kegiatan: 'sfed', month: 'September' });
    expect(r.value).toBe('Council Complete/Reg/SFED/Sept');
    expect(r.issues.some((i) => i.level === 'warning' && i.field === 'brand')).toBe(true);
    expect(r.issues.some((i) => i.level === 'error')).toBe(false);
  });
  it('nama brand lengkap tabel dikoreksi ke brand BP', () => {
    expect(pre({ brand: 'Anakan Super Vayego', dga: 'Mission', kegiatan: 'Vayego Festival', month: 'Nov' }).prefix.brand).toBe('Vayego');
  });
  it('kegiatan tidak dikenal tanpa brand = error; dengan brand = warning', () => {
    expect(pre({ dga: 'Reg', kegiatan: 'Acara Baru', month: 'Nov' }).issues.some((i) => i.field === 'brand' && i.level === 'error')).toBe(true);
    const r = pre({ brand: 'Nativo', dga: 'Reg', kegiatan: 'Acara Baru', month: 'Nov' });
    expect(r.value).toBe('Nativo/Reg/Acara Baru/Nov');
    expect(r.issues.every((i) => i.level === 'warning')).toBe(true);
  });
  it('DGA free text diterima; error hanya jika kosong / bulan salah', () => {
    expect(pre({ brand: 'Vayego', dga: 'blf', kegiatan: 'Vayego Festival', month: 'Nov' }).value).toBe('Vayego/blf/Vayego Festival/Nov');
    expect(pre({ brand: 'Vayego', dga: 'Reg', kegiatan: 'Vayego Festival', month: 'xyz' }).issues.map((i) => i.field)).toContain('month');
    const empty = pre({});
    expect(empty.value).toBe('');
    expect(empty.issues.map((i) => i.field)).toEqual(expect.arrayContaining(['kegiatan', 'brand', 'dga', 'month']));
  });
  it('slash dalam segmen diganti agar format tidak rusak', () => {
    expect(pre({ brand: 'A/B', dga: 'Reg', kegiatan: 'Vayego Festival', month: 'Nov' }).value).toBe('A-B/Reg/Vayego Festival/Nov');
  });
});

describe('validateRows (dari Excel)', () => {
  it('Business Purpose = prefix UI + tujuan dari Excel', () => {
    const r = one();
    expect(r.status).toBe('ok');
    expect(r.item?.businessPurpose).toBe('Vayego/Mission/Vayego Festival/Nov/Konsumsi');
    expect(r.item?.expenseType).toBe('Trade Fairs & Exhibition / Entry Fees / Material');
  });
  it('normalisasi nominal dan kota', () => {
    const r = one({ amount: 'Rp 1.500.000', city: 'semarang' });
    expect(r.status).toBe('corrected');
    expect(r.item?.amount).toBe(1500000);
    expect(r.item?.city).toBe('Semarang');
  });
  it('error untuk nominal 0, tanggal salah, kolom wajib kosong', () => {
    expect(one({ amount: 0 }).issues.map((i) => i.field)).toContain('amount');
    expect(one({ date: 'bukan tanggal' }).issues.map((i) => i.field)).toContain('date');
    const empty = one({ purpose: '', city: '' });
    expect(empty.issues.map((i) => i.field)).toEqual(expect.arrayContaining(['purpose', 'city']));
    expect(empty.item).toBeNull();
  });
  it('warning untuk nota lebih dari 14 hari', () => {
    const r = one({ date: '01/10/2026' });
    expect(r.issues.some((i) => i.level === 'warning' && i.field === 'date')).toBe(true);
    expect(r.status).not.toBe('error');
  });
  it('slash di tujuan diganti', () => {
    expect(one({ purpose: 'Konsumsi / Snack' }).item?.businessPurpose).toBe(`${PREFIX}/Konsumsi-Snack`);
  });
  it('prefix kosong: item tetap divalidasi tetapi tanpa Business Purpose', () => {
    expect(one({}, '').item?.businessPurpose).toBe('');
  });
  it('summarize', () => {
    expect(summarize([]).canRun).toBe(false);
    expect(summarize(validateRows([base], rules, PREFIX, now)).canRun).toBe(true);
  });
});

describe('excel', () => {
  it('template valid dan bisa dibaca kembali', async () => {
    const tpl = await buildTemplate(rules);
    expect(await readEntries(tpl)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(tpl as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Entries')!;
    ['Konsumsi', 'Warung A', 'semarang', 'Rp 1.500.000'].forEach((v, i) => (ws.getCell(2, i + 2).value = v));
    ws.getCell(2, 1).value = new Date('2026-11-09T00:00:00Z');
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const rows = await readEntries(buf);
    expect(rows).toHaveLength(1);
    const res = validateRows(rows, rules, PREFIX, now)[0]!;
    expect(res.item?.businessPurpose).toBe('Vayego/Mission/Vayego Festival/Nov/Konsumsi');
    expect(res.item?.amount).toBe(1500000);
    expect(res.item?.city).toBe('Semarang');
  });
  it('kolom wajib hilang -> pesan jelas', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('Entries').addRow(['Foo']);
    await expect(readEntries(Buffer.from(await wb.xlsx.writeBuffer()))).rejects.toThrow(/Kolom wajib/);
  });
});
