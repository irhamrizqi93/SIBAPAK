import fs from 'node:fs';
import path from 'node:path';
import { chromium, type BrowserContext, type LaunchOptions, type Locator, type Page } from 'playwright-core';
import { config, requireConcurUrl } from '../config';
import { S } from './selectors';

const LOGIN_TIMEOUT_MS = 5 * 60_000;
const HOME_TIMEOUT_MS = 30_000;

export class SessionExpiredError extends Error {
  constructor() {
    super('Anda belum masuk atau sesi sudah habis. Klik Login, lalu coba lagi.');
    this.name = 'SessionExpiredError';
  }
}

export const hasSession = (): boolean => fs.existsSync(config.authFile);

function launchOptions(headless: boolean): LaunchOptions {
  return config.channel === 'chromium' ? { headless } : { headless, channel: config.channel };
}

/** Kesalahan login yang pesannya aman dan jelas ditampilkan ke user. */
export class LoginError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LoginError';
  }
}

export interface LoginIO {
  /** Kata sandi Bayer. Hanya dipegang di memori selama login, tidak ditulis ke disk atau log. Kosong jika SSO_LOGIN. */
  password: string;
  /** Kabar untuk user. `mfa` = tindakan yang harus dilakukan user di HP. */
  say: (message: string, type?: 'info' | 'mfa') => void;
  /** Minta kode 6 digit dari user (aplikasi Authenticator atau SMS). */
  askCode: () => Promise<string>;
}

const visible = (l: Locator): Promise<boolean> => l.isVisible().catch(() => false);

async function saveAuth(context: BrowserContext): Promise<void> {
  fs.mkdirSync(path.dirname(config.authFile), { recursive: true });
  await context.storageState({ path: config.authFile });
}

/**
 * Login ke Concur. Default: kata sandi + 2FA headless.
 * Jika SSO_LOGIN=true: Edge tampil, user menyelesaikan SSO/2FA sendiri.
 * Memakai profil Edge di .data/ (gitignored), tanpa menyimpan password.
 */
export async function login(io: LoginIO): Promise<void> {
  const url = requireConcurUrl();
  if (!config.username) throw new LoginError('Isi CONCUR_USERNAME (email Bayer Anda) di file .env, lalu coba lagi.');
  if (!config.ssoLogin && !io.password) throw new LoginError('Kata sandi belum diisi.');

  const context = await chromium.launchPersistentContext(config.profileDir, {
    ...launchOptions(config.ssoLogin ? false : !config.showBrowser),
    viewport: { width: 1280, height: 900 },
  });
  try {
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(url, { waitUntil: 'domcontentloaded' });

    if (config.ssoLogin) {
      io.say('Selesaikan login Azure SSO di jendela Edge yang terbuka...');
      const deadline = Date.now() + LOGIN_TIMEOUT_MS;
      let concurStepAt = 0;
      while (Date.now() < deadline) {
        if (await visible(S.homeExpenseReports(page))) {
          await saveAuth(context);
          return;
        }
        if (Date.now() - concurStepAt > 2_000) {
          concurStepAt = Date.now();
          await concurStep(page).catch(() => {});
        }
        await page.waitForTimeout(700);
      }
      const shot = await saveFailShot(page, 'login-timeout');
      throw new LoginError(`Login SSO belum selesai dalam 5 menit. Foto layar terakhir: ${shot}`);
    }

    const deadline = Date.now() + LOGIN_TIMEOUT_MS;
    let passwordSentAt = 0;
    let codeTries = 0;
    let announced = '';
    let emailSentAt = 0;
    let concurStepAt = 0;
    const recently = (t: number) => Date.now() - t < 5_000;

    while (Date.now() < deadline) {
      try {
        if (await visible(S.homeExpenseReports(page))) {
          await saveAuth(context);
          return;
        }

        // Pesan salah dari Microsoft: berhenti, jangan coba ulang (menghindari akun terkunci).
        const err = S.msError(page);
        if (await visible(err)) {
          const text = ((await err.innerText().catch(() => '')) || '').trim();
          if ((await visible(S.msCode(page))) && ++codeTries < 3) {
            io.say('Kode salah. Masukkan kode yang baru.', 'mfa');
            await S.msCode(page).fill(await io.askCode());
            await S.msSubmit(page).click();
            await page.waitForTimeout(1_500);
            continue;
          }
          const shot = await saveFailShot(page, 'login-error');
          const where = new URL(page.url()).hostname;
          throw new LoginError(
            `Microsoft menolak login di ${where}${text ? `: "${text}"` : ''}. Foto layar: ${shot}`,
          );
        }

        if (await visible(S.msPassword(page))) {
          if (passwordSentAt && !recently(passwordSentAt)) {
            throw new LoginError('Kata sandi ditolak oleh Microsoft. Periksa kata sandi Anda, lalu coba lagi.');
          }
          if (!passwordSentAt) {
            const field = S.msPassword(page);
            await field.fill(io.password);
            // Pastikan kolom benar-benar terisi sebelum submit (kalau tidak, Microsoft menolak dengan "enter your password").
            if ((await field.inputValue().catch(() => '')) !== io.password) {
              throw new LoginError('Kolom kata sandi di Microsoft tidak terisi. Coba lagi; jika terus terjadi, kirim foto layar dari .data/screens/.');
            }
            await S.msSubmit(page).click();
            passwordSentAt = Date.now();
            io.say('Kata sandi dikirim. Menunggu verifikasi 2FA...');
          }
        } else if (await visible(S.msEmail(page))) {
          if (!recently(emailSentAt)) {
            await S.msEmail(page).fill(config.username);
            await S.msSubmit(page).click();
            emailSentAt = Date.now();
          }
        } else if (await visible(S.msNumber(page))) {
          const number = ((await S.msNumber(page).innerText().catch(() => '')) || '').trim();
          if (number && number !== announced) {
            announced = number;
            io.say(`Buka aplikasi Microsoft Authenticator di HP, lalu ketuk angka ${number}.`, 'mfa');
          }
        } else if (await visible(S.msCode(page))) {
          io.say('Masukkan kode 6 digit dari aplikasi Authenticator atau SMS.', 'mfa');
          await S.msCode(page).fill(await io.askCode());
          await S.msSubmit(page).click();
          await page.waitForTimeout(1_500);
        } else if (await visible(S.msStaySignedIn(page))) {
          await S.msSubmit(page).click(); // "Yes"
        } else if ((await S.msProofChoice(page).count().catch(() => 0)) > 0) {
          const options = S.msProofChoice(page);
          const push = options.filter({ hasText: /approve|authenticator|notification/i }).first();
          await ((await push.count()) ? push : options.first()).click();
        } else if (Date.now() - concurStepAt > 2_000) {
          concurStepAt = Date.now();
          await concurStep(page);
        }
      } catch (e) {
        if (e instanceof LoginError) throw e; // selain itu: halaman sedang berpindah, ulangi
      }
      await page.waitForTimeout(700);
    }

    const shot = await saveFailShot(page, 'login-timeout');
    throw new LoginError(`Login belum selesai dalam 5 menit. Foto layar terakhir: ${shot}`);
  } finally {
    await context.close().catch(() => {});
  }
}

