// postgres-suite: postgres-711 (estimate 120 s)
/**
 * COST-RATE-1 on PostgreSQL: a rate names any field of the hour's record or of
 * a record one link away; two rates that would be equally close are refused.
 * The record types are made up. Every amount is worked out beside its test.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  BATCH,
  costRateRelease,
  field,
  KILN,
  link,
  LOAD,
  MIX,
  ofKiln,
  option,
  SIZE,
  WORK,
} from '../helpers/cost-rate-fixture.js';
import {
  SCOPE,
  timeWorld,
  type Person,
  type TimeWorld,
} from '../helpers/time-clock-world.js';

let shared: Promise<TimeWorld> | undefined;
const world = () =>
  (shared ??= (async () => {
    const w = await timeWorld('cost-rate', costRateRelease());
    await w.link(w.ana);
    await w.link(w.ben);
    return w;
  })());

const FIRING = option(LOAD, 'work', 'firing');
const GLAZING = option(LOAD, 'work', 'glazing');
const sized = (size: string) => option(KILN, 'size', size);

let minute = Date.parse('2031-05-06T08:00:00Z');
const today = () => new Date(minute).toISOString().slice(0, 10);
/** Each test has a day of its own, so its rates are the latest. */
const newDay = () => {
  minute = Date.parse(`${today()}T08:00:00Z`) + 86_400_000;
};

async function made(
  w: TimeWorld,
  type: string,
  values: Record<string, unknown> = {},
  relations: Record<string, string> = {},
  company: string = COMPANY,
) {
  const recordId = randomUUID();
  const answer = await w.invoke('manager', `${type}_create`, {
    recordId,
    legalEntityId: company,
    values: { [field(type, 'name')]: recordId.slice(0, 8), ...values },
    relations,
  });
  assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
  return recordId;
}
const kiln = (
  w: TimeWorld,
  values: Record<string, unknown>,
  relations: Record<string, string> = {},
  company?: string,
) => made(w, KILN, values, relations, company);
const kilnOf = (type: string, id: string) => ({ [link(type, 'kiln')]: id });

async function clocked(
  w: TimeWorld,
  type: string,
  recordId: string,
  minutes: number,
  work?: string,
  who: Person = w.ana,
) {
  await w.clock(new Date(minute).toISOString());
  const opened = await w.clockIn(who, type, recordId);
  minute += minutes * 60_000;
  await w.clock(new Date(minute).toISOString());
  const closed = await w.invoke(who.actor, `${type}_clock_out`, {
    recordId,
    arguments: {
      entryId: String(opened.entryId),
      entryRevision: 1,
      ...(work && { answers: { [WORK]: work } }),
    },
  });
  assert.equal(closed.outcome, 'succeeded', JSON.stringify(closed));
}
/** "succeeded", or the reason and what the refusal names. */
async function tryRate(
  w: TimeWorld,
  type: string,
  recordId: string,
  rate: string,
  about: Record<string, string>,
  {
    person,
    from = today(),
    by = w.ana,
  }: { person?: string; from?: string; by?: Person } = {},
): Promise<{ readonly said: string; readonly tied?: unknown }> {
  try {
    const { outcome } = await w.invoke(by.actor, `${type}_set_rate`, {
      recordId,
      arguments: {
        effectiveFrom: from,
        rate,
        currency: 'CAD',
        ...(person && { workerRecordId: person }),
        ...Object.fromEntries(
          Object.entries(about).map(([key, value]) => [`about:${key}`, value]),
        ),
      },
    });
    return { said: outcome };
  } catch (error) {
    const { message, tied } = error as Error & { tied?: unknown };
    return { said: message, ...(tied !== undefined && { tied }) };
  }
}
async function rate(...given: Parameters<typeof tryRate>) {
  assert.deepEqual(await tryRate(...given), { said: 'succeeded' });
}
async function labour(
  w: TimeWorld,
  type: string,
  recordId: string,
  company: string = COMPANY,
) {
  return w.run('manager', async (view) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: `${NS}:query.${type}_get`,
      arguments: { recordId, [SCOPE(type)]: company },
    } as never);
    const { labourCost } = result.records[0] as unknown as {
      labourCost: { missing: number; totals: { amount: string }[] };
    };
    return [labourCost.totals.map(({ amount }) => amount), labourCost.missing];
  });
}

