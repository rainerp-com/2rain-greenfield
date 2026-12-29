import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  BulkDescriptionSchema,
  bulkReads,
  bulkValueOf,
  bulkValueRefusal,
  type BulkField,
  type BulkValue,
} from '../../packages/canonical-model/src/bulk-change.js';
import {
  bulkConditions,
  bulkSentence,
  bulkStanding,
  bulkTerm,
  BulkWordsError,
} from '../../packages/operations-agent/src/bulk-plan.js';
import { systemPrompt } from '../../packages/operations-agent/src/loop.js';
import { operationsAgentTools } from '../../packages/operations-agent/src/tools.js';
import {
  postsBy,
  type BulkJob,
} from '../../packages/postgres-provider/src/bulk-jobs.js';
import { parseBoundCondition } from '../../packages/canonical-model/src/index.js';

// BULK-1: what each record of a job gets, worked out by the one expression
// language, and the AI's short words turned into the languages of a list.

const PRICE = 'some.app:field.part_price';
const COST = 'some.app:field.part_cost';
const DUE = 'some.app:field.part_due';
const NAME = 'some.app:field.part_name';
const field = (
  fieldKind: string,
  more: Partial<BulkField> = {},
): BulkField => ({
  fieldId: PRICE,
  fieldKind,
  required: false,
  bounds: { precision: 12, scale: 2 },
  ...more,
});
const work = (term: unknown): BulkValue =>
  BulkDescriptionSchema.parse({
    operationId: 'some.app:operation.part_update',
    queryId: 'some.app:query.part_list',
    list: {},
    change: { [PRICE]: { work: term } },
  }).change[PRICE]!;
const own = (fieldId: string) => ({ kind: 'field', fieldId });
const number = (value: string) => ({ kind: 'decimalLiteral', value });
const times = (fieldId: string, factor: string) =>
  work({
    kind: 'arithmetic',
    operator: 'multiply',
    left: own(fieldId),
    right: number(factor),
  });

test('a percent, an amount and another field, rounded once to the places of the field', () => {
  const money = field('moneyFieldType');
  const of = (value: BulkValue, record: Record<string, unknown>) =>
    bulkValueOf(money, value, record);
  assert.deepEqual(of(times(PRICE, '1.05'), { [PRICE]: '10' }), {
    value: '10.5',
  });
  // 0.1 x 1.05 is 0.105: a half goes up, and down below nothing.
  assert.deepEqual(of(times(PRICE, '1.05'), { [PRICE]: '0.1' }), {
    value: '0.11',
  });
  assert.deepEqual(of(times(PRICE, '1.05'), { [PRICE]: '-0.1' }), {
    value: '-0.11',
  });
  assert.deepEqual(
    of(
      work({
        kind: 'arithmetic',
        operator: 'subtract',
        left: own(PRICE),
        right: number('2.5'),
      }),
      { [PRICE]: '10' },
    ),
    { value: '7.5' },
  );
  // Another field has more places than this one.
  assert.deepEqual(of(work(own(COST)), { [COST]: '3.14159' }), {
    value: '3.14',
  });
  assert.deepEqual(
    bulkValueOf(field('integerFieldType'), times(PRICE, '1.5'), {
      [PRICE]: '3',
    }),
    { value: '5' },
  );
});

test('a record that cannot get a value says why, and gets none', () => {
  const money = field('moneyFieldType', { bounds: { precision: 4, scale: 2 } });
  assert.deepEqual(bulkValueOf(money, times(PRICE, '2'), { [PRICE]: null }), {
    cannot: 'empty',
  });
  assert.deepEqual(bulkValueOf(money, times(PRICE, '2'), { [PRICE]: '50' }), {
    cannot: 'tooLarge',
  });
  // Not shown to this person: never taken for empty.
  assert.deepEqual(bulkValueOf(money, times(PRICE, '2'), {}), {
    cannot: 'notReadable',
  });
  assert.deepEqual(bulkValueOf(money, times(NAME, '2'), { [NAME]: 'bolt' }), {
    cannot: 'notReadable',
  });
  const must = field('textFieldType', { required: true });
  assert.deepEqual(bulkValueOf(must, work(own(NAME)), { [NAME]: null }), {
    cannot: 'empty',
  });
  assert.deepEqual(
    bulkValueOf(field('textFieldType'), work(own(NAME)), { [NAME]: null }),
    { value: null },
  );
});

