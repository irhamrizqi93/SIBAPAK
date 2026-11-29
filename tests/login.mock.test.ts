import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chromium } from 'playwright-core';
import { config } from '../src/config';
import { login, LoginError, type LoginIO } from '../src/concur/session';
import { MOCK_CODE, MOCK_NUMBER, MOCK_PASSWORD, startMockLogin } from './fixtures/mock-login-server';

let hasBrowser = false;
const original = { ...config };
let tmp: string;

beforeAll(async () => {
  try {
    const b = await chromium.launch(config.channel === 'chromium' ? {} : { channel: config.channel });
    await b.close();
    hasBrowser = true;
  } catch {
    hasBrowser = false; // browser tidak tersedia; tes di-skip
  }
});

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'concur-login-'));
  Object.assign(config, original, {
    username: 'user@example.com',
    showBrowser: false,
    authFile: path.join(tmp, 'auth.json'),
    profileDir: path.join(tmp, 'profile'),
    screenDir: path.join(tmp, 'screens'),
  });
});

afterAll(() => {
  Object.assign(config, original);
});

function io(password: string, codes: string[] = []): LoginIO & { said: string[]; asked: number } {
  const out = {
    password,
    said: [] as string[],
    asked: 0,
    say(message: string) {
      out.said.push(message);
    },
    async askCode() {
      out.asked++;
      return codes.shift() ?? '';
    },
  };
  return out;
}

describe('login terhadap mock Concur + Microsoft', () => {
  it('2FA angka: tampilkan angka, lalu masuk dan simpan sesi', async (ctx) => {
    if (!hasBrowser) return ctx.skip();
    const mock = await startMockLogin('number');
    config.concurUrl = mock.url;
    try {
      const i = io(MOCK_PASSWORD);
      await login(i);
      expect(i.said.some((m) => m.includes(MOCK_NUMBER))).toBe(true);
      expect(i.asked).toBe(0);
      expect(fs.existsSync(config.authFile)).toBe(true);
    } finally {
      await mock.close();
    }
  }, 60_000);

  it('2FA kode: kode salah diulang, kode benar masuk', async (ctx) => {
    if (!hasBrowser) return ctx.skip();
    const mock = await startMockLogin('code');
    config.concurUrl = mock.url;
    try {
      const i = io(MOCK_PASSWORD, ['000000', MOCK_CODE]);
      await login(i);
      expect(i.asked).toBe(2);
      expect(fs.existsSync(config.authFile)).toBe(true);
    } finally {
      await mock.close();
    }
  }, 60_000);

  it('password salah: berhenti dengan pesan jelas, tanpa mengulang dan tanpa menyimpan sesi', async (ctx) => {
    if (!hasBrowser) return ctx.skip();
    const mock = await startMockLogin('number');
    config.concurUrl = mock.url;
    try {
      await expect(login(io('salah'))).rejects.toThrow(LoginError);
      await expect(login(io('salah'))).rejects.toThrow(/password|kata sandi/i);
      expect(fs.existsSync(config.authFile)).toBe(false);
    } finally {
      await mock.close();
    }
  }, 60_000);

  it('password tidak muncul di pesan yang dikirim ke user', async (ctx) => {
    if (!hasBrowser) return ctx.skip();
    const mock = await startMockLogin('number');
    config.concurUrl = mock.url;
    try {
      const i = io(MOCK_PASSWORD);
      await login(i);
      expect(i.said.join('\n')).not.toContain(MOCK_PASSWORD);
    } finally {
      await mock.close();
    }
  }, 60_000);
});
