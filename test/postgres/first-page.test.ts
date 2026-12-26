// postgres-suite: postgres-535 (estimate 260 s)
/**
 * FIRST-PAGE-1 over HTTP: what stands on a role's page and what does not, with
 * one database connection too, and how much Late looks at.
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test, { after, before } from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  CALL,
  CRATE,
  CRATE_STAGES,
  HELPER,
  PRICES,
} from '../helpers/first-page-fixture.js';
import {
  COMPANY,
  DRIVER,
  JOB,
  MACHINE,
  OFFICE,
  PART,
  ROUND,
  TECHNICIAN,
  WORN,
  firstPageWorld,
  technicianMay,
  widerRelease,
  type FirstPageWorld,
} from '../helpers/first-page-world.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import { entity } from '../helpers/role-reads-fixture.js';

let w: FirstPageWorld;
let app: Awaited<ReturnType<typeof startComposedApplication>>;
before(async () => {
  w = await firstPageWorld('first-page', widerRelease());
  await w.made(MACHINE, { name: 'Loader' });
  await w.round('North round', '2026-12-01');
  await w.made(JOB, { name: 'Fence', value: '1', promised: '2026-12-01' });
  app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: widerRelease(),
  });
});
after(() => app?.close());

/** Ben's page: its status, its text, and the parts on it in their order. */
const page = async (path = '/') => {
  const response = await fetch(app.baseUrl + path, {
    headers: { cookie: 'northstar-demo-actor=buyer' },
    redirect: 'manual',
  });
  const html = await response.text();
  return {
    status: response.status,
    html,
    parts: [...html.matchAll(/data-first-page-part="([^"]+)"/gu)].map(
      ([, key]) => key!,
    ),
    /** The words of one part, without its marks. */
    part: (key: string) =>
      (html.split(`data-first-page-part="${key}"`)[1] ?? '')
        .split(/<\/li>|<\/section>/u)[0]!
        .replace(/^[^>]*>/u, '')
        .replace(/<[^>]+>/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim(),
  };
};
const may = () => true;
const urgent = (parts: readonly string[]) =>
  parts.filter((key) => key.startsWith(`${PART.jobs} view=`));

test('the page opens on one connection, for whoever may not open every list behind Late', async () => {
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  await page();
  const { status, parts } = await onPoolOfOne('the first page', () => page());
  assert.equal(status, 200);
  assert.ok(parts.includes('late'), parts.join());
});

test('Late never says 0 without saying that something is not shown', async () => {
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  assert.match(
    (await page()).part('late'),
    /^Late 0 Due today: 0 · Not all is shown$/u,
  );
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  assert.match((await page()).part('late'), /^Late 2 Due today: 0$/u);
});

test('a sum and a view that rest on what is kept from the person are not there', async () => {
  // The helper is kept to their own jobs, so there is one of theirs.
  await w.made(
    JOB,
    {
      name: 'Gate',
      value: '1',
      promised: '2026-12-02',
      priority: `northstar.app:option.${JOB}_priority_high`,
    },
    { technician: w.ben.worker },
  );
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  const office = await page();
  const [high] = urgent(office.parts);
  assert.ok(high, office.parts.join());
  assert.match(office.part(PART.jobs), /^Jobs 2$/u);
  assert.match(office.part(high), /^Jobs, Urgent 1$/u);
  assert.ok(office.parts.includes(PRICES), office.parts.join());
  assert.match(office.part(PRICES), /^Price \(CAD\): Items /u);
  // SCREENS-UPGRADE-1: a report with a chart is drawn, and named as its page.
  const report = office.parts.find((key) => key.startsWith('report '));
  assert.ok(report, office.parts.join());
  assert.match(
    office.html.split(`data-first-page-part="${report}"`)[1]!,
    /^><h2><a href="[^"]+">Rounds by day<\/a><\/h2><figure class="report-chart" data-report-chart="bars">.*?<li data-chart-bar>/su,
  );
  // A sum is there for whoever may open its list, and gone without that.
  await w.holdsOnly(w.ben, {
    key: OFFICE,
    may: (id) => !id.endsWith(':permission.item_read'),
  });
  const without = await page();
  assert.ok(!without.parts.includes(PRICES), 'a hidden sum is on the page');
  assert.ok(without.parts.includes(PART.machines));
  assert.doesNotMatch(without.html, /Price \(CAD\)/u);
  // The helper does not see the priority the view is narrowed by.
  await w.holdsOnly(w.ben, { key: HELPER, may });
  const helper = await page();
  assert.deepEqual(urgent(helper.parts), [], 'a hidden view is on the page');
  assert.ok(helper.parts.includes(PART.machines));
  assert.doesNotMatch(helper.html, /Urgent/u);
  // The list itself is there, and its number, without the two columns kept
  // from the helper.
  assert.match(helper.part(PART.jobs), /^Jobs 1$/u, 'a list of theirs is gone');
  assert.ok(helper.parts.includes(PART.jobsList), helper.parts.join());
  assert.doesNotMatch(helper.html, /data-first-page-failed/u);
  const heads = (html: string) =>
    [...html.matchAll(/<th scope="col">([^<]+)<\/th>/gu)].map(
      ([, name]) => name,
    );
  assert.deepEqual(
    heads(office.html).filter((name) => !heads(helper.html).includes(name)),
    ['Promised', 'Priority'],
  );
});

