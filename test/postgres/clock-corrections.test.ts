// postgres-suite: postgres-337 (estimate 340 s)
/**
 * CLOCK-FIX-1 on PostgreSQL: a person named for it corrects, adds and removes
 * recorded time; hours, cost and the bill follow; an issued invoice never
 * changes and its difference is settled once. The application is
 * `time-corrections-fixture.ts`; every amount is worked out by hand at 64.00
 * an hour.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { submitCompositionAction } from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  BACK,
  CORRECT,
  CORRECT_PERMISSION,
  correctionsRelease,
  CREDIT,
  DAY,
} from '../helpers/time-corrections-fixture.js';
import { engineForm, placedButton } from '../helpers/engine-press.js';
import { BILL, CALL, JOB, VISIT } from '../helpers/time-billing-fixture.js';
import { timeBillingWorld } from '../helpers/time-billing-world.js';
import { named } from '../helpers/time-correctors.js';
import {
  headers,
  outcome,
  SCOPE,
  type Person,
  type TimeWorld,
} from '../helpers/time-clock-world.js';

type Shop = Awaited<ReturnType<typeof timeBillingWorld>>;
let shared: Promise<Shop> | undefined;
const shop = () =>
  (shared ??= (async () => {
    const s = await timeBillingWorld('clock-corrections', correctionsRelease());
    // The people were linked to their workers before the days used here.
    // (A link is append-only, so the test turns its guard off once.)
    const client = await s.w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      await client.query(
        "UPDATE platform.staff_record_links SET linked_at='2024-01-01T00:00:00Z' WHERE tenant_id=$1 AND unlinked_at IS NULL",
        [s.w.tenant],
      );
      // The company's own clock: seven hours behind UTC in winter, six in summer.
      const calendar = randomUUID();
      await client.query(
        'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)',
        [calendar, s.w.tenant, s.w.environment, COMPANY],
      );
      await client.query(
        "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES($1,$2,1,'2000-01-01T00:00:00Z','America/Denver','00:00')",
        [s.w.tenant, calendar],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    return s;
  })());

/** The books closed through a day, as closing a month leaves them (closing is
 * only through its own audited action, which this test does not need). */
