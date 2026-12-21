// postgres-suite: postgres-173 (estimate 240 s)
/**
 * LABOUR-COST-2 on PostgreSQL: pay rates on a Customize-built Repair order
 * (a cost object with time entries), people being the parties their sign-ins
 * link to. Rates are added through the record page's operation, under two
 * permissions given by name only; labour is read through the serving get the
 * record page uses, under the real grants, on one world.
 *
 * Ana is the demo manager, the owner's stand-in: like the owner seat she
 * holds every permission, those given by name only included. Ben holds the
 * demo's role with all permissions, which never includes a permission given
 * by name only; he is later given the two pay-rate permissions by name (a
 * role that names them) in one company.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import {
  labourCostRelease,
  RATE_ADD,
  RATE_READ,
} from '../helpers/labour-cost-fixture.js';
import { repairOrderId } from '../helpers/time-clock-fixture.js';
import {
  outcome,
  REPAIR,
  SCOPE,
  timeWorld,
  type Person,
  type TimeWorld,
} from '../helpers/time-clock-world.js';

const T = (day: string, hhmm: string) => `2031-05-${day}T${hhmm}:00Z`;
const GET = `${NS}:query.${REPAIR}_get`;
const SET_RATE = `${REPAIR}_set_rate`;

let shared: Promise<{ w: TimeWorld; at: (iso: string) => Promise<void> }>;
function world() {
  shared ??= (async () => {
    const w = await timeWorld('labour-cost', labourCostRelease());
    await w.link(w.ana);
    await w.link(w.ben);
    let last = 0;
    /** Moves the server clock strictly forward to `iso`. */
    const at = async (iso: string) => {
      const ms = Date.parse(iso);
      assert.ok(ms > last, 'the clock only moves forward');
      last = ms;
      await w.clock(new Date(ms).toISOString());
    };
    return { w, at };
  })();
  return shared;
}

/** A role naming the two pay-rate permissions, held by the person in one company. */
async function giveByName(w: TimeWorld, who: Person, company = COMPANY) {
  const role = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
    [w.tenant, w.environment, role, `labour-cost-rates-${role}`],
  );
  for (const permission of [RATE_READ, RATE_ADD])
    await w.admin.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       VALUES($1,$2,$3,$4,$5)`,
      [w.tenant, w.environment, role, permission, repairOrderId],
    );
  await w.admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
     VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`,
    [w.tenant, w.environment, who.principal, role, company],
  );
}

async function clocked(
  w: TimeWorld,
  at: (iso: string) => Promise<void>,
  who: Person,
  recordId: string,
  day: string,
  start: string,
  end: string,
) {
  await at(T(day, start));
  const opened = await w.clockIn(who, REPAIR, recordId);
  assert.equal(opened.state, 'open', JSON.stringify(opened));
  await at(T(day, end));
  const closed = await w.clockOut(
    who,
    REPAIR,
    recordId,
    String(opened.entryId),
    1,
  );
  assert.equal(closed.state, 'closed', JSON.stringify(closed));
  return String(opened.entryId);
}

/** 'succeeded', or the refusal (thrown or answered). */
async function tried(work: Promise<{ outcome: string }>) {
  try {
    const r = await work;
    return r.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(r);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

function addRate(
  w: TimeWorld,
  who: Person,
  recordId: string,
  person: string,
  effectiveFrom: string,
  rate: string,
  currency = 'CAD',
) {
  return w.invoke(who.actor, SET_RATE, {
    recordId,
    arguments: { workerRecordId: person, effectiveFrom, rate, currency },
  });
}

async function labour(w: TimeWorld, actor: DemoActor, recordId: string) {
  return w.run(actor, async (view) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: GET,
      arguments: { recordId, [SCOPE(REPAIR)]: COMPANY },
    } as never);
    assert.equal(result.outcome, 'exact', JSON.stringify(result));
    return (result.records[0] as { labourCost?: unknown }).labourCost;
  });
}

