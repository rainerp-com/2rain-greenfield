// postgres-suite: postgres-893 (estimate 180 s)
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
/** The company a test works in: one of its own, so no other test's rate is
 * equally close to one of its rates. */
let company: string = COMPANY;
async function newCompany(w: TimeWorld) {
  company = randomUUID();
  const answer = await w.world.invoke('legal_entity_create', {
    recordId: company,
    values: {
      [`${NS}:field.legal_entity_code`]: company.slice(0, 8),
      [`${NS}:field.legal_entity_name`]: `Pottery ${company.slice(0, 8)}`,
      [`${NS}:field.legal_entity_is_default`]: false,
      [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
    },
  });
  assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
}

async function made(
  w: TimeWorld,
  type: string,
  values: Record<string, unknown> = {},
  relations: Record<string, string> = {},
  of: string = company,
) {
  const recordId = randomUUID();
  const answer = await w.invoke('manager', `${type}_create`, {
    recordId,
    legalEntityId: of,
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
  of?: string,
) => made(w, KILN, values, relations, of);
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
    from = '2031-05-01',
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
  assert.deepEqual(
    await tryRate(...given),
    { said: 'succeeded' },
    JSON.stringify(given.slice(3)),
  );
}
async function labour(
  w: TimeWorld,
  type: string,
  recordId: string,
  of: string = company,
) {
  return w.run('manager', async (view) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: `${NS}:query.${type}_get`,
      arguments: { recordId, [SCOPE(type)]: of },
    } as never);
    const { labourCost } = result.records[0] as unknown as {
      labourCost: { missing: number; totals: { amount: string }[] };
    };
    return [labourCost.totals.map(({ amount }) => amount), labourCost.missing];
  });
}

const FROM = (from: string) => ({ from });
/** What a record of a type says, and the kiln it links to. */
interface Setting {
  readonly values?: Record<string, unknown>;
  readonly kiln?: Record<string, unknown>;
  readonly links?: Record<string, string>;
}
const setting = async (
  w: TimeWorld,
  type: string,
  { values = {}, kiln: of, links }: Setting,
) => [values, of ? kilnOf(type, await kiln(w, of, links)) : {}] as const;
/** A rate as it stood in this company before equal ones were refused. */
async function old(
  w: TimeWorld,
  amount: string,
  says: Record<string, string>,
  from: string,
) {
  const db = await w.admin.connect();
  try {
    await db.query('BEGIN');
    await db.query("SET LOCAL session_replication_role='replica'");
    await db.query(
      `INSERT INTO platform.labour_rate_lines(tenant_id,environment_id,line_id,block_id,entity_id,company_id,worker_entity_id,effective_from,rate,currency,
           recorded_at,recorded_by,release_id,request_key,invocation_id,matches,names_person)
         VALUES($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,$8,'CAD',clock_timestamp(),$9,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$10,false)`,
      [
        w.tenant,
        w.environment,
        `${NS}:time.${LOAD}`,
        `${NS}:entity.${LOAD}`,
        company,
        `${NS}:entity.party`,
        from,
        amount,
        w.ana.principal,
        JSON.stringify(says),
      ],
    );
    await db.query('COMMIT');
  } finally {
    db.release();
  }
}

const large = { [field(KILN, 'size')]: sized('large') };
const small = { [field(KILN, 'size')]: sized('small') };
const loadIn = async (w: TimeWorld, values: Record<string, unknown>) =>
  made(w, LOAD, {}, kilnOf(LOAD, await kiln(w, values)));

