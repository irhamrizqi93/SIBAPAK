import type { Frame, Locator, Page } from 'playwright-core';
import { S, type Ctx } from './selectors';
import type { Item } from '../validate';

const STEP_TIMEOUT = 20_000;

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

export async function createReport(page: Page, reportName: string): Promise<void> {
  // Di Concur, tombol buat laporan ada di halaman /nui/expense (bukan di home).
  const at = new URL(page.url());
  if (at.hostname.endsWith('concursolutions.com') && !at.pathname.startsWith('/nui/expense')) {
    await page.goto(new URL('/nui/expense', page.url()).href);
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
  await S.reportHeader(page, reportName).waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
}

export async function openManualExpense(page: Page): Promise<void> {
  await click(S.addExpenseButton(page));
  await click(S.manuallyCreateExpense(page));
}

async function pickExpenseType(page: Page, label: string): Promise<void> {
  const search = S.expenseTypeSearch(page);
  await search.waitFor({ state: 'visible', timeout: STEP_TIMEOUT });
  await search.fill(label);
  await click(S.expenseTypeOption(page, label));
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

export async function saveExpense(page: Page, addAnother: boolean): Promise<void> {
  if (addAnother) {
    await click(S.saveMenuToggle(page));
    await click(S.saveAndAddAnother(page));
  } else {
    await click(S.saveExpense(page));
  }
}
