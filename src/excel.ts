import ExcelJS from 'exceljs';
import type { RawRow, Rules } from './validate';

type Field = Exclude<keyof RawRow, 'row'>;

/** Header Excel (dinormalisasi: huruf kecil tanpa simbol) -> field internal. */
const HEADERS: Record<Field, string[]> = {
  date: ['tanggal', 'tanggalnota', 'tanggaltransaksi', 'transactiondate', 'date'],
  brand: ['brand'],
  dga: ['jenisdga', 'dga'],
  kegiatan: ['namakegiatan', 'kegiatan', 'activity'],
  month: ['actualmonth', 'bulanaktual', 'bulan', 'month'],
  purpose: ['tujuantransaksi', 'tujuan', 'purpose'],
  vendor: ['vendor', 'vendorname', 'namavendor'],
  city: ['kota', 'kotakabupaten', 'city', 'cityofpurchase'],
  amount: ['nominal', 'amount', 'jumlah'],
  currency: ['currency', 'matauang'],
};

/** Judul kolom di template (urutan = urutan kolom). */
const TEMPLATE_COLUMNS: { field: Field; title: string; width: number }[] = [
  { field: 'date', title: 'Tanggal Nota', width: 14 },
  { field: 'kegiatan', title: 'Nama Kegiatan', width: 26 },
  { field: 'brand', title: 'Brand', width: 22 },
  { field: 'dga', title: 'Jenis DGA', width: 12 },
  { field: 'month', title: 'Actual Month', width: 14 },
  { field: 'purpose', title: 'Tujuan Transaksi', width: 24 },
  { field: 'vendor', title: 'Vendor', width: 22 },
  { field: 'city', title: 'Kota', width: 18 },
  { field: 'amount', title: 'Nominal', width: 16 },
  { field: 'currency', title: 'Currency', width: 10 },
];

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Ambil nilai sederhana dari sel (richText, formula, hyperlink dibuka). */
function cellValue(v: ExcelJS.CellValue): unknown {
  if (v == null) return undefined;
  if (typeof v === 'object' && !(v instanceof Date)) {
    if ('richText' in v) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return v.result as unknown;
    if ('text' in v) return v.text;
    return undefined;
  }
  return v;
}

export async function readEntries(buffer: Buffer): Promise<RawRow[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.getWorksheet('Entries') ?? wb.worksheets[0];
  if (!ws) throw new Error('File Excel tidak memiliki sheet.');

  const colToField = new Map<number, Field>();
  ws.getRow(1).eachCell((cell, col) => {
    const h = norm(String(cellValue(cell.value) ?? ''));
    const hit = (Object.keys(HEADERS) as Field[]).find((f) => HEADERS[f].includes(h));
    if (hit) colToField.set(col, hit);
  });
  const missing = (['date', 'kegiatan', 'dga', 'purpose', 'city', 'amount'] as Field[]).filter((f) => ![...colToField.values()].includes(f));
  if (missing.length) {
    const titles = missing.map((f) => TEMPLATE_COLUMNS.find((c) => c.field === f)!.title).join(', ');
    throw new Error(`Kolom wajib tidak ditemukan di baris 1: ${titles}. Gunakan template dari tombol Download.`);
  }

  const rows: RawRow[] = [];
  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const raw: RawRow = { row: rowNumber };
    let any = false;
    for (const [col, field] of colToField) {
      const v = cellValue(row.getCell(col).value);
      if (v !== undefined && String(v).trim() !== '') any = true;
      raw[field] = v;
    }
    if (any) rows.push(raw);
  });
  return rows;
}

/** Template dibuat dari rules supaya dropdown selalu sama dengan aturan. */
export async function buildTemplate(rules: Rules): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Entries', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = TEMPLATE_COLUMNS.map((c) => ({ header: c.title, key: c.field, width: c.width }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE9FF' } };

  const lists = wb.addWorksheet('Lists', { state: 'hidden' });
  rules.activities.forEach((a, i) => (lists.getCell(i + 1, 1).value = a.name));
  Object.keys(rules.dga).forEach((d, i) => (lists.getCell(i + 1, 2).value = d));

  const colOf = (f: Field) => TEMPLATE_COLUMNS.findIndex((c) => c.field === f) + 1;
  const MAX = 500;
  for (let r = 2; r <= MAX; r++) {
    ws.getCell(r, colOf('kegiatan')).dataValidation = {
      type: 'list', allowBlank: true, showErrorMessage: false, formulae: [`Lists!$A$1:$A$${rules.activities.length}`],
    };
    ws.getCell(r, colOf('dga')).dataValidation = {
      type: 'list', allowBlank: true, showErrorMessage: true, formulae: [`Lists!$B$1:$B$${Object.keys(rules.dga).length}`],
    };
    ws.getCell(r, colOf('date')).numFmt = 'dd/mm/yyyy';
    ws.getCell(r, colOf('amount')).numFmt = '#,##0';
  }

  const help = wb.addWorksheet('Petunjuk');
  help.getColumn(1).width = 110;
  [
    'Isi sheet "Entries": satu baris = satu expense item. Report Name diisi di aplikasi, bukan di Excel.',
    `Expense Type otomatis: ${rules.expenseType}`,
    'Wajib: Tanggal Nota, Nama Kegiatan, Jenis DGA, Tujuan Transaksi, Kota, Nominal.',
    'Brand boleh kosong: diisi otomatis dari Nama Kegiatan. Actual Month boleh kosong: diambil dari Tanggal Nota.',
    `Jenis DGA: ${Object.keys(rules.dga).join(', ')}. Satu kegiatan hanya 1 brand. Tidak perlu Allocate cost center.`,
    'Business Purpose dirakit otomatis: Brand/Jenis DGA/Nama Kegiatan/Actual Month/Tujuan. Contoh: Vayego/Mission/Vayego Festival/Sept/Konsumsi',
    `Settlement maksimal ${rules.maxSubmitDays} hari setelah kegiatan. Dokumen pendukung (upload manual di Concur):`,
    ...rules.supportingDocs.map((d, i) => `  ${i + 1}. ${d}`),
  ].forEach((line, i) => (help.getCell(i + 1, 1).value = line));

  return Buffer.from(await wb.xlsx.writeBuffer());
}
