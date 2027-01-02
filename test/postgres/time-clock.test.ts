// postgres-suite: postgres-460 (estimate 193 s)
/**
 * TIME-CLOCK slice 1 (docs/design-notes/TIME-CLOCK.md §13, confirming read
 * A1-A5). One world for the ordinary path and the controls that only need
 * state; the destructive fixtures (no calendar, no rules) run last on it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { saidOf } from '../helpers/page-says.js';
import { knownHtml } from '../helpers/record-part-pages.js';
import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { myTime } from '../helpers/my-time.js';
import { timeClockListsRelease } from '../helpers/time-clock-fixture.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  CLOCK_PERMISSION,
  DELIVERY,
  ENTRIES_PERMISSION,
  headers,
  memberships,
  op,
  outcome,
  REPAIR,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';

const T = (hhmmss: string, day = '2031-03-04') => `${day}T${hhmmss}Z`;

async function waitForLockWaiters(w: TimeWorld, count: number) {
  for (let i = 0; i < 400; i += 1) {
    const { rows } = await w.admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname=current_database() AND wait_event_type='Lock'`,
    );
    if (rows[0]!.n >= count) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('the two writers never met at the held point');
}

/** Holds the injected clock shut until released: writers pause inside time_now(). */
async function holdClock(w: TimeWorld) {
  const client = await w.admin.connect();
  await client.query('SELECT pg_advisory_lock(4242)');
  await w.admin.query('UPDATE public.time_test_clock SET gate=true');
  return async () => {
    await w.admin.query('UPDATE public.time_test_clock SET gate=false');
    await client.query('SELECT pg_advisory_unlock(4242)');
    client.release();
  };
}

const tableOf = (local: string) =>
  `north_star_module.${physicalNameFor('table', `${NS}:entity.${local}`)}`;

/**
 * Moves the person to a new non-owner role: every grant of the demo role except
 * the custom permissions, plus exactly the `minted` ones. Returns the role and a
 * restore that puts the person back on the demo membership.
 */
async function memberOfRole(
  w: TimeWorld,
  who: TimeWorld['ben'],
  roleKey: string,
  minted: readonly string[],
) {
  const role = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
    [w.tenant, w.environment, role, roleKey],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (g.permission_id NOT LIKE 'northstar.app:permission.custom\\_%' OR g.permission_id = ANY($5))`,
    [w.tenant, w.environment, role, who.principal, minted],
  );
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [w.tenant, w.environment, who.principal],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
    [w.tenant, w.environment, who.principal, role, COMPANY],
  );
  return {
    role,
    restore: async () => {
      await w.admin.query(
        `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
            WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
        [w.tenant, w.environment, who.principal, role],
      );
      await memberships(w, who, [null]);
    },
  };
}

let shared:
  | Promise<{
      w: TimeWorld;
      ana: TimeWorld['ana'];
      ben: TimeWorld['ben'];
      tick: (minutes?: number) => Promise<string>;
      jump: (instant: string) => Promise<void>;
      r1: string;
      r2: string;
      d1: string;
    }>
  | undefined;
/**
 * One world for the file, made by whichever test runs first. Every test is
 * self-contained on it (its own records, clocked out at the end), so an
 * expected-red run that selects one test sees only that test's failure.
 */
function world() {
  shared ??= (async () => {
    const w = await timeWorld('time-clock', timeClockListsRelease());
    const { ana, ben } = w;
    await w.link(ana);
    await w.link(ben);
    let minute = 0;
    /** A strictly later server instant on each call. */
    const tick = async (minutes = 1) => {
      minute += minutes;
      const at = new Date(Date.parse(T('06:00:00')) + minute * 60_000);
      await w.clock(at.toISOString());
      return at.toISOString();
    };
    const jump = async (instant: string) => {
      minute = Math.max(
        minute,
        (Date.parse(instant) - Date.parse(T('06:00:00'))) / 60_000,
      );
      await tick(0);
    };
    const r1 = await w.record(REPAIR, 'RO-1042');
    const r2 = await w.record(REPAIR, 'RO-1043');
    const d1 = await w.record(DELIVERY, 'DEL-7');
    return { w, ana, ben, tick, jump, r1, r2, d1 };
  })();
  return shared;
}