test('2 hours at 40.00 and 1 at 25.00 are 105.00 by a field of the linked record; without a rate they are missing, never zero', async () => {
  const w = await world();
  await newCompany(w);
  const job = await loadIn(w, large);
  const other = await loadIn(w, small);
  const none = await made(w, LOAD);
  await clocked(w, LOAD, job, 120, FIRING);
  await clocked(w, LOAD, job, 60, GLAZING, w.ben);
  await clocked(w, LOAD, other, 60, FIRING);
  await clocked(w, LOAD, none, 60, FIRING);
  assert.deepEqual(await labour(w, LOAD, job), [[], 2]);
  await rate(w, LOAD, job, '40', { [SIZE]: sized('large') });
  // Whoever does it: 3 hours at 40.00.
  assert.deepEqual(await labour(w, LOAD, job), [['120.00'], 0]);
  await rate(w, LOAD, job, '25', { [SIZE]: sized('large'), [WORK]: GLAZING });
  assert.deepEqual(await labour(w, LOAD, job), [['105.00'], 0]);
  // Another size, or no kiln at all: no rate, and said so.
  assert.deepEqual(await labour(w, LOAD, other), [[], 1]);
  assert.deepEqual(await labour(w, LOAD, none), [[], 1]);
});

test('a number, a yes/no, a text, a day and a link one link away are each told apart by what they say', async () => {
  const w = await world();
  const keeper = w.ben.worker;
  const own = (type: string, name: string) => field(type, name);
  for (const [type, key, typed, fits, fitsNot] of [
    // 2.50 as somebody types it is the 2.5 of the record.
    [
      BATCH,
      own(BATCH, 'litres'),
      '2.50',
      { values: { [own(BATCH, 'litres')]: '2.5' } },
      { values: { [own(BATCH, 'litres')]: '30' } },
    ],
    [
      BATCH,
      own(BATCH, 'toxic'),
      'false',
      { values: { [own(BATCH, 'toxic')]: false } },
      { values: { [own(BATCH, 'toxic')]: true } },
    ],
    // Capitals and blanks at the ends say nothing.
    [
      BATCH,
      ofKiln(BATCH, 'shed'),
      ' north 2 ',
      { kiln: { [field(KILN, 'shed')]: 'North 2' } },
      { kiln: { [field(KILN, 'shed')]: 'North 21' } },
    ],
    [
      MIX,
      ofKiln(MIX, 'opened'),
      '2029-03-01',
      { kiln: { [field(KILN, 'opened')]: '2029-03-01' } },
      { kiln: { [field(KILN, 'opened')]: '2029-03-02' } },
    ],
    [
      MIX,
      ofKiln(MIX, 'keeper'),
      keeper,
      { kiln: {}, links: { [link(KILN, 'keeper')]: keeper } },
      { kiln: {}, links: { [link(KILN, 'keeper')]: w.ana.worker } },
    ],
  ] as readonly (readonly [string, string, string, Setting, Setting])[]) {
    await newCompany(w);
    const [one, other] = [
      await made(w, type, ...(await setting(w, type, fits))),
      await made(w, type, ...(await setting(w, type, fitsNot))),
    ];
    await clocked(w, type, one, 60);
    await clocked(w, type, other, 60);
    await rate(w, type, one, '41', { [key]: typed });
    assert.deepEqual(await labour(w, type, one), [['41.00'], 0], key);
    assert.deepEqual(await labour(w, type, other), [[], 1], key);
    // Who a kiln's keeper is, is a person: that rate is theirs, never booked.
    const { rows } = await w.admin.query(
      'SELECT names_person FROM platform.labour_rate_lines WHERE company_id=$1',
      [company],
    );
    assert.deepEqual(
      rows,
      [{ names_person: key === ofKiln(MIX, 'keeper') }],
      'a rate that leads to a person one link away is kept as anybody’s',
    );
  }
});

test('a value a field cannot hold as it is typed is refused, never rounded or guessed', async () => {
  const w = await world();
  await newCompany(w);
  const batch = await made(w, BATCH);
  const mix = await made(w, MIX);
  const load = await made(w, LOAD);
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
    [LOAD, load, link(LOAD, 'kiln'), foreign],
  ] as const)
    assert.deepEqual(
      await tryRate(w, type, id, '1', { [key]: value }),
      { said: 'timeClock.rateAboutUnknown' },
      `${key} took ${value}`,
    );
});

