/** HISTORY-1: the list itself, from stored documents, without a database. */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { HistoryType } from '../../packages/canonical-model/src/change-history.js';
import {
  changesFrom,
  type ChangeDocument,
  type HistorySubject,
} from '../../packages/postgres-provider/src/record-changes-read.js';

const NS = 'northstar.app';
const at = (local: string) => `${NS}:field.custom_order_${local}`;
const type = (over: Partial<HistoryType> = {}): HistoryType => ({
  entityId: `${NS}:entity.custom_order`,
  label: 'Order',
  readQueryId: 'q',
  permissionId: 'p',
  stateFieldId: `${NS}:derived_state_field.machine.custom_order`,
  fields: [
    { id: at('price'), label: 'Price' },
    { id: at('cost'), label: 'Cost' },
    { id: at('total'), label: 'Total' },
    { id: at('currency'), label: 'Currency' },
    {
      id: `${NS}:relation.custom_order_customer`,
      label: 'Customer',
      target: `${NS}:entity.party`,
    },
    {
      id: `${NS}:derived_state_field.machine.custom_order`,
      label: 'State',
      options: [
        { id: 's.open', label: 'Open' },
        { id: 's.done', label: 'Done' },
      ],
    },
  ],
  ...over,
});
const RECORD = '10000000-0000-4000-8000-000000000001';
const LINE = '10000000-0000-4000-8000-000000000002';
const [ANNA, BEN] = ['a', 'b'];
const audit = (id: string) => id.replace(':', '.');
let serial = 0;
const value = (v: unknown) =>
  v === null
    ? ({ state: 'CLEARED' } as const)
    : ({ state: 'VALUE', representation: 'VALUE', value: v } as const);
const document = (
  day: string,
  who: string,
  changes: readonly (readonly [string, unknown, unknown])[],
  over: Partial<ChangeDocument> = {},
): ChangeDocument => ({
  id: String(serial++),
  entityId: `${NS}:entity.custom_order`,
  recordId: RECORD,
  at: `${day}T10:00:00.000Z`,
  actionId: 'edit',
  channel: 'UI',
  actorKind: 'HUMAN',
  actorId: who,
  humanId: who,
  changes: changes.map(([fieldId, from, to]) => ({
    fieldId: audit(fieldId),
    oldState: value(from),
    newState: value(to),
  })),
  ...over,
});
const subject = (
  now: Record<string, unknown>,
  readable = type().fields.map(({ id }) => id),
): HistorySubject => ({
  type: type(),
  recordId: RECORD,
  readable: new Set(readable),
  now,
});
const tell = (
  documents: readonly ChangeDocument[],
  record: HistorySubject,
  lines: readonly HistorySubject[] = [],
  workedOut: readonly string[] = [],
) =>
  changesFrom({
    record,
    lines,
    documents,
    names: new Map([
      [ANNA!, 'Anna Example'],
      [BEN!, 'Ben Example'],
    ]),
    workedOut: new Set(workedOut),
    actionLabel: (id) => (id === 'post' ? 'Post the invoice' : undefined),
    linkName: (_, id) =>
      id === 'known' ? 'North Yard' : 'a record you cannot open',
  });
const values = (told: ReturnType<typeof tell>) =>
  told.changes.map((c) =>
    c.what.kind === 'value'
      ? [
          c.at.slice(0, 10),
          c.who.kind === 'person' ? c.who.name : c.who.kind,
          c.what.label,
          c.what.from && 'text' in c.what.from
            ? c.what.from.text
            : (c.what.from?.value ?? null),
          c.what.to && 'text' in c.what.to
            ? c.what.to.text
            : (c.what.to?.value ?? null),
        ]
      : [c.at.slice(0, 10), c.what.kind],
  );

test('a price from 85.00 to 90.00 on 3 March and back on 5 March: two rows, right names, newest first', () => {
  const told = tell(
    [
      document('2026-03-05', BEN!, [[at('price'), '90.00', '85.00']]),
      document('2026-03-03', ANNA!, [[at('price'), '85.00', '90.00']]),
    ],
    subject({ [at('price')]: '85.000000000' }),
  );
  assert.deepEqual(values(told), [
    ['2026-03-05', 'Ben Example', 'Price', '90.00', '85.00'],
    ['2026-03-03', 'Anna Example', 'Price', '85.00', '90.00'],
  ]);
  assert.equal(told.leftOut, false);
});

