/**
 * BUILDER-RESERVE-SOURCE-1: the released outgoing order a reservation could
 * hold stock for. One order built through Customize (a repair order is a
 * test case only) plans its lines as demand less what its stock button took.
 * Each negative breaks exactly one released fact of that same order.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  RESERVATION_SOURCE_SENTENCES as S,
  reservationSources,
  resolveReservationSource,
} from '../../packages/customization/src/reservation-source.js';
import { lineStockTargets } from '../../packages/customization/src/line-stock-draft.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { itemFlowMember, state } from '../helpers/item-flow-fixture.js';
import {
  NS,
  applyChain,
  ent,
  fld,
  hostChange,
  lineStockMember,
  rel,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const LINES = rel('repair_order_lines_parent');
const TAKE = `${NS}:operation.custom_repair_order_lines_stock_draft_take`;

function order(
  options: { unit?: boolean; settled?: 'lineStock' | 'none' } = {},
): Authored {
  const unit = options.unit ?? true;
  const result = applyChain([
    hostChange({ unit }),
    lineStockMember({ unit }),
    itemFlowMember({ settled: { kind: options.settled ?? 'lineStock' } }),
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Authored }).authored;
}
const list = (a: Authored, key: string) => a[key] as Row[];
const find = (a: Authored, key: string, idKey: string, id: string) => {
  const row = list(a, key).find((r) => r[idKey] === id);
  assert.ok(row, `fixture lost ${id}`);
  return row;
};
const ref = (targetId: string) => ({
  kind: 'entityReference',
  schemaVersion: 'v6',
  targetId,
});
function refusedFor(a: Authored, name: string) {
  assert.deepEqual(
    reservationSources(a),
    [],
    `${name}: offered an ineligible source`,
  );
  try {
    resolveReservationSource(a, { lines: LINES });
  } catch (error) {
    return (error as Error).message;
  }
  return 'resolved';
}

test('a released order that plans and takes its lines resolves as one source', () => {
  const a = order();
  const before = JSON.stringify(a);
  const targets = lineStockTargets(a);
  const [source, ...rest] = reservationSources(a);
  assert.equal(rest.length, 0);
  assert.deepEqual(source, {
    operationId: TAKE,
    recordType: ent('repair_order'),
    recordLabel: 'Repair order',
    lineEntity: ent('repair_order_lines'),
    lines: LINES,
    item: rel('repair_order_lines_item'),
    quantity: fld('repair_order_lines_qty'),
    unit: fld('repair_order_lines_unit'),
    location: { on: 'header', relation: rel('repair_order_take_from') },
    issueOperation: `${NS}:operation.custom_repair_order_lines_stock_slip_take`,
    demand: {
      figureId: source!.demand.figureId,
      stateField: source!.demand.stateField,
      states: [
        state('repair_order', 'parts_used'),
        state('repair_order', 'done'),
      ],
    },
  });
  // The normalized release resolves the same source.
  assert.deepEqual(reservationSources(normalizeApplicationPackage(a)), [
    source,
  ]);
  // An omitted field keeps the released one; a matching one is accepted.
  assert.deepEqual(resolveReservationSource(a, { lines: LINES }), source);
  assert.deepEqual(
    resolveReservationSource(a, {
      lines: LINES,
      item: source!.item,
      quantity: source!.quantity,
      unit: source!.unit!,
      location: { on: 'header', link: source!.location.relation },
    }),
    source,
  );
  // Reading changes nothing: the release and the stock choices stay as they were.
  assert.equal(JSON.stringify(a), before, 'the release was modified');
  assert.deepEqual(lineStockTargets(a), targets);
  // Without a unit field the source carries no unit and a named unit is refused.
  const plain = order({ unit: false });
  assert.equal(reservationSources(plain)[0]!.unit, undefined);
  assert.throws(
    () =>
      resolveReservationSource(plain, {
        lines: LINES,
        unit: fld('repair_order_lines_unit'),
      }),
    { message: `${S.changed} unit.` },
  );
});

test('a choice that differs from the released binding is refused, never replaced', () => {
  const a = order();
  for (const [choice, names] of [
    [{ item: rel('repair_order_take_from') }, 'item'],
    [{ quantity: fld('repair_order_lines_price') }, 'quantity'],
    [{ unit: fld('repair_order_lines_description') }, 'unit'],
    [
      { location: { on: 'line', link: rel('repair_order_take_from') } },
      'location',
    ],
    [
      {
        quantity: fld('repair_order_lines_price'),
        unit: fld('repair_order_lines_description'),
      },
      'quantity, unit',
    ],
  ] as const)
    assert.throws(
      () => resolveReservationSource(a, { lines: LINES, ...choice }),
      { message: `${S.changed} ${names}.` },
      `accepted a changed ${names}`,
    );
  assert.throws(
    () => resolveReservationSource(a, { lines: rel('repair_order_take_from') }),
    { message: S.missing },
  );
});

test('each broken released fact refuses the source in its own words', () => {
  const cases: [string, (a: Authored) => void, string][] = [
    [
      'stock button retired',
      (a) => (find(a, 'operations', 'operationId', TAKE).lifecycle = 'retired'),
      S.missing,
    ],
    [
      'record not company owned',
      (a) =>
        (find(a, 'entities', 'entityId', ent('repair_order')).companyOwnership =
          'shared'),
      S.scope,
    ],
    [
      'lines owned by another record',
      (a) =>
        (find(a, 'relations', 'relationId', LINES).targetEntity = ref(
          `${NS}:entity.item`,
        )),
      S.lines,
    ],
    [
      'item link to a Location',
      (a) =>
        (find(
          a,
          'relations',
          'relationId',
          rel('repair_order_lines_item'),
        ).targetEntity = ref(`${NS}:entity.location`)),
      S.item,
    ],
    [
      'quantity as text',
      (a) =>
        (find(a, 'fields', 'fieldId', fld('repair_order_lines_qty')).fieldType =
          { kind: 'textFieldType', schemaVersion: 'v6' }),
      S.quantity,
    ],
    [
      'quantity scale beyond nine',
      (a) =>
        ((
          find(a, 'fields', 'fieldId', fld('repair_order_lines_qty'))
            .fieldType as Row
        ).scale = 10),
      S.quantity,
    ],
    [
      'unit on the record, not the lines',
      (a) =>
        (find(a, 'fields', 'fieldId', fld('repair_order_lines_unit')).entity =
          ref(ent('repair_order'))),
      S.unit,
    ],
    [
      'location link to an Item',
      (a) =>
        (find(
          a,
          'relations',
          'relationId',
          rel('repair_order_take_from'),
        ).targetEntity = ref(`${NS}:entity.item`)),
      S.location,
    ],
    [
      'issue retired',
      (a) =>
        (find(
          a,
          'operations',
          'operationId',
          `${NS}:operation.custom_repair_order_lines_stock_slip_take`,
        ).lifecycle = 'retired'),
      S.issue,
    ],
    ...(
      [
        ['slip line points at another record', 'slip_lines_repair_order_line'],
        ['slip points at another record', 'slip_repair_order'],
        ['return points at another record', 'return_repair_order'],
      ] as const
    ).map(([name, local]): [string, (a: Authored) => void, string] => [
      name,
      (a) =>
        (find(
          a,
          'relations',
          'relationId',
          rel(`repair_order_lines_stock_${local}`),
        ).targetEntity = ref(`${NS}:entity.item`)),
      S.issue,
    ]),
    [
      'record read retired',
      (a) =>
        (find(
          a,
          'permissions',
          'permissionId',
          `${NS}:permission.custom_repair_order_read`,
        ).lifecycle = 'retired'),
      S.readable,
    ],
    [
      // LABOUR-COST-2: seeing pay rates is not reading the record.
      'record read retired, pay rates readable',
      (a) => {
        const read = find(
          a,
          'permissions',
          'permissionId',
          `${NS}:permission.custom_repair_order_read`,
        );
        const rates = `${NS}:permission.custom_repair_order_pay_rates`;
        list(a, 'permissions').push({
          ...structuredClone(read),
          permissionId: rates,
        });
        list(a, 'operations').push({
          operationId: `${NS}:operation.custom_repair_order_set_rate`,
          lifecycle: 'active',
          timeClock: { operation: 'setRate', rateReadPermission: rates },
        });
        read.lifecycle = 'retired';
      },
      S.readable,
    ],
    [
      'line read removed',
      (a) =>
        (a.permissions = list(a, 'permissions').filter(
          (p) =>
            p.permissionId !==
            `${NS}:permission.custom_repair_order_lines_read`,
        )),
      S.readable,
    ],
  ];
  for (const [name, breakIt, expected] of cases) {
    const a = order();
    breakIt(a);
    assert.equal(refusedFor(a, name), expected, name);
  }
});

test('demand must count the same lines less what the stock button took', () => {
  // Demand that ignores confirmed issues would hold stock twice.
  assert.equal(
    refusedFor(order({ settled: 'none' }), 'demand ignores taken stock'),
    S.demand,
  );
  // No demand flow at all: nothing says when the order is open.
  const result = applyChain([
    hostChange({ unit: true }),
    lineStockMember({ unit: true }),
  ]);
  assert.equal(result.status, 'applied');
  assert.equal(
    refusedFor((result as { authored: Authored }).authored, 'no demand flow'),
    S.demand,
  );
});

test('the released unit is authoritative: another unit field is refused, never substituted', () => {
  const a = order();
  const released = fld('repair_order_lines_unit');
  // Description is a text field on the same lines, so it could carry a unit.
  const other = fld('repair_order_lines_description');
  assert.throws(
    () => resolveReservationSource(a, { lines: LINES, unit: other }),
    { message: `${S.changed} unit.` },
    'substituted another unit field',
  );
  assert.equal(
    resolveReservationSource(a, { lines: LINES, unit: released }).unit,
    released,
  );
  // Re-released with the other field as unit: the release decides, and the
  // earlier choice is now the substitution that is refused.
  const take = find(a, 'operations', 'operationId', TAKE);
  ((take.lineStock as Row).host as Row).unit = other;
  assert.equal(reservationSources(a)[0]!.unit, other);
  assert.equal(resolveReservationSource(a, { lines: LINES }).unit, other);
  assert.throws(
    () => resolveReservationSource(a, { lines: LINES, unit: released }),
    { message: `${S.changed} unit.` },
    'kept a unit the release no longer names',
  );
});

test('an actor without read access to the record or its lines is not offered the source', () => {
  const a = order();
  const header = ent('repair_order');
  const lines = ent('repair_order_lines');
  const [authoring] = reservationSources(a);
  assert.ok(authoring, 'authoring mode lost the source');
  const both = { readableEntities: [header, lines] };
  assert.deepEqual(reservationSources(a, both), [authoring]);
  assert.deepEqual(
    resolveReservationSource(a, { lines: LINES }, both),
    authoring,
  );
  for (const [name, readableEntities] of [
    ['actor without header grant', [lines]],
    ['actor without lines grant', [header]],
    ['actor with no grants', []],
  ] as const) {
    assert.deepEqual(
      reservationSources(a, { readableEntities }),
      [],
      `${name}: offered a withheld source`,
    );
    assert.throws(
      () => resolveReservationSource(a, { lines: LINES }, { readableEntities }),
      { message: S.withheld },
      `${name}: resolved a withheld source`,
    );
  }
  // An actor list never widens: a retired declared read still refuses.
  find(
    a,
    'permissions',
    'permissionId',
    `${NS}:permission.custom_repair_order_read`,
  ).lifecycle = 'retired';
  assert.throws(() => resolveReservationSource(a, { lines: LINES }, both), {
    message: S.readable,
  });
});