test('a date moves on the calendar, also one that is kept as an instant', () => {
  const later = work({
    kind: 'shift',
    unit: 'days',
    from: own(DUE),
    amount: number('7'),
  });
  assert.deepEqual(
    bulkValueOf(field('dateFieldType'), later, { [DUE]: '2028-02-25' }),
    { value: '2028-03-03' },
  );
  assert.deepEqual(
    bulkValueOf(field('dateTimeFieldType'), later, {
      [DUE]: '2028-02-25T00:00:00.000Z',
    }),
    { value: '2028-03-03T00:00:00.000Z' },
  );
  assert.deepEqual(
    bulkValueOf(field('dateFieldType'), later, { [DUE]: null }),
    { cannot: 'empty' },
  );
});

test('what is no number and no date is only set or copied', () => {
  assert.equal(
    bulkValueRefusal(field('textFieldType'), times(PRICE, '2')),
    'notWorkedOut',
  );
  assert.equal(bulkValueRefusal(field('textFieldType'), work(own(NAME))), null);
  assert.equal(bulkValueRefusal(field('textFieldType'), { set: 'x' }), null);
  assert.equal(
    bulkValueRefusal(
      field('moneyFieldType'),
      work({
        kind: 'path',
        relationIds: ['some.app:relation.part_group'],
        fieldId: PRICE,
      }),
    ),
    'readsALink',
  );
  assert.deepEqual(bulkReads(times(PRICE, '2')), [PRICE]);
});

test('no second language: what is no expression is refused', () => {
  for (const term of [
    { kind: 'script', code: 'price * 2' },
    'price * 2',
    { kind: 'field', fieldId: 'price' },
  ])
    assert.throws(() => work(term), /no expression/u);
});

test('the short words of the AI become the conditions and terms that a list has', () => {
  const kinds: Record<string, string> = {
    price: 'moneyFieldType',
    due: 'dateFieldType',
    name: 'textFieldType',
  };
  const find = (name: string) =>
    kinds[name] === undefined
      ? undefined
      : {
          fieldId: `some.app:field.part_${name}`,
          fieldKind: kinds[name],
        };
  const bound = bulkConditions(
    [
      { fieldId: 'price', is: 'lessThan', value: 10 },
      { fieldId: 'due', is: 'atMost', value: { today: -30 } },
      { fieldId: 'name', is: 'empty' },
    ],
    find,
  );
  assert.ok(parseBoundCondition(bound as never), 'the list takes it');
  assert.throws(
    () => bulkConditions([{ fieldId: 'colour', is: 'filled' }], find),
    BulkWordsError,
  );
  assert.throws(
    () => bulkConditions([{ fieldId: 'price', is: 'like', value: 1 }], find),
    /one of equal/u,
  );
  assert.deepEqual(
    bulkTerm(
      {
        kind: 'arithmetic',
        operator: 'multiply',
        left: 'price',
        right: 1.05,
      },
      (name) => find(name)?.fieldId,
    ),
    {
      kind: 'arithmetic',
      operator: 'multiply',
      left: own(PRICE),
      right: number('1.05'),
    },
  );
});

