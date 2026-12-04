const $ = (id) => document.getElementById(id);
const state = { previewId: null, reportOk: false, busy: false, activities: [] };

/** Buat elemen tanpa innerHTML supaya isi Excel tidak bisa menyuntik HTML. */
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c != null));
  return el;
}

const fmtMoney = (n) => new Intl.NumberFormat('id-ID').format(n);
const fmtDate = (iso) => iso.split('-').reverse().join('/');

async function api(path, options) {
  const res = await fetch(path, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Terjadi kesalahan (${res.status}).`);
  return body;
}

function refreshButtons() {
  $('checkBtn').disabled = state.busy || !$('file').files.length || !$('reportName').value.trim();
  $('runBtn').disabled = state.busy || !state.previewId;
  $('loginBtn').disabled = state.busy;
}

function setSession(hasSession, concurUrlSet = true) {
  const pill = $('sessionPill');
  pill.textContent = !concurUrlSet ? 'Alamat Concur belum diatur (lihat README)' : hasSession ? 'Aktif' : 'Belum';
  pill.className = `pill ${concurUrlSet && hasSession ? 'ok' : 'warn'}`;
}

function log(message, type = 'info') {
  const line = h('div', { className: `line ${type}` }, `${new Date().toLocaleTimeString()}  ${message}`);
  $('log').append(line);
  $('log').scrollTop = $('log').scrollHeight;
}

/** Popup singkat di pojok layar. Pesan error tetap sampai ditutup. */
function toast(message, kind) {
  const el = h('div', { className: `toast ${kind}`, role: 'alert', title: 'Klik untuk menutup' }, message);
  el.addEventListener('click', () => el.remove());
  document.body.append(el);
  if (kind === 'ok') setTimeout(() => el.remove(), 6000);
}

function applyEvent({ event, status, hasSession }) {
  log(event.message, event.type);
  const note = $('mfaNote');
  if (event.type === 'mfa') {
    note.textContent = event.message;
    note.hidden = false;
  } else if (status !== 'login') {
    note.hidden = true;
  }
  if (status === 'done' && event.message.startsWith('Berhasil masuk')) toast('Berhasil masuk ke Concur.', 'ok');
  if (status === 'error') toast(event.message, 'error');
  if (event.type === 'ask-code' && !$('codeDlg').open) {
    $('codeDlg').showModal();
    $('code').focus();
  }
  state.busy = status === 'login' || status === 'running';
  if (event.type === 'progress') {
    $('bar').hidden = false;
    $('bar').max = event.total;
    $('bar').value = event.done;
  }
  setSession(hasSession);
  refreshButtons();
}

const FIELD_LABEL = {
  reportName: 'Nama laporan', brand: 'Brand', dga: 'Jenis DGA', kegiatan: 'Kegiatan', month: 'Bulan',
  purpose: 'Tujuan', city: 'Kota', amount: 'Nominal', currency: 'Mata uang',
};
const STATUS_LABEL = { ok: 'Sesuai', corrected: 'Diperbaiki otomatis', error: 'Perlu diperbaiki' };

/* ---- Langkah 1: Report Name ---- */
let nameTimer;
$('reportName').addEventListener('input', () => {
  clearTimeout(nameTimer);
  state.previewId = null;
  refreshButtons();
  nameTimer = setTimeout(checkName, 300);
});

async function checkName() {
  const hint = $('reportHint');
  const value = $('reportName').value;
  if (!value.trim()) {
    hint.textContent = '';
    state.reportOk = false;
    return;
  }
  const r = await api(`/api/report-name?name=${encodeURIComponent(value)}`);
  const err = r.issues.find((i) => i.level === 'error');
  state.reportOk = !err;
  hint.className = `hint ${err ? 'error' : 'ok'}`;
  hint.textContent = err ? err.message : r.changes.length ? `Akan dipakai sebagai: ${r.value}` : 'Format sesuai.';
}

/* ---- Langkah 1b: Brand / Jenis DGA / Nama Kegiatan / Actual Month ---- */
let brandTouched = false;
let prefixTimer;

const prefixQuery = () =>
  new URLSearchParams({ brand: $('brand').value, dga: $('dga').value, kegiatan: $('kegiatan').value, month: $('month').value });

function invalidatePreview() {
  state.previewId = null;
  refreshButtons();
}

$('brand').addEventListener('input', () => {
  brandTouched = $('brand').value.trim() !== '';
});

$('kegiatan').addEventListener('input', () => {
  const hit = state.activities.find((a) => a.name.toLowerCase() === $('kegiatan').value.trim().toLowerCase());
  if (!brandTouched) $('brand').value = hit?.brand ?? '';
});

for (const id of ['brand', 'dga', 'kegiatan', 'month']) {
  $(id).addEventListener('input', () => {
    invalidatePreview();
    clearTimeout(prefixTimer);
    prefixTimer = setTimeout(checkPrefix, 250);
  });
}

async function checkPrefix() {
  const r = await api(`/api/prefix?${prefixQuery()}`);
  const { brand, dga, kegiatan, month } = r.prefix;
  const tail = h('em', {}, '/<tujuan transaksi dari Excel>');
  $('bpPreview').replaceChildren(r.value ? `${r.value}` : `${[brand, dga, kegiatan, month].map((s) => s || '...').join('/')}`, tail);
  const hint = $('prefixHint');
  const err = r.issues.find((i) => i.level === 'error');
  const warn = r.issues.find((i) => i.level === 'warning');
  hint.className = `hint ${err ? 'error' : warn ? 'warning' : ''}`;
  hint.textContent = err ? err.message : warn ? warn.message : '';
}

/* ---- Langkah 2: Excel ---- */
$('file').addEventListener('change', () => {
  state.previewId = null;
  refreshButtons();
});

$('checkBtn').addEventListener('click', async () => {
  const file = $('file').files[0];
  $('previewError').hidden = true;
  try {
    const query = prefixQuery();
    query.set('reportName', $('reportName').value);
    const r = await api(`/api/preview?${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: await file.arrayBuffer(),
    });
    state.previewId = r.id;
    renderPreview(r);
  } catch (err) {
    state.previewId = null;
    $('previewError').textContent = err.message;
    $('previewError').hidden = false;
    $('summary').hidden = $('tableWrap').hidden = true;
  }
  refreshButtons();
});