test('a field the person may not read is left out and said to be, wherever it stands', () => {
  const told = tell(
    [
      document('2026-03-05', BEN!, [
        [at('cost'), '41.17', '52.93'],
        [at('price'), '85.00', '90.00'],
      ]),
      document('2026-03-03', ANNA!, [[at('cost'), '40.00', '41.17']]),
    ],
    subject({ [at('price')]: '90.00' }, [at('price')]),
  );
  assert.deepEqual(values(told), [
    ['2026-03-05', 'Ben Example', 'Price', '85.00', '90.00'],
  ]);
  assert.equal(told.leftOut, true);
  assert.doesNotMatch(JSON.stringify(told), /41\.17|52\.93|40\.00/u);
});

test('what a posting stored beside its record is named by the action, never by a figure', () => {
  const told = tell(
    [
      document(
        '2026-03-05',
        BEN!,
        [['northstar.ledger.fact.cost', null, '733.10']],
        { actionId: 'post' },
      ),
    ],
    subject({}),
  );
  assert.deepEqual(
    told.changes.map(({ what }) => what),
    [{ kind: 'action', label: 'Post the invoice' }],
  );
  assert.doesNotMatch(JSON.stringify(told), /733/u);
});

test('a value that changed without a document is said to have, with no name', () => {
  const told = tell(
    [
      document('2026-03-05', BEN!, [[at('price'), '95.00', '90.00']]),
      document('2026-03-03', ANNA!, [[at('price'), '80.00', '85.00']]),
    ],
    subject({ [at('price')]: '99.00' }),
  );
  assert.deepEqual(values(told), [
    ['2026-03-05', 'unrecorded', 'Price', '90.00', '99.00'],
    ['2026-03-05', 'Ben Example', 'Price', '95.00', '90.00'],
    ['2026-03-05', 'unrecorded', 'Price', '85.00', '95.00'],
    ['2026-03-03', 'Anna Example', 'Price', '80.00', '85.00'],
  ]);
  assert.deepEqual(
    told.changes.map(({ unrecorded }) => unrecorded),
    ['since', undefined, 'before', undefined],
  );
});

test('an amount carries the currency it had then', () => {
  const told = tell(
    [
      document('2026-03-05', BEN!, [[at('currency'), 'CAD', 'USD']]),
      document('2026-03-03', ANNA!, [[at('price'), '85.00', '90.00']]),
    ],
    subject({ [at('price')]: '90.00', [at('currency')]: 'USD' }),
  );
  const [, price] = told.changes;
  assert.ok(price?.what.kind === 'value');
  assert.equal(price.what.toValues[at('currency')], 'CAD');
  assert.equal(price.what.fromValues[at('currency')], 'CAD');
  assert.equal(price.what.fromValues[at('price')], '85.00');
});

test('a worked-out total, a resent value and an automatic step', () => {
  const state = `${NS}:derived_state_field.machine.custom_order`;
  const told = tell(
    [
      document('2026-03-06', BEN!, [[state, 's.open', 's.done']], {
        channel: 'WORKFLOW',
      }),
      document('2026-03-05', BEN!, [
        [at('price'), '85.00', '85.0'],
        [at('total'), '85.00', '90.00'],
      ]),
      document('2026-03-04', BEN!, [
        [`${NS}:relation.custom_order_customer`, 'known', 'hidden'],
      ]),
    ],
    subject({ [at('price')]: '85.00', [state]: 's.done' }),
    [],
    [at('total')],
  );
  assert.deepEqual(values(told), [
    ['2026-03-06', 'automatic', 'State', 'Open', 'Done'],
    [
      '2026-03-04',
      'Ben Example',
      'Customer',
      'North Yard',
      'a record you cannot open',
    ],
  ]);
  assert.equal(told.workedOut, true);
});

test('a line changed through its record stands under the line; one that may not be opened is left out', () => {
  const lineField = `${NS}:field.custom_order_lines_price`;
  const line: HistorySubject = {
    type: type({
      entityId: `${NS}:entity.custom_order_lines`,
      label: 'Lines',
      stateFieldId: null,
      fields: [{ id: lineField, label: 'Unit price' }],
    }),
    recordId: LINE,
    line: { type: 'Lines', name: 'Rope (no. 1)' },
    readable: new Set([lineField]),
    now: { [lineField]: '7.00' },
  };
  const through = document('2026-03-05', BEN!, [
    [`line.${LINE}.${audit(lineField)}`, '6.00', '7.00'],
  ]);
  const told = tell([through], subject({}), [line]);
  assert.deepEqual(values(told), [
    ['2026-03-05', 'Ben Example', 'Unit price', '6.00', '7.00'],
  ]);
  assert.equal(told.changes[0]!.line?.name, 'Rope (no. 1)');
  const without = tell([through], subject({}));
  assert.deepEqual(without.changes, []);
  assert.equal(without.leftOut, true);
});