/** Simpan foto layar saat login gagal, untuk diagnosa. Tidak berisi kata sandi. */
async function saveFailShot(page: Page, name: string): Promise<string> {
  fs.mkdirSync(config.screenDir, { recursive: true });
  const file = path.join(config.screenDir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  return file;
}

/** Halaman Sign In Concur: isi username, lalu pilih "Azure SSO". */
async function concurStep(page: Page): Promise<void> {
  await S.cookieAccept(page).click({ timeout: 500 }).catch(() => {});
  const sso = S.loginSso(page);
  if (await visible(sso)) {
    await sso.click({ timeout: 3_000 });
    return;
  }
  const box = S.loginUsername(page);
  if (await visible(box)) {
    await box.fill(config.username);
    await S.loginRemember(page).check({ timeout: 1_000 }).catch(() => {});
    await box.press('Enter');
  }
}

export interface OpenSession {
  context: BrowserContext;
  page: Page;
  close: () => Promise<void>;
}

/** Buka Concur memakai sesi tersimpan dan pastikan sudah sampai home. */
export async function openSession(headless: boolean): Promise<OpenSession> {
  const url = requireConcurUrl();
  if (!hasSession()) throw new SessionExpiredError();

  const context = await chromium.launchPersistentContext(config.profileDir, {
    ...launchOptions(headless),
    viewport: { width: 1440, height: 900 },
  });
  const close = () => context.close().catch(() => {});
  try {
    // Cookie sesi (tanpa tanggal kedaluwarsa) tidak ikut tersimpan di profil saat browser ditutup,
    // jadi dipulihkan dari hasil login terakhir.
    const saved = JSON.parse(fs.readFileSync(config.authFile, 'utf8')) as { cookies?: Parameters<BrowserContext['addCookies']>[0] };
    if (saved.cookies?.length) await context.addCookies(saved.cookies);
    const page = context.pages()[0] ?? (await context.newPage());
    await page.goto(url);
    try {
      await S.homeExpenseReports(page).waitFor({ timeout: HOME_TIMEOUT_MS });
    } catch {
      throw new SessionExpiredError();
    }
    return { context, page, close };
  } catch (err) {
    await close();
    throw err;
  }
}

