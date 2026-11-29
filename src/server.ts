import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { config } from './config';
import { hasSession } from './concur/session';
import { buildTemplate, readEntries } from './excel';
import { getState, isBusy, startLogin, startRun, subscribe } from './run';
import { checkReportName, loadRules, summarize, validateRows, type Item } from './validate';

const rules = loadRules(config.rulesFile);
const app = Fastify({ logger: false, bodyLimit: 10 * 1024 * 1024 });

app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));

// Server ini mengendalikan browser lokal: hanya terima request dari halaman sendiri.
const allowedOrigins = new Set([`http://127.0.0.1:${config.port}`, `http://localhost:${config.port}`]);
app.addHook('onRequest', async (req, reply) => {
  const origin = req.headers.origin;
  if (origin && !allowedOrigins.has(origin)) return reply.code(403).send({ error: 'Origin tidak diizinkan.' });
});

let lastPreview: { id: string; reportName: string; items: Item[] } | null = null;

app.get('/api/state', async () => ({
  ...getState(),
  hasSession: hasSession(),
  concurUrlSet: Boolean(config.concurUrl),
  supportingDocs: rules.supportingDocs,
}));

app.get('/api/template', async (_req, reply) =>
  reply
    .header('Content-Disposition', 'attachment; filename="concur-kegiatan-template.xlsx"')
    .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .send(await buildTemplate(rules)),
);

app.get<{ Querystring: { name?: string } }>('/api/report-name', async (req) => checkReportName(req.query.name ?? ''));

app.post<{ Querystring: { reportName?: string }; Body: Buffer }>('/api/preview', async (req, reply) => {
  const report = checkReportName(req.query.reportName ?? '');
  let rows;
  try {
    rows = await readEntries(req.body);
  } catch (err) {
    return reply.code(400).send({ error: err instanceof Error ? err.message : 'File Excel tidak bisa dibaca.' });
  }
  const results = validateRows(rows, rules);
  const summary = summarize(results);
  const reportOk = !report.issues.some((i) => i.level === 'error');
  const canRun = summary.canRun && reportOk;
  lastPreview = canRun ? { id: randomUUID(), reportName: report.value, items: results.map((r) => r.item!) } : null;
  return { id: lastPreview?.id ?? null, report, rows: results, summary, canRun };
});

app.post<{ Body: { id?: string; showBrowser?: boolean; dryRun?: boolean } }>('/api/run', async (req, reply) => {
  const { id, showBrowser, dryRun } = req.body ?? {};
  if (!lastPreview || lastPreview.id !== id) return reply.code(409).send({ error: 'Preview kedaluwarsa. Periksa Excel lagi.' });
  if (isBusy()) return reply.code(409).send({ error: 'Masih ada proses yang berjalan.' });
  startRun({ reportName: lastPreview.reportName, items: lastPreview.items, headless: !(showBrowser || config.showBrowser), dryRun: Boolean(dryRun) });
  return { started: true };
});

app.post('/api/login', async (_req, reply) => {
  if (!config.concurUrl) return reply.code(400).send({ error: 'CONCUR_URL belum diisi di .env.' });
  if (isBusy()) return reply.code(409).send({ error: 'Masih ada proses yang berjalan.' });
  startLogin();
  return { started: true };
});

app.get('/api/events', (req, reply) => {
  reply.hijack();
  const res = reply.raw;
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  const unsubscribe = subscribe((event, status) => res.write(`data: ${JSON.stringify({ event, status, hasSession: hasSession() })}\n\n`));
  req.raw.on('close', unsubscribe);
});

await app.register(fastifyStatic, { root: config.publicDir });

await app.listen({ port: config.port, host: '127.0.0.1' });
console.log(`Concur Automation siap: http://127.0.0.1:${config.port}`);
if (!config.concurUrl) console.log('Peringatan: CONCUR_URL belum diisi di .env (wajib untuk Login dan Run).');
