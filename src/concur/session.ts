import fs from 'node:fs';
import { chromium, type Browser, type BrowserContext, type LaunchOptions, type Page } from 'playwright-core';
import { config, requireConcurUrl } from '../config';
import { S } from './selectors';

const LOGIN_TIMEOUT_MS = 5 * 60_000;
const HOME_TIMEOUT_MS = 30_000;

export class SessionExpiredError extends Error {
  constructor() {
    super('Anda belum masuk atau sesi sudah habis. Klik "Masuk ke Concur", lalu coba lagi.');
    this.name = 'SessionExpiredError';
  }
}

export const hasSession = (): boolean => fs.existsSync(config.authFile);

function launchOptions(headless: boolean): LaunchOptions {
  return config.channel === 'chromium' ? { headless } : { headless, channel: config.channel };
}

/**
 * Login SSO sekali, di browser yang terlihat. User menyelesaikan SSO/MFA sendiri.
 * Yang disimpan hanya cookie sesi (storageState) di .data/ (gitignored), bukan password.
 */
export async function login(): Promise<void> {
  const url = requireConcurUrl();
  const browser = await chromium.launch(launchOptions(false));
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(url);
    await S.homeExpenseReports(page).waitFor({ timeout: LOGIN_TIMEOUT_MS });
    await context.storageState({ path: config.authFile });
  } finally {
    await browser.close().catch(() => {});
  }
}

export interface OpenSession {
  browser: Browser;
  context: BrowserContext;
  page: Page;
  close: () => Promise<void>;
}

/** Buka Concur memakai sesi tersimpan dan pastikan sudah sampai home. */
export async function openSession(headless: boolean): Promise<OpenSession> {
  const url = requireConcurUrl();
  if (!hasSession()) throw new SessionExpiredError();

  const browser = await chromium.launch(launchOptions(headless));
  const close = () => browser.close().catch(() => {});
  try {
    const context = await browser.newContext({ storageState: config.authFile, viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await page.goto(url);
    try {
      await S.homeExpenseReports(page).waitFor({ timeout: HOME_TIMEOUT_MS });
    } catch {
      throw new SessionExpiredError();
    }
    return { browser, context, page, close };
  } catch (err) {
    await close();
    throw err;
  }
}
