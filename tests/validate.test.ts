import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { config } from '../src/config';
import { buildTemplate, readEntries } from '../src/excel';
import { checkReportName, loadRules, parseAmount, parseDate, parseMonth, summarize, validateRows, type RawRow } from '../src/validate';

const rules = loadRules(config.rulesFile);
const now = new Date('2026-11-12T00:00:00Z');
const base: RawRow = { row: 2, date: '09/11/2026', kegiatan: 'Vayego Festival', dga: 'Mission', purpose: 'Konsumsi', city: 'Semarang', amount: 1000000 };
const one = (over: Partial<RawRow> = {}) => validateRows([{ ...base, ...over }], rules, now)[0]!;

describe('checkReportName', () => {
  it('menerima format benar', () => {
    const r = checkReportName('FA/CJ/Semarang/Nov 2026'.replace('Nov', 'November'));
    expect(r.issues).toEqual([]);
    expect(r.changes).toEqual([]);
  });
  it('auto-correct spasi, huruf besar-kecil, bulan Indonesia', () => {
    const r = checkReportName(' fa / ej / kediri / januari 2026 ');
    expect(r.value).toBe('FA/EJ/Kediri/January 2026');
    expect(r.changes).toHaveLength(1);
  });
  it('menolak format salah', () => {
    expect(checkReportName('Semarang Nov 2026').issues[0]?.level).toBe('error');
    expect(checkReportName('XX/CJ/Semarang/November 2026').issues[0]?.level).toBe('error');
    expect(checkReportName('FA/CJ/Semarang/Foo 2026').issues[0]?.level).toBe('error');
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

describe('validateRows', () => {
  it('merakit Business Purpose dan mengisi brand dari kegiatan', () => {
    const r = one();
    expect(r.status).toBe('corrected');
    expect(r.item?.businessPurpose).toBe('Vayego/Mission/Vayego Festival/Nov/Konsumsi');
    expect(r.item?.expenseType).toBe('Trade Fairs & Exhibition / Entry Fees / Material');
    expect(r.changes.map((c) => c.field)).toEqual(expect.arrayContaining(['brand', 'month']));
  });
  it('baris sudah benar berstatus ok', () => {
    const r = one({ brand: 'Vayego', month: 'Nov' });
    expect(r.status).toBe('ok');
  });
  it('contoh PDF: Sept dan alias SFED dengan brand sendiri hanya warning', () => {
    const r = one({ brand: 'Council Complete', dga: 'reg', kegiatan: 'sfed', month: 'September', purpose: 'Hadiah' });
    expect(r.status).toBe('corrected');
    expect(r.item?.businessPurpose).toBe('Council Complete/Reg/SFED/Sept/Hadiah');
    expect(r.issues.some((i) => i.level === 'warning' && i.field === 'brand')).toBe(true);
  });
  it('nama brand lengkap tabel dikoreksi ke brand BP', () => {
    expect(one({ brand: 'Anakan Super Vayego' }).item?.brand).toBe('Vayego');
  });
  it('kegiatan tidak dikenal tanpa brand = error; dengan brand = warning', () => {
    expect(one({ kegiatan: 'Acara Baru' }).status).toBe('error');
    const r = one({ kegiatan: 'Acara Baru', brand: 'Nativo' });
    expect(r.status).toBe('corrected');
    expect(r.issues[0]?.level).toBe('warning');
  });
  it('error untuk DGA salah, nominal 0, tanggal salah, kolom wajib kosong', () => {
    expect(one({ dga: 'Foo' }).issues.map((i) => i.field)).toContain('dga');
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
  it('slash di tujuan diganti agar format tidak rusak', () => {
    expect(one({ purpose: 'Konsumsi / Snack' }).item?.businessPurpose).toBe('Vayego/Mission/Vayego Festival/Nov/Konsumsi-Snack');
  });
  it('satu kegiatan hanya satu brand', () => {
    const res = validateRows([{ ...base, row: 2 }, { ...base, row: 3, brand: 'Ricestar Xtra' }], rules, now);
    expect(res[1]?.status).toBe('error');
    expect(summarize(res).canRun).toBe(false);
  });
  it('summarize', () => {
    expect(summarize([]).canRun).toBe(false);
    expect(summarize(validateRows([base], rules, now)).canRun).toBe(true);
  });
});

describe('excel', () => {
  it('template valid dan bisa dibaca kembali', async () => {
    const tpl = await buildTemplate(rules);
    expect(await readEntries(tpl)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(tpl as unknown as Parameters<typeof wb.xlsx.load>[0]);
    const ws = wb.getWorksheet('Entries')!;
    ws.addRow([new Date('2026-11-09T00:00:00Z'), 'vayego festival', '', 'mission', '', 'Konsumsi', '', 'semarang', 'Rp 1.500.000', '']);
    ws.addRow([]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const rows = await readEntries(buf);
    expect(rows).toHaveLength(1);
    const res = validateRows(rows, rules, now)[0]!;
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
