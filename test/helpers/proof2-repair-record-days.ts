/**
 * PROOF-2, SCENARIOS-REPAIR.md: the scenarios about records, each with the
 * scenario's own figures and its undo, over `proof2-repair-records.ts`.
 */
import assert from 'node:assert/strict';

import { COMPANY } from '../agent/agent-world.js';
import {
  ESTIMATE,
  HOURS_NEEDED,
  JOB,
  KIND,
  MACHINE,
  NOT_THEIRS,
  PRICED,
  READING,
  SERVICE,
  TASK,
  VISIT,
  WHOSE,
} from './proof2-repair-records.js';
import { N, field } from './proof-names.js';
import { said, type RepairWorld } from './proof2-repair-world.js';

type World = RepairWorld;
const has = (sentence: string) =>
  new RegExp(sentence.replaceAll('.', '\\.'), 'u');

/** S3 */
export async function oneThing(w: World) {
  const id = await w.create(MACHINE, { number: 'M-3', plate: 'KX 204' });
  // Undo: archived, gone from the list, and back.
  const { revision } = await w.world.read(MACHINE, id);
  assert.equal(await w.archive(MACHINE, id), 'succeeded');
  const listed = async () =>
    (await w.all(MACHINE)).some((one) => one.recordId === id);
  assert.equal(await listed(), false);
  assert.equal(await w.restore(MACHINE, id, revision + 1), 'succeeded');
  assert.equal(await listed(), true);
}

/** S4 */
export async function oneSerial(w: World) {
  const [birch, oak] = [await w.party('Birch S4'), await w.party('Oak S4')];
  const add = (serial: string, more: object, links: Record<string, string>) =>
    w.create(MACHINE, { number: 'M-4', serial, ...more }, links);
  const first = await add('ZT-88', {}, { customer: birch });
  const TAKEN = /“?"?Serial"? already has this value on another active record/u;
  for (const [more, links] of [
    [{}, { customer: birch }],
    [{}, { customer: oak }],
    [{ one_of_ours: true }, {}],
  ] as const)
    assert.match(await said(add('zt-88', more, links)), TAKEN);
  const count = async () =>
    (await w.all(MACHINE)).filter((one) =>
      /^zt-88$/iu.test(String(one.values[field(`${MACHINE}_serial`)])),
    ).length;
  assert.equal(await count(), 1);
  // Undo, written down: archived, its serial is free; then it stays archived.
  const revision = await w.revision(MACHINE, first);
  assert.equal(await w.archive(MACHINE, first), 'succeeded');
  await add('zt-88', {}, { customer: oak });
  assert.match(await w.restore(MACHINE, first, revision + 1), TAKEN);
  assert.equal(await count(), 1);
}

/** A customer with the number the office gives it. */
async function account(w: World, name: string, number: number) {
  const id = await w.party(name);
  await w.press('party_update', {
    ...(await w.onRecord('party', id)),
    patch: { [field('custom_party_account_number')]: String(number) },
  });
  return id;
}
/** S5 */
export async function theirMachine(w: World) {
  const [birch, oak] = [
    await account(w, 'Birch S5', 51),
    await account(w, 'Oak S5', 52),
  ];
  const mower = await w.create(
    MACHINE,
    { number: 'M-5', owner_number: '51' },
    { customer: birch },
  );
  const visit = (customer: string, number: string) =>
    w.create(
      VISIT,
      { name: 'Mower', account: number },
      { customer, machine: mower },
    );
  for (const number of ['51', '52'])
    assert.match(await said(visit(oak, number)), has(NOT_THEIRS));
  const id = await visit(birch, '51');
  assert.equal(await w.value(VISIT, id, 'account'), '51');
  // The customer of a saved record is changed by nothing: no press takes it.
  assert.match(
    await said(w.edit(VISIT, id, { name: 'Mower' }, { customer: oak })),
    /MODULE_INPUT_MALFORMED/u,
  );
  assert.match(
    await said(w.edit(VISIT, id, { account: '52' })),
    has(NOT_THEIRS),
  );
}