test('2 hours at 40.00 and 1 at 25.00 are 105.00 by a field of the linked record; without a rate they are missing, never zero', async () => {
  const w = await world();
  newDay();
  const job = await made(
    w,
    LOAD,
    {},
    kilnOf(LOAD, await kiln(w, { [field(KILN, 'size')]: sized('large') })),
  );
  const small = await made(
    w,
    LOAD,
    {},
    kilnOf(LOAD, await kiln(w, { [field(KILN, 'size')]: sized('small') })),
  );
  const none = await made(w, LOAD);
  await clocked(w, LOAD, job, 120, FIRING);
  await clocked(w, LOAD, job, 60, GLAZING, w.ben);
  await clocked(w, LOAD, small, 60, FIRING);
  await clocked(w, LOAD, none, 60, FIRING);
  assert.deepEqual(await labour(w, LOAD, job), [[], 2]);
  await rate(w, LOAD, job, '40', { [SIZE]: sized('large') });
  // Whoever does it: 3 hours at 40.00.
  assert.deepEqual(await labour(w, LOAD, job), [['120.00'], 0]);
  await rate(w, LOAD, job, '25', { [SIZE]: sized('large'), [WORK]: GLAZING });
  assert.deepEqual(await labour(w, LOAD, job), [['105.00'], 0]);
  // Another size, or no kiln at all: no rate, and said so.
  assert.deepEqual(await labour(w, LOAD, small), [[], 1]);
  assert.deepEqual(await labour(w, LOAD, none), [[], 1]);
});

test('a number, a yes/no, a text, a day and a link one link away are each told apart by what they say', async () => {
  const w = await world();
  newDay();
  const keeper = w.ben.worker;
  const at = await kiln(
    w,
    { [field(KILN, 'shed')]: 'North 2', [field(KILN, 'opened')]: '2029-03-01' },
    { [link(KILN, 'keeper')]: keeper },
  );
  const batch = (litres: string, toxic: boolean, where?: string) =>
    made(
      w,
      BATCH,
      { [field(BATCH, 'litres')]: litres, [field(BATCH, 'toxic')]: toxic },
      where ? kilnOf(BATCH, where) : {},
    );
  const small = await batch('2.5', false);
  const large = await batch('30', false);
  const toxic = await batch('4', true);
  const shed = await batch('4', false, at);
  for (const one of [small, large, toxic, shed])
    await clocked(w, BATCH, one, 60);
  // 2.50 as somebody types it is the 2.5 of the record.
  await rate(w, BATCH, small, '31', { [field(BATCH, 'litres')]: '2.50' });
  await rate(w, BATCH, small, '32', { [field(BATCH, 'litres')]: '30' });
  await rate(
    w,
    BATCH,
    small,
    '33',
    { [field(BATCH, 'toxic')]: 'true' },
    {
      from: '2031-05-02',
    },
  );
  await rate(
    w,
    BATCH,
    small,
    '34',
    { [ofKiln(BATCH, 'shed')]: ' North 2 ' },
    {
      from: '2031-05-03',
    },
  );
  assert.deepEqual(await labour(w, BATCH, small), [['31.00'], 0]);
  assert.deepEqual(await labour(w, BATCH, large), [['32.00'], 0]);
  assert.deepEqual(await labour(w, BATCH, toxic), [['33.00'], 0]);
  assert.deepEqual(await labour(w, BATCH, shed), [['34.00'], 0]);

  const mix = await made(w, MIX, {}, kilnOf(MIX, at));
  const other = await made(w, MIX, {}, kilnOf(MIX, await kiln(w, {})));
  for (const one of [mix, other]) await clocked(w, MIX, one, 60);
  await rate(
    w,
    MIX,
    mix,
    '41',
    { [ofKiln(MIX, 'opened')]: '2029-03-01' },
    {
      from: '2031-05-01',
    },
  );
  assert.deepEqual(await labour(w, MIX, mix), [['41.00'], 0]);
  await rate(w, MIX, mix, '42', { [ofKiln(MIX, 'keeper')]: keeper });
  assert.deepEqual(await labour(w, MIX, mix), [['42.00'], 0]);
  assert.deepEqual(await labour(w, MIX, other), [[], 1]);
  // Who a kiln's keeper is, is a person: that rate is theirs, and never booked.
  const { rows } = await w.admin.query(
    `SELECT trim_scale(rate)::text AS rate,names_person FROM platform.labour_rate_lines
      WHERE tenant_id=$1 AND rate IN (41,42) AND block_id LIKE '%'||$2 ORDER BY rate`,
    [w.tenant, MIX],
  );
  assert.deepEqual(rows, [
    { rate: '41', names_person: false },
    { rate: '42', names_person: true },
  ]);
});