test('A1 / C20: a person removed from the company still clocks out of their own entry through the serving runtime, and the reply reads nothing from the record', async () => {
  const { w, ben, tick } = await world();
  await w.settle();
  await memberships(w, ben, [w.companyB]);
  const order = await w.record(REPAIR, 'RO-B-1', w.companyB);
  await tick();
  const opened = await w.clockIn(ben, REPAIR, order);
  assert.equal(opened.state, 'open');
  assert.equal(opened.personName, 'Ben Okafor');
  // Ben leaves company B. The record page's Task path now refuses him:
  // the gateway requires the operation permission in the record's company.
  await memberships(w, ben, [COMPANY]);
  assert.notEqual(
    await outcome(
      w.invoke(ben.actor, op(REPAIR, 'clock_out'), {
        recordId: order,
        arguments: { entryId: opened.entryId, entryRevision: 1 },
      }),
    ),
    'succeeded',
    'the gateway admitted a clock-out the person may no longer make there',
  );
  const mine = await w.run(ben.actor, (view) =>
    w.world.runtime.timeClock.myOpenEntries(view),
  );
  assert.equal(mine.name, 'Ben Okafor');
  assert.equal(mine.entries.length, 1);
  assert.equal(mine.entries[0]!.entryId, opened.entryId);
  assert.equal(mine.entries[0]!.title, null, 'an unreadable record was titled');
  const at = await tick(30);
  const closed = await w.run(ben.actor, (view) =>
    w.world.runtime.timeClock.ownClockOut(view, {
      entryId: String(opened.entryId),
      entryRevision: 1,
    }),
  );
  assert.ok(
    !('refused' in closed),
    `own clock-out refused: ${JSON.stringify(closed)}`,
  );
  assert.equal(closed.entryId, opened.entryId);
  assert.equal(closed.endedAt && new Date(closed.endedAt).toISOString(), at);
  assert.equal(closed.seconds, 1800);
  assert.deepEqual(
    Object.keys(closed).toSorted(),
    [
      'endedAt',
      'entryId',
      'invocationId',
      'personName',
      'revision',
      'seconds',
      'startedAt',
      'state',
      'workDay',
    ],
    'the own clock-out reply carries a field that could come from the record',
  );
  const trust = await w.admin.query(
    `SELECT i.action_id, i.execution_principal_kind, c.change_document_id, v.domain_event_id, o.outbox_id
         FROM platform.trust_action_invocations i
         JOIN platform.trust_business_change_documents c USING (tenant_id,environment_id,invocation_id)
         JOIN platform.trust_domain_events v ON v.invocation_id=i.invocation_id
         JOIN platform.trust_outbox o ON o.invocation_id=i.invocation_id
        WHERE i.invocation_id=$1`,
    [closed.invocationId],
  );
  assert.equal(trust.rowCount, 1, 'own clock-out wrote no trust rows');
  assert.equal(trust.rows[0].action_id, `${NS}:operation.${REPAIR}_clock_out`);
  assert.equal(trust.rows[0].execution_principal_kind, 'HUMAN');
  await memberships(w, ben, [null]);
});