test('BATCH-271: a view cut by a hidden field of the record its rows link to is not there, not even by its name', async () => {
  const machine = await w.made(MACHINE, { name: 'Old saw', condition: WORN });
  await w.made(
    CALL,
    { call_number: 'C-0', customer_name: 'Weaver', answer_by: '2026-12-20' },
    { machine },
  );
  const cut = (parts: readonly string[]) =>
    parts.filter((key) => key.includes(CALL));
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  const office = await page();
  const [key] = cut(office.parts);
  assert.ok(key, office.parts.join());
  assert.match(office.part(key), /^Calls, About worn machines 1$/u);
  // The helper may open calls and machines, but not see how worn one is.
  await w.holdsOnly(w.ben, { key: HELPER, may });
  const helper = await page();
  assert.equal(helper.status, 200);
  assert.deepEqual(
    cut(helper.parts),
    [],
    'a view cut by a hidden field is on the page',
  );
  assert.doesNotMatch(helper.html, /worn machines|data-first-page-failed/u);
  assert.ok(helper.parts.includes(PART.machines), helper.parts.join());
  await w.clear(CALL);
});

test('without a right to any part Today opens, and nothing is said to have failed', async () => {
  await w.holdsOnly(w.ben, {
    key: TECHNICIAN,
    may: (id) => technicianMay(id) && !id.includes('custom_jobs'),
  });
  await page(`/?home=${TECHNICIAN}&company=${COMPANY}`);
  assert.doesNotMatch((await page()).html, /data-first-page/u);
});

test('who has no company to open is told so, not to try again', async () => {
  await w.holdsOnly(w.ben, {
    key: TECHNICIAN,
    may: (id) => technicianMay(id) && !id.includes('legal_entity'),
  });
  const { html, parts, status } = await page();
  assert.equal(status, 200);
  assert.match(
    html,
    /data-first-page-no-company>No company is open to you, so what belongs to a company is not shown here\./u,
  );
  assert.doesNotMatch(html, /data-first-page-failed/u);
  for (const key of ['late', PART.jobs, PART.jobsList])
    assert.ok(!parts.includes(key), key);
});

test('a name kept from the role is not told by Late either', async () => {
  const call = async (number: string, customer: string) =>
    w.made(CALL, {
      call_number: number,
      customer_name: customer,
      answer_by: '2026-12-07',
    });
  await call('C-1', 'Baker Ltd');
  await call('C-2', 'Miller Ltd');
  // A record from before its type was numbered: without the number.
  const { rows } = await w.admin.query<{ name: string; column: string }>(
    `SELECT table_name AS name, column_name AS column FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND data_type IN ('text', 'character varying')`,
  );
  const client = await w.admin.connect();
  try {
    await client.query("SET session_replication_role = 'replica'");
    for (const { name, column } of rows)
      await client
        .query(
          `UPDATE north_star_module."${name}" SET "${column}" = '' WHERE "${column}" = 'C-2'`,
        )
        // A column the database fills in itself follows the others.
        .catch(() => null);
  } finally {
    await client.query("SET session_replication_role = 'origin'");
    client.release();
  }
  const calls = async (who: typeof w.ana) =>
    (await w.lateList(who)).late
      .filter(({ entityId }) => entityId === entity(CALL))
      .map(({ title }) => title)
      .sort();
  assert.deepEqual(await calls(w.ana), ['C-1', 'Miller Ltd']);
  await w.holdsOnly(w.ben, { key: HELPER, may });
  assert.deepEqual(await calls(w.ben), ['', 'C-1']);
  const { html } = await page(`/?late&company=${COMPANY}`);
  assert.doesNotMatch(html, /Baker|Miller/u);
  assert.match(html, />Open<\/a><br>Calls/u);
  await w.clear(CALL);
});

