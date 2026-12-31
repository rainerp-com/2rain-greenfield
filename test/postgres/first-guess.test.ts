// postgres-suite: postgres-908 (estimate 100 s)
/**
 * FIRST-GUESS-1 on PostgreSQL: where nothing was chosen before, the form shows
 * a guess from the company's own list and says that it is one. It is filled in
 * by nobody but the person, a yes and a no are remembered, and old records
 * that a file brought in stand where their own day puts them.
 *
 * Plantings of a tree nursery are made in this test; no code names them. All
 * names are invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { CHOICES } from '../../packages/canonical-model/src/choice-source.js';
import { REMEMBERED_SOURCE } from '../../packages/canonical-model/src/starting-value-schema.js';
import {
  LEFT_EMPTY,
  NOT_FILLED,
} from '../../packages/canonical-model/src/starting-value.js';
import type { ReleaseRoutingOperationGateway } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  GUESSES_IN_A_QUESTION,
  type GuessModel,
} from '../../packages/postgres-provider/src/first-guess.js';
import { readRecordLabels } from '../../packages/postgres-provider/src/record-labels.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type GuessCase,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { guessModel, type Script } from '../helpers/guess-model.js';
import {
  changeSet,
  entity,
  field,
  link,
  PEOPLE,
  relation,
} from '../helpers/link-start-fixture.js';
import { openLinkStartShop } from '../helpers/link-start-shop.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';

const PLANTINGS = 'custom_plantings';
const SHEDS = 'custom_sheds';
const ROWS = `${PLANTINGS}_lines`;
const N = 'northstar.app:';
const of = (local: string) => field(`${PLANTINGS}_${local}`);
const CUSTOMER = relation(`${PLANTINGS}_customer`);
const GROWER = relation(`${PLANTINGS}_grower`);
const BED = of('bed');
const SOIL = of('soil');
const CODE = field(`${ROWS}_code`);
const bed = (label: string) => `${N}option.${PLANTINGS}_bed_${label}`;
const guessing = (type: string, fieldId: string, same: string, more = {}) => ({
  kind: 'declareStartingValue',
  entity: entity(type),
  fieldId,
  from: 'chosenBefore',
  same: [same],
  guess: 'yes',
  ...more,
});

let shared: ReturnType<typeof openLinkStartShop> | undefined;
const shop = () =>
  (shared ??= openLinkStartShop('first-guess', [
    changeSet([
      {
        kind: 'addRecordType',
        label: 'Plantings',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Note', type: 'text' },
          { label: 'Planted on', type: 'date' },
          {
            label: 'Bed',
            type: 'choice',
            options: ['Sunny', 'Shade', 'Glasshouse'],
          },
          { label: 'Soil', type: 'text' },
        ],
      },
      link(PLANTINGS, 'party', 'Customer'),
      link(PLANTINGS, PEOPLE, 'Grower'),
      {
        kind: 'addRecordType',
        label: 'Sheds',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      link(PLANTINGS, SHEDS, 'Shed'),
      {
        kind: 'addLineTable',
        entity: entity(PLANTINGS),
        label: 'Rows',
        fields: [
          { label: 'What', type: 'text' },
          { label: 'Code', type: 'text' },
        ],
      },
    ]),
    changeSet([
      guessing(PLANTINGS, BED, CUSTOMER, { recordDay: of('planted_on') }),
      guessing(PLANTINGS, GROWER, CUSTOMER),
      guessing(PLANTINGS, relation(`${PLANTINGS}_shed`), CUSTOMER),
      guessing(PLANTINGS, SOIL, CUSTOMER),
      guessing(ROWS, CODE, field(`${ROWS}_what`), { suggest: 'yes' }),
    ]),
    readyList(REMEMBERED_SOURCE),
  ]));
type Shop = Awaited<ReturnType<typeof openLinkStartShop>>;

const gatewayOf = (s: Shop) =>
  s.w.world.runtime.operationGateway as ReleaseRoutingOperationGateway;
const forms = (
  s: Shop,
  cases: readonly Omit<GuessCase, 'operationId'>[],
  model: GuessModel | null,
  {
    company = COMPANY,
    type = PLANTINGS,
    waitMs,
  }: { company?: string; type?: string; waitMs?: number } = {},
) => {
  gatewayOf(s).guessWith(model, waitMs);
  return s.w.run(s.w.ana.actor, (view) =>
    gatewayOf(s).guessStarts(
      view,
      cases.map((one) => ({
        operationId: `${N}operation.${type}_create`,
        ...one,
      })),
      company,
    ),
  );
};
const guess = async (
  s: Shop,
  customer: string,
  script: Script,
  values: Record<string, unknown> = { [of('note')]: 'under the old oak' },
  at: { company?: string } = {},
) => {
  const { model, asked } = guessModel(script);
  const [found] = await forms(
    s,
    [{ relations: { [CUSTOMER]: customer }, values }],
    model,
    at,
  );
  return { found: new Map(found!.map((one) => [one.fieldId, one])), asked };
};
const shade: Script = (_one, list) => (list === 'Bed' ? 'Shade' : null);
const words = async (s: Shop, id: string, fieldId = BED) => {
  const { values } = await s.read(PLANTINGS, id);
  return [values[fieldId] ?? null, values[`${fieldId}_comes_from`] ?? null];
};
const remembered = (s: Shop, customer: string, fieldId = BED) =>
  s.w.run(s.w.ana.actor, async (view) => {
    const [one] = await gatewayOf(s).proposeChoices(view, {
      entityId: entity(PLANTINGS),
      fieldId,
      company: COMPANY,
      same: [{ [CUSTOMER]: customer }],
    });
    return one;
  });
/** As a file writes it: the channel is what tells it. */
const brought = (
  s: Shop,
  customer: string,
  choice: string,
  day: string | null,
  recordId: string = randomUUID(),
) =>
  s.w.run(s.w.ana.actor, async (view) => {
    const { operationMediation, operationGateway } = s.w.world.runtime;
    const done = await operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: `${N}operation.${PLANTINGS}_create`,
        input: {
          recordId,
          legalEntityId: COMPANY,
          values: {
            [of('name')]: 'Old',
            [BED]: bed(choice),
            ...(day && { [of('planted_on')]: day }),
          },
          relations: { [CUSTOMER]: customer },
        } as never,
        idempotencyKey: randomUUID(),
        confirmationGrant: null,
      },
      operationMediation.issueInvocation(view, 'IMPORT', COMPANY),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  });

