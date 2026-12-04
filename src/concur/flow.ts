import type { Frame, Locator, Page } from 'playwright-core';
import { escapeRe, S, type Ctx } from './selectors';
import type { Item } from '../validate';

const STEP_TIMEOUT = 10_000;

export class SubmitGuardError extends Error {
  constructor(label: string) {
    super(`Dihentikan: tombol "${label}" akan mengirim laporan. Aplikasi ini tidak pernah mengirim laporan.`);
    this.name = 'SubmitGuardError';
  }
}

/**
 * Satu-satunya jalan untuk klik. Menolak elemen berlabel "Submit" sehingga tool
 * tidak mungkin men-submit report, bahkan jika selector salah sasaran.
 */
async function click(loc: Locator): Promise<void> {
  await loc.waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
  const label = await loc.evaluate((el) => `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''}`.trim());
  if (/\bsubmit\b/i.test(label)) throw new SubmitGuardError(label);
  await loc.click({ timeout: STEP_TIMEOUT });
}

/** Cari locator di page atau frame mana pun (dialog klasik Concur sering berada di iframe). */
async function inAnyFrame(page: Page, build: (c: Ctx) => Locator, timeout = STEP_TIMEOUT): Promise<Locator> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const frames: Ctx[] = [page, ...page.frames().filter((f: Frame) => f !== page.mainFrame())];
    for (const c of frames) {
      const loc = build(c);
      if (await loc.isVisible().catch(() => false)) return loc;
    }
    if (Date.now() > deadline) throw new Error('Bagian halaman Concur yang dicari tidak ditemukan. Tampilan Concur mungkin berubah.');
    await page.waitForTimeout(250);
  }
}

/** dd/MM/yyyy sesuai tampilan Concur Indonesia (screenshot: 09/11/2026). */
const concurDate = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const numberText = (n: number): string => n.toFixed(2);

async function waitReportOpen(page: Page, reportName: string): Promise<void> {
  // Header kadang terpecah; halaman kosong punya "No Expenses" / kartu Manually Create.
  await Promise.race([
    S.reportHeader(page, reportName).waitFor({ state: 'visible', timeout: STEP_TIMEOUT }),
    S.emptyReportHint(page).waitFor({ state: 'visible', timeout: STEP_TIMEOUT }),
  ]);
}

/** Cari baris/link laporan di daftar /nui/expense (tunggu list sempat render). */
async function findExistingReport(page: Page, reportName: string): Promise<Locator | null> {
  await page.waitForTimeout(800);
  const candidates = [
    page.getByRole('link', { name: new RegExp(escapeRe(reportName), 'i') }).first(),
    page.locator('[role=row], tr').filter({ hasText: reportName }).first(),
    page.getByText(reportName, { exact: true }).first(),
  ];
  for (const loc of candidates) {
    if (await loc.isVisible().catch(() => false)) return loc;
  }
  return null;
}

/** Banner cookie Concur ("Understood") bersifat modal dan menghalangi klik Create. */
async function dismissCookieBanner(page: Page): Promise<void> {
  await S.cookieAccept(page).click({ timeout: 1_500 }).catch(() => {});
}

export async function createReport(page: Page, reportName: string): Promise<void> {
  await dismissCookieBanner(page);

  // Di Concur, tombol buat laporan ada di halaman /nui/expense (bukan di home).
  const at = new URL(page.url());
  if (at.hostname.endsWith('concursolutions.com') && !at.pathname.startsWith('/nui/expense')) {
    await page.goto(new URL('/nui/expense', page.url()).href);
  }

  const existing = await findExistingReport(page, reportName);
  if (existing) {
    await click(existing);
    await waitReportOpen(page, reportName);
    return;
  }

  await click(S.createReportButton(page));
  const nameInput = S.reportNameInput(page);
  await nameInput.waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
  await nameInput.fill(reportName);
  await click(S.reportNext(page));

  // Dialog Travel Allowance: di-skip dengan Cancel. Tidak selalu muncul untuk semua policy.
  try {
    await inAnyFrame(page, S.itineraryTitle, 10_000);
    await click(await inAnyFrame(page, S.itineraryCancel, 5_000));
  } catch {
    // dialog tidak muncul; lanjut jika halaman report sudah terbuka
  }
  await waitReportOpen(page, reportName);
}