async function closeBooks(w: TimeWorld, through: string | null) {
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role='replica'");
    await client.query(
      'UPDATE platform.ledger_companies SET closed_through=$3 WHERE (tenant_id,company_id)=($1,$2)',
      [w.tenant, COMPANY, through],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}
const RIGHT = (local: string) => [CORRECT_PERMISSION(local), local] as const;

interface Asked {
  readonly entryId?: string;
  readonly entryRevision?: number;
  readonly startedAt?: string;
  readonly endedAt?: string;
  readonly workerRecordId?: string;
  readonly reason?: string;
}
const correct = async (
  w: TimeWorld,
  who: Person,
  local: string,
  recordId: string,
  act: 'correct' | 'add' | 'remove',
  asked: Asked,
  key?: string,
) => {
  const done = await w.invoke(
    who.actor,
    CORRECT(local),
    { recordId, arguments: { act, reason: 'Forgot to clock out', ...asked } },
    key,
  );
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  return done.capabilityResult as Record<string, unknown>;
};
/** 2:00 invoiced as 128.00, corrected to 2:30 and its 32.00 drafted. */
async function twoInvoices(s: Shop, name: string, day: string) {
  const { w } = s;
  const visit = await s.visit(name, '64');
  const entryId = await s.clocked(w.ben, VISIT, visit, `${day}T16:00:00Z`, 120);
  const first = (await s.press(VISIT, visit)).documentId!;
  assert.equal((await s.issue(first, '128')).outcome, 'succeeded');
  const to = (time: string, revision: number) =>
    correct(w, w.ana, VISIT, visit, 'correct', {
      entryId,
      entryRevision: revision,
      startedAt: local(day, '09:00'),
      endedAt: local(day, time),
    });
  await to('11:30', 2);
  return { visit, entryId, first, to };
}
const amounts = async (s: Shop, invoice: string) =>
  (await s.lines(invoice)).map(([, amount]) => amount);
const voided = async (s: Shop, invoice: string, type = BILL) =>
  s.invoke(`${type}_action_void`, {
    recordId: invoice,
    expectedRevision: await s.revisionOf(type, invoice),
    arguments: {},
  });
const DENIED = /not permitted|denied|refused|not allowed|endpointUnavailable/iu;
/** The company's wall clock is Denver's: 16:00Z is 09:00 in winter. */
const local = (day: string, time: string) => `${day}T${time}`;
const noted = async (s: Shop, type: string, recordId: string) =>
  s.refusedPress(type, recordId);
const labour = async (w: TimeWorld, job: string) => {
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    for (const [name, value] of [
      ['tenant_id', w.tenant],
      ['environment_id', w.environment],
      ['principal_id', w.ana.principal],
    ])
      await client.query('SELECT set_config($1,$2,true)', [
        `north_star.${name!}`,
        value,
      ]);
    const { rows } = await client.query<{ cost: Record<string, unknown> }>(
      `SELECT north_star_internal.labour_cost_for_record(p.release_id,$1,$2,$3) AS cost
         FROM platform.active_release_pointers p WHERE p.tenant_id=$4`,
      [`${NS}:entity.${JOB}`, job, COMPANY, w.tenant],
    );
    return rows[0]!.cost;
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
};
const seconds = async (w: TimeWorld, type: string, recordId: string) =>
  (await w.entries('manager', type, recordId)).map((one) => one.seconds);

test('nobody corrects time without being named for it: not a role with everything, not the owner', async () => {
  const { w, visit, clocked } = await shop();
  const { ana, ben } = w;
  const one = await visit('Rights', '64');
  const entryId = await clocked(ben, VISIT, one, '2025-01-06T16:00:00Z', 120);
  const ask = (who: Person, type = VISIT, recordId = one) =>
    outcome(
      correct(w, who, type, recordId, 'correct', {
        entryId,
        entryRevision: 2,
        startedAt: local('2025-01-06', '09:00'),
        endedAt: local('2025-01-06', '10:30'),
      }),
    );
  // Ana's role stands for one with every right; Ben clocks and reads.
  for (const who of [ana, ben])
    assert.match(await ask(who), DENIED, `${who.name} corrected time unnamed`);
  // The owner's seat holds every permission, this one too, and gives it to nobody.
  const seat = await named(w, ana, [RIGHT(VISIT)], null, 'staff-owner');
  assert.match(await ask(ana), DENIED, 'the owner’s seat corrects time');
  // The database refuses by itself, past the gateway.
  const direct = async (why: string) => {
    const { rows: epochs } = await w.admin.query<{ v: string }>(
      'SELECT policy_version::text AS v FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)',
      [w.tenant, w.environment],
    );
    const done = await w.asRuntimeWrite('manager', async (client, view) => {
      const { rows } = await client.query<{ done: { refused?: string } }>(
        'SELECT platform.time_apply($1,$2,$3,$4,$5,$6) AS done',
        [
          view.release.releaseId,
          view.pointer.fence,
          `${NS}:operation.${CORRECT(VISIT)}`,
          randomUUID(),
          {
            recordId: one,
            act: 'remove',
            entryId,
            entryRevision: (await w.entries('manager', VISIT, one))[0]!
              .revision,
            reason: 'Direct',
          },
          {
            executionPrincipal: { kind: 'HUMAN', principalId: ana.principal },
            requestId: view.requestId,
            channel: 'UI',
            policyVersion: `northstar.current-policy/${epochs[0]!.v}`,
          },
        ],
      );
      return rows[0]!.done;
    });
    assert.equal(done.refused, 'timeClock.endpointUnavailable', why);
  };
  await direct('the database wrote a correction by the owner’s seat');
  await seat();

  // Named on visits, in this company: there, and nowhere else.
  const take = await named(w, ana, [RIGHT(VISIT)]);
  const call = await (await shop()).call('Elsewhere', '64');
  const there = await clocked(ben, CALL, call, '2025-01-07T16:00:00Z', 60);
  assert.notEqual(
    await outcome(
      correct(w, ana, VISIT, one, 'correct', {
        entryId: there,
        entryRevision: 2,
        startedAt: local('2025-01-07', '09:00'),
        endedAt: local('2025-01-07', '09:30'),
      }),
    ),
    'succeeded',
    'an entry of another record type was corrected',
  );
  const job = await (await shop()).job('Rights');
  assert.match(
    await outcome(
      correct(w, ana, JOB, job, 'add', {
        workerRecordId: ben.worker,
        startedAt: local('2025-01-07', '13:00'),
        endedAt: local('2025-01-07', '14:00'),
      }),
    ),
    DENIED,
    'the right on visits corrects the time of a job',
  );
  const other = await (
    await shop()
  ).made(
    VISIT,
    { name: 'In B', currency: 'CAD', rate: '64' },
    { customer: (await shop()).customer },
    w.companyB,
  );
  assert.notEqual(
    await outcome(
      correct(w, ana, VISIT, other, 'add', {
        workerRecordId: ben.worker,
        startedAt: local('2025-01-07', '13:00'),
        endedAt: local('2025-01-07', '14:00'),
      }),
    ),
    'succeeded',
    'the right in one company corrects the time of another',
  );
  assert.equal(await ask(ana), 'succeeded');
  // Taken away, it stops at once, also for a page that is open.
  await take();
  assert.match(
    await ask(ana),
    DENIED,
    'a right that was taken away still works',
  );
  await direct('the database wrote a correction for a right taken away');
  assert.deepEqual(await seconds(w, VISIT, one), [5400]);
});

test('2:00 at 64.00 becomes 1:30: the draft says it is out of date and is made again, 96.00 for 128.00', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const visit = await s.visit('Draft', '64');
  const entryId = await s.clocked(
    w.ben,
    VISIT,
    visit,
    '2025-02-03T16:00:00Z',
    120,
  );
  const { documentId } = await s.press(VISIT, visit);
  assert.deepEqual(await s.lines(documentId!), [
    ['2 h at CAD 64.00 an hour, 3 Feb 2025', '128.00'],
  ]);
  const done = await correct(w, w.ana, VISIT, visit, 'correct', {
    entryId,
    entryRevision: 2,
    startedAt: local('2025-02-03', '09:00'),
    endedAt: local('2025-02-03', '10:30'),
  });
  assert.deepEqual(
    [done.seconds, done.revision, done.state],
    [5400, 3, 'closed'],
  );
  assert.match(
    await outcome(s.issue(documentId!, '128')),
    /^openItem\.lineSourceChanged$/u,
    'an invoice went out with hours that were corrected',
  );
  const again = await s.press(VISIT, visit);
  assert.equal(again.documentId, documentId);
  assert.deepEqual(await s.lines(documentId!), [
    ['1 h 30 min at CAD 64.00 an hour, 3 Feb 2025', '96.00'],
  ]);
  const issued = await s.issue(documentId!, '96');
  assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
  assert.match(await noted(s, VISIT, visit), /No new time to bill on Draft\./u);
  await drop();
});

/** The credits the button drafts on a visit: one for each invoice. */
async function creditedAll(s: Shop, visit: string) {
  const result = await s.w.invoke('manager', BACK, {
    recordId: visit,
    expectedRevision: await s.revisionOf(VISIT, visit),
  });
  assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  const { drafted } = result.capabilityResult as { drafted: string[] };
  const all = await Promise.all(
    drafted.map(async (credit) => ({
      credit,
      lines: await s.lines(credit, CREDIT),
    })),
  );
  return all.sort((a, b) => Number(a.lines[0]![1]) - Number(b.lines[0]![1]));
}
const credited = async (s: Shop, visit: string) =>
  (await creditedAll(s, visit))[0]!;
const noCredit = async (s: Shop, visit: string) => {
  const said = await outcome(credited(s, visit));
  assert.notEqual(said, 'succeeded', 'the same time was given back twice');
  return said;
};