test('pinning: a minted custom_ permission granted to a non-owner role lets a technician clock in', async () => {
  const { w, ben, tick } = await world();
  await w.settle();
  const role = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'technician')`,
    [w.tenant, w.environment, role],
  );
  const minted = [
    CLOCK_PERMISSION(REPAIR),
    ENTRIES_PERMISSION(REPAIR),
    `${NS}:permission.${REPAIR}_read`,
  ];
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (g.permission_id NOT LIKE 'northstar.app:permission.custom\\_%' OR g.permission_id = ANY($5))`,
    [w.tenant, w.environment, role, ben.principal, minted],
  );
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [w.tenant, w.environment, ben.principal],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
    [w.tenant, w.environment, ben.principal, role, COMPANY],
  );
  const order = await w.record(REPAIR, 'RO-TECH');
  await tick();
  const opened = await w.clockIn(ben, REPAIR, order);
  assert.equal(opened.state, 'open');
  await tick(5);
  await w.clockOut(ben, REPAIR, order, String(opened.entryId), 1);
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4)`,
    [w.tenant, w.environment, ben.principal, role],
  );
  await memberships(w, ben, [null]);
});

test('C1: clock instants are server instants; any other key refuses', async () => {
  const { w, ana, tick, r1 } = await world();
  await w.settle();
  const at = await tick();
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_in'), {
        recordId: r1,
        arguments: { startedAt: T('05:00:00') },
      }),
    ),
    'timeClock.inputRefused',
    'a client-stated instant was not refused',
  );
  const opened = await w.clockIn(ana, REPAIR, r1);
  assert.equal(new Date(String(opened.startedAt)).toISOString(), at);
  await tick(10);
  const closed = await w.clockOut(ana, REPAIR, r1, String(opened.entryId), 1);
  assert.equal(closed.seconds, 600);
});

test("C3: only the entry's person clocks it out", async () => {
  const { w, ana, ben, tick, r1 } = await world();
  await w.settle();
  await tick();
  const opened = await w.clockIn(ana, REPAIR, r1);
  assert.equal(
    await outcome(
      w.invoke(ben.actor, op(REPAIR, 'clock_out'), {
        recordId: r1,
        arguments: { entryId: opened.entryId, entryRevision: 1 },
      }),
    ),
    'timeClock.notYourEntry',
    "Ben clocked out Ana's entry",
  );
  const head = (await w.heads()).find((h) => h.entry_id === opened.entryId)!;
  assert.equal(head.state, 'open', "Ben closed Ana's entry");
  await tick();
  await w.clockOut(ana, REPAIR, r1, String(opened.entryId), 1);
});

test('an entryRevision beyond the integer range is a refusal, not a server error', async () => {
  const { w, ana, tick, r1 } = await world();
  await w.settle();
  await tick();
  const opened = await w.clockIn(ana, REPAIR, r1);
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_out'), {
        recordId: r1,
        arguments: { entryId: opened.entryId, entryRevision: 99_999_999_999 },
      }),
    ),
    'timeClock.inputRefused',
    'an out-of-range revision was not a refusal',
  );
  await tick();
  await w.clockOut(ana, REPAIR, r1, String(opened.entryId), 1);
});

test('the same record id under two types is two places: open here keys on the type too', async () => {
  const { w, ana, tick } = await world();
  await w.settle();
  const shared = randomUUID();
  await w.record(REPAIR, 'RO-SHARED', COMPANY, shared);
  await w.record(DELIVERY, 'DEL-SHARED', COMPANY, shared);
  await tick();
  const first = await w.clockIn(ana, REPAIR, shared);
  assert.equal(first.state, 'open');
  await tick();
  assert.equal(
    await outcome(w.clockIn(ana, DELIVERY, shared)),
    'timeClock.alreadyClockedIn',
    'a Delivery with the same id was taken for the Repair order',
  );
  await tick();
  await w.clockOut(ana, REPAIR, shared, String(first.entryId), 1);
});

test('C18: a clock-out closes only an entry of its own record and block', async () => {
  const { w, ana, tick, r1, d1 } = await world();
  await w.settle();
  await tick();
  const opened = await w.clockIn(ana, DELIVERY, d1);
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_out'), {
        recordId: r1,
        arguments: { entryId: opened.entryId, entryRevision: 1 },
      }),
    ),
    'timeClock.notThisRecord',
    'a Repair order clock-out closed a Delivery entry',
  );
  assert.equal(
    (await w.heads()).find((h) => h.entry_id === opened.entryId)!.state,
    'open',
  );
  await tick();
  await w.clockOut(ana, DELIVERY, d1, String(opened.entryId), 1);
});

test('refuse: one open clock per person, a plain refusal naming the other entry; the same record twice refuses', async () => {
  const { w, ana, tick, r1, r2 } = await world();
  await w.settle();
  await tick();
  const opened = await w.clockIn(ana, REPAIR, r1);
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_in'), { recordId: r2 }),
    ),
    'timeClock.alreadyClockedIn',
  );
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_in'), { recordId: r1 }),
    ),
    'timeClock.alreadyHere',
  );
  await tick();
  await w.clockOut(ana, REPAIR, r1, String(opened.entryId), 1);
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_out'), {
        recordId: r1,
        arguments: { entryId: opened.entryId, entryRevision: 1 },
      }),
    ),
    'timeClock.alreadyClockedOut',
  );
});

test('C2: one open clock per person under refuse, even when two clock-ins meet at the same point', async () => {
  const { w, ana, tick, r2, d1 } = await world();
  await w.settle();
  // The person's row exists first, so only its FOR UPDATE can serialize these
  // two writers on two different records (an insert would serialize them).
  await tick();
  const warm = await w.clockIn(ana, REPAIR, r2);
  await tick();
  await w.clockOut(ana, REPAIR, r2, String(warm.entryId), 1);
  const release = await holdClock(w);
  await tick();
  const first = outcome(w.clockIn(ana, REPAIR, r2));
  const second = outcome(w.clockIn(ana, DELIVERY, d1));
  await waitForLockWaiters(w, 2);
  await release();
  const results = [await first, await second].toSorted();
  assert.deepEqual(
    results,
    ['succeeded', 'timeClock.alreadyClockedIn'],
    'two open entries for one person',
  );
  const open = (await w.heads()).filter(
    (h) => h.principal_id === ana.principal && h.state === 'open',
  );
  assert.equal(open.length, 1);
  await tick();
  await w.clockOut(
    ana,
    open[0]!.entity_id === `${NS}:entity.${REPAIR}` ? REPAIR : DELIVERY,
    String(open[0]!.record_id),
    String(open[0]!.entry_id),
    1,
  );
});

test('C10: a replay returns the first result and entry; a double tap waits for the first and replays it', async () => {
  const { w, ana, tick, r1, r2 } = await world();
  await w.settle();
  await tick();
  const key = randomUUID();
  const opened = await w.clockIn(ana, REPAIR, r1, key);
  const replay = await w.clockIn(ana, REPAIR, r1, key);
  assert.equal(replay.entryId, opened.entryId);
  assert.equal(replay.startedAt, opened.startedAt);
  await tick();
  await w.clockOut(ana, REPAIR, r1, String(opened.entryId), 1);
  // Two connections with one request key, held inside the first writer.
  const doubleKey = randomUUID();
  const release = await holdClock(w);
  await tick();
  const first = w.clockIn(ana, REPAIR, r2, doubleKey);
  const second = w.clockIn(ana, REPAIR, r2, doubleKey);
  await waitForLockWaiters(w, 2);
  await release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(
    a.entryId,
    b.entryId,
    'a double tap answered something other than the first clock-in',
  );
  await tick();
  await w.clockOut(ana, REPAIR, r2, String(a.entryId), 1);
});

test('C11: a clock stepping back never gives a negative duration or interleaved entries', async () => {
  const { w, ana, tick, r1 } = await world();
  await w.settle();
  const start = await tick(10);
  const opened = await w.clockIn(ana, REPAIR, r1);
  await w.clock(new Date(Date.parse(start) - 2000).toISOString());
  const closed = await w
    .clockOut(ana, REPAIR, r1, String(opened.entryId), 1)
    .catch((error: Error) => ({ failed: error.message, seconds: null }));
  assert.equal(closed.seconds, 0, 'a clock-out ended before its start');
  const end = await tick(5);
  const again = await w.clockIn(ana, REPAIR, r1);
  await tick();
  const done = await w.clockOut(ana, REPAIR, r1, String(again.entryId), 1);
  await w.clock(
    new Date(Date.parse(String(done.endedAt)) - 2000).toISOString(),
  );
  const third = await w.clockIn(ana, REPAIR, r1);
  assert.ok(
    Date.parse(String(third.startedAt)) >= Date.parse(String(done.endedAt)),
    'an entry started before the previous end',
  );
  void end;
  await tick();
  await w.clockOut(ana, REPAIR, r1, String(third.entryId), 1);
});

test('C7: an unlinked person writes nothing', async () => {
  const { w, ana, ben, tick, r1 } = await world();
  await w.settle();
  await w.admin.query(
    `UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$3
      WHERE (tenant_id,principal_id)=($1,$2) AND unlinked_at IS NULL`,
    [w.tenant, ben.principal, ana.principal],
  );
  const before = (await w.heads()).length;
  await tick();
  assert.equal(
    await outcome(
      w.invoke(ben.actor, op(REPAIR, 'clock_in'), { recordId: r1 }),
    ),
    'worker.notLinked',
    'an unlinked person was not refused worker.notLinked',
  );
  assert.equal((await w.heads()).length, before);
  await w.link(ben);
});

test('C9 and A5: the Time list reads heads only; a clock-closed entry past the limit is marked', async () => {
  const { w, ana, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-LIST');
  await tick();
  const opened = await w.clockIn(ana, REPAIR, order);
  await tick(13 * 60);
  await w.clockOut(ana, REPAIR, order, String(opened.entryId), 1);
  await tick();
  const benOpen = await w.clockIn(ben, REPAIR, order);
  await tick(12 * 60 + 5);
  const rows = await w.entries(ana.actor, REPAIR, order);
  assert.equal(rows.length, 2, 'a closed entry was listed once per revision');
  const anaRow = rows.find((r) => r.entryId === opened.entryId)!;
  assert.deepEqual(
    anaRow.marks,
    ['Closed after 13 h 0 min'],
    'a late clock-out carries no mark',
  );
  assert.equal(anaRow.seconds, 13 * 3600);
  const benRow = rows.find((r) => r.entryId === benOpen.entryId)!;
  assert.deepEqual(benRow.marks, ['Open too long']);
  await tick();
  await w.clockOut(ben, REPAIR, order, String(benOpen.entryId), 1);
});

test("C14: the indicator shows only the viewer's own entries", async () => {
  const { w, ana, ben, tick, r1 } = await world();
  await w.settle();
  await tick();
  const opened = await w.clockIn(ana, REPAIR, r1);
  const anaMine = await w.run(ana.actor, (v) =>
    w.world.runtime.timeClock.myOpenEntries(v),
  );
  assert.equal(anaMine.entries.length, 1);
  assert.equal(anaMine.entries[0]!.title, 'RO-1042');
  const benMine = await w.run(ben.actor, (v) =>
    w.world.runtime.timeClock.myOpenEntries(v),
  );
  assert.deepEqual(benMine.entries, [], "Ben sees Ana's clock");
  // Ana stops her clock from the indicator.
  await tick();
  const closed = await w.run(ana.actor, (v) =>
    w.world.runtime.timeClock.ownClockOut(v, {
      entryId: String(opened.entryId),
      entryRevision: 1,
    }),
  );
  assert.ok(!('refused' in closed));
  // Ben cannot use the indicator path on Ana's entry.
  await tick();
  const again = await w.clockIn(ana, REPAIR, r1);
  const stolen = await w.run(ben.actor, (v) =>
    w.world.runtime.timeClock.ownClockOut(v, {
      entryId: String(again.entryId),
      entryRevision: 1,
    }),
  );
  assert.deepEqual(stolen, { refused: 'timeClock.notYourEntry' });
  await tick();
  await w.clockOut(ana, REPAIR, r1, String(again.entryId), 1);
});

test('C4: a reader in company A never reads company B entries', async () => {
  const { w, ana, tick, r1 } = await world();
  await w.settle();
  await tick();
  const opened = await w.clockIn(ana, REPAIR, r1);
  await tick();
  await w.clockOut(ana, REPAIR, r1, String(opened.entryId), 1);
  // Through the serving query, as the page reads it: company A sees its entry.
  const before = await w.entries(ana.actor, REPAIR, r1, COMPANY);
  assert.equal(before.length >= 1, true, 'the company A reader saw no time');
  // The entry's company is company B (a stale head or a record that moved).
  await w.admin.query(
    'UPDATE platform.time_entry_heads SET company_id=$1 WHERE (tenant_id,environment_id,entry_id)=($2,$3,$4)',
    [w.companyB, w.tenant, w.environment, opened.entryId],
  );
  const rows = await w.entries(ana.actor, REPAIR, r1, COMPANY);
  await w.admin.query(
    'UPDATE platform.time_entry_heads SET company_id=$1 WHERE (tenant_id,environment_id,entry_id)=($2,$3,$4)',
    [COMPANY, w.tenant, w.environment, opened.entryId],
  );
  assert.equal(
    rows.some((row) => row.entryId === opened.entryId),
    false,
    'a company A reader saw company B time',
  );
});

test('C4b: the time permission alone reads no record field; with the record read it lists', async () => {
  const { w, ana, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-PAYROLL');
  await tick();
  const opened = await w.clockIn(ana, REPAIR, order);
  await tick();
  await w.clockOut(ana, REPAIR, order, String(opened.entryId), 1);
  const readPermission = `${NS}:permission.${REPAIR}_read`;
  const timeOnly = await memberOfRole(w, ben, 'payroll-time-only', [
    ENTRIES_PERMISSION(REPAIR),
  ]);
  const refused = await outcome(w.entries(ben.actor, REPAIR, order));
  await timeOnly.restore();
  assert.notEqual(
    refused,
    'succeeded',
    'a role holding only the time permission read the record',
  );
  const both = await memberOfRole(w, ben, 'payroll-time-and-record', [
    ENTRIES_PERMISSION(REPAIR),
    readPermission,
  ]);
  const rows = await w.entries(ben.actor, REPAIR, order);
  await both.restore();
  assert.equal(rows.length, 1, 'the role holding both permissions saw no time');
});

test('A2: a same-key retry after the clock permission is revoked is refused, not replayed', async () => {
  const { w, ben, tick } = await world();
  await w.settle();
  const minted = [
    CLOCK_PERMISSION(REPAIR),
    ENTRIES_PERMISSION(REPAIR),
    `${NS}:permission.${REPAIR}_read`,
  ];
  const member = await memberOfRole(w, ben, 'technician-then-revoked', minted);
  const order = await w.record(REPAIR, 'RO-REVOKED');
  await tick();
  const key = randomUUID();
  const opened = await w.clockIn(ben, REPAIR, order, key);
  assert.equal(opened.state, 'open');
  // The retry goes straight to the writer, past the gateway's own check.
  const retry = () =>
    w.asRuntimeWrite(ben.actor, async (client, view) => {
      const { rows: epoch } = await client.query<{ epoch: string }>(
        'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
        [w.tenant, w.environment],
      );
      return (
        await client.query<{ result: Record<string, unknown> }>(
          'SELECT platform.time_apply($1,$2,$3,$4,$5,$6) AS result',
          [
            view.release.releaseId,
            view.pointer.fence,
            `${NS}:operation.${op(REPAIR, 'clock_in')}`,
            key,
            { recordId: order },
            {
              executionPrincipal: {
                principalId: view.principalId,
                kind: 'HUMAN',
              },
              requestId: view.requestId,
              channel: 'UI',
              policyVersion: `northstar.current-policy/${epoch[0]!.epoch}`,
            },
          ],
        )
      ).rows[0]!.result;
    });
  const replayed = await retry();
  assert.equal(
    replayed.entryId,
    opened.entryId,
    'the direct retry did not replay while the permission was held',
  );
  await w.admin.query(
    `UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
    [w.tenant, w.environment, member.role, CLOCK_PERMISSION(REPAIR)],
  );
  const after = await retry();
  await member.restore();
  assert.deepEqual(
    after,
    { refused: 'timeClock.endpointUnavailable' },
    'a same-key retry after revocation was replayed',
  );
  await tick();
  await w.clockOut(ben, REPAIR, order, String(opened.entryId), 1);
});