test('two rates equally close are refused and named, whatever days they start; beside one that names both they stand', async () => {
  const w = await world();
  await newCompany(w);
  const job = await loadIn(w, large);
  await clocked(w, LOAD, job, 60, FIRING);
  await rate(
    w,
    LOAD,
    job,
    '50',
    { [SIZE]: sized('large') },
    FROM('2031-05-01'),
  );
  const firing = (from: string) =>
    tryRate(w, LOAD, job, '60', { [WORK]: FIRING }, FROM(from));
  const tied = {
    said: 'timeClock.rateTied',
    tied: {
      from: '2031-05-01',
      matches: { [SIZE]: sized('large') },
      closer: true,
    },
  };
  for (const day of ['2031-04-01', '2031-05-01', '2031-05-02'])
    assert.deepEqual(
      await firing(day),
      tied,
      'two rates that are equally close stand beside each other',
    );
  assert.deepEqual(await labour(w, LOAD, job), [['50.00'], 0]);
  // Two values of one field are never one hour.
  await rate(w, LOAD, job, '51', { [SIZE]: sized('tiny') });
  // One that names both, but only from the 3rd, does not settle the 2nd, and
  // one that is a person's own settles nothing for two that are nobody's.
  const both = { [SIZE]: sized('large'), [WORK]: FIRING };
  await rate(w, LOAD, job, '55', both, FROM('2031-05-03'));
  await rate(w, LOAD, job, '56', both, {
    person: w.ana.worker,
    from: '2031-05-01',
  });
  assert.equal((await firing('2031-05-02')).said, 'timeClock.rateTied');
  await rate(w, LOAD, job, '57', both, FROM('2031-05-02'));
  // “Tiny” is still beside it, and nothing names that and the work.
  assert.deepEqual((await firing('2031-05-02')).tied, {
    from: '2031-05-01',
    matches: { [SIZE]: sized('tiny') },
    closer: true,
  });
  await rate(
    w,
    LOAD,
    job,
    '58',
    { [SIZE]: sized('tiny'), [WORK]: FIRING },
    FROM('2031-05-01'),
  );
  assert.deepEqual(await firing('2031-05-02'), { said: 'succeeded' });
  await clocked(w, LOAD, job, 60, FIRING, w.ben);
  // Ana's hour at her own 56.00, Ben's at the 55.00 for both of the 3rd.
  assert.deepEqual(await labour(w, LOAD, job), [['111.00'], 0]);
});

test('a raise of one rate never quietly takes the place of another: 40.00, 25.00 and then 41.00', async () => {
  const w = await world();
  await newCompany(w);
  const job = await loadIn(w, large);
  // As they were written before equal ones were refused.
  for (const [amount, says, from] of [
    ['40', { [SIZE]: sized('large') }, '2031-04-01'],
    ['25', { [WORK]: FIRING }, '2031-04-10'],
  ] as const)
    await old(w, amount, says, from);
  await clocked(w, LOAD, job, 60, FIRING);
  assert.deepEqual(
    await labour(w, LOAD, job),
    [['25.00'], 0],
    'the later of the two old rates of this company does not count',
  );
  const raise = () =>
    tryRate(w, LOAD, job, '41', { [SIZE]: sized('large') }, FROM('2031-05-01'));
  assert.equal(
    (await raise()).said,
    'timeClock.rateTied',
    'a raise of one rate took the place of another',
  );
  await rate(
    w,
    LOAD,
    job,
    '25',
    { [SIZE]: sized('large'), [WORK]: FIRING },
    FROM('2031-04-10'),
  );
  assert.deepEqual(await raise(), { said: 'succeeded' });
  assert.deepEqual(await labour(w, LOAD, job), [['25.00'], 0]);
});

test('two people add equally close rates at the same moment: one of them is refused', async () => {
  const w = await world();
  await newCompany(w);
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
  await newCompany(w);
  const there = await loadIn(w, large);
  const thereCompany = company;
  await clocked(w, LOAD, there, 60, GLAZING);
  await newCompany(w);
  const here = await loadIn(w, large);
  await rate(w, LOAD, here, '80', { [WORK]: GLAZING });
  assert.deepEqual(
    await labour(w, LOAD, there, thereCompany),
    [[], 1],
    'a rate of one company counts in another',
  );
  await rate(w, LOAD, there, '81', { [SIZE]: sized('large') });
  assert.deepEqual(await labour(w, LOAD, there, thereCompany), [['81.00'], 0]);
});