export async function openManualExpense(page: Page): Promise<void> {
  // Kartu hanya untuk laporan kosong. Kalau sudah ada item: Add Expense → dialog/menu.
  // Salah klik baris expenses = form EDIT (jumlah item tidak bertambah) — itu bug yang sudah terjadi.
  const body = await page.locator('body').innerText();
  const hasItems = /Expenses\s*\([1-9]\d*\)/i.test(body);

  if (!hasItems) {
    const card = S.manuallyCreateExpenseCard(page);
    if (await card.isVisible().catch(() => false)) {
      await click(card);
      await S.addExpenseDialog(page).waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
      return;
    }
  }

  await click(S.addExpenseButton(page));
  try {
    await S.addExpenseDialog(page).waitFor({ state: 'visible', timeout: 3_000 });
  } catch {
    await click(S.manuallyCreateExpenseMenu(page));
    await S.addExpenseDialog(page).waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
  }

  // Guard: form edit punya Transaction Date tanpa dialog pilih tipe.
  const dateVisible = await S.transactionDate(page).isVisible().catch(() => false);
  const dialogVisible = await S.addExpenseDialog(page).isVisible().catch(() => false);
  if (dateVisible && !dialogVisible) {
    throw new Error('Terbuka form edit pengeluaran lama, bukan form baru. Stop agar tidak menimpa item.');
  }
}

async function pickExpenseType(page: Page, label: string): Promise<void> {
  const option = S.expenseTypeOption(page, label);
  // Recently Used sering sudah menampilkan tipe — klik langsung tanpa search.
  if (!(await option.isVisible().catch(() => false))) {
    const search = S.expenseTypeSearch(page);
    if (await search.isVisible().catch(() => false)) {
      await search.click();
      const tip = (label.split('/')[0] ?? label).trim();
      await search.fill(tip);
    }
    await option.waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
  }
  await option.evaluate((el: HTMLElement) => el.click());
  await S.transactionDate(page).waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
}

/** Teks yang sedang tampil di combobox (input atau elemen biasa). */
async function currentText(field: Locator): Promise<string> {
  return (await field.inputValue().catch(() => '')) || (await field.innerText().catch(() => ''));
}

/** Combobox bertipe-ahead (City, Currency): ketik lalu pilih opsi yang cocok. Kalau sudah sesuai, tidak diubah. */
async function pickFromCombobox(page: Page, field: Locator, text: string, option: Locator): Promise<void> {
  if ((await currentText(field)).toLowerCase().includes(text.toLowerCase())) return;
  await field.click();
  const isInput = await field.evaluate((el) => el.tagName === 'INPUT' || el.tagName === 'TEXTAREA').catch(() => false);
  if (isInput) await field.fill(text);
  else await page.keyboard.type(text); // combobox berupa elemen biasa: ketik langsung
  await click(option);
}

/** Isi form New Expense. Dipanggil saat form sudah terbuka. */
export async function fillExpense(page: Page, item: Item): Promise<void> {
  await pickExpenseType(page, item.expenseType);
  await S.transactionDate(page).fill(concurDate(item.date));
  await S.businessPurpose(page).fill(item.businessPurpose);
  if (item.vendor) await S.vendorName(page).fill(item.vendor);
  await pickFromCombobox(page, S.cityOfPurchase(page), item.city, S.cityOption(page, item.city));
  await S.amount(page).fill(numberText(item.amount));
  if (!(await currentText(S.currency(page))).includes(`(${item.currency})`)) {
    await pickFromCombobox(page, S.currency(page), item.currency, S.currencyOption(page, item.currency));
  }
}