/** S6 */
export async function meter(w: World) {
  const { today } = await due(w, '');
  const m = await w.create(MACHINE, {
    number: 'M-6',
    own_hours: '1000',
    last_service: plus(today, -60),
    hours_at_last_service: '0',
  });
  const read = (back: number, hours: string, reason?: string) =>
    w.create(
      READING,
      {
        name: hours,
        read_on: plus(today, -back),
        hours,
        ...(reason && { reason }),
      },
      { machine: m },
    );
  const now = async () => (await due(w, m)).row.use.reading;
  await read(20, '410');
  assert.match(
    await said(read(10, '398')),
    /MODULE_METER_READING_REFUSED The last reading of Hours is higher than this one: 410 on .*Say why in Reason\./u,
  );
  assert.equal(await now(), '410');
  const lower = await read(10, '398', 'typed wrong last time');
  assert.equal(await now(), '398');
  // A day before the 410: judged by its own day, the figure of now stays.
  await read(25, '405');
  assert.equal(await now(), '398');
  assert.equal(await w.archive(READING, lower), 'succeeded');
  assert.equal(await now(), '410');
}
interface DueRow {
  readonly status: string;
  readonly dueOn: string | null;
  readonly lastDay: string | null;
  readonly gap: string | null;
  readonly record: { readonly id: string };
  readonly use: {
    readonly left: string | null;
    readonly dueAt: string | null;
    readonly reading: string | null;
  };
}
/** What the Due page says of one machine, and which day it is. */
async function due(w: World, about: string) {
  const answer = (await w.due()) as unknown as {
    readonly today: string;
    readonly rows: readonly DueRow[];
  };
  const row = answer.rows.find(({ record }) => record.id === about);
  return { today: answer.today, row: row! };
}

