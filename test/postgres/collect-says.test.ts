// postgres-suite: postgres-711 (estimate 103 s)
/**
 * COLLECT-SAYS-1 on PostgreSQL: Collect finds a record by its customer, its
 * currency and the day it was earned. One where any of them is empty is on no
 * bill and no press finds it; the press says which they are and bills none.
 * Dives and refills are types a company made itself: no runtime code knows
 * them. Ana may read both, Ben neither.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import { escapeIdentifier } from 'pg';

import { readablePressNotes } from '../../packages/runtime/src/press-notes.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILLABLE as b,
  progressInvoiceType,
} from '../helpers/billable-fixture.js';
import { utcDay as day } from '../helpers/one-day.js';
import {
  entity,
  field,
  JOB,
  ownJobs,
  relation,
  shop,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorld } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

const INVOICE = 'custom_progress_invoice';
const DIVE = 'custom_dive';
const REFILL = 'custom_refill';
const NOTHING = 'Nothing new to collect for this customer and period.';
const PLAIN =
  'Something that can be billed is on no bill, because a value it is found by is empty. Ask someone who may read the records billed here.';
const lacks = (name: string, what: string, again = 'collect again') =>
  `“${name}” is “Signed off” and has no “${what}”, so it is on no bill. Fill in “${what}” and ${again}.`;

const held = (name: string) =>
  `${name} (dive) is already on draft progress invoice “Statement”; it stays there.`;

const type = (local: string, label: string, on: string, link: string) => [
  {
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Money', type: 'currency' },
      { label: 'Hours', type: 'decimal', scale: 2 },
      { label: 'Fee', type: 'decimal', scale: 2 },
      { label: on, type: 'date' },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(local),
    label: link,
    target: b.client,
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: entity(local),
    initial: 'Logged',
    states: [{ label: 'Logged' }, { label: 'Signed off' }],
    transitions: [{ label: 'Sign off', from: 'Logged', to: 'Signed off' }],
  },
];
const collect = (...sources: readonly unknown[]) => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Collect',
  source: b.progress,
  target: {
    kind: 'collect',
    period: {
      from: field(`${INVOICE}_period_from`),
      to: field(`${INVOICE}_period_to`),
    },
    sources,
  },
});
const source = (
  local: string,
  on: string,
  link: string,
  currency: unknown = { fieldId: field(`${local}_money`) },
) => ({
  entity: entity(local),
  counterparty: relation(`${local}_${link}`),
  currency,
  states: [`northstar.app:state.${local}_signed_off`],
  earned: field(`${local}_${on}`),
  quantity: { fieldId: field(`${local}_hours`) },
  price: { fieldId: field(`${local}_fee`) },
  roleId: 'northstar.ledger:role.revenue',
  copy: [{ from: field(`${local}_name`), to: field(`${INVOICE}_lines_item`) }],
});
const TYPES = [
  {
    kind: 'addRecordType',
    label: 'Client',
    companyOwnership: 'tenantShared',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  progressInvoiceType(),
  {
    kind: 'changeSet',
    patches: [
      ...type(DIVE, 'Dive', 'Dived on', 'Diver'),
      ...type(REFILL, 'Refill', 'Filled on', 'Buyer'),
    ],
  },
];

let w: Awaited<ReturnType<typeof roleReadsWorld>>;
before(async () => {
  w = await roleReadsWorld(
    'collect-says',
    ...TYPES,
    collect(
      source(DIVE, 'dived_on', 'diver'),
      source(REFILL, 'filled_on', 'buyer', { code: 'CAD' }),
    ),
  );
  await w.holdsOnly(w.ben, {
    key: 'office',
    may: (id) =>
      !id.endsWith(`permission.${DIVE}_read`) &&
      !id.endsWith(`permission.${REFILL}_read`),
  });
});
after(() => w?.close());

const client = async (name: string) => {
  const recordId = randomUUID();
  const made = await w.invokeAs(w.ana, 'custom_client_create', {
    recordId,
    values: { [field('custom_client_name')]: name },
    relations: {},
  });
  assert.equal(made.outcome, 'succeeded');
  return recordId;
};
/** Two hours at 40, signed off nine days ago in CAD, but for `but`. */
const work = async (
  name: string,
  but: {
    who?: string;
    on?: string | null;
    money?: string | null;
    signed?: false;
  },
  local = DIVE,
) => {
  const { who, on = day(-9), money = 'CAD', signed = true } = but;
  const [dayField, link] =
    local === DIVE ? ['dived_on', 'diver'] : ['filled_on', 'buyer'];
  const id = await w.made(
    local,
    {
      name,
      hours: '2',
      fee: '40',
      ...(money && { money }),
      ...(on && { [dayField!]: on }),
    },
    who ? { [link!]: who } : {},
  );
  if (signed) await w.act(w.ana, local, 'action_sign_off', id);
  return id;
};
const invoice = (who: string, currency = 'CAD') =>
  w.made(
    INVOICE,
    { name: 'Statement', currency, period_from: day(-40), period_to: day(-2) },
    { client: who },
  );