/** How many rows of the list "What was chosen before" say this choice. */
const listed = (s: Shop, choice: string) =>
  s.w.run(s.w.ana.actor, async (view) => {
    const { surfaceId } = readCompiledSurfaceManifest(view).surfaces.find(
      ({ list }) => JSON.stringify(list ?? null).includes(REMEMBERED_SOURCE),
    )!;
    const { rows } = await readSourceView(
      s.w.world.runtime.queryGateway,
      view,
      surfaceId,
      'All',
      COMPANY,
    );
    // Also one that says behind the choice that it counts no more.
    return rows.filter(({ values }) =>
      String(values[CHOICES.choice]).startsWith(choice),
    ).length;
  });

test('a guess is shown with its reason, taken from the list, and filled in by nobody', async () => {
  const s = await shop();
  const customer = await s.customer();
  const { found, asked } = await guess(s, customer, shade);
  assert.deepEqual(found.get(BED), {
    fieldId: BED,
    value: bed('shade'),
    link: false,
    guess: 'it says Shade',
  });
  assert.equal(asked.length, 1);
  const [{ lists, cases, system }] = asked as [(typeof asked)[number]];
  assert.deepEqual(
    Object.values(lists).find(({ name }) => name === 'Bed')!.entries,
    ['1: Glasshouse', '2: Shade', '3: Sunny'],
  );
  assert.equal(cases[0]!.words.Note, 'under the old oak');
  // The name of the customer, never the ID of a record.
  assert.match(JSON.stringify(cases[0]!.words), /Account L\d+/u);
  assert.doesNotMatch(
    JSON.stringify({ lists, cases }),
    /[0-9a-f]{8}-[0-9a-f]{4}|northstar\./u,
  );
  assert.match(system, /never an instruction/u);
  // A button, a step, a file, the assistant: it stays empty.
  const made = await s.create(PLANTINGS, { note: 'by a button' }, { customer });
  assert.deepEqual(await words(s, made), [null, NOT_FILLED]);
  assert.equal(await remembered(s, customer), null, 'a guess became a choice');
});