/** S7: that such a job is not billed is in `proof2-repair-own-days.ts`. */
export async function whose(w: World) {
  assert.match(await said(w.create(JOB, { name: 'S7' })), has(WHOSE));
  await w.create(JOB, { name: 'S7 ours', for_ourselves: true });
}
/** S10 */
export async function bands(w: World) {
  const job = async (first: string) =>
    w.create(PRICED, {
      name: 'Bands',
      first_band: first,
      second_band: '1.3',
      third_band: '1.2',
    });
  const old = await job('1.5');
  let n = 0;
  const line = (parent: string, cost: string, list?: string, typed?: string) =>
    w.create(
      `${PRICED}_lines`,
      {
        line_number: String((n += 1)),
        part: 'Part',
        quantity: '2',
        cost,
        ...(list && { list_price: list }),
        ...(typed && { typed_price: typed }),
      },
      { parent },
    );
  const reads = async (id: string) => [
    await w.value(`${PRICED}_lines`, id, 'unit_price'),
    await w.value(`${PRICED}_lines`, id, 'amount'),
  ];
  const rows: string[] = [];
  for (const [cost, list, typed, unit, two] of [
    ['8.25', undefined, undefined, '12.375', '24.75'],
    ['8.25', '14', undefined, '14.000', '28.00'],
    ['8.25', '11', undefined, '12.375', '24.75'],
    ['8.25', '14', '13', '13.000', '26.00'],
    ['20', undefined, undefined, '26.000', '52.00'],
    ['80', undefined, undefined, '96.000', '192.00'],
  ] as const) {
    const id = await line(old, cost, list, typed);
    rows.push(id);
    assert.deepEqual(
      await reads(id),
      [unit, two],
      `${cost} ${list ?? ''} ${typed ?? ''}`,
    );
  }
  // The band is the job's own: a new job has 60 %, the old one keeps 50 %.
  const later = await job('1.6');
  assert.deepEqual(await reads(await line(later, '8.25')), ['13.200', '26.40']);
  assert.deepEqual(await reads(await line(old, '8.25')), ['12.375', '24.75']);
  await w.edit(`${PRICED}_lines`, rows[3]!, { typed_price: null });
  assert.deepEqual(await reads(rows[3]!), ['14.000', '28.00']);
}
/** S16, S17 */
export async function estimates(w: World) {
  const birch = await account(w, 'Birch S16', 16);
  const estimate = async (name: string) => {
    const id = await w.create(
      ESTIMATE,
      { name, account: '16' },
      { customer: birch },
    );
    for (const [k, [work, quantity, hours, amount]] of (
      [
        ['Filter', '3', '0', '54'],
        ['Labour', '2.5', '2.5', '160'],
        ['Other', '1', '0', '40'],
      ] as const
    ).entries())
      await w.create(
        `${ESTIMATE}_lines`,
        { line_number: String(k + 1), work, quantity, hours, amount },
        { parent: id },
      );
    return id;
  };
  const id = await estimate('S16');
  assert.deepEqual(
    [
      await w.value(ESTIMATE, id, 'agreed_amount'),
      await w.value(ESTIMATE, id, 'quoted_hours'),
    ],
    ['254.00', '2.50'],
  );
  const seven = await w.create(
    `${ESTIMATE}_lines`,
    {
      line_number: '9',
      work: 'Seven',
      quantity: '7',
      hours: '0',
      amount: '100',
    },
    { parent: await estimate('Seven') },
  );
  assert.equal(
    await w.value(`${ESTIMATE}_lines`, seven, 'unit_price'),
    '14.286',
  );
  assert.match(
    await said(w.edit(ESTIMATE, id, { agreed_amount: '9' })),
    /outside its writable set/u,
  );
  // It is a paper: nothing on it takes stock, completes or bills.
  const actions = (w.authored.operations as { operationId: string }[])
    .map(({ operationId }) => operationId.split('operation.')[1]!)
    .filter((one) => one.startsWith(`${ESTIMATE}_`));
  assert.deepEqual(
    actions.filter((one) => !/_(?:create|update|archive|restore)$/u.test(one)),
    [`${ESTIMATE}_action_accept`, `${ESTIMATE}_action_reject`],
  );
  const jobsOf = async (name: string) =>
    (await w.all(JOB)).filter(
      (one) => one.values[field(`${JOB}_name`)] === name,
    );
  await w.move(ESTIMATE, id, 'accept');
  const [job, ...more] = await jobsOf('S16');
  assert.ok(job && !more.length, 'one job');
  assert.deepEqual(
    [
      await w.value(JOB, job.recordId, 'agreed_amount'),
      await w.value(JOB, job.recordId, 'quoted_hours'),
      await w.state(JOB, job.recordId),
    ],
    ['254.00', '2.50', 'draft'],
  );
  const copied = async () =>
    (await w.linesOf(`${JOB}_lines`, job.recordId))
      .map(({ values }) =>
        ['work', 'quantity', 'amount']
          .map((one) => String(values[field(`${JOB}_lines_${one}`)]))
          .join(' '),
      )
      .sort();
  assert.deepEqual(await copied(), [
    'Filter 3.00 54.00',
    'Labour 2.50 160.00',
    'Other 1.00 40.00',
  ]);
  const NOT_NOW = /MODULE_OPERATION_PRECONDITION_REFUSED/u;
  assert.match(await said(w.move(ESTIMATE, id, 'accept')), NOT_NOW);
  assert.match(await said(w.edit(ESTIMATE, id, { name: 'Other' })), NOT_NOW);
  assert.equal((await jobsOf('S16')).length, 1);
  const lineOf = async (type: string, parent: string) =>
    (await w.linesOf(type, parent)).find(
      ({ values }) => values[field(`${type}_work`)] === 'Filter',
    )!.recordId;
  await w.edit(`${JOB}_lines`, await lineOf(`${JOB}_lines`, job.recordId), {
    quantity: '4',
  });
  const quoted = await lineOf(`${ESTIMATE}_lines`, id);
  assert.match(
    await said(w.edit(`${ESTIMATE}_lines`, quoted, { quantity: '9' })),
    NOT_NOW,
  );
  assert.deepEqual(
    [
      await w.value(`${ESTIMATE}_lines`, quoted, 'quantity'),
      await w.value(ESTIMATE, id, 'agreed_amount'),
    ],
    ['3.00', '254.00'],
  );
  // Undo: the job is cancelled.
  await w.move(JOB, job.recordId, 'cancel');
  assert.equal(await w.state(JOB, job.recordId), 'cancelled');
  // 101 lines: refused in words, and no job with 100 of them.
  const long = await w.create(
    ESTIMATE,
    { name: 'Long', account: '16' },
    { customer: birch },
  );
  for (let k = 1; k <= 101; k += 1)
    await w.create(
      `${ESTIMATE}_lines`,
      {
        line_number: String(k),
        work: 'Work',
        quantity: '1',
        hours: '0',
        amount: '1',
      },
      { parent: long },
    );
  assert.match(
    await said(w.move(ESTIMATE, long, 'accept')),
    /There are more than 100 lines to copy\. Nothing was changed\./u,
  );
  assert.deepEqual(
    [(await jobsOf('Long')).length, await w.state(ESTIMATE, long)],
    [0, 'draft'],
  );
}
const plus = (day: string, days: number, months = 0) => {
  const at = new Date(`${day}T12:00:00Z`);
  // Four months from 31 December is 30 April: a short month ends earlier.
  const date = at.getUTCDate();
  at.setUTCMonth(at.getUTCMonth() + months + 1, 0);
  at.setUTCDate(Math.min(date, at.getUTCDate()));
  return new Date(at.getTime() + days * 86_400_000).toISOString().slice(0, 10);
};
/**
 * S39, on the days of the scenario moved to today: last done 52 days before
 * the reading (10 August and 1 October), and 4 months and a day before it.
 */