/** Clocks the person in and out on the record with a note; answers the entry. */
async function noted(
  w: TimeWorld,
  tick: () => Promise<string>,
  who: TimeWorld['ana'],
  order: string,
  note?: string,
) {
  await tick();
  const opened = await w.clockIn(who, REPAIR, order);
  await tick();
  await w.invoke(who.actor, op(REPAIR, 'clock_out'), {
    recordId: order,
    arguments: {
      entryId: opened.entryId,
      entryRevision: 1,
      ...(note === undefined ? {} : { note }),
    },
  });
  return String(opened.entryId);
}

test('TIME-NOTES-1: each entry is read with the note typed at its own clock out, from the page or from the top bar', async () => {
  const { w, ana, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-NOTES');
  const first = await noted(w, tick, ana, order, 'Replaced the seal');
  const silent = await noted(w, tick, ana, order);
  const second = await noted(w, tick, ben, order, 'Tested under load');
  await tick();
  const fourth = await w.clockIn(ana, REPAIR, order);
  await tick();
  const closed = await w.run(ana.actor, (view) =>
    w.world.runtime.timeClock.ownClockOut(view, {
      entryId: String(fourth.entryId),
      entryRevision: 1,
      note: 'Closed from the top bar',
    }),
  );
  assert.ok(!('refused' in closed));
  await tick();
  const open = await w.clockIn(ben, REPAIR, order);
  const rows = await w.entries(ana.actor, REPAIR, order);
  assert.deepEqual(
    rows.map((row) => [row.entryId, row.personName, row.note]),
    [
      [first, 'Ana Ruiz', 'Replaced the seal'],
      [silent, 'Ana Ruiz', null],
      [second, 'Ben Okafor', 'Tested under load'],
      [fourth.entryId, 'Ana Ruiz', 'Closed from the top bar'],
      [open.entryId, 'Ben Okafor', null],
    ],
    'a note was read on the wrong entry',
  );
  await tick();
  await w.clockOut(ben, REPAIR, order, String(open.entryId), 1);
});

test('TIME-NOTES-1: a person who may open the record but not see its time never reads a note', async () => {
  const { w, ana, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-NOTES-HIDDEN');
  await noted(w, tick, ana, order, 'Private to time readers');
  const recordOnly = await memberOfRole(w, ben, 'record-without-time', [
    `${NS}:permission.${REPAIR}_read`,
  ]);
  const served = await outcome(w.entries(ben.actor, REPAIR, order));
  // Past the gateway: SQL refuses on its own.
  const direct = await outcome(
    w.asRuntime(ben.actor, (client, view) =>
      client.query('SELECT platform.time_entries_for_record($1,$2,$3,$4,$5)', [
        view.release.releaseId,
        ENTRIES_PERMISSION(REPAIR),
        `${NS}:entity.${REPAIR}`,
        order,
        COMPANY,
      ]),
    ),
  );
  await recordOnly.restore();
  assert.notEqual(served, 'succeeded', 'the page read gave a note away');
  assert.equal(
    direct,
    'timeClock.readRefused',
    'a person without the time permission read a note',
  );
});

test('TIME-NOTES-1: a reader in company A never reads a note of company B', async () => {
  const { w, ana, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-NOTES-A');
  const kept = await noted(w, tick, ana, order, 'Company A note');
  const moved = await noted(w, tick, ana, order, 'Company B note');
  const company = (value: string) =>
    w.admin.query(
      'UPDATE platform.time_entry_heads SET company_id=$1 WHERE (tenant_id,environment_id,entry_id)=($2,$3,$4)',
      [value, w.tenant, w.environment, moved],
    );
  await company(w.companyB);
  const rows = await w.entries(ana.actor, REPAIR, order, COMPANY);
  await company(COMPANY);
  assert.deepEqual(
    rows.map((row) => [row.entryId, row.note]),
    [[kept, 'Company A note']],
    'a company A reader read a company B note',
  );
});

/** The page server on the world's runtime, for the pages a person opens. */
async function pages(w: TimeWorld) {
  const { runtime } = w.world;
  const server = createSurfaceRuntimeServer(runtime.entry, {
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
    queryGateway: runtime.queryGateway,
    timeClock: runtime.timeClock as never,
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return {
    open: async (who: TimeWorld['ana'], path: string, company?: string) => {
      const first = await fetch(new URL(path, base), headers(who.actor));
      const at = new URL(first.url);
      // A list over an engine is read in one company, as the page asks.
      if (company)
        for (const type of [REPAIR, DELIVERY])
          at.searchParams.set(
            `${NS}:parameter.${type}_list_legal_entity_scope`,
            company,
          );
      const response = company ? await fetch(at, headers(who.actor)) : first;
      const html = await response.text();
      assert.equal(response.status, 200, html.slice(0, 2_000));
      return html;
    },
    close: () => {
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

test("TIME-NOTES-1: My time lists the viewer's own entries across record types and companies, and only those", async () => {
  const { w, ana, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-MINE');
  const elsewhere = await w.record(REPAIR, 'RO-MINE-B', w.companyB);
  const delivery = await w.record(DELIVERY, 'DEL-MINE');
  const first = await noted(w, tick, ben, order, 'Ben fixed <it>');
  await noted(w, tick, ana, order, 'Not Ben but Ana');
  const second = await noted(w, tick, ben, elsewhere, 'Ben in company B');
  await tick();
  const open = await w.clockIn(ben, DELIVERY, delivery);
  const mine = await w.run(ben.actor, (view) =>
    myTime(w.world.runtime, view, {
      companies: [COMPANY, w.companyB],
      days: false,
    }),
  );
  assert.ok(
    mine.rows.every((row) => row.mine && row.note !== 'Not Ben but Ana'),
    'My time listed an entry of another person',
  );
  assert.deepEqual(
    mine.rows
      .filter(({ entryId }) => [open.entryId, first, second].includes(entryId))
      .map((row) => [row.entryId, row.title, row.note]),
    [
      [open.entryId, 'DEL-MINE', null],
      [first, 'RO-MINE', 'Ben fixed <it>'],
      // One company at a time.
      [second, 'RO-MINE-B', 'Ben in company B'],
    ],
    'My time listed something other than the entries of the viewer',
  );
  // The page itself, then the record's Time list through the page's own link.
  const served = await pages(w);
  try {
    // The address of before leads to the company's list.
    const page = await served.open(ben, '/?myTime', COMPANY);
    assert.match(page, /<a href="\/\?myTime">My time<\/a>/u);
    assert.match(page, /Ben fixed &lt;it&gt;/u);
    assert.doesNotMatch(page, /Not Ben but Ana/u);
    const link = /<a [^>]*href="([^"]+)"[^>]*>RO-MINE<\/a>/u.exec(page);
    assert.ok(link, 'My time does not link the record');
    const record = await served.open(ben, link[1]!.replaceAll('&amp;', '&'));
    const list = knownHtml(record, 'northstar.time:source.entries')!;
    assert.match(list, /Ben Okafor.*Ben fixed &lt;it&gt;/su);
    assert.match(list, /Ana Ruiz.*Not Ben but Ana/su);
  } finally {
    await served.close();
  }
  await tick();
  await w.clockOut(ben, DELIVERY, delivery, String(open.entryId), 1);
});

test('TIME-NOTES-1: My time leaves out, and counts, own entries whose record or time the viewer may not read', async () => {
  const { w, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-LEFT-OUT');
  const other = await w.record(REPAIR, 'RO-LEFT-OUT-B', w.companyB);
  const kept = await noted(w, tick, ben, order, 'Still readable');
  await noted(w, tick, ben, other, 'Company Ben left');
  const read = () =>
    w.run(ben.actor, (view) =>
      myTime(w.world.runtime, view, {
        companies: [COMPANY, w.companyB],
        days: false,
      }),
    );
  const all = await read();
  assert.equal(all.partly, false);
  const member = await memberOfRole(w, ben, 'left-company-b', [
    ENTRIES_PERMISSION(REPAIR),
    `${NS}:permission.${REPAIR}_read`,
  ]);
  const left = await read();
  await member.restore();
  const noTime = await memberOfRole(w, ben, 'my-time-without-time', [
    `${NS}:permission.${REPAIR}_read`,
  ]);
  const none = await read();
  await noTime.restore();
  assert.equal(left.rows[0]!.entryId, kept);
  assert.equal(
    left.rows.some((row) => row.note === 'Company Ben left'),
    false,
    'My time read a note in a company the viewer has left',
  );
  assert.equal(left.partly, true, 'what is left out is not said');
  assert.ok(left.rows.length < all.rows.length);
  assert.deepEqual(
    [none.rows, none.partly],
    [[], true],
    'My time gave time to a person without the time permission',
  );
});

test('BATCH-253: My time says of an entry that its record is archived, and only to a person who may read that time', async () => {
  const { w, ana, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-MINE-ARCHIVED');
  await noted(w, tick, ben, order, 'Before it was archived');
  const read = () =>
    w.run(ben.actor, (view) => myTime(w.world.runtime, view, { days: false }));
  const before = await read();
  const current = await w.world.read(REPAIR, order);
  const done = await w.invoke(ana.actor, `${REPAIR}_archive`, {
    recordId: order,
    expectedRevision: current.revision,
  });
  assert.equal(done.outcome, 'succeeded');
  const after = await read();
  const archived = ({ rows }: typeof after) =>
    rows
      .filter(({ marks }) => marks.includes('On an archived record'))
      .map(({ recordId }) => recordId);
  assert.ok(!archived(before).includes(order));
  assert.ok(archived(after).includes(order), 'nothing says why it is old');
  assert.equal(after.rows.length, before.rows.length, 'an entry went missing');
  const served = await pages(w);
  try {
    const page = await served.open(ben, '/?myTime', COMPANY);
    assert.match(page, /On an archived record/u);
    assert.doesNotMatch(page, /Not everything is shown to you/u);
  } finally {
    await served.close();
  }
  const noTime = await memberOfRole(w, ben, 'archived-without-time', [
    `${NS}:permission.${REPAIR}_read`,
  ]);
  const none = await read();
  await noTime.restore();
  assert.deepEqual(
    none.rows,
    [],
    'a person without the time permission was told which records are archived',
  );
});

test("C26: the entry's company is the record's company, for a person in two companies", async () => {
  const { w, ben, tick } = await world();
  await w.settle();
  await memberships(w, ben, [COMPANY, w.companyB]);
  const order = await w.record(REPAIR, 'RO-B-3', w.companyB);
  await tick();
  const opened = await w.clockIn(ben, REPAIR, order);
  const head = (await w.heads()).find((h) => h.entry_id === opened.entryId)!;
  assert.equal(
    head.company_id,
    w.companyB,
    'the entry took its company from the person',
  );
  await tick();
  await w.clockOut(ben, REPAIR, order, String(opened.entryId), 1);
  await memberships(w, ben, [null]);
});

test('C27: the worker on an entry stays the one linked at its start after a relink', async () => {
  const { w, ana, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-RELINK');
  const first = ben.worker;
  await tick();
  const opened = await w.clockIn(ben, REPAIR, order);
  await tick();
  await w.clockOut(ben, REPAIR, order, String(opened.entryId), 1);
  const second = await w.link(ben);
  assert.notEqual(first, second);
  const rows = await w.entries(ana.actor, REPAIR, order);
  assert.equal(
    rows[0]!.workerRecordId,
    first,
    'a relink rewrote the worker on an old entry',
  );
});

test('WORDS-PLAIN: a record is not archived while somebody is clocked in on it, and who that is reads only who may see its time', async () => {
  const { w, ana, ben, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-RUNS');
  await tick();
  const opened = await w.clockIn(ben, REPAIR, order);
  const archive = async (who: typeof ana) =>
    w.invoke(who.actor, `${REPAIR}_archive`, {
      recordId: order,
      expectedRevision: (await w.world.read(REPAIR, order)).revision,
    });
  assert.equal(
    await saidOf(archive(ana)),
    'Ben Okafor is still clocked in on this record. That person clocks out first. If they no longer can, whoever may change the application adds “Correct time” for these records in Customize, and whoever is then named for it ends that clock. Then it can be archived. Nothing was changed.',
  );
  // Somebody who may archive and may not see the time of these records.
  const noTime = await memberOfRole(w, ben, 'archives-without-time', [
    `${NS}:permission.${REPAIR}_read`,
    `${NS}:permission.${REPAIR}_archive`,
  ]);
  try {
    assert.equal(
      await saidOf(archive(ben)),
      'Somebody is still clocked in on this record. That person clocks out first. If they no longer can, whoever may change the application adds “Correct time” for these records in Customize, and whoever is then named for it ends that clock. Then it can be archived. Nothing was changed.',
    );
  } finally {
    await noTime.restore();
  }
  const { rows } = await w.admin.query<{ gone: boolean }>(
    `SELECT archived_at IS NOT NULL AS gone FROM ${tableOf(REPAIR)} WHERE record_id=$1`,
    [order],
  );
  assert.deepEqual(rows, [{ gone: false }], 'a refused archive went through');
  await tick();
  await w.clockOut(ben, REPAIR, order, String(opened.entryId), 1);
  assert.equal((await archive(ana)).outcome, 'succeeded');
});

test('an archive checks the exact company, type and ID of the running clock', async () => {
  const { w, ana, tick } = await world();
  await w.settle();
  const record = await w.record(REPAIR, 'One ID A');
  await w.record(DELIVERY, 'One ID on a delivery', COMPANY, record);
  await tick();
  const opened = await w.clockIn(ana, REPAIR, record);
  const guard = (local: string, company: string | null) =>
    w.asRuntimeWrite(ana.actor, async (client) => {
      await client.query('SET LOCAL ROLE north_star_module_runtime');
      await client.query(
        'SELECT north_star_internal.require_record_archivable($1,$2,$3)',
        [`${NS}:entity.${local}`, record, company],
      );
    });
  const head = (company: string | null) =>
    w.admin.query(
      `UPDATE platform.time_entry_heads SET company_id=$1
      WHERE (tenant_id,environment_id,entry_id)=($2,$3,$4)`,
      [company, w.tenant, w.environment, opened.entryId],
    );
  try {
    await w.record(REPAIR, 'One ID B', w.companyB, record);
    assert.equal(
      await outcome(guard(REPAIR, COMPANY)),
      'merge.runningClock',
      'the live clock did not hold its own record',
    );
    assert.equal(
      await outcome(guard(REPAIR, w.companyB)),
      'succeeded',
      'another company blocked this archive',
    );
    assert.equal(
      await outcome(guard(DELIVERY, COMPANY)),
      'succeeded',
      'another type blocked this archive',
    );
    // Simulate a shared record with this same ID. Null means only shared.
    await head(null);
    assert.equal(await outcome(guard(REPAIR, null)), 'merge.runningClock');
    assert.equal(
      await outcome(guard(REPAIR, COMPANY)),
      'succeeded',
      'the clock on a shared record blocked this archive',
    );
  } finally {
    await head(COMPANY);
    await tick();
    await w.clockOut(ana, REPAIR, record, String(opened.entryId), 1);
  }
});

test('C13: an archived record refuses clock in; clock out still works', async () => {
  const { w, ana, tick } = await world();
  await w.settle();
  const order = await w.record(REPAIR, 'RO-ARCH');
  await tick();
  const opened = await w.clockIn(ana, REPAIR, order);
  // One put away before WORDS-PLAIN, when nothing asked for its clock.
  const { rowCount } = await w.admin.query(
    `UPDATE ${tableOf(REPAIR)} SET archived_at=clock_timestamp() WHERE record_id=$1`,
    [order],
  );
  assert.equal(rowCount, 1);
  await tick();
  const closed = await w.run(ana.actor, (v) =>
    w.world.runtime.timeClock.ownClockOut(v, {
      entryId: String(opened.entryId),
      entryRevision: 1,
    }),
  );
  assert.ok(
    !('refused' in closed),
    `an archived record trapped an open clock: ${JSON.stringify(closed)}`,
  );
  await tick();
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_in'), { recordId: order }),
    ),
    'timeClock.recordArchived',
    'an archived record took a clock-in',
  );
});

test('C5: revisions are append-only, even for the table owner', async () => {
  const { w } = await world();
  await w.settle();
  await assert.rejects(
    w.admin.query(
      `UPDATE platform.time_entry_revisions SET note='rewritten' WHERE tenant_id=$1`,
      [w.tenant],
    ),
    /timeClock\.historyImmutable/u,
    'the table owner rewrote a revision',
  );
  await assert.rejects(
    w.admin.query('DELETE FROM platform.time_entry_heads WHERE tenant_id=$1', [
      w.tenant,
    ]),
    /timeClock\.historyImmutable/u,
  );
});

test('C6: the work day is the company business day of the start', async () => {
  const { w, ana, jump } = await world();
  await w.settle();
  const zoned = async (zone: string, boundary: string, company: string) => {
    const calendar = randomUUID();
    await w.admin.query(
      `INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)`,
      [calendar, w.tenant, w.environment, company],
    );
    await w.admin.query(
      `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
       VALUES($1,$2,1,'2000-01-01T00:00:00Z',$3,$4)`,
      [w.tenant, calendar, zone, boundary],
    );
  };
  // Auckland 08:00 on 5 March 2032 (NZDT) is 19:00 UTC on 4 March.
  await zoned('Pacific/Auckland', '00:00', COMPANY);
  // Los Angeles (PDT) with a 04:00 boundary: 02:00 local on 20 March 2032 belongs to 19 March.
  await zoned('America/Los_Angeles', '04:00', w.companyB);
  const order = await w.record(REPAIR, 'RO-NZ');
  await w.clock('2032-03-04T19:00:00Z');
  const nz = await w.clockIn(ana, REPAIR, order);
  assert.equal(nz.workDay, '2032-03-05', 'an entry was dated by the UTC date');
  await w.clock('2032-03-04T19:30:00Z');
  await w.clockOut(ana, REPAIR, order, String(nz.entryId), 1);
  const west = await w.record(REPAIR, 'RO-LA', w.companyB);
  await w.clock('2032-03-20T09:00:00Z');
  const la = await w.clockIn(ana, REPAIR, west);
  assert.equal(la.workDay, '2032-03-19', 'an entry was dated by the UTC date');
  await w.clock('2032-03-20T09:30:00Z');
  await w.clockOut(ana, REPAIR, west, String(la.entryId), 1);
  await jump('2032-03-20T10:00:00Z');
});

test('C24: no declared calendar refuses; nothing is dated in UTC', async () => {
  const { w, ana, tick, r1 } = await world();
  await w.settle();
  const client = await w.admin.connect();
  try {
    await client.query('SET session_replication_role = replica');
    await client.query(
      'DELETE FROM platform.business_calendar_versions WHERE tenant_id=$1',
      [w.tenant],
    );
    await client.query(
      'DELETE FROM platform.business_calendars WHERE tenant_id=$1',
      [w.tenant],
    );
  } finally {
    await client.query('RESET session_replication_role');
    client.release();
  }
  const before = (await w.heads()).length;
  await tick();
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_in'), { recordId: r1 }),
    ),
    'timeClock.calendarUndeclared',
    'an entry was dated without a calendar',
  );
  assert.equal((await w.heads()).length, before);
});

test('C23: a pinned release with no rules member (written past the compiler) clocks nobody in', async () => {
  const { w, ana, tick, r1 } = await world();
  await w.settle();
  const client = await w.admin.connect();
  try {
    await client.query('SET session_replication_role = replica');
    const changed = await client.query(
      `UPDATE platform.release_artifact_blobs
          SET canonical_bytes=convert_to(((convert_from(canonical_bytes,'UTF8')::jsonb) - 'timeClockRules')::text,'UTF8'),
              byte_length=octet_length(convert_to(((convert_from(canonical_bytes,'UTF8')::jsonb) - 'timeClockRules')::text,'UTF8'))
        WHERE artifact_kind='projectionChunk' AND convert_from(canonical_bytes,'UTF8')::jsonb ? 'timeClockRules'`,
    );
    assert.ok(
      (changed.rowCount ?? 0) >= 1,
      'the fixture found no rules member to remove',
    );
  } finally {
    await client.query('RESET session_replication_role');
    client.release();
  }
  await tick();
  assert.equal(
    await outcome(
      w.invoke(ana.actor, op(REPAIR, 'clock_in'), { recordId: r1 }),
    ),
    'timeClock.rulesUndeclared',
    'a release with no rules clocked someone in',
  );
});
