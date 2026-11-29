/**
 * Semua locator Concur ada di sini. Ubah file ini jika tampilan Concur berubah.
 * Setiap builder menerima Page atau Frame (dialog klasik bisa berada di iframe).
 */
import type { Frame, Locator, Page } from 'playwright-core';

export type Ctx = Page | Frame;

export const S = {
  // Halaman Sign In Concur
  loginUsername: (c: Ctx): Locator => c.getByRole('textbox', { name: /username|email|sso code/i }).first(),
  loginSso: (c: Ctx): Locator => c.getByRole('button', { name: /azure sso/i }).first(),
  cookieAccept: (c: Ctx): Locator => c.getByRole('button', { name: /^understood$/i }).first(),
  loginRemember: (c: Ctx): Locator => c.getByRole('checkbox', { name: /remember me/i }).first(),

  // Halaman login Microsoft (Entra ID) milik Bayer. Email dan password dikenali dari name input.
  msEmail: (c: Ctx): Locator => c.locator('input[name=loginfmt]'),
  msPassword: (c: Ctx): Locator => c.locator('input[name=passwd]'),
  msCode: (c: Ctx): Locator => c.locator('input[name=otc]'),
  msNumber: (c: Ctx): Locator => c.locator('#idRichContext_DisplaySign'),
  msSubmit: (c: Ctx): Locator => c.locator('#idSIButton9, #idSubmit_SAOTCC_Continue').first(),
  msError: (c: Ctx): Locator => c.locator('#passwordError, #usernameError, #idSpan_SAOTCC_Error_OTC, #idSpan_SAOTCS_Error').first(),
  msStaySignedIn: (c: Ctx): Locator => c.getByRole('heading', { name: /stay signed in/i }),
  msProofChoice: (c: Ctx): Locator => c.locator('#idDiv_SAOTCS_Proofs [role=button]'),

  // Home: kartu "Expense Reports (n)" (screenshot 1)
  homeExpenseReports: (c: Ctx): Locator => c.getByText(/Expense Reports/i).first(),
  // Tombol "Create Expense Report" di toolbar halaman /nui/expense
  createReportButton: (c: Ctx): Locator => c.getByRole('button', { name: /^Create Expense Report$/ }).first(),

  // Dialog "Create Expense Report" (screenshot 2)
  reportNameInput: (c: Ctx): Locator => c.getByLabel(/^Report Name/i).first(),
  reportNext: (c: Ctx): Locator => c.getByRole('button', { name: /^Next/ }).first(),

  // Dialog "Travel Allowances For Report" (screenshot 3) -> Cancel
  itineraryTitle: (c: Ctx): Locator => c.getByText(/Travel Allowances For Report/i).first(),
  itineraryCancel: (c: Ctx): Locator => c.getByRole('button', { name: /^Cancel$/ }).or(c.getByText(/^Cancel$/)).first(),

  // Halaman report kosong (screenshot 4)
  reportHeader: (c: Ctx, name: string): Locator => c.getByText(name, { exact: false }).first(),
  // Concur saat ini: tombol "Add Expense" membuka menu, lalu menuitem "Manually Create Expense".
  addExpenseButton: (c: Ctx): Locator => c.getByRole('button', { name: /^Add Expense$/ }).first(),
  manuallyCreateExpense: (c: Ctx): Locator =>
    c.getByRole('menuitem', { name: /manually create expense/i }).or(c.getByRole('tab', { name: /manually create expense/i })).first(),

  // Panel "Add Expense to Report" (screenshot 5) dan dropdown Expense Type (screenshot 7)
  expenseTypeSearch: (c: Ctx): Locator =>
    c.getByPlaceholder(/search for an expense type/i).or(c.getByPlaceholder(/^search$/i)).first(),
  expenseTypeOption: (c: Ctx, label: string): Locator => c.getByRole('option', { name: label, exact: true }).first(),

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
  saveMenuToggle: (c: Ctx): Locator => c.getByRole('button', { name: /more save options/i }).first(),
  saveAndAddAnother: (c: Ctx): Locator =>
    c.getByRole('menuitem', { name: /Save and Add Another/i }).or(c.getByText(/^Save and Add Another$/)).first(),
};

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
