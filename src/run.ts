import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { config } from './config';
import { createReport, fillExpense, openManualExpense, saveExpense } from './concur/flow';
import { login, openSession } from './concur/session';
import type { Item } from './validate';

export interface JobEvent {
  t: number;
  type: 'info' | 'progress' | 'error' | 'done';
  message: string;
  done?: number;
  total?: number;
}
export interface JobState {
  status: 'idle' | 'login' | 'running' | 'done' | 'error';
  events: JobEvent[];
}
export interface RunOptions {
  reportName: string;
  items: Item[];
  headless: boolean;
  dryRun: boolean;
}

const state: JobState = { status: 'idle', events: [] };
const listeners = new Set<(e: JobEvent, s: JobState['status']) => void>();

export const getState = (): JobState => state;
export const isBusy = (): boolean => state.status === 'login' || state.status === 'running';
export function subscribe(fn: (e: JobEvent, s: JobState['status']) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(type: JobEvent['type'], message: string, extra: Partial<JobEvent> = {}): void {
  const e: JobEvent = { t: Date.now(), type, message, ...extra };
  state.events.push(e);
  if (state.events.length > 500) state.events.shift();
  listeners.forEach((fn) => fn(e, state.status));
}

function begin(status: 'login' | 'running'): void {
  if (isBusy()) throw new Error('Masih ada proses yang berjalan.');
  state.status = status;
  state.events = [];
}

export function startLogin(): void {
  begin('login');
  emit('info', 'Browser terbuka. Selesaikan login SSO sampai halaman home Concur muncul (maks. 5 menit).');
  login()
    .then(() => {
      state.status = 'done';
      emit('done', 'Login berhasil. Sesi tersimpan.');
    })
    .catch((err: unknown) => {
      state.status = 'error';
      emit('error', err instanceof Error ? err.message : String(err));
    });
}

async function screenshot(page: Page, name: string): Promise<string> {
  fs.mkdirSync(config.screenDir, { recursive: true });
  const file = path.join(config.screenDir, `${new Date().toISOString().replace(/[:.]/g, '-')}-${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  return file;
}

export function startRun(opts: RunOptions): void {
  begin('running');
  void run(opts);
}

async function run({ reportName, items, headless, dryRun }: RunOptions): Promise<void> {
  const total = items.length;
  let page: Page | undefined;
  let closeSession: (() => Promise<void>) | undefined;
  let saved = 0;
  try {
    emit('info', 'Membuka Concur...');
    const s = await openSession(headless);
    page = s.page;
    closeSession = s.close;

    emit('info', `Membuat report ${reportName}`);
    await createReport(page, reportName);
    await openManualExpense(page);

    for (const [i, item] of items.entries()) {
      emit('info', `Item ${i + 1}/${total}: ${item.businessPurpose}`);
      await fillExpense(page, item);
      if (dryRun) {
        const shot = await screenshot(page, 'dry-run');
        state.status = 'done';
        emit('done', `Dry run: form item pertama terisi, tidak disimpan. Screenshot: ${shot}`);
        return;
      }
      await saveExpense(page, i < total - 1);
      saved++;
      emit('progress', `Item ${i + 1}/${total} tersimpan`, { done: saved, total });
    }
    state.status = 'done';
    emit('done', `Selesai. ${saved} item masuk ke report "${reportName}" (status Not Submitted). Buka Concur untuk review, upload dokumen pendukung, lalu Submit manual.`);
  } catch (err) {
    state.status = 'error';
    const shot = page ? await screenshot(page, 'error') : '';
    const msg = err instanceof Error ? err.message.split('\n')[0] : String(err);
    emit('error', `${msg}${saved ? ` (${saved}/${total} item sudah tersimpan di report)` : ''}${shot ? ` Screenshot: ${shot}` : ''}`);
  } finally {
    await closeSession?.();
  }
}