interface Pressed {
  readonly drafted: number;
  readonly withdrawn: number;
  readonly notes: readonly string[];
}
const pressed = async (id: string, by: Person = w.ana) =>
  (await w.act(by, INVOICE, 'collect_generate', id))
    .capabilityResult as unknown as Pressed;
/** What the button did. */
const press = async (id: string, by?: Person): Promise<Pressed> => {
  const { drafted, withdrawn, notes } = await pressed(id, by);
  return { drafted, withdrawn, notes: [...notes].sort() };
};
/** The words it refused with. */
const refusal = (id: string, by?: Person) => w.said(pressed(id, by));
/** The live lines of an invoice: what each says, and its amount. */
const lines = async (id: string) =>
  (
    await w.list(w.ana, `${INVOICE}_lines`, {
      parentScope: {
        recordId: id,
        relationId: relation(`${INVOICE}_lines_parent`),
      },
    })
  ).records
    .map(({ values }) => [
      values[field(`${INVOICE}_lines_item`)],
      values[field(`${INVOICE}_lines_amount`)],
    ])
    .sort();
const archive = (id: string) => w.act(w.ana, DIVE, 'archive', id);
const redate = (id: string, on: string | null) =>
  w.act(w.ana, DIVE, 'update', id, {
    patch: { [field(`${DIVE}_dived_on`)]: on },
  });
/** The same dive as a record of the other company. */
const toCompanyB = async (id: string) => {
  const { rows } = await w.admin.query<{ name: string }>(
    `SELECT c.relname::text AS name FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
      WHERE c.relnamespace = 'north_star_module'::regnamespace AND c.relkind = 'r'
        AND a.attname IN ('record_id', 'legal_entity_id') GROUP BY 1 HAVING count(*) = 2`,
  );
  const owner = await w.admin.connect();
  let moved = 0;
  try {
    await owner.query('BEGIN');
    await owner.query('SET LOCAL session_replication_role = replica');
    for (const { name } of rows)
      moved +=
        (
          await owner.query(
            `UPDATE north_star_module.${escapeIdentifier(name)} SET legal_entity_id = $2 WHERE record_id = $1`,
            [id, w.companyB],
          )
        ).rowCount ?? 0;
    await owner.query('COMMIT');
  } finally {
    owner.release();
  }
  assert.equal(moved, 1);
};
/** `n` more rows like this one. */
const copies = async (local: string, id: string, n: number) => {
  const { rows } = await w.admin.query<{ name: string; columns: string[] }>(
    `SELECT c.relname::text AS name, array_agg(a.attname::text) AS columns
       FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
      WHERE c.relnamespace = 'north_star_module'::regnamespace AND c.relkind = 'r'
        AND a.attnum > 0 AND NOT a.attisdropped AND a.attgenerated = ''
      GROUP BY c.relname HAVING 'record_id' = ANY(array_agg(a.attname::text))`,
  );
  let made = 0;
  for (const { name, columns } of rows) {
    const cells = columns.map((one) => escapeIdentifier(one));
    const table = `north_star_module.${escapeIdentifier(name)}`;
    made +=
      (
        await w.admin.query(
          `INSERT INTO ${table} (${cells.join(', ')})
           SELECT ${cells.map((one) => (one === '"record_id"' ? 'gen_random_uuid()' : `t.${one}`)).join(', ')}
             FROM ${table} t, generate_series(1, $2) WHERE t.record_id = $1`,
          [id, n],
        )
      ).rowCount ?? 0;
  }
  assert.equal(made, n, local);
};