test('the AI is told of many records only where jobs over them are open', () => {
  const words = (manyAtOnce: boolean) =>
    JSON.stringify([
      systemPrompt({ businessMap: 'a map', turnContext: '', manyAtOnce }),
      operationsAgentTools(manyAtOnce),
    ]);
  assert.doesNotMatch(words(false), /many records|"job"|"turn"|"change"/iu);
  assert.equal(
    systemPrompt(),
    systemPrompt({ businessMap: '', turnContext: '' }),
  );
  const open = words(true);
  assert.match(open, /plan it once with a selection/u);
  assert.match(open, /"turn":\{"type":"string","enum":\[[^\]]*"rest"/u);
  assert.match(open, /never select its records again/u);
  assert.deepEqual(
    operationsAgentTools(true).map(({ name }) => name),
    operationsAgentTools(false).map(({ name }) => name),
  );
});

test('of a job that ended early the AI hears two ways on, and that choosing again does it twice', () => {
  const job = {
    jobId: 'a-job',
    state: 'paused',
    why: 'changed',
    total: 100,
    done: 40,
    skipped: 1,
    failed: 2,
    rest: 0,
  } as unknown as BulkJob;
  const said = (more: Partial<BulkJob>) =>
    bulkStanding({ ...job, ...more }, [], []) as Record<string, unknown>;
  for (const one of [
    said({}),
    said({ state: 'stopped', why: 'owner', rest: 59 }),
  ]) {
    assert.equal(one.notDoneYet, 59);
    assert.match(String(one.ways), /"turn": "rest".*"turn": "undo"/u);
    assert.match(String(one.ways), /changed a second time/u);
    assert.match(
      String(one.ways),
      /1 that was left as it is stays so and is not in it/u,
    );
    assert.doesNotMatch(String(one.ways), /exactly the records/u);
    assert.doesNotMatch(JSON.stringify(one), /plan (?:it|the rest) again/u);
  }
  assert.match(
    bulkSentence(
      {
        job: { ...job, restOf: 'before' },
        left: [],
        amounts: {},
        stays: 3,
      } as never,
      'price',
    ),
    /3 that were left as they are stay so and are not in it\.$/u,
  );
  // A person paused it, or its rest was taken up: there is nothing to choose.
  assert.equal(said({ why: null }).ways, undefined);
  assert.equal(said({ state: 'stopped', why: null }).ways, undefined);
});

test('the moment that an operation posts by is read from its own declaration', () => {
  const item = { posting: { documentDateFieldId: DUE } };
  const by = (declared: object, entity = 'some.app:entity.part') =>
    postsBy(
      { effect: { kind: 'updateRecordEffect' }, ...declared } as never,
      entity,
    );
  assert.equal(by({ documentPosting: { roles: { effectiveAt: DUE } } }), DUE);
  assert.equal(by({ documentPosting: { roles: { date: DUE } } }), DUE);
  for (const issue of ['openItem.issue/v1', 'openItem.issue/v2']) {
    const leg = { bindingVersion: issue, item };
    assert.equal(by({ openItem: leg }), DUE);
    // Issued and applied in one: it is dated as its issue is.
    assert.equal(
      by({
        openItem: { bindingVersion: 'openItem.issueApply/v1', issue: leg },
      }),
      DUE,
    );
  }
  // These have no day of their own, and most operations post nothing.
  assert.equal(
    by({ openItem: { bindingVersion: 'openItem.void/v1', item } }),
    null,
  );
  assert.equal(
    by({ openItem: { bindingVersion: 'openItem.issue/v1', item: {} } }),
    null,
  );
  assert.equal(by({ documentPosting: { roles: { item: DUE } } }), null);
  assert.equal(by({}), null);
});

test('the shipped stock operations say by which moment they post', () => {
  const release = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as { operations: Record<string, never>[] };
  const target = (of: unknown) => (of as { targetId: string }).targetId;
  const said = release.operations.flatMap((one) => {
    const readBackQueryId = target(one.readBack);
    const moment = postsBy(
      {
        ...one,
        readBackQueryId,
        permissionId: target(one.permission),
      } as never,
      readBackQueryId.replace(':query.', ':entity.').replace(/_get$/u, ''),
    );
    return moment === null ? [] : [[String(one.operationId), moment]];
  });
  const at = (kind: string, name: string) => `northstar.app:${kind}.${name}`;
  assert.deepEqual(Object.fromEntries(said), {
    [at('operation', 'inventory_transaction_post')]: at(
      'field',
      'inventory_transaction_effective_at',
    ),
    // Its review and its cancelling book nothing, so they have no moment.
    [at('operation', 'stock_count_post')]: at(
      'field',
      'stock_count_counted_at',
    ),
    [at('operation', 'bookkeeping_draft_post')]: at(
      'field',
      'bookkeeping_draft_date',
    ),
  });
});