test('an issued invoice stays: 32.00 is given back once, and what comes back later is billed once', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const visit = await s.visit('Issued', '64');
  const entryId = await s.clocked(
    w.ben,
    VISIT,
    visit,
    '2025-03-03T16:00:00Z',
    120,
  );
  const { documentId } = await s.press(VISIT, visit);
  assert.equal((await s.issue(documentId!, '128')).outcome, 'succeeded');
  assert.match(await noCredit(s, visit), /nothing to credit/u);
  const to = (time: string, revision: number) =>
    correct(w, w.ana, VISIT, visit, 'correct', {
      entryId,
      entryRevision: revision,
      startedAt: local('2025-03-03', '09:00'),
      endedAt: local('2025-03-03', time),
    });
  await to('10:30', 2);
  assert.deepEqual(await s.lines(documentId!), [
    ['2 h at CAD 64.00 an hour, 3 Mar 2025', '128.00'],
  ]);
  assert.match(
    await noted(s, VISIT, visit),
    /Time of 3 Mar 2025 was corrected after it was invoiced: 2 h was billed, it is now 1 h 30 min\. The invoice stays as it is; CAD 32\.00 was billed too much, less what was credited for it by hand\. Press “Draft a credit for corrected time” to draft the credit\./u,
  );
  const first = await credited(s, visit);
  assert.deepEqual(first.lines, [
    [
      'Corrected time of 3 Mar 2025: 2 h was invoiced, it is 1 h 30 min',
      '32.00',
    ],
  ]);
  assert.match(
    await noCredit(s, visit),
    /takes these invoice lines back already/u,
  );
  // Corrected again before anybody issued it: that draft can no longer go out.
  await to('10:00', 3);
  assert.notEqual(
    await outcome(s.issue(first.credit, '32', CREDIT)),
    'succeeded',
    'a credit went out for time that was corrected since',
  );
  await to('10:30', 4);
  const [stale] = await s.lineRecords(first.credit, CREDIT);
  await s.invoke(`${CREDIT}_lines_archive`, {
    recordId: stale!.recordId,
    expectedRevision: stale!.revision,
  });
  await s.invoke(`${CREDIT}_archive`, {
    recordId: first.credit,
    expectedRevision: await s.revisionOf(CREDIT, first.credit),
  });
  const second = await credited(s, visit);
  assert.equal(second.lines[0]![1], '32.00');
  const out = await s.issue(second.credit, '32', CREDIT);
  assert.equal(out.outcome, 'succeeded', JSON.stringify(out));
  assert.match(await noCredit(s, visit), /nothing to credit/u);
  assert.match(await noted(s, VISIT, visit), /No new time to bill/u);

  // 1:30 becomes 1:45: 112.00 is owed, 96.00 was kept: 16.00 on the next bill.
  await to('10:45', 5);
  const next = await s.press(VISIT, visit);
  assert.notEqual(next.documentId, documentId);
  assert.deepEqual(await s.lines(next.documentId!), [
    [
      'Corrected time of 3 Mar 2025: 1 h 45 min at CAD 64.00 an hour, less what was invoiced',
      '16.00',
    ],
  ]);
  assert.match(await noted(s, VISIT, visit), /No new time to bill/u);
  assert.equal((await s.issue(next.documentId!, '16')).outcome, 'succeeded');
  assert.match(await noted(s, VISIT, visit), /No new time to bill/u);

  // Removed altogether: 112.00 is given back, and the entry counts nowhere.
  await correct(w, w.ana, VISIT, visit, 'remove', {
    entryId,
    entryRevision: 6,
  });
  assert.deepEqual(
    await seconds(w, VISIT, visit),
    [],
    'a removed entry still counts',
  );
  // Each invoice gives back what is left of it, and both credits go out.
  const back = await creditedAll(s, visit);
  assert.deepEqual(
    back.map((one) => one.lines[0]![1]),
    ['16.00', '96.00'],
    'more is taken back than is left on an invoice line',
  );
  for (const [at, total] of ['16', '96'].entries()) {
    const out = await s.issue(back[at]!.credit, total, CREDIT);
    assert.equal(out.outcome, 'succeeded', JSON.stringify(out));
  }
  assert.match(await noCredit(s, visit), /nothing to credit/u);
  await drop();
});

test('a credit somebody gave by hand lessens what is given back and is never billed again', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const visit = await s.visit('By hand', '64');
  const entryId = await s.clocked(
    w.ben,
    VISIT,
    visit,
    '2025-03-10T16:00:00Z',
    120,
  );
  const { documentId } = await s.press(VISIT, visit);
  assert.equal((await s.issue(documentId!, '128')).outcome, 'succeeded');
  const [line] = await s.lineRecords(documentId!);
  const credit = await s.made(
    CREDIT,
    { name: 'Goodwill', currency: 'CAD', document_date: '2026-12-24' },
    { customer: s.customer, invoice: documentId! },
  );
  await s.made(
    `${CREDIT}_lines`,
    { line_number: '1', amount: '20' },
    { parent: credit, invoice_line: line!.recordId },
  );
  assert.equal((await s.issue(credit, '20', CREDIT)).outcome, 'succeeded');
  assert.match(await noted(s, VISIT, visit), /No new time to bill/u);
  await correct(w, w.ana, VISIT, visit, 'correct', {
    entryId,
    entryRevision: 2,
    startedAt: local('2025-03-10', '09:00'),
    endedAt: local('2025-03-10', '10:30'),
  });
  assert.equal(
    (await credited(s, visit)).lines[0]![1],
    '12.00',
    'what was credited by hand is given back again',
  );
  await drop();
});