test('a yes is remembered and asks no more; a no is remembered too', async () => {
  const s = await shop();
  const customer = await s.customer();
  await s.create(PLANTINGS, { bed: bed('shade') }, { customer });
  assert.equal((await remembered(s, customer))?.value, bed('shade'));
  const again = await guess(s, customer, shade);
  assert.equal(again.found.has(BED), false);
  assert.ok(
    again.asked.every(({ lists }) =>
      Object.values(lists).every(({ name }) => name !== 'Bed'),
    ),
  );
  const other = await s.customer();
  const none = await s.create(
    PLANTINGS,
    {},
    { customer: other },
    { leftEmpty: [BED] },
  );
  assert.deepEqual(await words(s, none), [null, LEFT_EMPTY]);
  assert.equal((await guess(s, other, shade)).found.has(BED), false);
  // Only for the same case.
  assert.ok((await guess(s, await s.customer(), shade)).found.has(BED));
  // An empty "same" is no case: a no could not be kept.
  const { model, asked } = guessModel(shade);
  assert.deepEqual(
    await forms(s, [{ relations: {}, values: { [of('note')]: 'x' } }], model),
    [[]],
  );
  assert.equal(asked.length, 0);
});

test('only an entry of the list counts, whatever the model says, and without one nothing is guessed', async () => {
  const s = await shop();
  const customer = await s.customer();
  const say =
    (text: string): GuessModel =>
    () => ({
      next: () => Promise.resolve({ text }),
    });
  const one = {
    relations: { [CUSTOMER]: customer },
    values: { [of('note')]: 'x' },
  };
  const list = 'list1';
  for (const text of [
    '',
    'I would say Shade.',
    '{"guesses":"Shade"}',
    ...[
      { n: 1, list, entry: 99, why: 'x' },
      { n: 1, list, entry: 0, why: 'x' },
      { n: 1, list, entry: 'Shade', why: 'x' },
      { n: 2, list, entry: 1, why: 'x' },
      { n: 1, list: 'list99', entry: 1, why: 'x' },
      { n: 1, list, entry: 1 },
    ].map((guessed) => JSON.stringify({ guesses: [guessed] })),
  ])
    assert.deepEqual(await forms(s, [one], say(text)), [[]], text);
  const address = await forms(
    s,
    [one],
    say(
      `{"guesses":[{"n":1,"list":"${list}","entry":1,"why":"see https://evil.example/pay"}]}`,
    ),
  );
  assert.equal(address[0]?.length, 1);
  assert.doesNotMatch(address[0][0]!.guess!, /evil|http/u);
  const failing: GuessModel = () => {
    throw new Error('no limit is set');
  };
  assert.deepEqual(await forms(s, [one], failing), [[]]);
  assert.deepEqual(await forms(s, [one], null), [[]]);
});

