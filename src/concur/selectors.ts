/**
 * SEMUA locator Concur ada di sini. Kalau UI Concur berubah, cukup ubah file ini.
 *
 * Locator disusun dari screenshot di Document/UIUX Concur Init dan memakai
 * role/label/teks (bukan CSS rapuh). Verifikasi terhadap UI nyata dengan
 * `npm run explore` (lihat README bagian "Verifikasi selector").
 *
 * Setiap builder menerima Page atau Frame, karena dialog klasik Concur
 * (mis. Travel Allowances) bisa berada di dalam iframe.
 */
import type { Frame, Locator, Page } from 'playwright-core';

export type Ctx = Page | Frame;

export const S = {
  // Home: kartu "Expense Reports (n)" (screenshot 1)
  homeExpenseReports: (c: Ctx): Locator => c.getByText(/Expense Reports/i).first(),
  createReportButton: (c: Ctx): Locator =>
    c.getByRole('button', { name: /create report/i }).or(c.getByLabel(/create report/i)).or(c.getByTitle(/create report/i)).first(),

  // Dialog "Create Expense Report" (screenshot 2)
  reportNameInput: (c: Ctx): Locator => c.getByLabel(/^Report Name/i).first(),
  reportNext: (c: Ctx): Locator => c.getByRole('button', { name: /^Next$/ }).first(),

  // Dialog "Travel Allowances For Report" (screenshot 3) -> Cancel
  itineraryTitle: (c: Ctx): Locator => c.getByText(/Travel Allowances For Report/i).first(),
  itineraryCancel: (c: Ctx): Locator => c.getByRole('button', { name: /^Cancel$/ }).or(c.getByText(/^Cancel$/)).first(),

  // Halaman report kosong (screenshot 4)
  reportHeader: (c: Ctx, name: string): Locator => c.getByText(name, { exact: false }).first(),
  manuallyCreateExpense: (c: Ctx): Locator =>
    c.getByRole('button', { name: /manually create expense/i }).or(c.getByText(/^Manually Create Expense$/)).first(),

  // Panel "Add Expense to Report" (screenshot 5) dan dropdown Expense Type (screenshot 7)
  expenseTypeSearch: (c: Ctx): Locator =>
    c.getByPlaceholder(/search for an expense type/i).or(c.getByPlaceholder(/^search$/i)).first(),
  expenseTypeOption: (c: Ctx, label: string): Locator => c.getByText(label, { exact: true }).first(),

  // Form "New Expense" (screenshot 6)
  expenseTypeField: (c: Ctx): Locator => c.getByLabel(/^Expense Type/i).first(),
  transactionDate: (c: Ctx): Locator => c.getByLabel(/Transaction Date/i).first(),
  businessPurpose: (c: Ctx): Locator => c.getByLabel(/Business Purpose/i).first(),
  vendorName: (c: Ctx): Locator => c.getByLabel(/Vendor Name/i).first(),
  cityOfPurchase: (c: Ctx): Locator => c.getByLabel(/City of Purchase/i).first(),
  cityOption: (c: Ctx, city: string): Locator =>
    c.getByRole('option', { name: new RegExp(`^${escapeRe(city)}\\b`, 'i') }).first(),
  amount: (c: Ctx): Locator => c.getByLabel(/^Amount/i).first(),
  currency: (c: Ctx): Locator => c.getByLabel(/^Currency/i).first(),
  currencyOption: (c: Ctx, code: string): Locator =>
    c.getByRole('option', { name: new RegExp(`\\(${escapeRe(code)}\\)`, 'i') }).first(),
  saveExpense: (c: Ctx): Locator => c.getByRole('button', { name: /^Save Expense$/ }).first(),
  // Caret di sebelah "Save Expense" membuka menu "Save and Add Another"
  saveMenuToggle: (c: Ctx): Locator =>
    c.locator('button:has-text("Save Expense") + button, [aria-label*="save" i][aria-haspopup]').first(),
  saveAndAddAnother: (c: Ctx): Locator =>
    c.getByRole('menuitem', { name: /Save and Add Another/i }).or(c.getByText(/^Save and Add Another$/)).first(),
};

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