test('a voided invoice makes due what it billed, and nothing else', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  // The first is voided: its 128.00 is due again, the 32.00 stands.
  const a = await twoInvoices(s, 'First voided', '2025-06-02');
  const more = (await s.press(VISIT, a.visit)).documentId!;
  assert.deepEqual(await amounts(s, more), ['32.00']);
  assert.equal((await s.issue(more, '32')).outcome, 'succeeded');
  await voided(s, a.first);
  assert.match(
    await outcome(s.press(VISIT, a.visit)),
    /^succeeded$/u,
    'hours of a voided invoice are lost',
  );
  const [again] = (
    await s.w.admin.query<{ id: string }>(
      `SELECT item_id::text AS id FROM platform.open_item_supplied_lines
      WHERE supply_key LIKE '%' || $1 || '%' AND issued_at IS NULL AND released_at IS NULL`,
      [a.visit],
    )
  ).rows;
  assert.deepEqual(await amounts(s, again!.id), ['128.00']);
  // The second is voided while that waits: the draft says it is out of date.
  await voided(s, more);
  assert.match(
    await outcome(s.issue(again!.id, '128')),
    /^openItem\.lineSourceChanged$/u,
    'a difference went out though its invoices changed',
  );
  // Nothing stands any more: 2:30 is billed whole, once.
  const whole = (await s.press(VISIT, a.visit)).documentId!;
  assert.deepEqual(await amounts(s, whole), ['160.00']);
  assert.equal((await s.issue(whole, '160')).outcome, 'succeeded');
  assert.match(await noted(s, VISIT, a.visit), /No new time to bill/u);

  // The second alone is voided: 32.00 again.
  const b = await twoInvoices(s, 'Second voided', '2025-06-03');
  const second = (await s.press(VISIT, b.visit)).documentId!;
  assert.equal((await s.issue(second, '32')).outcome, 'succeeded');
  await voided(s, second);
  assert.deepEqual(
    await amounts(s, (await s.press(VISIT, b.visit)).documentId!),
    ['32.00'],
  );

  // The first is voided while the difference is a draft: it cannot go out,
  // and the next press bills all of it.
  const c = await twoInvoices(s, 'Voided beside a draft', '2025-06-04');
  const draft = (await s.press(VISIT, c.visit)).documentId!;
  await voided(s, c.first);
  assert.match(
    await outcome(s.issue(draft, '32')),
    /^openItem\.lineSourceChanged$/u,
    'a difference to a voided invoice was issued',
  );
  assert.deepEqual(
    await amounts(s, (await s.press(VISIT, c.visit)).documentId!),
    ['160.00'],
  );

  // Two differences, the older voided: its number is not taken twice.
  const d = await twoInvoices(s, 'Two differences', '2025-06-05');
  const one = (await s.press(VISIT, d.visit)).documentId!;
  assert.equal((await s.issue(one, '32')).outcome, 'succeeded');
  await d.to('12:00', 3);
  const two = (await s.press(VISIT, d.visit)).documentId!;
  assert.equal((await s.issue(two, '32')).outcome, 'succeeded');
  await voided(s, one);
  const said = await outcome(s.press(VISIT, d.visit));
  assert.equal(said, 'succeeded', 'the voided difference cannot be billed');
  await drop();
});

test('CREDIT-FREES-1: the first invoice credited whole and billed again is due, the difference beside it stays', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const a = await twoInvoices(s, 'First credited', '2025-06-06');
  const more = (await s.press(VISIT, a.visit)).documentId!;
  assert.equal((await s.issue(more, '32')).outcome, 'succeeded');
  const [line] = await s.lineRecords(a.first);
  const credit = await s.made(
    CREDIT,
    { name: 'Wrong', currency: 'CAD', document_date: '2026-12-24' },
    { customer: s.customer, invoice: a.first },
  );
  await s.made(
    `${CREDIT}_lines`,
    { line_number: '1', amount: '128' },
    { parent: credit, invoice_line: line!.recordId },
  );
  const out = await s.issue(credit, '128', CREDIT, {
    again: 'bill',
    dueLines: [line!.recordId],
  });
  assert.equal(out.outcome, 'succeeded', JSON.stringify(out));
  const again = (await s.press(VISIT, a.visit)).documentId!;
  assert.deepEqual(await amounts(s, again), ['128.00']);
  assert.equal((await s.issue(again, '128')).outcome, 'succeeded');
  assert.match(await noted(s, VISIT, a.visit), /No new time to bill/u);
  await assert.rejects(voided(s, credit, CREDIT), /creditVoidBilledAgain/u);
  // The difference alone holds no void: it stood beside the first invoice.
  await voided(s, again);
  await voided(s, credit, CREDIT);
  assert.match(await noted(s, VISIT, a.visit), /No new time to bill/u);
  await drop();
});

test('credits by hand on either invoice count, and each line gives back what is left of it', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const { visit, entryId, to } = await twoInvoices(
    s,
    'Hand on the second',
    '2025-06-09',
  );
  await to('12:00', 3);
  const more = (await s.press(VISIT, visit)).documentId!;
  assert.deepEqual(await amounts(s, more), ['64.00']);
  assert.equal((await s.issue(more, '64')).outcome, 'succeeded');
  const [line] = await s.lineRecords(more);
  const hand = await s.made(
    CREDIT,
    { name: 'By hand', currency: 'CAD', document_date: '2026-12-24' },
    { customer: s.customer, invoice: more },
  );
  await s.made(
    `${CREDIT}_lines`,
    { line_number: '1', amount: '10' },
    { parent: hand, invoice_line: line!.recordId },
  );
  assert.equal((await s.issue(hand, '10', CREDIT)).outcome, 'succeeded');
  await correct(w, w.ana, VISIT, visit, 'remove', {
    entryId,
    entryRevision: 4,
  });
  const back = await creditedAll(s, visit);
  assert.deepEqual(
    back.map((one) => one.lines[0]![1]),
    ['54.00', '128.00'],
    'a credit by hand on the second invoice was not counted',
  );
  for (const [at, total] of ['54', '128'].entries())
    assert.equal(
      (await s.issue(back[at]!.credit, total, CREDIT)).outcome,
      'succeeded',
    );
  assert.match(await noCredit(s, visit), /nothing left to credit/u);
  await drop();
});

test('a difference is owed by whom the time was invoiced to, in that currency', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const other = await s.made('party', { number: 'C-88', name: 'Account B' });
  /** The visit names another customer now, whichever way it came to that. */
  const renamed = async (visit: string) => {
    const { rows } = await w.admin.query<{ table: string; column: string }>(
      `SELECT e->>'physicalTableName' AS "table", l#>>'{relationColumn,physicalName}' AS "column"
         FROM platform.active_release_pointers p
        CROSS JOIN LATERAL (SELECT north_star_internal.booking_projection(p.tenant_id,p.environment_id,p.release_id,'storageTargetPayload') AS s) x
        CROSS JOIN LATERAL jsonb_array_elements(s->'relations') l
        CROSS JOIN LATERAL jsonb_array_elements(s->'entities') e
        WHERE p.tenant_id=$1 AND l->>'relationId'=$2 AND e->>'entityId'=l->>'sourceEntityId'`,
      [w.tenant, `${NS}:relation.${VISIT}_customer`],
    );
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      const done = await client.query(
        `UPDATE north_star_module."${rows[0]!.table}" SET "${rows[0]!.column}"=$1 WHERE record_id=$2`,
        [other, visit],
      );
      assert.equal(done.rowCount, 1);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
  const a = await twoInvoices(s, 'New customer', '2025-06-10');
  await renamed(a.visit);
  assert.match(
    await outcome(s.press(VISIT, a.visit)),
    /Time of 10 Jun 2025 was invoiced to Account A in CAD and is 2 h 30 min now: CAD 32\.00 more is due from them\. New customer names another customer now, so it is not put on this bill\. Bill CAD 32\.00 to them by hand\./u,
    'the difference of one customer went to another',
  );
  const b = await twoInvoices(s, 'New currency', '2025-06-11');
  await s.invoke(`${VISIT}_update`, {
    recordId: b.visit,
    expectedRevision: await s.revisionOf(VISIT, b.visit),
    patch: { [`${NS}:field.${VISIT}_currency`]: 'USD' },
  });
  assert.match(
    await outcome(s.press(VISIT, b.visit)),
    /CAD 32\.00 more is due from them\. New currency names another currency now/u,
    'a difference in one currency was billed in another',
  );
  await drop();
});

