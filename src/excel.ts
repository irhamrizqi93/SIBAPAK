import ExcelJS from 'exceljs';
import type { RawRow, Rules } from './validate';

type Field = Exclude<keyof RawRow, 'row'>;

/** Header Excel (dinormalisasi: huruf kecil tanpa simbol) -> field internal. */
const HEADERS: Record<Field, string[]> = {
  date: ['tanggal', 'tanggalnota', 'tanggaltransaksi', 'transactiondate', 'date'],
  purpose: ['tujuantransaksi', 'tujuan', 'purpose'],
  vendor: ['vendor', 'vendorname', 'namavendor'],
  city: ['kota', 'kotakabupaten', 'city', 'cityofpurchase'],
  amount: ['nominal', 'amount', 'jumlah'],
  currency: ['currency', 'matauang'],
};

/** Judul kolom di template (urutan = urutan kolom). */
const TEMPLATE_COLUMNS: { field: Field; title: string; width: number }[] = [
  { field: 'date', title: 'Tanggal Nota', width: 14 },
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
  const missing = (['date', 'purpose', 'city', 'amount'] as Field[]).filter((f) => ![...colToField.values()].includes(f));
  if (missing.length) {
    const titles = missing.map((f) => TEMPLATE_COLUMNS.find((c) => c.field === f)!.title).join(', ');
    throw new Error(`Kolom wajib tidak ditemukan di baris 1: ${titles}. Gunakan template dari tombol "Unduh template Excel".`);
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

/** Template dibuat dari rules supaya petunjuk selalu sama dengan aturan. */
export async function buildTemplate(rules: Rules): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Entries', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = TEMPLATE_COLUMNS.map((c) => ({ header: c.title, key: c.field, width: c.width }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCE9FF' } };

  const colOf = (f: Field) => TEMPLATE_COLUMNS.findIndex((c) => c.field === f) + 1;
  for (let r = 2; r <= 500; r++) {
    ws.getCell(r, colOf('date')).numFmt = 'dd/mm/yyyy';
    ws.getCell(r, colOf('amount')).numFmt = '#,##0';
  }

  const help = wb.addWorksheet('Petunjuk');
  help.getColumn(1).width = 110;
  [
    'Isi sheet "Entries": satu baris = satu expense item.',
    'Report Name, Brand, Jenis DGA, Nama Kegiatan, dan Actual Month diisi di aplikasi (berlaku untuk semua baris).',
    `Expense Type otomatis: ${rules.expenseType}. Tidak perlu Allocate cost center.`,
    'Wajib: Tanggal Nota, Tujuan Transaksi, Kota, Nominal. Vendor dan Currency (default IDR) opsional.',
    'Business Purpose di Concur = Brand/Jenis DGA/Nama Kegiatan/Actual Month dari aplikasi + "/" + Tujuan Transaksi dari Excel.',
    'Contoh: Vayego/Mission/Vayego Festival/Sept/Konsumsi',
    `Settlement maksimal ${rules.maxSubmitDays} hari setelah kegiatan. Dokumen pendukung (upload manual di Concur):`,
    ...rules.supportingDocs.map((d, i) => `  ${i + 1}. ${d}`),
  ].forEach((line, i) => (help.getCell(i + 1, 1).value = line));

  return Buffer.from(await wb.xlsx.writeBuffer());
}