test('a page of a role not held is not opened, and the page that has parts opens before Today', async () => {
  await w.holdsOnly(w.ben, { key: HELPER, may });
  const { html } = await page(`/?home=${OFFICE}`);
  assert.match(html, /<h1>Helper<\/h1>/u, 'a role not held is opened');
  // “Mechanic/Driver” comes first by its name; its one list is not theirs.
  await w.holdsOnly(
    w.ben,
    { key: DRIVER, may: technicianMay },
    { key: TECHNICIAN, may: technicianMay },
  );
  for (const path of ['/', `/?home=${DRIVER}`])
    assert.match(
      (await page(path)).html,
      /<h1>Technician<\/h1>/u,
      'Today opens although another page has parts',
    );
});

test('a part that cannot be read says so and takes nothing with it', async () => {
  await w.holdsOnly(w.ben, { key: TECHNICIAN, may: technicianMay });
  assert.doesNotMatch((await page()).html, /data-first-page-failed/u);
  const job = await w.made(
    JOB,
    { name: 'Gate', value: '1' },
    { technician: w.ben.worker },
  );
  const { name } = await w.storedAt(job);
  await w.admin.query(
    `ALTER TABLE north_star_module.${name} RENAME TO first_page_away`,
  );
  let shown;
  try {
    shown = await page();
  } finally {
    await w.admin.query(
      `ALTER TABLE north_star_module.first_page_away RENAME TO ${name}`,
    );
  }
  assert.equal(shown.status, 200);
  assert.match(
    shown.html,
    /data-first-page-failed>A part of this page could not be read just now\. Try again\./u,
  );
  assert.deepEqual(shown.parts, ['late', PART.jobs, PART.newJob]);
  assert.match(
    shown.part('late'),
    /^Late Unavailable It could not be counted just now$/u,
  );
  assert.ok((await page()).parts.includes(PART.jobsList));
});

test('a page of which nothing could be read gives way to one that has parts', async () => {
  await w.holdsOnly(
    w.ben,
    { key: DRIVER, may },
    { key: TECHNICIAN, may: technicianMay },
  );
  const { name } = await w.storedAt(await w.round('South round', '2026-12-01'));
  const away = (from: string, to: string) =>
    w.admin.query(`ALTER TABLE north_star_module.${from} RENAME TO ${to}`);
  const asked = `/?home=${DRIVER}&company=${COMPANY}`;
  assert.deepEqual((await page(asked)).parts, [PART.roundsList]);
  await away(name, 'first_page_away');
  try {
    const other = await page(asked);
    assert.match(other.html, /<h1>Technician<\/h1>/u, 'the search stopped');
    assert.ok(other.parts.includes(PART.jobs));
    // With no other page the failed one says so.
    await w.holdsOnly(w.ben, { key: DRIVER, may });
    const alone = await page(asked);
    assert.match(alone.html, /<h1>Mechanic\/Driver<\/h1>/u);
    assert.match(alone.html, /data-first-page-failed/u);
  } finally {
    await away('first_page_away', name);
  }
});

test('10,000 open records at a stage: worked out in time, 200 shown, the rest counted; one bound for all stages together', async (t) => {
  await w.clear(ROUND);
  // Jobs of the tests before this one may be late as well.
  const others = (await w.lateList(w.ana)).counts.late;
  const round = await w.round('Pattern', '2026-12-01');
  await w.copies(ROUND, round, 9_999);
  const times: number[] = [];
  let answer = await w.lateList(w.ana);
  for (let n = 0; n < 5; n += 1) {
    const start = performance.now();
    answer = await w.lateList(w.ana);
    times.push(performance.now() - start);
  }
  t.diagnostic(
    `10,000 open records: ${times.map((ms) => ms.toFixed(0)).join(', ')} ms`,
  );
  assert.equal(answer.counts.late, 10_000 + others);
  assert.equal(answer.late.length, 200);
  assert.ok(Math.min(...times) < 2_000, times.join());
  // Twelve stages of 10,000 each: no stage passes the bound, together they do.
  const crate = await w.made(CRATE, { name: 'Pattern' });
  await w.changedOn(CRATE, crate, '2026-12-01');
  for (const at of CRATE_STAGES.keys())
    await w.copies(
      CRATE,
      crate,
      10_000,
      `northstar.app:state.${CRATE}_bench_${String(at + 1)}`,
    );
  const start = performance.now();
  const kind = (await w.late(w.ana)).kind;
  const took = performance.now() - start;
  t.diagnostic(`twelve stages of 10,000: ${took.toFixed(0)} ms`);
  assert.equal(kind, 'narrow', 'a part is shown as the whole');
  assert.ok(took < 5_000, String(took));
  await w.holdsOnly(w.ben, { key: OFFICE, may });
  const opened = await page();
  assert.equal(opened.status, 200);
  assert.match(
    opened.part('late'),
    /^Late Unavailable Too much to count at once$/u,
  );
});