test('a value a field cannot hold as it is typed is refused, never rounded or guessed', async () => {
  const w = await world();
  const batch = await made(w, BATCH);
  const mix = await made(w, MIX);
  const foreign = await kiln(w, {}, {}, w.companyB);
  for (const [type, id, key, value] of [
    [BATCH, batch, field(BATCH, 'litres'), '2.505'],
    [BATCH, batch, field(BATCH, 'litres'), '1e3'],
    [BATCH, batch, field(BATCH, 'litres'), 'NaN'],
    [BATCH, batch, field(BATCH, 'toxic'), 'yes'],
    [MIX, mix, ofKiln(MIX, 'opened'), 'tomorrow'],
    [MIX, mix, ofKiln(MIX, 'opened'), '2031-02-30'],
    [MIX, mix, ofKiln(MIX, 'keeper'), foreign],
    [MIX, mix, ofKiln(MIX, 'shed'), 'North 2'],
    [MIX, mix, field(KILN, 'opened'), '2029-03-01'],
  ] as const)
    assert.deepEqual(
      await tryRate(w, type, id, '1', { [key]: value }),
      { said: 'timeClock.rateAboutUnknown' },
      `${key} took ${value}`,
    );
});

test('two rates equally close are refused and named; beside one that names both they stand', async () => {
  const w = await world();
  newDay();
  const at = await kiln(w, { [field(KILN, 'size')]: sized('giant') });
  const job = await made(w, LOAD, {}, kilnOf(LOAD, at));
  await clocked(w, LOAD, job, 60, FIRING);
  await rate(w, LOAD, job, '50', { [SIZE]: sized('giant') });
  const firing = () => tryRate(w, LOAD, job, '60', { [WORK]: FIRING });
  assert.deepEqual(
    await firing(),
    {
      said: 'timeClock.rateTied',
      tied: { from: today(), matches: { [SIZE]: sized('giant') } },
    },
    'two rates that are equally close stand beside each other',
  );
  assert.deepEqual(await labour(w, LOAD, job), [['50.00'], 0]);
  // Two values of one field are never one hour; the same words are a correction.
  await rate(w, LOAD, job, '51', { [SIZE]: sized('tiny') });
  await rate(w, LOAD, job, '52', { [SIZE]: sized('giant') });
  assert.deepEqual(await labour(w, LOAD, job), [['52.00'], 0]);
  // One that names both, but only from tomorrow, does not settle today.
  const both = { [SIZE]: sized('giant'), [WORK]: FIRING };
  const tomorrow = new Date(minute + 86_400_000).toISOString().slice(0, 10);
  await rate(w, LOAD, job, '55', both, { from: tomorrow });
  assert.equal((await firing()).said, 'timeClock.rateTied');
  // Nor does one that is a person's own.
  await rate(w, LOAD, job, '56', both, { person: w.ana.worker });
  assert.equal((await firing()).said, 'timeClock.rateTied');
  await rate(w, LOAD, job, '57', both);
  // “Tiny” is still beside it, and nothing names that and the work.
  assert.deepEqual((await firing()).tied, {
    from: today(),
    matches: { [SIZE]: sized('tiny') },
  });
  await rate(w, LOAD, job, '58', { [SIZE]: sized('tiny'), [WORK]: FIRING });
  assert.deepEqual(await firing(), { said: 'succeeded' });
  await clocked(w, LOAD, job, 60, FIRING, w.ben);
  // Ana's hour at her own 56.00, Ben's at the 57.00 for both.
  assert.deepEqual(await labour(w, LOAD, job), [['113.00'], 0]);
});

