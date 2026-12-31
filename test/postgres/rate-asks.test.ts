// postgres-suite: postgres-711 (estimate 120 s)
/**
 * MADE-COST-1, part 3, on PostgreSQL: an hour is valued at the cost rate that
 * fits it closest. The record type is made up (Kiln loads) and named by no
 * code. Every amount is worked out by hand beside its test.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  KILN,
  KILN_LINK,
  LOAD,
  loadsRelease,
  POTTER_LINK,
  WORK,
  WORK_OF,
} from '../helpers/rate-asks-fixture.js';
import {
  outcome,
  SCOPE,
  timeWorld,
  type Person,
  type TimeWorld,
} from '../helpers/time-clock-world.js';

let shared: Promise<TimeWorld> | undefined;
const world = () =>
  (shared ??= (async () => {
    const w = await timeWorld('rate-asks', loadsRelease());
    await w.link(w.ana);
    await w.link(w.ben);
    return w;
  })());

let minute = Date.parse('2031-05-06T08:00:00Z');
/** The day the clock stands on. */
const today = () => new Date(minute).toISOString().slice(0, 10);
const newDay = () => {
  minute = Date.parse(`${today()}T08:00:00Z`) + 86_400_000;
};

async function load(
  w: TimeWorld,
  name: string,
  links: Record<string, string> = {},
) {
  const recordId = randomUUID();
  const made = await w.invoke('manager', `${LOAD}_create`, {
    recordId,
    legalEntityId: COMPANY,
    values: { [`${NS}:field.${LOAD}_name`]: name },
    relations: links,
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}
/** One clocked time, ended with what was done. */
async function clocked(
  w: TimeWorld,
  who: Person,
  recordId: string,
  minutes: number,
  work: string,
) {
  await w.clock(new Date(minute).toISOString());
  const opened = await w.clockIn(who, LOAD, recordId);
  minute += minutes * 60_000;
  await w.clock(new Date(minute).toISOString());
  const closed = await w.invoke(who.actor, `${LOAD}_clock_out`, {
    recordId,
    arguments: {
      entryId: String(opened.entryId),
      entryRevision: 1,
      answers: { [WORK]: WORK_OF(work) },
    },
  });
  assert.equal(closed.outcome, 'succeeded', JSON.stringify(closed));
}
const tryRate = (
  w: TimeWorld,
  recordId: string,
  rate: string,
  about: Record<string, unknown>,
  { person, from = '2031-05-01' }: { person?: string; from?: string } = {},
) =>
  outcome(
    w
      .invoke(w.ana.actor, `${LOAD}_set_rate`, {
        recordId,
        arguments: {
          effectiveFrom: from,
          rate,
          currency: 'CAD',
          ...(person && { workerRecordId: person }),
          ...Object.fromEntries(
            Object.entries(about).map(([id, value]) => [`about:${id}`, value]),
          ),
        },
      })
      .then((done) => {
        if (done.outcome !== 'succeeded') throw new Error(JSON.stringify(done));
      }),
  );
async function rate(...given: Parameters<typeof tryRate>) {
  assert.equal(await tryRate(...given), 'succeeded');
}
async function labour(w: TimeWorld, recordId: string) {
  return w.run('manager', async (view) => {
    const result = await w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: 'northstar.semantic-query-request/v1',
      queryId: `${NS}:query.${LOAD}_get`,
      arguments: { recordId, [SCOPE(LOAD)]: COMPANY },
    } as never);
    const { labourCost } = result.records[0] as unknown as {
      labourCost: { missing: number; totals: { amount: string }[] };
    };
    return [labourCost.totals.map(({ amount }) => amount), labourCost.missing];
  });
}