test('COLLECT-SAYS-1: an empty day, beside good work and alone', async () => {
  const who = await client('One');
  await work('Good', { who });
  const late = await work('Dayless', { who, on: null });
  await work('Of another', { who: await client('Another'), on: null });
  await work('Not signed', { who, on: null, signed: false });
  await archive(await work('Archived', { who, on: null }));
  const first = await invoice(who);
  assert.deepEqual(await press(first), {
    drafted: 1,
    withdrawn: 0,
    notes: [lacks('Dayless', 'Dived on')],
  });
  // 2 hours x 40.00.
  assert.deepEqual(await lines(first), [['Good', '80.00']]);
  const second = await invoice(who);
  assert.equal(
    await refusal(second),
    `${lacks('Dayless', 'Dived on')} ${held('Good')}`,
  );
  // As it says: the day is filled in, and the next press bills it.
  await redate(late, day(-3));
  assert.deepEqual(await press(second), {
    drafted: 1,
    withdrawn: 0,
    notes: [held('Good')],
  });
  assert.deepEqual(await lines(second), [['Dayless', '80.00']]);
  assert.ok((await refusal(await invoice(who))).startsWith(NOTHING));
});

test('COLLECT-SAYS-1: an empty currency, beside good work and alone', async () => {
  const who = await client('Two');
  await work('Unpriced', { who, money: null });
  const only = await invoice(who);
  assert.equal(await refusal(only), lacks('Unpriced', 'Money'));
  await work('Good', { who });
  await work('Neither', { who, money: null, on: null });
  await work('Dollars', { who, money: 'USD', on: null });
  assert.deepEqual(await press(only), {
    drafted: 1,
    withdrawn: 0,
    notes: [
      lacks('Dollars', 'Dived on', 'collect it on a bill in USD'),
      '“Neither” is “Signed off” and has no “Dived on” and no “Money”, so it is on no bill. Fill in “Dived on” and “Money” and collect again.',
      lacks('Unpriced', 'Money'),
    ],
  });
  assert.deepEqual(await lines(only), [['Good', '80.00']]);
});

test('COLLECT-SAYS-1: a type billed in one currency is told on a bill in another', async () => {
  const who = await client('Fixed');
  await work('Tank', { who, on: null }, REFILL);
  assert.equal(
    await refusal(await invoice(who, 'USD')),
    lacks('Tank', 'Filled on', 'collect it on a bill in CAD'),
  );
});

test('COLLECT-SAYS-1: a day before the period is as it was: nobody is told', async () => {
  const who = await client('Early');
  await work('Before', { who, on: day(-60) });
  assert.equal(await refusal(await invoice(who)), NOTHING);
});

test('COLLECT-SAYS-1: what stands on a bill is not named; taken off its draft, it is', async () => {
  const who = await client('Three');
  const one = await work('Billed', { who });
  const bill = await invoice(who);
  assert.equal((await press(bill)).drafted, 1);
  await redate(one, null);
  const next = await invoice(who);
  assert.equal(await refusal(next), NOTHING);
  // Its own draft lets it go: from then on it is on no bill.
  assert.deepEqual(await press(bill), {
    drafted: 0,
    withdrawn: 1,
    notes: [
      'Removed a line whose record is no longer billable on this invoice.',
      lacks('Billed', 'Dived on'),
    ],
  });
  assert.deepEqual(await lines(bill), []);
  assert.equal(await refusal(next), lacks('Billed', 'Dived on'));
});

test('COLLECT-SAYS-1: five are told in full and the rest by number, to fifty', async () => {
  const who = await client('Many');
  await work('Good', { who });
  const first = await work('Dive', { who, on: null });
  await copies(DIVE, first, 6);
  const { drafted, notes } = await press(await invoice(who));
  assert.equal(drafted, 1);
  assert.deepEqual(notes, [
    '2 more records of this customer have no “Dived on”, so they are on no bill.',
    ...Array.from({ length: 5 }, () => lacks('Dive', 'Dived on')),
  ]);
  await copies(DIVE, first, 44);
  await work('Better', { who });
  assert.equal(
    (await press(await invoice(who))).notes[0],
    '45 more records of this customer, and more beyond them, have no “Dived on”, so they are on no bill.',
  );
});

test('BATCH-296: a press that only refuses still says how many there are', async () => {
  const who = await client('Alone');
  const first = await work('Dive', { who, on: null });
  await copies(DIVE, first, 51);
  const lost = await work('Lost', { on: null });
  const said = await refusal(await invoice(who));
  assert.ok(said.length <= 600, String(said.length));
  // 52 dives of CAD 80.00: three in full, 47 more of the fifty looked up.
  assert.equal(
    said,
    [
      lacks('Dive', 'Dived on'),
      lacks('Dive', 'Dived on'),
      lacks('Dive', 'Dived on'),
      '47 more records of this customer, and more beyond them, have no “Dived on”, so they are on no bill.',
      '1 record that can be billed has no “Diver”, so it is on no bill: “Lost”. Fill in “Diver” and collect again.',
    ].join(' '),
  );
  await archive(lost);
});

