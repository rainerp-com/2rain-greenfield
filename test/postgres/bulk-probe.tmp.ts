import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import { f, op, q } from '../agent/arrange.js';
import { commitRecordWrites, withRecordWriterChildRequest } from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION, parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';

const N = Number(process.env.N ?? 600), PIECE = Number(process.env.PIECE ?? 100);
let count = 0, sqlMs = 0; const by = new Map<string, { n: number; ms: number }>(); let on = false;
const real = pg.Client.prototype.query as any;
(pg.Client.prototype as any).query = function (...a: any[]) {
  const r = real.apply(this, a);
  if (on && r && typeof r.then === 'function') {
    const t = performance.now(); const text = String(typeof a[0] === 'string' ? a[0] : a[0]?.text).replace(/\s+/g, ' ').slice(0, 110);
    count++; r.then(() => { const d = performance.now() - t; sqlMs += d; const x = by.get(text) ?? { n: 0, ms: 0 }; x.n++; x.ms += d; by.set(text, x); }, () => {});
  }
  return r;
};
const show = (label: string, ms: number, n: number, top = 25) => {
  console.log(`== ${label}: ${(ms / n).toFixed(1)} ms each, ${n} in ${ms.toFixed(0)} ms; ${(count / n).toFixed(1)} statements each, sql ${(sqlMs / n).toFixed(1)} ms each`);
  for (const [t, x] of [...by].sort((a, b) => b[1].ms - a[1].ms).slice(0, top)) console.log(`   ${(x.ms / n).toFixed(2)} ms ${(x.n / n).toFixed(1)}x ${t}`);
  count = 0; sqlMs = 0; by.clear();
};
async function main() {
await withAgentWorlds('bulk-probe', async (worlds) => {
  const w = await worlds.fresh('probe');
  const { runtime } = w;
  const pool = rolePool(w.databaseUrl, 'north_star_runtime', 4);
  const h = { headers: { cookie: 'northstar-demo-actor=manager' } };
  await runtime.entry.run(h, async (view) => {
    const cat = parsePinnedOperationCatalog(view.projections.operation.payload);
    for (const o of ['item_create', 'item_update', 'party_update']) { const c: any = cat.find((x) => x.operationId === op(o)); console.log(o, JSON.stringify({ keys: c.inputContract?.closedArgumentKeys, conf: c.confirmation, tier: c.tier, infra: c.infrastructure, fields: c.inputContract?.fields?.slice(0, 40) }).slice(0, 2600)); }
    const qs = (view.projections.query.payload as any).queries.filter((x: any) => x.queryId === q('item_list')); console.log(JSON.stringify({ ...qs[0], selections: undefined }).slice(0, 1500));
  });
  const ids = Array.from({ length: N }, () => randomUUID());
  const values = (i: number) => ({ [f('item_name')]: `Part ${i}`, [f('item_sku')]: `BULK-${i}`, [f('item_base_unit')]: 'EA', [f('item_price_cad')]: String(10 + (i % 90)) });
  // the pool of the runtime itself is needed: found through the gateway's executor
  const thePool: pg.Pool = (globalThis as any).__pool ?? pool;
  void thePool;
  const t0 = performance.now();
  for (const [i, id] of ids.slice(0, 30).entries()) await w.invoke('item_create', { recordId: id, values: values(i), relations: {} });
  console.log('create single ms', (performance.now() - t0) / 30);
  let t = performance.now();
  const rest = ids.slice(30);
  for (let a = 0; a < rest.length; a += 4) await Promise.all(rest.slice(a, a + 4).map((id, k) => w.invoke('item_create', { recordId: id, values: values(30 + a + k), relations: {} })));
  console.log('create 4 at once ms each', (performance.now() - t) / rest.length);
  on = true;
  t = performance.now();
  for (const id of ids.slice(0, 60)) await w.invoke('item_update', { recordId: id, expectedRevision: 1, patch: { [f('item_price_cad')]: '55.25' } });
  show('single update', performance.now() - t, 60);
  for (let round = 0; round < 2; round++) {
    t = performance.now();
    const some = ids.slice(100 + round * 200, 300 + round * 200);
    for (let a = 0; a < some.length; a += PIECE)
      await runtime.entry.run(h, (view) => commitRecordWrites((runtime as any).__pool, trustedContextForRequestRuntimeView(view), randomUUID(), async () => {
        for (const id of some.slice(a, a + PIECE))
          await withRecordWriterChildRequest(view, (child) => runtime.operationGateway.invoke(child, { schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION, operationId: op('item_update'), input: { recordId: id, expectedRevision: 1, patch: { [f('item_price_cad')]: '55.25' } }, confirmationGrant: null, idempotencyKey: randomUUID() }, runtime.operationMediation.issueInvocation(child, 'UI')));
      }, { statementMs: 10000, totalMs: 60000 }));
    show(`batch update ${PIECE} round ${round}`, performance.now() - t, some.length, round ? 40 : 0);
  }
  on = true;
  t = performance.now();
  let cursor: any = null, got = 0, pages = 0;
  do {
    const r: any = await runtime.entry.run(h, (view) => runtime.queryGateway.invoke(view, { schemaVersion: 'northstar.semantic-query-request/v1' as any, queryId: q('item_list'), arguments: { includeArchived: false, list: { cursor, matchMode: 'substring', pageSize: 100, relationLabels: [], schemaVersion: SHARED_LIST_QUERY_VERSION, search: 'BULK', sort: [] } } }));
    got += r.records.length; pages++; cursor = r.listCoverage?.nextCursor ?? null;
  } while (cursor);
  show(`list ${got} in ${pages} pages`, performance.now() - t, pages, 6);
  // the engine itself
  for (const [round, factor] of ['1.05', '1.1'].entries()) {
    t = performance.now();
    const shown = await runtime.entry.run(h, (view) => runtime.bulkJobs.prepare(view, COMPANY, { operationId: op('item_update'), queryId: q('item_list'), list: { list: { search: 'BULK' } }, change: { [f('item_price_cad')]: { work: { kind: 'arithmetic', operator: 'multiply', left: { kind: 'field', fieldId: f('item_price_cad') }, right: { kind: 'decimalLiteral', value: factor } } } } }));
    show(`prepare ${shown.job.total}`, performance.now() - t, 1, 12);
    console.log(JSON.stringify(shown).slice(0, 900));
    const lanes = round + 1;
    await runtime.entry.run(h, (view) => runtime.bulkJobs.begin(view, COMPANY, shown.job.jobId, randomUUID()));
    t = performance.now();
    const go = async () => { for (;;) { const j = await runtime.entry.run(h, (view) => runtime.bulkJobs.advance(view, COMPANY, shown.job.jobId, 2000)); if (j.state !== 'running') return j; } };
    const [j] = await Promise.all(Array.from({ length: lanes }, go));
    show(`run ${lanes} lanes`, performance.now() - t, shown.job.total, 25);
    console.log(JSON.stringify({ ...j, description: undefined }));
  }
  await pool.end();
  await w.close();
});
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