test('firing 2 hours at 40.00 and glazing 1 hour at 25.00 are 105.00, whoever does it; no rate is said, never zero', async () => {
  const w = await world();
  const one = await load(w, 'Mugs');
  await clocked(w, w.ana, one, 120, 'firing');
  assert.deepEqual(await labour(w, one), [[], 1]);
  await rate(w, one, '40', { [WORK]: WORK_OF('firing') });
  await clocked(w, w.ben, one, 60, 'glazing');
  assert.deepEqual(await labour(w, one), [['80.00'], 1]);
  await rate(w, one, '25', { [WORK]: WORK_OF('glazing') });
  assert.deepEqual(await labour(w, one), [['105.00'], 0]);
  // A person's own rate counts only where no rate of the work fits.
  await rate(w, one, '60', {}, { person: w.ana.worker });
  assert.deepEqual(
    await labour(w, one),
    [['105.00'], 0],
    'a person’s own rate took the place of the rate of the work',
  );
});

test('the rate that names most of the hour wins, then the one that names the person', async () => {
  const w = await world();
  newDay();
  const kiln = await w.record(KILN, 'Big kiln');
  const inKiln = await load(w, 'Bowls', { [KILN_LINK]: kiln });
  const elsewhere = await load(w, 'Plates');
  await clocked(w, w.ana, inKiln, 60, 'firing');
  await clocked(w, w.ana, elsewhere, 60, 'firing');
  // Firing in the big kiln: 55.00 an hour, dated before the 40.00 for firing.
  await rate(
    w,
    inKiln,
    '55',
    { [WORK]: WORK_OF('firing'), [KILN_LINK]: kiln },
    { from: '2031-04-01' },
  );
  assert.deepEqual(
    await labour(w, inKiln),
    [['55.00'], 0],
    'the rate that names most of the hour does not count',
  );
  assert.deepEqual(await labour(w, elsewhere), [['40.00'], 0]);
  // Both name one thing of it; the one that also names Ana is closer.
  await rate(
    w,
    elsewhere,
    '47',
    { [WORK]: WORK_OF('firing') },
    { person: w.ana.worker, from: '2031-04-01' },
  );
  assert.deepEqual(await labour(w, elsewhere), [['47.00'], 0]);
  await clocked(w, w.ben, elsewhere, 60, 'firing');
  assert.deepEqual(await labour(w, elsewhere), [['87.00'], 0]);
});

test('a later rate leaves earlier days alone, and a correction of the same day counts', async () => {
  const w = await world();
  newDay();
  const one = await load(w, 'Tiles');
  await clocked(w, w.ben, one, 60, 'glazing');
  newDay();
  await rate(w, one, '31', { [WORK]: WORK_OF('glazing') }, { from: today() });
  await clocked(w, w.ben, one, 60, 'glazing');
  // 25.00 on the first day, 31.00 on the second.
  assert.deepEqual(await labour(w, one), [['56.00'], 0]);
  await rate(w, one, '30', { [WORK]: WORK_OF('glazing') }, { from: today() });
  assert.deepEqual(await labour(w, one), [['55.00'], 0]);
});

test('a rate for a kiln that was merged into another one counts for that one', async () => {
  const w = await world();
  newDay();
  const [old, kept] = [
    await w.record(KILN, 'Old kiln'),
    await w.record(KILN, 'Kept kiln'),
  ];
  const one = await load(w, 'Vases', { [KILN_LINK]: kept });
  await clocked(w, w.ben, one, 60, 'firing');
  await rate(w, one, '70', {
    [WORK]: WORK_OF('firing'),
    [KILN_LINK]: old,
  });
  // Two kilns still: the load's own is named by no rate, so firing is 40.00.
  assert.deepEqual(await labour(w, one), [['40.00'], 0]);
  const { recordMerges } = w.world.runtime;
  const pair = {
    entityId: `${NS}:entity.${KILN}`,
    duplicateId: old,
    keepId: kept,
  };
  const seen = await w.run('manager', (view) =>
    recordMerges.preview(view as never, pair),
  );
  assert.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
  const { confirmation } = seen;
  const answer = await w.run('manager', (view) =>
    recordMerges.confirm(view as never, {
      ...pair,
      ...confirmation,
      requestKey: randomUUID(),
    }),
  );
  assert.equal(answer.kind, 'merged', JSON.stringify(answer));
  assert.deepEqual(await labour(w, one), [['70.00'], 0]);
});