/** The company moves to Chicago, an hour ahead; the answer moves it back. */
async function toChicago(w: TimeWorld, from: string) {
  await w.admin.query(
    `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
     SELECT tenant_id,calendar_id,2,$3,'America/Chicago','00:00' FROM platform.business_calendars WHERE (tenant_id,company_id)=($1,$2)`,
    [w.tenant, COMPANY, from],
  );
  return async () => {
    const client = await w.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL session_replication_role='replica'");
      await client.query(
        'DELETE FROM platform.business_calendar_versions WHERE version=2 AND tenant_id=$1',
        [w.tenant],
      );
      await client.query('COMMIT');
    } finally {
      client.release();
    }
  };
}

test('a correction keeps the hours the person saw when the company has moved to another zone', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const visit = await s.visit('Zone', '64');
  const entryId = await s.clocked(
    w.ben,
    VISIT,
    visit,
    '2025-07-07T15:00:00Z',
    120,
  );
  const back = await toChicago(w, '2025-08-01T00:00:00Z');
  await w.clock('2025-08-05T16:00:00Z');
  try {
    await correct(w, w.ana, VISIT, visit, 'correct', {
      entryId,
      entryRevision: 2,
      startedAt: local('2025-07-07', '09:00'),
      endedAt: local('2025-07-07', '10:30'),
    });
    const [row] = await w.entries('manager', VISIT, visit);
    assert.deepEqual(
      [row!.startedAt, row!.endedAt].map((at) =>
        new Date(String(at)).toISOString(),
      ),
      ['2025-07-07T15:00:00.000Z', '2025-07-07T16:30:00.000Z'],
      'other hours were stored than the person confirmed',
    );
  } finally {
    await back();
  }
  await drop();
});

test('Add time asks again when the company moved to another zone before the yes', async () => {
  const s = await shop();
  const { w } = s;
  const { runtime } = w.world;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const visit = await s.visit('Added over a move', '64');
  await w.clock('2025-09-02T18:00:00Z');
  /** One opened Add time page: each post keeps its token, as a browser does. */
  const page = () => {
    let token = '';
    return (submission: Record<string, string>) =>
      runtime.entry.run(headers(w.ana.actor), async (view) => {
        const adds = (action: { readonly actionId: string }) =>
          action.actionId === `${NS}:action.${VISIT}_add_time`;
        const surface = readCompiledSurfaceManifest(view).surfaces.find(
          (one) =>
            one.surfaceRole === 'record' && one.composition?.actions.some(adds),
        )!;
        const { html } = await submitCompositionAction(
          view,
          surface,
          `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${visit}&${encodeURIComponent(SCOPE(VISIT))}=${COMPANY}`,
          {
            compositionAction: `${NS}:action.${VISIT}_add_time`,
            ...(token && { taskToken: token }),
            ...submission,
          },
          {
            queryGateway: runtime.queryGateway,
            operationGateway: runtime.operationGateway,
            operationMediation: runtime.operationMediation,
            timeClock: runtime.timeClock as never,
            stepButtons: runtime.stepButtons,
          },
          (html, _data, statusCode) => ({ html, statusCode }),
        );
        token = /name="taskToken" value="([^"]+)"/u.exec(html)?.[1] ?? token;
        return html;
      });
  };
  const at = (name: string) => `${NS}:input.${VISIT}_add_time_${name}`;
  const typed = {
    taskStage: 'prepare',
    [at('person')]: w.ben.worker,
    [at('from')]: local('2025-09-02', '09:00'),
    [at('to')]: local('2025-09-02', '10:00'),
    [at('reason')]: 'Never clocked in',
  };
  const review = async (post: ReturnType<typeof page>) => {
    await post({});
    const html = await post(typed);
    const preparedId = /name="preparedId" value="([^"]+)"/u.exec(html)?.[1];
    assert.ok(preparedId, html.replace(/<[^>]+>/gu, ' ').slice(-1500));
    return { taskStage: 'confirm', preparedId };
  };
  const opened = page();
  const yes = await review(opened);
  const back = await toChicago(w, '2025-09-01T00:00:00Z');
  try {
    assert.match(
      await opened(yes),
      /The company’s time zone is America\/Chicago now\. Nothing was recorded\. Open Add time again and look at the times\./u,
      'other hours were added than the person confirmed',
    );
    assert.deepEqual(await seconds(w, VISIT, visit), []);
    // Opened again, the hours are Chicago's: 09:00 is 14:00Z.
    const again = page();
    await again(await review(again));
    const rows = await w.entries('manager', VISIT, visit);
    assert.deepEqual(
      rows.map((row) => new Date(String(row.startedAt)).toISOString()),
      ['2025-09-02T14:00:00.000Z'],
    );
  } finally {
    await back();
  }
  await drop();
});