test('BATCH-296: nothing of another company is told, with a customer or without', async () => {
  const who = await client('Two companies');
  for (const id of [
    await work('Of the other company', { who, on: null }),
    await work('Also there', { on: null }),
  ])
    await toCompanyB(id);
  assert.equal(await refusal(await invoice(who)), NOTHING);
});

test('COLLECT-SAYS-1: a name and a number are told only to who may read the type', async () => {
  const who = await client('Kept');
  await work('Secret dive', { who, on: null });
  const only = await invoice(who);
  assert.equal(await refusal(only, w.ben), PLAIN);
  await work('Good', { who });
  assert.deepEqual(await press(only, w.ben), {
    drafted: 1,
    withdrawn: 0,
    notes: [PLAIN],
  });
  // What was stored for Ana, as each may read it now.
  await work('Better', { who });
  const byAna = await pressed(await invoice(who));
  const read = async (by: Person) =>
    (
      (await w.run(by.actor, (view) =>
        readablePressNotes(
          view,
          w.world.runtime.queryGateway,
          COMPANY,
          byAna as unknown as ImmutableJsonValue,
        ),
      )) as unknown as Pressed
    ).notes;
  assert.deepEqual(await read(w.ana), [
    held('Good'),
    lacks('Secret dive', 'Dived on'),
  ]);
  assert.deepEqual(await read(w.ben), [
    'A record of this customer is already on another draft; it stays there. Ask someone who may read the records billed here.',
    PLAIN,
  ]);
  // Reading the type is reading each of its records: a role kept to its own
  // is refused beside such a button, whichever of the two came first.
  const jobs = {
    ...source(JOB, 'day', 'client', { code: 'CAD' }),
    states: [`northstar.app:state.${JOB}_done`],
    quantity: { fieldId: field(`${JOB}_estimate`) },
    price: { fieldId: field(`${JOB}_value`) },
  };
  const more = [
    ...TYPES,
    {
      kind: 'addField',
      entity: entity(JOB),
      field: { label: 'Day', type: 'date' },
    },
    {
      kind: 'addLink',
      entity: entity(JOB),
      label: 'Client',
      target: b.client,
      required: false,
    },
  ];
  const kept = /cannot be kept to its own records of Jobs/u;
  assert.equal(shop(...more, collect(jobs)).said, null);
  assert.match(String(shop(...more, collect(jobs), ownJobs).said), kept);
  assert.match(String(shop(...more, ownJobs, collect(jobs)).said), kept);
});

test('COLLECT-SAYS-1: without a customer, one sentence for all of them', async () => {
  const who = await client('Four');
  const bill = await invoice(who);
  const lost = await work('Lost', { on: null });
  assert.equal(
    await refusal(bill),
    '1 record that can be billed has no “Diver”, so it is on no bill: “Lost”. Fill in “Diver” and collect again.',
  );
  assert.equal(await refusal(bill, w.ben), PLAIN);
  await archive(lost);
  const some = await work('Nobody', {});
  await copies(DIVE, some, 3);
  await work('Tank', {}, REFILL);
  await work('Good', { who });
  const said = (count: string, others: string) =>
    `${count} records that can be billed have no “Diver” or “Buyer”, so they are on no bill: “Nobody”, “Nobody”, “Nobody” and ${others}. Fill in “Diver” or “Buyer” and collect again.`;
  assert.deepEqual(await press(bill), {
    drafted: 1,
    withdrawn: 0,
    notes: [said('5', '2 more')],
  });
  assert.deepEqual(await lines(bill), [['Good', '80.00']]);
  // Fifty of a type are looked up: 51 dives, and one refill.
  await copies(DIVE, some, 47);
  assert.equal(await refusal(bill), said('More than 51', 'more'));
  // Who may read refills and not dives is told of the refill, by its number.
  await w.holdsOnly(w.ben, {
    key: 'shop',
    may: (id) => !id.endsWith(`permission.${DIVE}_read`),
  });
  assert.equal(
    await refusal(bill, w.ben),
    `1 record that can be billed has no “Buyer”, so it is on no bill: “Tank”. Fill in “Buyer” and collect again. ${PLAIN}`,
  );
});