test('a rate that leads to a person is kept as theirs, by itself or by a link, and one for work is not', async () => {
  const w = await world();
  newDay();
  const kiln = await w.record(KILN, 'Small kiln');
  const one = await load(w, 'Cups', { [POTTER_LINK]: w.ben.worker });
  // Each says more than a rate for the work alone, of another kiln.
  await rate(w, one, '91', { [WORK]: WORK_OF('firing'), [KILN_LINK]: kiln });
  await rate(w, one, '92', {
    [POTTER_LINK]: w.ben.worker,
    [KILN_LINK]: await w.record(KILN, 'Test kiln'),
  });
  await rate(w, one, '93', {}, { person: w.ben.worker });
  const { rows } = await w.admin.query(
    `SELECT trim_scale(rate)::text AS rate,names_person FROM platform.labour_rate_lines
      WHERE tenant_id=$1 AND rate BETWEEN 91 AND 93 ORDER BY rate`,
    [w.tenant],
  );
  assert.deepEqual(
    rows,
    [
      { rate: '91', names_person: false },
      { rate: '92', names_person: true },
      { rate: '93', names_person: true },
    ],
    'a rate that leads to a person is kept as anybody’s',
  );
});

test('a rate names only what is offered and is there: another option, another company, another field are refused', async () => {
  const w = await world();
  const one = await load(w, 'Jugs');
  const foreign = await w.record(KILN, 'Kiln next door', w.companyB);
  for (const about of [
    { [WORK]: `${NS}:option.other` },
    { [KILN_LINK]: foreign },
    { [KILN_LINK]: 'no record' },
    { [`${NS}:field.${LOAD}_name`]: 'Jugs' },
  ])
    assert.equal(
      await tryRate(w, one, '1', about),
      'timeClock.rateAboutUnknown',
      Object.values(about)[0] === foreign
        ? 'a record of another company was taken'
        : JSON.stringify(about),
    );
  // Left empty is for every one.
  assert.equal(await tryRate(w, one, '20', { [KILN_LINK]: '' }), 'succeeded');
});

test('the page asks what a rate is for and lists it in words', async () => {
  const w = await world();
  const one = await load(w, 'Lids');
  // One for everybody and all work, of its own: no other test has to stand.
  assert.equal(await tryRate(w, one, '20', { [KILN_LINK]: '' }), 'succeeded');
  const pageOf = async (actor: 'manager' | 'buyer') =>
    (
      await w.run(actor, (view) =>
        renderSurfaceRuntimeWithData(
          view,
          '/?' +
            new URLSearchParams({
              surface: `${NS}:surface.${LOAD}_detail`,
              record: one,
              [SCOPE(LOAD)]: COMPANY,
            }).toString(),
          w.world.runtime as never,
        ),
      )
    ).html;
  const html = await pageOf('manager');
  // Its company arranged this page before the rates were a part. They stand
  // there all the same, once, closed; who may not read them is told nothing.
  assert.equal(
    html.match(/data-known="northstar\.time:source\.pay_rates"/gu)?.length,
    1,
  );
  assert.match(html, /source\.pay_rates"><details><summary>Show /u);
  const other = await pageOf('buyer');
  assert.match(other, /Lids/u);
  assert.doesNotMatch(other, /pay_rates|Pay rates|Whoever does it/u);
  const list =
    /data-known="northstar\.time:source\.pay_rates"[\s\S]*?<\/section>/u.exec(
      html,
    )![0];
  assert.match(list, /<th scope="col"[^>]*>For<\/th>/u);
  assert.match(list, /Whoever does it<\/th><td[^>]*>[^<]*Work: Firing/u);
  assert.match(list, /Kiln: Big kiln/u);
  assert.match(list, /Whoever does it<\/th><td[^>]*>All work/u);
});
