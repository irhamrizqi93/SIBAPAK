import fs from 'node:fs';
import path from 'node:path';
import type { Page } from 'playwright-core';
import { config } from './config';
import {
  assertReportMatches,
  createReport,
  fillExpense,
  openManualExpense,
  readReportSummary,
  saveExpense,
} from './concur/flow';
import { login, openSession } from './concur/session';
import type { Item } from './validate';

export interface JobEvent {
  t: number;
  type: 'info' | 'progress' | 'error' | 'done' | 'mfa' | 'ask-code';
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

let pendingCode: ((code: string) => void) | null = null;

/** Dipanggil saat user mengetik kode 2FA di layar. */
export function submitCode(code: string): boolean {
  if (!pendingCode) return false;
  pendingCode(code.replace(/\s/g, ''));
  pendingCode = null;
  return true;
}

export function startLogin(password: string): void {
  begin('login');
  emit(
    'info',
    config.ssoLogin
      ? 'Membuka Edge untuk login Azure SSO...'
      : 'Masuk ke Concur di latar belakang (tanpa jendela)...',
  );
  login({
    password,
    say: (message, type = 'info') => emit(type, message),
    askCode: () =>
      new Promise<string>((resolve) => {
        pendingCode = resolve;
        emit('ask-code', 'Masukkan kode 2FA.');
      }),
  })
    .then(() => {
      state.status = 'done';
      emit('done', 'Berhasil masuk ke Concur.');
    })
    .catch((err: unknown) => {
      state.status = 'error';
      // Hanya baris pertama: detail panggilan Playwright tidak perlu ditampilkan.
      emit('error', err instanceof Error ? (err.message.split('\n')[0] ?? '') : String(err));
    })
    .finally(() => {
      pendingCode = null;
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

    emit('info', `Langkah: buat/buka laporan ${reportName}`);
    await createReport(page, reportName);

    // Jangan menempel ke laporan yang sudah berisi item (mencegah dobel / expectCount salah).
    const already = await readReportSummary(page, reportName);
    if (already.count > 0) {
      throw new Error(
        `Laporan "${reportName}" sudah berisi Expenses (${already.count}), IDR ${already.total.toLocaleString('en-US')}. Hapus pengeluaran di Concur atau pakai nama laporan lain — otomasi tidak menambah ke laporan yang sudah terisi.`,
      );
    }

    emit('info', 'Langkah: buka Manually Create Expense');
    await openManualExpense(page);

    const expectTotal = items.reduce((s, it) => s + it.amount, 0);
    for (const [i, item] of items.entries()) {
      emit('info', `Langkah: isi pengeluaran ${i + 1}/${total} (${item.businessPurpose})`);
      await fillExpense(page, item);
      if (dryRun) {
        const shot = await screenshot(page, 'dry-run');
        state.status = 'done';
        emit('done', `Percobaan selesai: pengeluaran pertama terisi tetapi tidak disimpan. Foto layar: ${shot}`);
        return;
      }
      emit('info', `Langkah: simpan pengeluaran ${i + 1}/${total}`);
      await saveExpense(page, false, i + 1);
      saved++;
      emit('progress', `Pengeluaran ${i + 1} dari ${total} tersimpan (Expenses ${saved} di layar)`, { done: saved, total });
      if (i < total - 1) {
        emit('info', 'Langkah: buka form pengeluaran berikutnya');
        await openManualExpense(page);
      }
    }
    emit('info', 'Langkah: verifikasi tampilan Expenses + total IDR');
    const summary = await assertReportMatches(page, total, expectTotal, reportName);
    state.status = 'done';
    emit(
      'done',
      `Selesai. Tampilan laporan "${reportName}": Expenses (${summary.count}), IDR ${summary.total.toLocaleString('en-US')} — sesuai Excel. Draft, belum dikirim.`,
    );
  } catch (err) {
    state.status = 'error';
    const shot = page ? await screenshot(page, 'error') : '';
    const msg = err instanceof Error ? err.message.split('\n')[0] : String(err);
    emit('error', `Proses berhenti: ${msg}${saved ? ` (${saved} dari ${total} pengeluaran sudah tersimpan di laporan)` : ''}${shot ? ` Foto layar: ${shot}` : ''}`);
  } finally {
    await closeSession?.();
  }
}