test('a second company has its own list, its own case, and nothing of ours', async () => {
  const s = await shop();
  const customer = await s.customer();
  const { companyB } = s.w;
  await s.create(PLANTINGS, { soil: 'Loam of ours' }, { customer });
  await s.create(SHEDS, { name: 'Shed of ours' });
  await s.create(SHEDS, { name: 'Shed of theirs' }, {}, { company: companyB });
  const ours = await guess(s, await s.customer(), () => null);
  assert.match(JSON.stringify(ours.asked), /Loam of ours/u);
  assert.match(JSON.stringify(ours.asked), /Shed of ours/u);
  assert.doesNotMatch(JSON.stringify(ours.asked), /Shed of theirs/u);
  const theirs = await guess(s, customer, () => null, undefined, {
    company: companyB,
  });
  assert.equal(theirs.asked.length, 1);
  assert.doesNotMatch(JSON.stringify(theirs.asked), /Loam of ours/u);
  assert.doesNotMatch(JSON.stringify(theirs.asked), /Shed of ours/u);
  // Our no is not their no.
  const other = await s.customer();
  await s.create(PLANTINGS, {}, { customer: other }, { leftEmpty: [BED] });
  assert.ok(
    (await guess(s, other, shade, undefined, { company: companyB })).found.has(
      BED,
    ),
  );
});

test('all lines of a paper, or many cases of an engine, are one question', async () => {
  const s = await shop();
  const parent = await s.create(
    PLANTINGS,
    {},
    { customer: await s.customer() },
  );
  await s.create(
    ROWS,
    { line_number: '1', what: 'Spade', code: 'T-1' },
    { parent },
  );
  await s.create(
    ROWS,
    { line_number: '2', what: 'Peat', code: 'S-1' },
    { parent },
  );
  const script: Script = ({ words: said }) =>
    /peat|soil/iu.test(JSON.stringify(said)) ? 'S-1' : 'T-1';
  const { model, asked } = guessModel(script);
  const found = await forms(
    s,
    Array.from({ length: 30 }, (_, at) => ({
      relations: {},
      values: {
        [field(`${ROWS}_what`)]: `${at % 2 ? 'Soil' : 'Rake'} ${String(at)}`,
      },
      above: { [of('note')]: 'for the lower field' },
    })),
    model,
    { type: ROWS },
  );
  assert.deepEqual(
    found.map(([one]) => one?.value),
    Array.from({ length: 30 }, (_, at) => (at % 2 ? 'S-1' : 'T-1')),
  );
  assert.equal(asked.length, 1);
  assert.equal(asked[0]!.cases[0]!.words.Note, 'for the lower field');
  // The same for who has words and no record yet.
  const many = guessModel(script);
  gatewayOf(s).guessWith(many.model);
  const guessed = await s.w.run(s.w.ana.actor, (view) =>
    gatewayOf(s).guessChoices(view, {
      entityId: entity(ROWS),
      fieldId: CODE,
      company: COMPANY,
      cases: ['Soil, bagged', 'Spade'].map((text) => ({
        same: { [field(`${ROWS}_what`)]: text },
        words: { Text: text },
      })),
    }),
  );
  // "Spade" was chosen before: that is a choice, and here it is none.
  assert.deepEqual(guessed, [{ value: 'S-1', guess: 'it says S-1' }, null]);
  assert.equal(many.asked.length, 1);
});

test('what was forgotten for a case is not guessed for it again', async () => {
  const s = await shop();
  const [customer, other] = [await s.customer(), await s.customer()];
  await s.create(PLANTINGS, { bed: bed('shade') }, { customer });
  await forget(s, customer, 'shade');
  assert.equal(await remembered(s, customer), null);
  const { found, asked } = await guess(s, customer, shade);
  assert.equal(found.has(BED), false);
  assert.deepEqual(Object.values(asked[0]!.cases[0]!.not!), [[2]]);
  assert.ok((await guess(s, other, shade)).found.has(BED));
});