test('added time is billed and costed like clocked time; a removed one costs nothing', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [
    RIGHT(JOB),
    [`${NS}:permission.${JOB}_pay_rates`, JOB],
    [`${NS}:permission.${JOB}_pay_rates_add`, JOB],
  ]);
  const job = await s.job('Costed');
  await s.invoke(`${JOB}_set_rate`, {
    recordId: job,
    arguments: {
      workerRecordId: w.ben.worker,
      effectiveFrom: '2025-01-01',
      rate: '30',
      currency: 'CAD',
    },
  });
  await w.clock('2025-04-02T00:00:00Z');
  const added = await correct(w, w.ana, JOB, job, 'add', {
    workerRecordId: w.ben.worker,
    startedAt: local('2025-04-01', '09:00'),
    endedAt: local('2025-04-01', '11:00'),
    reason: 'Never clocked in',
  });
  assert.deepEqual([added.personName, added.seconds], ['Ben Okafor', 7200]);
  const totals = async () => (await labour(w, job)).totals;
  assert.deepEqual(await totals(), [
    { currency: 'CAD', amount: '60.00', entries: 1 },
  ]);
  await correct(w, w.ana, JOB, job, 'correct', {
    entryId: String(added.entryId),
    entryRevision: 1,
    startedAt: local('2025-04-01', '09:00'),
    endedAt: local('2025-04-01', '10:30'),
  });
  assert.deepEqual(await totals(), [
    { currency: 'CAD', amount: '45.00', entries: 1 },
  ]);
  // Approved, then corrected: those hours wait for a new approval.
  await s.move(JOB, job, 'approve_time');
  await w.clock('2027-01-05T00:00:00Z');
  await correct(w, w.ana, JOB, job, 'correct', {
    entryId: String(added.entryId),
    entryRevision: 2,
    startedAt: local('2025-04-01', '09:00'),
    endedAt: local('2025-04-01', '11:00'),
  });
  assert.match(
    await noted(s, JOB, job),
    /not approved: it ended, or was corrected, after Costed was approved/u,
    'hours nobody approved were billed',
  );
  await correct(w, w.ana, JOB, job, 'remove', {
    entryId: String(added.entryId),
    entryRevision: 3,
  });
  assert.deepEqual(await totals(), []);
  await drop();
});

test('what cannot be recorded is refused, and writes nothing', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const visit = await s.visit('Refusals', '64');
  await w.settle();
  await w.clock('2027-02-01T16:00:00Z');
  const entry = await w.clockIn(w.ben, VISIT, visit);
  await w.clock('2027-02-01T18:00:00Z');
  const entryId = String(entry.entryId);
  const day = '2027-02-01';
  const ask = (act: 'correct' | 'add' | 'remove', more: Asked) =>
    outcome(correct(w, w.ana, VISIT, visit, act, more));
  const at = (from: string, to: string) => ({
    startedAt: local(day, from),
    endedAt: local(day, to),
  });
  const mine = { entryId, entryRevision: 1 };
  const before = JSON.stringify(await w.heads());
  assert.equal(await ask('remove', mine), 'timeClock.stillRunning');
  // Ben's clock runs since 09:00: nothing is added over it.
  assert.equal(
    await ask('add', { workerRecordId: w.ben.worker, ...at('09:30', '10:00') }),
    'timeClock.overlapsOtherEntry',
    'time was added over a running clock',
  );
  assert.equal(
    await ask('correct', { ...mine, ...at('10:00', '09:00') }),
    'timeClock.statedTimeBackwards',
  );
  assert.equal(
    await ask('correct', { ...mine, ...at('09:00', '23:00') }),
    'timeClock.statedTimeAhead',
  );
  assert.equal(
    await ask('correct', { ...mine, ...at('09:00', '10:00'), reason: ' ' }),
    'timeClock.reasonRequired',
  );
  // 02:30 on 8 March 2026 does not exist; 01:30 on 1 November 2026 comes twice.
  assert.equal(
    await ask('add', {
      workerRecordId: w.ben.worker,
      startedAt: '2026-03-08T02:30',
      endedAt: '2026-03-08T04:00',
    }),
    'timeClock.statedTimeInvalid',
    'a time that does not exist was recorded',
  );
  assert.equal(
    await ask('add', {
      workerRecordId: w.ben.worker,
      startedAt: '2026-11-01T01:30',
      endedAt: '2026-11-01T04:00',
    }),
    'timeClock.statedTimeTwice',
    'a time that comes twice was guessed',
  );
  assert.equal(
    await ask('add', {
      workerRecordId: w.ben.worker,
      startedAt: '2023-02-01T09:00',
      endedAt: '2023-02-01T10:00',
    }),
    'worker.notLinkedAt',
  );
  await closeBooks(w, '2027-01-31');
  assert.equal(
    await ask('add', {
      workerRecordId: w.ben.worker,
      startedAt: '2027-01-29T09:00',
      endedAt: '2027-01-29T10:00',
    }),
    'timeClock.booksClosed',
    'time came into a closed month',
  );
  assert.equal(
    await ask('correct', {
      ...mine,
      startedAt: '2027-01-31T09:00',
      endedAt: '2027-01-31T10:00',
    }),
    'timeClock.booksClosed',
  );
  assert.equal(JSON.stringify(await w.heads()), before, 'a refusal wrote time');
  // The forgotten clock is ended by the correction; its person is free again.
  const closed = await correct(w, w.ana, VISIT, visit, 'correct', {
    ...mine,
    ...at('09:00', '10:30'),
  });
  assert.deepEqual([closed.state, closed.seconds], ['closed', 5400]);
  assert.equal(
    await ask('correct', {
      entryId,
      entryRevision: 2,
      ...at('09:00', '10:30'),
    }),
    'timeClock.nothingChanged',
  );
  assert.equal(
    await ask('add', { workerRecordId: w.ben.worker, ...at('10:00', '10:45') }),
    'timeClock.overlapsOtherEntry',
  );
  assert.equal(
    await ask('add', { workerRecordId: w.ben.worker, ...at('10:30', '10:45') }),
    'succeeded',
    'two entries that touch do not overlap',
  );
  assert.equal(await ask('remove', { entryId, entryRevision: 2 }), 'succeeded');
  assert.equal(
    await ask('remove', { entryId, entryRevision: 3 }),
    'timeClock.entryRemoved',
  );
  await closeBooks(w, null);
  await drop();
});