function renderPreview({ rows, summary, report, prefix }) {
  const reportErr = report.issues.find((i) => i.level === 'error');
  const prefixErr = prefix.issues.find((i) => i.level === 'error');
  $('summary').hidden = $('tableWrap').hidden = false;
  $('summary').replaceChildren(
    h('span', { className: 'badge ok' }, `${summary.ok} sesuai`),
    h('span', { className: 'badge corrected' }, `${summary.corrected} diperbaiki otomatis`),
    h('span', { className: 'badge error' }, `${summary.error} perlu diperbaiki`),
    reportErr ? h('span', { className: 'msg error' }, `Nama laporan: ${reportErr.message}`) : '',
    prefixErr ? h('span', { className: 'msg error' }, `Business Purpose: ${prefixErr.message}`) : '',
  );
  $('rows').replaceChildren(
    ...rows.map((r) => {
      const notes = h('td', {});
      for (const c of r.changes) {
        notes.append(h('div', { className: 'chg' }, `${FIELD_LABEL[c.field] ?? c.field}: "${c.from}" diubah menjadi "${c.to}"`));
      }
      for (const i of r.issues) notes.append(h('div', { className: i.level }, i.message));
      const item = r.item;
      return h('tr', { className: r.status },
        h('td', {}, String(r.row)),
        h('td', {}, h('span', { className: `badge ${r.status}` }, STATUS_LABEL[r.status])),
        h('td', {}, item ? fmtDate(item.date) : ''),
        h('td', {}, item ? item.businessPurpose : ''),
        h('td', {}, item ? item.city : ''),
        h('td', { className: 'num-cell' }, item ? `${item.currency} ${fmtMoney(item.amount)}` : ''),
        notes,
      );
    }),
  );
}

/* ---- Langkah 3: Run ---- */
$('runBtn').addEventListener('click', async () => {
  $('log').replaceChildren();
  $('bar').hidden = true;
  try {
    state.busy = true;
    refreshButtons();
    await api('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: state.previewId, showBrowser: $('showBrowser').checked, dryRun: $('dryRun').checked }),
    });
  } catch (err) {
    state.busy = false;
    log(err.message, 'error');
    refreshButtons();
  }
});

const json = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function startLogin(password = '') {
  $('log').replaceChildren();
  try {
    await api('/api/login', json({ password }));
  } catch (err) {
    log(err.message, 'error');
    toast(err.message, 'error');
  }
}

$('loginBtn').addEventListener('click', () => {
  if (state.ssoLogin || state.passwordInEnv) return startLogin(); // SSO: tanpa dialog; atau kata sandi dari .env
  $('password').value = '';
  $('loginDlg').showModal();
  $('password').focus();
});
$('loginCancel').addEventListener('click', () => $('loginDlg').close());

$('loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const password = $('password').value;
  $('password').value = '';
  $('loginDlg').close();
  startLogin(password);
});

$('codeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = $('code').value;
  $('code').value = '';
  $('codeDlg').close();
  try {
    await api('/api/login/code', json({ code }));
  } catch (err) {
    log(err.message, 'error');
  }
});

/* ---- Init ---- */
const init = await api('/api/state');
state.passwordInEnv = init.passwordInEnv;
state.ssoLogin = init.ssoLogin;
setSession(init.hasSession, init.concurUrlSet);
state.activities = init.options.activities;
$('month').replaceChildren(...init.options.months.map((m) => h('option', { value: m }, m)));
$('month').value = init.options.months[new Date().getMonth()];
checkPrefix();
$('docs').replaceChildren(...init.supportingDocs.map((d) => h('li', {}, d)));
init.events.forEach((e) => log(e.message, e.type));
state.busy = init.status === 'login' || init.status === 'running';
refreshButtons();
new EventSource('/api/events').onmessage = (m) => applyEvent(JSON.parse(m.data));
