import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config, ROOT } from '../src/config';
import { createReport, fillExpense, openManualExpense, saveExpense, SubmitGuardError } from '../src/concur/flow';
import type { Item } from '../src/validate';

const mock = pathToFileURL(path.join(ROOT, 'tests', 'fixtures', 'mock-concur.html')).href;
const item = (over: Partial<Item> = {}): Item => ({
  date: '2026-11-09', brand: 'Vayego', dga: 'Mission', kegiatan: 'Vayego Festival', month: 'Nov', purpose: 'Konsumsi',
  vendor: 'Warung A', city: 'Semarang', amount: 1500000, currency: 'IDR',
  expenseType: 'Trade Fairs & Exhibition / Entry Fees / Material',
  businessPurpose: 'Vayego/Mission/Vayego Festival/Nov/Konsumsi', ...over,
});

let browser: Browser | undefined;
let page: Page;

beforeAll(async () => {
  try {
    browser = await chromium.launch(config.channel === 'chromium' ? {} : { channel: config.channel });
  } catch {
    browser = undefined; // browser tidak tersedia di mesin ini; tes di-skip
  }
});
afterAll(async () => browser?.close());

describe('flow terhadap mock Concur', () => {
  it('create report, isi 2 item, Save and Add Another lalu Save Expense', async (ctx) => {
    if (!browser) return ctx.skip();
    page = await browser.newPage();
    await page.goto(mock);

    await createReport(page, 'FA/CJ/Semarang/November 2026');
    await openManualExpense(page);
    await fillExpense(page, item());
    await saveExpense(page, true);
    await fillExpense(page, item({ businessPurpose: 'Vayego/Mission/Vayego Festival/Nov/Sewa Tenda', amount: 2500000, vendor: '' }));
    await saveExpense(page, false);

    const saved = await page.evaluate(() => (window as unknown as { __saved: Record<string, string>[] }).__saved);
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({
      type: 'Trade Fairs & Exhibition / Entry Fees / Material', date: '09/11/2026',
      purpose: 'Vayego/Mission/Vayego Festival/Nov/Konsumsi', vendor: 'Warung A', amount: '1500000.00', currency: 'Indonesia, Rupiah (IDR)',
    });
    expect(saved[0]?.city).toContain('Semarang');
    expect(saved[1]?.purpose).toMatch(/Sewa Tenda$/);
    await page.close();
  });

  it('guard menolak klik elemen Submit', async (ctx) => {
    if (!browser) return ctx.skip();
    page = await browser.newPage();
    // Nama aksesibel "Save Expense" (cocok dengan selector) tetapi isinya Submit: simulasi selector salah sasaran
    await page.setContent('<button aria-label="Save Expense">Submit Report</button>');
    await expect(saveExpense(page, false)).rejects.toBeInstanceOf(SubmitGuardError);
    await page.close();
  });
});