test('labour cost: by-name rates, valued per work day, all or nothing', async () => {
  const { w, at } = await world();
  const job = await w.record(REPAIR, 'Pump overhaul');

  // A role with all permissions holds neither pay-rate permission.
  assert.notEqual(
    await tried(addRate(w, w.ben, job, w.ben.worker, '2031-05-01', '60')),
    'succeeded',
  );
  assert.deepEqual(
    await labour(w, w.ben.actor, job),
    { status: 'withheld' },
    'a role with all permissions gets no labour figure',
  );

  // The owner (Ana) sets her own rate by clicking Add a pay rate.
  const added = await addRate(
    w,
    w.ana,
    job,
    w.ana.worker,
    '2031-05-01',
    '60.00',
  );
  assert.equal(added.outcome, 'succeeded', JSON.stringify(added));
  assert.deepEqual(Object.keys(added.capabilityResult as object).sort(), [
    'effectiveFrom',
    'lineId',
  ]);
  // A malformed rate or date is refused by the writer.
  for (const [day, rate] of [
    ['2031-02-30', '60'],
    ['2031-05-01', '-1'],
    ['2031-05-01', '1e3'],
  ])
    assert.notEqual(
      await tried(addRate(w, w.ana, job, w.ana.worker, day!, rate!)),
      'succeeded',
      day + ' ' + rate,
    );

  // Ana works 30 minutes on 6 May: 30 min x 60.00 = 30.00.
  await clocked(w, at, w.ana, job, '06', '08:00', '08:30');
  assert.deepEqual(await labour(w, w.ana.actor, job), {
    status: 'shown',
    entries: 1,
    missing: 0,
    totals: [{ currency: 'CAD', amount: '30.00', entries: 1 }],
  });
  // Ben may not read rates: he gets no figure, not a zero, not a hint.
  assert.deepEqual(await labour(w, w.ben.actor, job), { status: 'withheld' });

  // A new rate from 7 May never changes the 6 May entry.
  assert.equal(
    (await addRate(w, w.ana, job, w.ana.worker, '2031-05-07', '90')).outcome,
    'succeeded',
  );
  await clocked(w, at, w.ana, job, '07', '08:00', '08:20');
  assert.deepEqual(
    await labour(w, w.ana.actor, job),
    {
      status: 'shown',
      entries: 2,
      missing: 0,
      totals: [{ currency: 'CAD', amount: '60.00', entries: 2 }],
    },
    'a later rate leaves the 6 May entry at its own rate',
  );

  // Ben has no rate: his entry is counted as missing, never as zero.
  await clocked(w, at, w.ben, job, '07', '09:00', '09:45');
  assert.deepEqual(
    await labour(w, w.ana.actor, job),
    {
      status: 'shown',
      entries: 3,
      missing: 1,
      totals: [{ currency: 'CAD', amount: '60.00', entries: 2 }],
    },
    "Ben's entry has no rate: counted as missing, never as zero",
  );

  // Ben is given the two permissions by name: he now sees the same figures.
  await giveByName(w, w.ben);
  assert.deepEqual(await labour(w, w.ben.actor, job), {
    status: 'shown',
    entries: 3,
    missing: 1,
    totals: [{ currency: 'CAD', amount: '60.00', entries: 2 }],
  });

  // A correction is a new line: same date, recorded later, wins on that day.
  await at(T('08', '07:00'));
  assert.equal(
    (await addRate(w, w.ana, job, w.ana.worker, '2031-05-07', '120')).outcome,
    'succeeded',
  );
  assert.deepEqual(await labour(w, w.ana.actor, job), {
    status: 'shown',
    entries: 3,
    missing: 1,
    totals: [{ currency: 'CAD', amount: '70.00', entries: 2 }],
  });

  // Rate lines are append-only, and no valued amount is stored anywhere.
  assert.equal(
    await outcome(
      w.admin.query(
        `UPDATE platform.labour_rate_lines SET rate=1 WHERE tenant_id=$1`,
        [w.tenant],
      ),
    ),
    'timeClock.historyImmutable',
  );
  const { rows: stored } = await w.admin.query<{ n: string }>(
    `SELECT count(*) AS n FROM platform.labour_rate_lines WHERE tenant_id=$1`,
    [w.tenant],
  );
  assert.equal(stored[0]!.n, '3');
  const { rows: receipts } = await w.admin.query<{ input: unknown }>(
    `SELECT r.input FROM platform.time_receipts r
       JOIN platform.labour_rate_lines l ON (l.tenant_id,l.environment_id,l.request_key)=(r.tenant_id,r.environment_id,r.request_key)
      WHERE r.tenant_id=$1`,
    [w.tenant],
  );
  assert.equal(receipts.length, 3);
  for (const r of receipts)
    assert.deepEqual(Object.keys(r.input as object), ['digest']);
  const { rows: events } = await w.admin.query<{ payload: unknown }>(
    `SELECT payload FROM platform.trust_domain_events WHERE tenant_id=$1 AND event_type='time.rateLineAdded'`,
    [w.tenant],
  );
  assert.equal(events.length, 3);
  for (const e of events)
    assert.doesNotMatch(JSON.stringify(e.payload), /"(60|90|120)(\.00)?"/u);
});

test('labour cost: one entry Ben may not read withholds the whole figure', async () => {
  const { w, at } = await world();
  const job = await w.record(REPAIR, 'Valve swap');
  // Ana holds the rate read in this company only (given above).
  await clocked(w, at, w.ana, job, '09', '08:00', '08:30');
  assert.equal(
    ((await labour(w, w.ana.actor, job)) as { status: string }).status,
    'shown',
  );
  // An entry on the same record booked in the second company (where Ben
  // holds no rate read): the figure is withheld whole, never partial.
  await w.admin.query(
    `WITH src AS (SELECT * FROM platform.time_entry_revisions
                   WHERE tenant_id=$1 AND record_id=$2 ORDER BY recorded_at LIMIT 1),
          copy AS (INSERT INTO platform.time_entry_revisions
            SELECT tenant_id,environment_id,gen_random_uuid(),1,block_id,$3,entity_id,record_id,principal_id,
                   worker_entity_id,worker_record_id,started_at,started_at+interval '10 minutes',600,work_day,
                   calendar_id,calendar_version,'closed','clockOut','clock','clock',actor_principal_id,recorded_at,
                   NULL,release_id,gen_random_uuid(),invocation_id FROM src RETURNING *)
     INSERT INTO platform.time_entry_heads
       SELECT tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,entity_id,record_id,company_id,started_at,ended_at FROM copy`,
    [w.tenant, job, w.companyB],
  );
  assert.deepEqual(
    await labour(w, w.ben.actor, job),
    { status: 'withheld' },
    'one unreadable entry withholds the whole figure',
  );
});