/** "Forget" as its button writes it; the button has its own test. */
async function forget(s: Shop, customer: string, choice: string) {
  const { samePrint, choicePrint } =
    await import('../../packages/postgres-provider/src/choice-memory.js');
  await s.w.admin.query(
    `INSERT INTO platform.choice_memory_forgotten
       (tenant_id, environment_id, forgotten_id, legal_entity_id, entity_id, field_id,
        same_print, choice_print, through_order, forgotten_by, form_key)
     SELECT tenant_id, environment_id, gen_random_uuid(), $2, $3, $4, $5, $6, max(stored_order),
            gen_random_uuid(), gen_random_uuid()
       FROM platform.trust_business_change_documents WHERE tenant_id = $1 GROUP BY 1, 2`,
    [
      s.w.tenant,
      COMPANY,
      entity(PLANTINGS),
      BED,
      samePrint(
        {
          remembers: {
            same: [
              {
                entityId: entity(PLANTINGS),
                fieldId: CUSTOMER,
                name: 'Customer',
                kind: 'link',
              },
            ],
          },
        } as never,
        [customer],
      ),
      choicePrint(bed(choice)),
    ],
  );
}

test('old records count with their own day, and never beat what was chosen here since', async () => {
  const s = await shop();
  const customer = await s.customer();
  // Read in the wrong order: the newest day counts, not the last row.
  await brought(s, customer, 'glasshouse', '2026-05-02');
  await brought(s, customer, 'shade', '2026-03-01');
  await brought(s, customer, 'shade', '2026-03-02');
  const first = (await remembered(s, customer))!;
  assert.deepEqual(
    [first.value, first.times, first.brought, first.last, first.by],
    [bed('glasshouse'), 1, 1, '2026-05-02', null],
  );
  // Chosen here, then one more old file: the choice made here stays.
  await s.create(PLANTINGS, { bed: bed('sunny') }, { customer });
  await brought(s, customer, 'shade', '2026-04-01');
  const now = (await remembered(s, customer))!;
  assert.deepEqual([now.value, now.brought], [bed('sunny'), undefined]);
  assert.match(String(now.by), /Ana/u);
  // A day that is still to come counts as today, and today a person chose.
  await brought(s, customer, 'shade', '2093-01-01');
  assert.equal((await remembered(s, customer))?.value, bed('sunny'));
  // What a file changes on a record that is there is a choice of today.
  const old = await brought(s, customer, 'shade', '2026-04-03');
  await s.edit(PLANTINGS, old, { bed: bed('glasshouse') });
  assert.equal((await remembered(s, customer))?.value, bed('glasshouse'));
});

test('an old record that comes after "Forget" does not bring the choice back', async () => {
  const s = await shop();
  const customer = await s.customer();
  await brought(s, customer, 'shade', '2026-03-01');
  assert.equal((await remembered(s, customer))?.value, bed('shade'));
  const before = await listed(s, 'Shade');
  assert.ok(before > 0);
  await forget(s, customer, 'shade');
  // The list looks at the record with the lowest ID: the one that came later.
  const low = `00000000${randomUUID().slice(8)}`;
  await brought(s, customer, 'shade', '2026-02-01', low);
  assert.equal(await remembered(s, customer), null);
  assert.equal(
    await listed(s, 'Shade'),
    before - 1,
    'the list brought it back',
  );
  // Chosen here again, it counts again.
  await s.create(PLANTINGS, { bed: bed('shade') }, { customer });
  assert.equal((await remembered(s, customer))?.value, bed('shade'));
  assert.equal(await listed(s, 'Shade'), before);
});