test('when what a rate names is gone, the hour goes to the next closest rate; missing only where there is none', async () => {
  const w = await world();
  await newCompany(w);
  const at = await kiln(w, large);
  const job = await made(w, LOAD, {}, kilnOf(LOAD, at));
  await clocked(w, LOAD, job, 120, FIRING);
  await rate(w, LOAD, job, '40', { [SIZE]: sized('large') });
  assert.deepEqual(
    await labour(w, LOAD, job),
    [['80.00'], 0],
    'an hour takes another rate than those of this company',
  );
  const gone = await w.invoke('manager', `${KILN}_update`, {
    recordId: at,
    expectedRevision: 1,
    patch: { [field(KILN, 'size')]: null },
  });
  assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
  assert.deepEqual(
    await labour(w, LOAD, job),
    [[], 1],
    'an hour takes another rate than those of this company',
  );
  await rate(w, LOAD, job, '25', {});
  assert.deepEqual(await labour(w, LOAD, job), [['50.00'], 0]);
});

test('who may not read a linked type adds no rate about it, and is not told what another rate says of it', async () => {
  const w = await world();
  await newCompany(w);
  const job = await loadIn(w, large);
  await rate(w, LOAD, job, '90', { [SIZE]: sized('large') });
  const grants = (revoked: string) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked}
        WHERE tenant_id=$1 AND permission_id=$2`,
      [w.tenant, `${NS}:permission.${KILN}_read`],
    );
  const listed = async () =>
    (
      await w.run('manager', (view) =>
        w.world.runtime.timeClock.payRates(view, {
          entityId: `${NS}:entity.${LOAD}`,
          recordId: job,
        }),
      )
    )?.map(({ matches }) => matches);
  assert.deepEqual(await listed(), [{ [SIZE]: sized('large') }]);
  await grants('statement_timestamp()');
  try {
    assert.deepEqual(
      await tryRate(w, LOAD, job, '91', { [SIZE]: sized('tiny') }),
      { said: 'timeClock.rateAboutUnread' },
      'a rate asked about records its writer may not read',
    );
    assert.deepEqual(
      await listed(),
      [{ [SIZE]: null }],
      'the list tells a value of a record its reader may not read',
    );
    assert.deepEqual(
      (await tryRate(w, LOAD, job, '92', { [WORK]: FIRING })).tied,
      { from: '2031-05-01', matches: { [SIZE]: null }, closer: true },
      'the refusal tells a value of a record its reader may not read',
    );
  } finally {
    await grants('NULL');
  }
  await rate(w, LOAD, job, '91', { [SIZE]: sized('tiny') });
});

test('the page asks each thing and lists it in words', async () => {
  const w = await world();
  await newCompany(w);
  const batch = await made(w, BATCH);
  for (const [amount, says] of [
    [
      '95',
      { [field(BATCH, 'toxic')]: 'false', [ofKiln(BATCH, 'shed')]: 'N 2' },
    ],
    ['96', { [field(BATCH, 'litres')]: '2.50' }],
    ['97', {}],
  ] as const)
    await rate(w, BATCH, batch, amount, says);
  const { html } = await w.run('manager', (view) =>
    renderSurfaceRuntimeWithData(
      view,
      '/?' +
        new URLSearchParams({
          surface: `${NS}:surface.${BATCH}_detail`,
          record: batch,
          [SCOPE(BATCH)]: company,
        }).toString(),
      w.world.runtime as never,
    ),
  );
  const list =
    /data-known="northstar\.time:source\.pay_rates"[\s\S]*?<\/section>/u.exec(
      html,
    )![0];
  assert.match(list, /Toxic: No/u);
  assert.match(list, /Kiln: Shed: n 2/u);
  assert.match(list, /Litres: 2\.5</u);
  assert.match(list, /All work</u);
});