/** Parse teks halaman laporan → jumlah item + total (tanpa Math.max semua IDR di page). */
export function parseReportSummaryText(body: string, reportName?: string): { count: number; total: number } {
  if (/No Expenses/i.test(body) && !/Expenses\s*\([1-9]/i.test(body)) {
    return { count: 0, total: 0 };
  }
  const countM = /Expenses\s*\((\d+)\)/i.exec(body);
  if (!countM) throw new Error('Verifikasi gagal: teks "Expenses (n)" tidak ada di halaman laporan.');

  const parseIdr = (s: string) => Number(s.replace(/,/g, ''));
  let total: number | null = null;
  if (reportName) {
    const header = new RegExp(`${escapeRe(reportName)}\\s+IDR\\s*([\\d,]+(?:\\.\\d{2})?)`, 'i').exec(body);
    if (header) total = parseIdr(header[1]!);
  }
  if (total == null) {
    const totalRow = /(?:^|\n)\s*Total\s+IDR\s*([\d,]+(?:\.\d{2})?)/im.exec(body);
    if (totalRow) total = parseIdr(totalRow[1]!);
  }
  if (total == null) {
    // Fallback: IDR pertama di dekat judul Expenses (bukan Math.max seluruh page).
    const near = /Expenses\s*\(\d+\)[\s\S]{0,800}?IDR\s*([\d,]+(?:\.\d{2})?)/i.exec(body);
    if (near) total = parseIdr(near[1]!);
  }
  if (total == null || Number.isNaN(total)) {
    throw new Error('Verifikasi gagal: nominal total IDR laporan tidak terbaca.');
  }
  return { count: Number(countM[1]), total };
}

/** Baca jumlah baris dan total IDR dari halaman laporan (tampilan user). */
export async function readReportSummary(page: Page, reportName?: string): Promise<{ count: number; total: number }> {
  await Promise.race([
    S.expensesCountLabel(page).waitFor({ state: 'visible', timeout: STEP_TIMEOUT }),
    S.emptyReportHint(page).waitFor({ state: 'visible', timeout: STEP_TIMEOUT }),
  ]).catch(() => {});
  return parseReportSummaryText(await page.locator('body').innerText(), reportName);
}

/** Wajib: jumlah item dan total cocok dengan Excel. Dipanggil di akhir run. */
export async function assertReportMatches(
  page: Page,
  expectCount: number,
  expectTotal: number,
  reportName?: string,
): Promise<{ count: number; total: number }> {
  const summary = await readReportSummary(page, reportName);
  const totalOk = Math.abs(summary.total - expectTotal) < 0.02;
  if (summary.count !== expectCount || !totalOk) {
    throw new Error(
      `Verifikasi tampilan gagal: Expenses (${summary.count}) / IDR ${summary.total.toLocaleString('en-US')} — diharapkan Expenses (${expectCount}) / IDR ${expectTotal.toLocaleString('en-US')}.`,
    );
  }
  return summary;
}

/**
 * Simpan pengeluaran. Jika `expectCount` diisi, wajib muncul "Expenses (expectCount)"
 * di halaman laporan setelah save (verifikasi tampilan, bukan sekadar klik).
 */
export async function saveExpense(page: Page, addAnother: boolean, expectCount?: number): Promise<void> {
  if (addAnother) {
    await click(S.saveMenuToggle(page));
    await click(S.saveAndAddAnother(page));
    await S.expenseTypeSearch(page).waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
    return;
  }
  await click(S.saveExpense(page));
  // Jangan percaya "Expenses (n)" lama di chrome — tunggu Saving selesai lalu jumlah tepat.
  const saveTimeout = 30_000;
  await page.getByText(/Saving/i).waitFor({ state: 'hidden', timeout: saveTimeout }).catch(() => {});
  if (expectCount != null) {
    await page
      .getByText(new RegExp(`Expenses\\s*\\(${expectCount}\\)`, 'i'))
      .first()
      .waitFor({ state: 'visible', timeout: saveTimeout });
    // Pastikan sudah di daftar laporan (bukan form detail yang masih menampilkan label lama).
    await S.addExpenseButton(page).or(S.manuallyCreateExpenseCard(page)).waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
    const after = await readReportSummary(page);
    if (after.count !== expectCount) {
      throw new Error(
        `Save tidak terlihat di laporan: Expenses (${after.count}), diharapkan (${expectCount}). Cek alert Concur.`,
      );
    }
  } else {
    await S.expensesCountLabel(page).waitFor({ state: 'visible', timeout: saveTimeout });
  }
}