export async function dueFirst(w: World) {
  const { today } = await due(w, '');
  const machine = async (last: string, hours: string, name = hours) => {
    const id = await w.create(MACHINE, {
      number: `S39 ${name}`,
      own_hours: '200',
      last_service: last,
      hours_at_last_service: '1040',
    });
    await w.create(
      READING,
      { name: 'R', read_on: today, hours },
      { machine: id },
    );
    return id;
  };
  const says = async (id: string) => {
    const { row } = await due(w, id);
    return [row.status, row.use.left, row.use.dueAt, row.dueOn];
  };
  const august = plus(today, -52);
  const inTime = plus(august, 0, 4);
  for (const [hours, status, left] of [
    ['1215', 'later', '25'],
    ['1222', 'soon', '18'],
    ['1241', 'overdue', '-1'],
  ] as const)
    assert.deepEqual(await says(await machine(august, hours)), [
      status,
      left,
      '1240',
      inTime,
    ]);
  const older = plus(plus(today, -1), 0, -4);
  const byDate = await machine(older, '1100');
  assert.deepEqual((await says(byDate)).slice(0, 2), ['overdue', '140']);
  // Done today at 1,246: next at 1,446 or in four months.
  const done = await machine(august, '1241', 'done');
  const service = await w.create(
    SERVICE,
    { name: 'Service' },
    { machine: done },
  );
  assert.match(
    await said(w.move(SERVICE, service, 'finish')),
    has(HOURS_NEEDED),
  );
  await w.edit(SERVICE, service, { done_on: today, hours: '1246' });
  await w.move(SERVICE, service, 'finish');
  const after = (await due(w, done)).row;
  assert.deepEqual(
    [after.status, after.use.dueAt, after.dueOn],
    ['later', '1446', plus(today, 0, 4)],
  );
  // Undo: opened again, it is due as before.
  await w.move(SERVICE, service, 'reopen');
  assert.deepEqual((await says(done)).slice(2), ['1240', inTime]);
}
/** S40 */
export async function closestRule(w: World) {
  const { today } = await due(w, '');
  const press = await w.create(KIND, { name: 'Press', every_hours: '200' });
  const last = { last_service: plus(today, -10), hours_at_last_service: '500' };
  const machine = (number: string, more: object) =>
    w.create(MACHINE, { number, ...more }, { kind: press });
  const at = async (id: string) => (await due(w, id)).row.use?.dueAt;
  const two = await machine('Press 2', last);
  const three = await machine('Press 3', { ...last, own_hours: '150' });
  for (const id of [two, three])
    await w.create(
      READING,
      { name: 'R', read_on: today, hours: '510' },
      { machine: id },
    );
  assert.deepEqual([await at(two), await at(three)], ['700', '650']);
  const four = await machine('Press 4', {});
  const none = (await due(w, four)).row;
  assert.deepEqual([none.status, none.gap], ['unknown', 'neverDone']);
  await w.edit(MACHINE, three, { own_hours: null });
  assert.equal(await at(three), '700');
}
/** S18; who may press it is asked in the workshop with its staff. */
export async function declined(w: World) {
  const birch = await account(w, 'Birch S18', 18);
  const id = await w.create(
    ESTIMATE,
    { name: 'S18', account: '18' },
    { customer: birch },
  );
  assert.match(
    await said(w.move(ESTIMATE, id, 'reject')),
    /“Reason” on S18 is empty\. Write it there first\. Nothing was changed\./u,
  );
  await w.edit(ESTIMATE, id, { reason: 'too dear' });
  await w.move(ESTIMATE, id, 'reject');
  assert.equal(await w.state(ESTIMATE, id), 'rejected');
  assert.equal(await w.value(ESTIMATE, id, 'reason'), 'too dear');
  assert.match(
    await said(w.move(ESTIMATE, id, 'accept')),
    /MODULE_OPERATION_PRECONDITION_REFUSED/u,
  );
}
/** S20: each person's own list, open tasks only, by day and order. */
export async function personTasks(w: World) {
  const [ana, ben] = [
    await w.seat('manager', 'Ana'),
    await w.seat('buyer', 'Ben'),
  ];
  const birch = await account(w, 'Birch S20', 20);
  const job = async (name: string) =>
    w.create(JOB, { name, account: '20' }, { customer: birch });
  const open = await job('S20');
  await w.move(JOB, open, 'open_job');
  const task = (name: string, on: string, order: string, person: string) =>
    w.create(TASK, { name, day: on, order }, { job: open, person });
  await task('Weld', '2026-12-21', '2', ana);
  const drain = await task('Drain', '2026-12-21', '1', ana);
  await task('Early', '2026-12-20', '9', ana);
  await task('Paint', '2026-12-21', '1', ben);
  const list = async (actor?: 'buyer') =>
    (
      await w.page(
        `${TASK}_list`,
        {
          [`${N}parameter.${TASK}_list_legal_entity_scope`]: COMPANY,
          view: `${N}list_view.custom_${TASK}_list_my_open_tasks`,
        },
        actor,
      )
    )
      .match(/\b(?:Weld|Drain|Early|Paint|Draft job's)\b/gu)
      // A row says its name twice: as its title and as its link.
      ?.filter((name, k, names) => name !== names[k - 1]);
  assert.deepEqual(await list(), ['Early', 'Drain', 'Weld']);
  assert.deepEqual(await list('buyer'), ['Paint']);
  await w.move(TASK, drain, 'finish');
  assert.deepEqual(await list(), ['Early', 'Weld']);
  await w.move(TASK, drain, 'open_again');
  assert.deepEqual(await list(), ['Early', 'Drain', 'Weld']);
  // The stage of the job is no part of the list: a Draft job's task is on it.
  await w.create(
    TASK,
    { name: "Draft job's", day: '2026-12-22', order: '1' },
    { job: await job('S20 draft'), person: ana },
  );
  assert.deepEqual(await list(), ['Early', 'Drain', 'Weld', "Draft job's"]);
}

/** S8: two estimates at one moment, the job a yes makes, and an archived one. */
export async function numbers(w: World) {
  const birch = await account(w, 'Birch S8', 8);
  const estimate = (name: string) =>
    w.create(ESTIMATE, { name, account: '8' }, { customer: birch });
  const number = async (id: string) =>
    String(await w.value(ESTIMATE, id, 'estimate_number'));
  const first = await Promise.all([estimate('S8 a'), estimate('S8 b')]);
  const given = (await Promise.all(first.map(number))).sort();
  assert.ok(given.every((one) => /^E-\d{4}$/u.test(one)));
  const [low, high] = given.map((one) => Number(one.slice(2)));
  assert.equal(high, low! + 1, 'two at once: one number after the other');
  // The yes to the second makes a job with a number of its own.
  await w.move(ESTIMATE, first[1]!, 'accept');
  const jobs = (await w.all(JOB)).filter(
    (one) => one.values[field(`${JOB}_name`)] === 'S8 b',
  );
  assert.equal(jobs.length, 1);
  assert.match(
    String(jobs[0]!.values[field(`${JOB}_job_number`)]),
    /^J-\d{4}$/u,
  );
  // An archived one keeps its number: it is not used again.
  const last = await estimate('S8 c');
  assert.equal(await w.archive(ESTIMATE, last), 'succeeded');
  assert.equal(
    Number((await number(await estimate('S8 d'))).slice(2)),
    high! + 2,
  );
}