test('the same press twice is one correction; of two people at once one wins; an assistant writes none', async () => {
  const s = await shop();
  const { w } = s;
  const drops = [
    await named(w, w.ana, [RIGHT(VISIT)]),
    await named(w, w.ben, [RIGHT(VISIT)]),
  ];
  const visit = await s.visit('Twice', '64');
  await w.settle();
  await w.clock('2027-03-01T16:00:00Z');
  const { entryId } = await w.clockIn(w.ben, VISIT, visit);
  await w.clock('2027-03-01T18:00:00Z');
  await w.settle();
  const to = (who: Person, time: string, key?: string) =>
    correct(
      w,
      who,
      VISIT,
      visit,
      'correct',
      {
        entryId: String(entryId),
        entryRevision: 2,
        startedAt: local('2027-03-01', '09:00'),
        endedAt: local('2027-03-01', time),
      },
      key,
    );
  const both = await Promise.all([
    outcome(to(w.ana, '10:00')),
    outcome(to(w.ben, '10:15')),
  ]);
  assert.deepEqual(
    both.sort(),
    ['succeeded', 'timeClock.entryChanged'],
    'two people corrected one entry at once',
  );
  const key = randomUUID();
  const add = () =>
    correct(
      w,
      w.ana,
      VISIT,
      visit,
      'add',
      {
        workerRecordId: w.ana.worker,
        startedAt: local('2027-03-01', '09:00'),
        endedAt: local('2027-03-01', '10:00'),
      },
      key,
    );
  const [one, two] = [await add(), await add()];
  assert.equal(two.entryId, one.entryId);
  const rows = await w.entries('manager', VISIT, visit);
  assert.equal(rows.length, 2, 'one press added time twice');
  assert.deepEqual(rows.map((row) => row.marks).sort(), [
    ['Added'],
    ['Corrected'],
  ]);

  const { operationGateway, operationMediation } = w.world.runtime;
  const said = await outcome(
    w.run('manager', (view) =>
      operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: `${NS}:operation.${CORRECT(VISIT)}`,
          input: {
            recordId: visit,
            arguments: {
              act: 'remove',
              entryId: String(one.entryId),
              entryRevision: 1,
              reason: 'Asked to',
            },
          },
          idempotencyKey: randomUUID(),
          confirmationGrant: null,
        },
        operationMediation.issueInvocation(view, 'AGENT'),
      ),
    ),
  );
  assert.notEqual(said, 'succeeded', 'an assistant removed time by itself');
  for (const drop of drops) await drop();
});

test('an Issue and a correction at one moment: one comes after the other', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const visit = await s.visit('Race', '64');
  await w.clock('2025-05-05T00:00:00Z');
  const added = await correct(w, w.ana, VISIT, visit, 'add', {
    workerRecordId: w.ben.worker,
    startedAt: local('2025-05-02', '09:00'),
    endedAt: local('2025-05-02', '11:00'),
  });
  const { documentId } = await s.press(VISIT, visit);
  // A correction is written and not committed; Issue waits for it.
  const writer = await w.admin.connect();
  let issuing: Promise<string>;
  try {
    await writer.query('BEGIN');
    await writer.query(
      `INSERT INTO platform.time_entry_revisions
       SELECT (jsonb_populate_record(v, jsonb_build_object('revision',2,'cause','correct','reason','Race','end_source','stated',
                'ended_at',v.started_at+interval '90 minutes','seconds',5400))).*
         FROM platform.time_entry_revisions v WHERE v.entry_id=$1`,
      [added.entryId],
    );
    await writer.query(
      "UPDATE platform.time_entry_heads SET revision=2, ended_at=started_at+interval '90 minutes' WHERE entry_id=$1",
      [added.entryId],
    );
    issuing = outcome(s.issue(documentId!, '128'));
    for (let tries = 0; ; tries += 1) {
      const waiting = await w.admin.query(
        "SELECT 1 FROM pg_locks WHERE locktype IN ('transactionid','tuple') AND NOT granted",
      );
      if (waiting.rowCount) break;
      assert.ok(tries < 400, 'Issue did not wait for the correction');
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    await writer.query('COMMIT');
  } finally {
    writer.release();
  }
  assert.notEqual(
    await issuing,
    'succeeded',
    'issued hours that were corrected',
  );
  await drop();
});