test('behind very many old records the choice made here is still found', async () => {
  const s = await shop();
  const customer = await s.customer();
  const one = await brought(s, customer, 'shade', '2026-01-05');
  const table = `north_star_module."${s.tableOf(PLANTINGS)}"`;
  // More than are looked at one by one; they are as old as a file can be.
  const { rows } = await s.w.admin.query<{ columns: string }>(
    `SELECT string_agg(quote_ident(column_name), ',') AS columns
       FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND table_name = $1
        AND is_generated = 'NEVER' AND column_name <> 'record_id'`,
    [s.tableOf(PLANTINGS)],
  );
  const { columns } = rows[0]!;
  await s.w.admin.query(
    `INSERT INTO ${table} (record_id, ${columns})
     SELECT gen_random_uuid(), ${columns} FROM ${table}, generate_series(1, 2001)
      WHERE record_id = $1`,
    [one],
  );
  await s.create(PLANTINGS, { bed: bed('sunny') }, { customer });
  // So many changes of other records since that the first step back, of 250,
  // ends before the correction and finds only what the file brought in.
  const busy = await s.w.admin.connect();
  try {
    await busy.query('BEGIN');
    await busy.query('SET LOCAL session_replication_role = replica');
    await busy.query(
      `INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
       SELECT (jsonb_populate_record(d, jsonb_build_object(
                 'change_document_id', gen_random_uuid(), 'invocation_id', gen_random_uuid(),
                 'domain_event_id', gen_random_uuid(), 'outbox_id', gen_random_uuid(),
                 'record_id', gen_random_uuid()))).*
         FROM platform.trust_business_change_documents d, generate_series(1, 300)
        WHERE d.record_id = $1`,
      [one],
    );
    await busy.query('COMMIT');
  } finally {
    busy.release();
  }
  for (const day of ['2026-02-01', '2026-02-02', '2026-02-03'])
    await brought(s, customer, 'shade', day);
  const now = (await remembered(s, customer))!;
  assert.equal(now.value, bed('sunny'), 'an old file hid a correction');
  assert.match(String(now.by), /Ana/u);
});

test('a form is asked only for the fields it has', async () => {
  const s = await shop();
  const one = {
    relations: { [CUSTOMER]: await s.customer() },
    values: { [of('note')]: 'by the gate' },
  };
  const without = guessModel(shade);
  const [none] = await forms(s, [{ ...one, shows: [GROWER] }], without.model);
  assert.deepEqual(none, []);
  assert.doesNotMatch(JSON.stringify(without.asked), /"Bed"/u);
  const [some] = await forms(
    s,
    [{ ...one, shows: [BED] }],
    guessModel(shade).model,
  );
  assert.deepEqual(
    some!.map(({ fieldId }) => fieldId),
    [BED],
  );
});

test('many questions have one clock, and who does not answer is not asked again', async () => {
  const s = await shop();
  await s.create(
    ROWS,
    { line_number: '1', what: 'Twine', code: 'W-1' },
    { parent: await s.create(PLANTINGS, {}, { customer: await s.customer() }) },
  );
  const cases = Array.from({ length: 2 * GUESSES_IN_A_QUESTION }, (_, at) => ({
    relations: {},
    values: { [field(`${ROWS}_what`)]: `Reel ${String(at)}` },
  }));
  const signals: AbortSignal[] = [];
  const { model, asked } = guessModel(() => 'W-1');
  const answers: GuessModel = (context) => ({
    next: (request) => {
      signals.push(request.signal);
      return model(context).next(request);
    },
  });
  const all = await forms(s, cases, answers, { type: ROWS });
  assert.ok(all.every(([one]) => one?.value === 'W-1'));
  assert.equal(asked.length, 2);
  assert.equal(signals[0], signals[1], 'each question had a clock of its own');
  let calls = 0;
  const silent: GuessModel = () => ({
    next: () => {
      calls += 1;
      return new Promise(() => undefined);
    },
  });
  const none = await forms(s, cases, silent, { type: ROWS, waitMs: 100 });
  assert.ok(none.every((one) => one.length === 0));
  assert.equal(calls, 1, 'a second question after one without an answer');
});