test('two people add equally close rates at the same moment: one of them is refused', async () => {
  const w = await world();
  newDay();
  const job = await made(w, LOAD);
  const at = await kiln(w, {});
  // Ben may add rates as Ana may.
  await w.admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,legal_entity_id FROM platform.current_policy_memberships
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
    [w.tenant, w.environment, w.ben.principal, w.ana.principal],
  );
  // Both can read, and neither can write until this lets go.
  const gate = await w.admin.connect();
  let both: Promise<{ readonly said: string }[]>;
  try {
    await gate.query('BEGIN');
    await gate.query('LOCK TABLE platform.labour_rate_lines IN EXCLUSIVE MODE');
    both = Promise.all([
      tryRate(w, LOAD, job, '71', { [WORK]: GLAZING }),
      tryRate(w, LOAD, job, '72', { [link(LOAD, 'kiln')]: at }, { by: w.ben }),
    ]);
    for (let tries = 0; ; tries += 1) {
      assert.ok(tries < 300, 'the two writers never waited');
      // Asked beside the gate: inside one transaction the answer stands still.
      const { rows } = await w.admin.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE wait_event_type='Lock' AND query LIKE '%labour_rate_apply%'`,
      );
      if (rows[0]!.n === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  } finally {
    await gate.query('COMMIT');
    gate.release();
  }
  assert.deepEqual(
    (await both).map(({ said }) => said).sort(),
    ['succeeded', 'timeClock.rateTied'],
    'two equally close rates were added at once',
  );
});

test('another company is untouched: its hours take no rate from here, and its rates are equal to none', async () => {
  const w = await world();
  newDay();
  const giant = { [field(KILN, 'size')]: sized('giant') };
  const here = await made(w, LOAD, {}, kilnOf(LOAD, await kiln(w, giant)));
  const there = await made(
    w,
    LOAD,
    {},
    kilnOf(LOAD, await kiln(w, giant, {}, w.companyB)),
    w.companyB,
  );
  await clocked(w, LOAD, there, 60, GLAZING);
  await rate(w, LOAD, here, '80', { [SIZE]: sized('giant') });
  assert.deepEqual(
    await labour(w, LOAD, there, w.companyB),
    [[], 1],
    'a rate of one company counts in another',
  );
  await rate(w, LOAD, there, '81', { [WORK]: GLAZING });
  assert.deepEqual(await labour(w, LOAD, there, w.companyB), [['81.00'], 0]);
});

test('a rate about a linked record is only for who may read such records', async () => {
  const w = await world();
  newDay();
  const job = await made(w, LOAD);
  const grants = (revoked: string) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked}
        WHERE tenant_id=$1 AND permission_id=$2`,
      [w.tenant, `${NS}:permission.${KILN}_read`],
    );
  await grants('statement_timestamp()');
  try {
    assert.deepEqual(
      await tryRate(w, LOAD, job, '90', { [SIZE]: sized('tiny') }),
      { said: 'timeClock.rateAboutUnread' },
      'a rate asked about records its writer may not read',
    );
  } finally {
    await grants('NULL');
  }
  assert.deepEqual(
    await tryRate(w, LOAD, job, '90', { [SIZE]: sized('tiny') }),
    {
      said: 'succeeded',
    },
  );
});

test('the page asks each thing and lists it in words', async () => {
  const w = await world();
  const batch = await made(w, BATCH);
  await rate(w, BATCH, batch, '95', { [field(BATCH, 'toxic')]: 'false' });
  const { html } = await w.run('manager', (view) =>
    renderSurfaceRuntimeWithData(
      view,
      '/?' +
        new URLSearchParams({
          surface: `${NS}:surface.${BATCH}_detail`,
          record: batch,
          [SCOPE(BATCH)]: COMPANY,
        }).toString(),
      w.world.runtime as never,
    ),
  );
  const list = /<section class="panel pay-rates"[\s\S]*?<\/section>/u.exec(
    html,
  )![0];
  assert.match(list, /Toxic: No</u);
  assert.match(list, /Toxic: Yes</u);
  assert.match(list, /Litres: 2\.5</u);
  assert.match(list, /Kiln: Shed: North 2</u);
});