test('the page: who may correct sees the way, reads old and new before the yes, and everybody who sees the time sees what was changed', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(VISIT)]);
  const visit = await s.visit('Page', '64');
  await w.settle();
  await w.clock('2027-04-05T15:00:00Z');
  const { entryId } = await w.clockIn(w.ben, VISIT, visit);
  await w.clock('2027-04-05T17:00:00Z');
  await w.settle();
  const { runtime } = w.world;
  const server = createSurfaceRuntimeServer(runtime.entry, {
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
    queryGateway: runtime.queryGateway,
    timeClock: runtime.timeClock as never,
    stepButtons: runtime.stepButtons,
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const text = (html: string) =>
    html.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');
  const ask = async (
    who: Person,
    path: string,
    form?: Record<string, string>,
  ) => {
    const response = await fetch(new URL(path, base), {
      ...headers(who.actor),
      redirect: 'manual',
      ...(form && {
        method: 'POST',
        body: new URLSearchParams(form),
        headers: {
          ...headers(who.actor).headers,
          origin: base,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/x-www-form-urlencoded',
        },
      }),
    });
    return {
      status: response.status,
      html: await response.text(),
      to: response.headers.get('location'),
    };
  };
  try {
    const record = `/?${new URLSearchParams({ surface: `${NS}:surface.${VISIT}_detail`, record: visit, [SCOPE(VISIT)]: COMPANY }).toString()}`;
    const shown = await ask(w.ana, record);
    const button = placedButton('correctTime', VISIT, 'detail');
    const beside = new RegExp(
      `name="stepButton" value="${button}"><input type="hidden" name="stepRow" value="${String(entryId)}"`,
      'u',
    );
    assert.match(shown.html, beside, 'no button leads to the correction');
    // Ben may clock and read; no button is shown, and a press answers no.
    assert.doesNotMatch((await ask(w.ben, record)).html, /name="stepButton"/u);
    const press = (who: typeof w.ana, more: Record<string, string> = {}) =>
      ask(who, record, {
        stepButton: button,
        stepRow: String(entryId),
        ...more,
      });
    // The engine asks by itself too, whoever calls it.
    for (const [who, may] of [
      [w.ana, true],
      [w.ben, false],
    ] as const)
      assert.equal(
        await runtime.entry.run(headers(who.actor), (view) =>
          runtime.engines.of('correctTime')!.may(
            view,
            {
              entityId: `${NS}:entity.${VISIT}`,
              company: COMPANY,
              recordId: visit,
              rowId: String(entryId),
            },
            {},
          ),
        ),
        may,
        'the engine does not ask the right by itself',
      );
    const denied = await press(w.ben);
    assert.equal(
      denied.status,
      404,
      'whoever clocks in reads the page that corrects',
    );
    assert.doesNotMatch(text(denied.html), /09:00/u);
    const form = await press(w.ana);
    assert.match(
      form.html,
      /name="ask:startedAt" required value="2027-04-05T09:00"/u,
    );
    const typed = {
      stepStage: 'review',
      'ask:startedAt': '2027-04-05T09:00',
      'ask:endedAt': '2027-04-05T10:30',
      'ask:reason': 'Left at half past ten',
    };
    assert.match(
      text(
        (await press(w.ana, { ...typed, 'ask:endedAt': '2027-04-05T08:00' }))
          .html,
      ),
      /To has to be later than From\./u,
    );
    const review = await press(w.ana, typed);
    const read = text(review.html);
    assert.match(
      read,
      /Time 2027-04-05 09:00 to 11:00 \(2 h 0 min\) 2027-04-05 09:00 to 10:30 \(1 h 30 min\)/u,
    );
    assert.match(read, /An issued invoice does not change/u);
    assert.deepEqual(
      await seconds(w, VISIT, visit),
      [7200],
      'written before the yes',
    );
    const yes = engineForm(review.html, 'review');
    // Without the right a yes that was shown to somebody else does nothing.
    assert.equal((await ask(w.ben, record, yes)).status, 404);
    // Other times than the ones that were read are no yes.
    assert.match(
      text(
        (
          await ask(w.ana, record, {
            ...yes,
            'ask:endedAt': '2027-04-05T10:45',
          })
        ).html,
      ),
      /This entry was changed\. Check it and try again\./u,
    );
    assert.deepEqual(await seconds(w, VISIT, visit), [7200]);
    const done = await ask(w.ana, record, yes);
    assert.equal(done.status, 200, text(done.html).slice(0, 600));
    assert.match(text(done.html), /is 2027-04-05 09:00 to 10:30/u);
    assert.deepEqual(await seconds(w, VISIT, visit), [5400]);
    // A page opened before says so; nothing is written over the newer entry.
    assert.match(
      text((await ask(w.ana, record, { ...yes, stepKey: randomUUID() })).html),
      /This entry was changed\. Check it and try again\./u,
    );
    const after = text((await ask(w.ben, record)).html);
    assert.match(after, /1 entry was corrected, added or removed/u);
    assert.match(
      after,
      /Clocked out 2027-04-05 09:00 to 11:00 \(2 h 0 min\)/u,
      'the old entry cannot be read',
    );
    assert.match(
      after,
      /Corrected 2027-04-05 09:00 to 10:30 \(1 h 30 min\) Ana Ruiz .* Left at half past ten/u,
    );
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await drop();
});

test('a day clock beside the job clock: 8 h 30 min, 5 h 30 min on jobs, 3 h on no job', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [RIGHT(DAY), RIGHT(VISIT)]);
  const { ben } = w;
  const day = await s.made(DAY, { name: 'Monday' }, {});
  const other = await s.made(DAY, { name: 'Another' }, {});
  const visit = await s.visit('Of a day', '64');
  const job = await s.job('Of a day');
  // Denver is six hours behind UTC in May.
  const at = (time: string) => w.clock(`2027-05-03T${time}:00Z`);
  const out = async (type: string, recordId: string, entry: unknown) =>
    w.clockOut(ben, type, recordId, String(entry), 1);
  await w.settle();
  await at('14:00');
  const mine = await Promise.all([
    outcome(w.clockIn(ben, DAY, day)),
    outcome(w.clockIn(ben, DAY, other)),
  ]);
  assert.deepEqual(
    mine.sort(),
    ['succeeded', 'timeClock.alreadyClockedIn'],
    'one person runs two days at once',
  );
  const [open] = (await w.heads()).filter(
    (head) => head.state === 'open' && head.is_day,
  );
  const onDay = String(open!.record_id);
  await at('14:15');
  const first = await w.clockIn(ben, VISIT, visit);
  assert.equal(
    await outcome(w.clockIn(ben, JOB, job)),
    'timeClock.alreadyClockedIn',
    'the day let a person work on two jobs at once',
  );
  await at('16:15');
  await out(VISIT, visit, first.entryId);
  assert.ok(
    (await w.heads()).some(
      (head) => head.entry_id === open!.entry_id && head.state === 'open',
    ),
    'clocking out of a job ended the day',
  );
  await at('17:00');
  const second = await w.clockIn(ben, JOB, job);
  await at('20:30');
  await out(JOB, job, second.entryId);
  await at('22:30');
  await out(DAY, onDay, open!.entry_id);

  // The hours and the bill of a job are the job's alone.
  assert.deepEqual(await seconds(w, VISIT, visit), [7200]);
  assert.deepEqual(await seconds(w, JOB, job), [12_600]);
  const { documentId } = await s.press(VISIT, visit);
  assert.deepEqual(await s.lines(documentId!), [
    ['2 h at CAD 64.00 an hour, 3 May 2027', '128.00'],
  ]);
  const myTime = () =>
    w.run(ben.actor, (view) => w.world.runtime.timeClock.myTime(view));
  const one = (await myTime()).days!.find(
    (row) => row.entryId === open!.entry_id,
  )!;
  assert.deepEqual([one.daySeconds, one.jobSeconds], [30_600, 19_800]);
  assert.ok(
    !(await myTime()).rows.some((row) => row.entryId === open!.entry_id),
    'the day is listed among the time on jobs',
  );

  // Corrected, the day and the job are still apart: a day may lie over jobs,
  // never over another day.
  const put = (type: string, recordId: string, from: string, to: string) =>
    outcome(
      correct(w, w.ana, type, recordId, 'add', {
        workerRecordId: ben.worker,
        startedAt: local('2027-05-03', from),
        endedAt: local('2027-05-03', to),
      }),
    );
  assert.equal(
    await put(DAY, onDay, '15:00', '16:00'),
    'timeClock.overlapsOtherEntry',
    'two days of one person overlap',
  );
  assert.equal(await put(VISIT, visit, '15:00', '16:00'), 'succeeded');
  const now = (await myTime()).days!.find(
    (row) => row.entryId === open!.entry_id,
  )!;
  assert.deepEqual([now.daySeconds, now.jobSeconds], [30_600, 23_400]);
  await drop();
});