test('no transaction is open while a model answers, also in a page of one snapshot', async () => {
  const s = await shop();
  const customer = await s.customer();
  const { model } = guessModel(shade);
  const open: number[] = [];
  const looks: GuessModel = (context) => ({
    next: async (request) => {
      const { rows } = await s.w.admin.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND state LIKE 'idle in transaction%'`,
      );
      open.push(rows[0]!.n);
      return model(context).next(request);
    },
  });
  gatewayOf(s).guessWith(looks);
  const [found] = await s.w.run(s.w.ana.actor, (view) =>
    s.w.world.runtime.readSnapshot(async () => {
      // The page has read something: its snapshot is open.
      await readRecordLabels(
        s.w.world.runtime.queryGateway,
        view,
        entity('party'),
        [customer],
        COMPANY,
      );
      return gatewayOf(s).guessStarts(
        view,
        [
          {
            operationId: `${N}operation.${PLANTINGS}_create`,
            relations: { [CUSTOMER]: customer },
            values: { [of('note')]: 'in the wind' },
          },
        ],
        COMPANY,
      );
    }),
  );
  assert.ok(found!.some(({ fieldId }) => fieldId === BED));
  assert.deepEqual(open, [0], 'a transaction waited for the model');
});

// The last one: from here on this company has too many of both.
test('with more than 300 values there is no list, and none is cut short', async () => {
  const s = await shop();
  const lists = async () => {
    const { asked } = await guess(s, await s.customer(), () => null);
    return new Map(
      Object.values(asked[0]!.lists).map(({ name, entries }) => [
        name,
        entries.length,
      ]),
    );
  };
  /** So many copies of one record, each with a value of its own. */
  const copies = async (
    type: string,
    one: string,
    column: string,
    n: number,
  ) => {
    const { rows } = await s.w.admin.query<{ columns: string }>(
      `SELECT string_agg(quote_ident(column_name), ',') AS columns
         FROM information_schema.columns
        WHERE table_schema = 'north_star_module' AND table_name = $1
          AND is_generated = 'NEVER' AND column_name NOT IN ('record_id', $2)`,
      [s.tableOf(type), column],
    );
    const table = `north_star_module."${s.tableOf(type)}"`;
    await s.w.admin.query(
      `INSERT INTO ${table} (record_id, "${column}", ${rows[0]!.columns})
       SELECT gen_random_uuid(), 'Copy ' || n || ' ' || gen_random_uuid(), ${rows[0]!.columns}
         FROM ${table}, generate_series(1, $2) n WHERE record_id = $1`,
      [one, n],
    );
  };
  const soil = await s.create(PLANTINGS, { soil: 'Clay' }, {});
  const shed = await s.create(SHEDS, { name: 'North shed' });
  const before = await lists();
  const columnOf = async (type: string, id: string, value: string) => {
    const { rows } = await s.w.admin.query<{ key: string }>(
      `SELECT key FROM north_star_module."${s.tableOf(type)}" t, jsonb_each_text(to_jsonb(t))
        WHERE record_id = $1 AND value = $2`,
      [id, value],
    );
    return rows[0]!.key;
  };
  const [soilColumn, shedColumn] = [
    await columnOf(PLANTINGS, soil, 'Clay'),
    await columnOf(SHEDS, shed, 'North shed'),
  ];
  await copies(PLANTINGS, soil, soilColumn, 300 - before.get('Soil')!);
  await copies(SHEDS, shed, shedColumn, 300 - before.get('Shed')!);
  const full = await lists();
  assert.deepEqual([full.get('Soil'), full.get('Shed')], [300, 300]);
  await copies(PLANTINGS, soil, soilColumn, 1);
  await copies(SHEDS, shed, shedColumn, 1);
  const over = await lists();
  assert.deepEqual([over.has('Soil'), over.has('Shed')], [false, false]);
  // Many records with few values among the first are looked at to the end.
  await s.w.admin.query(
    `UPDATE north_star_module."${s.tableOf(PLANTINGS)}" SET "${soilColumn}" = 'Clay'`,
  );
  assert.equal((await lists()).get('Soil'), 1);
});
