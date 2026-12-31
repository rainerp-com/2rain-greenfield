// postgres-suite: postgres-877 (estimate 230 s)
/**
 * PAGES-1: what a page of four tiles, two charts and two lists costs over
 * 10,000 records, beside the list's own page, and the fullest page there can
 * be. Statements are pinned: they do not depend on the machine.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { parseServerTiming } from '../../packages/postgres-provider/src/request-work-meter.js';
import { surface } from '../helpers/first-page-fixture.js';
import { COMPANY, firstPageWorld } from '../helpers/first-page-world.js';
import {
  FULL,
  MANY,
  OFFICE,
  ROUND,
  speedRelease,
} from '../helpers/own-page-world.js';

const RECORDS = 10_000;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
before(async () => {
  const release = speedRelease();
  const w = await firstPageWorld('own-pages-speed', release);
  const first = await w.made(ROUND, { name: 'North', leaves: '2026-12-12' });
  await w.copies(ROUND, first, RECORDS - 1);
  await w.holdsOnly(w.ben, { key: OFFICE, may: () => true });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: release,
  });
});
after(() => app?.close());

/** The third loading of a page, and the middle one of five by the clock. */
const cost = async (query: Record<string, string>, shows: RegExp) => {
  const times: number[] = [];
  let statements = 0;
  let transactions = 0;
  for (let n = 0; n < 7; n += 1) {
    const began = performance.now();
    const response = await fetch(
      `${app.baseUrl}/?${new URLSearchParams(query).toString()}`,
      { headers: { cookie: 'northstar-demo-actor=buyer' } },
    );
    const html = await response.text();
    if (n >= 2) times.push(performance.now() - began);
    assert.equal(response.status, 200);
    assert.match(html, shows);
    assert.doesNotMatch(html, /data-own-failed>/u);
    const counts = parseServerTiming(response.headers.get('server-timing')!)!;
    ({ statements, transactions } = counts);
  }
  return {
    milliseconds: Math.round(times.sort((a, b) => a - b)[2]!),
    statements,
    transactions,
  };
};
const page = (own: string) =>
  cost({ own, company: COMPANY }, new RegExp(`>${String(RECORDS)}<`, 'u'));

test('own-pages-speed: a page over 10,000 records', async (t) => {
  const list = await cost(
    {
      surface: surface(`${ROUND}_list`),
      [`northstar.app:parameter.${ROUND}_list_legal_entity_scope`]: COMPANY,
    },
    /10000 matching records/u,
  );
  const many = await page(MANY);
  const full = await page(FULL);
  t.diagnostic(JSON.stringify({ list, many, full }));
  // The page's own line. The list's page is not measured against it.
  // One of them asks what is held (LOT-TRACE-1), once for all stock figures of
  // the page: held stock is not free. They were 157 and 285 before that.
  assert.deepEqual(
    { many: many.statements, full: full.statements },
    { many: 158, full: 286 },
  );
  // The clock. When PAGES-1 was built the list's own page took 2,668 ms, for it
  // read every record to prove its company, and a whole page had to be under it.
  // ENTRY-SPEED-1 took that reading out of the list; a page of the company's own
  // never did it and kept its time. So one list says nothing of eight parts any
  // more. Today: no part costs more than the list opened by itself;
  // and a fixed limit beside it, so a slow list lets no slow page pass.
  for (const [what, own, parts, most] of [
    ['four tiles, two charts and two lists', many, 8, 1_000],
    ['the fullest page', full, 12, 1_500],
  ] as const) {
    const said = `${what}: ${String(own.milliseconds)} ms, the list ${String(list.milliseconds)} ms`;
    assert.ok(own.milliseconds < parts * list.milliseconds, said);
    assert.ok(own.milliseconds < most, said);
  }
});
