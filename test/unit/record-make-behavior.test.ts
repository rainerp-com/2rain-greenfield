/**
 * PICK-2: making a record from another one, as choices, without a database: what
 * the check finds in the contract, that each button is read as the way it was made
 * for, that the contract and the statement of the same button ask for the same, the
 * exact sums, and what no button of a made-up type can show. The rows themselves
 * are held in `record-make-equals.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BehaviorRefusal,
  checkAct,
  heldBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import { together } from '../../packages/canonical-model/src/config-check.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import {
  inTheirOrder,
  lessWritten,
  MAKE_RECORD,
  makeRecord,
  recordMakingOf,
  type ReadForMaking,
  type ReadRecord,
  type RecordMaking,
} from '../../packages/canonical-model/src/record-make-behavior.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { designOf, operation } from '../helpers/config-made-up.js';
import {
  everyWayDesign,
  namesOf,
  TWO_LISTS,
  WAYS,
  type Way,
} from '../helpers/record-make-designs.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const MUST = 'MODULE_REQUIRED_FIELD_MISSING';
const MUST_LINK = 'MODULE_REQUIRED_RELATION_MISSING';

const TWO = WAYS.length + 1;
const design = designOf(everyWayDesign());

const buttonOf = (n: number): Row => {
  const { from, to } = namesOf(n);
  return (design.documentGenerations as Row[]).find(
    ({ operationId }) => operationId === operation(`${from}_${to}_generate`),
  )!;
};

test('the check finds the four musts that no box marks, and nothing else', () => {
  const { faults, combinations } = checkAct(MAKE_RECORD);
  assert.deepEqual(
    faults.map(({ fault, value, smallest }) => [fault, value, smallest]),
    [
      ['unmarked must', 'line', { madeFor: 'line' }],
      ['unmarked must', 'linked', { madeFor: 'linked' }],
      ['unmarked must', 'short', { lines: 'short' }],
      ['hidden must', 'calendar', { moment: 'asTyped' }],
    ],
  );
  assert.equal(combinations, 3 * 2 * 5 * 3);
  // Of these, 33 can be; a company's own types show 22 of them.
  assert.equal(WAYS.length, 22);
});

test('a piece has no fault but what it copies from a box that may be empty', () => {
  for (const [k, way] of [...WAYS, TWO_LISTS].entries())
    for (const { contract } of inTheirOrder(
      recordMakingOf(design, buttonOf(k + 1)),
    )) {
      const { needs } = heldBehaviors(contract, {});
      for (const { fault, value } of checkAct(contract).faults) {
        const words = `${JSON.stringify(way)} ${String(value)}`;
        assert.ok(['unmarked must', 'hidden must'].includes(fault), words);
        assert.ok(
          needs.some((need) => need.value === value),
          words,
        );
      }
    }
});

test('each button is read as the way that it was made for', () => {
  for (const [k, way] of WAYS.entries()) {
    const { chosen, lines } = recordMakingOf(design, buttonOf(k + 1));
    assert.deepEqual(chosen, way);
    assert.equal(lines.length, way.lines === 'none' ? 0 : 1);
  }
  const two = recordMakingOf(design, buttonOf(TWO));
  assert.deepEqual(two.chosen, TWO_LISTS);
  assert.equal(two.lines.length, 2);
  assert.throws(
    () => recordMakingOf(design, { label: 'B', target: { kind: 'bill' } }),
    /“B” makes no record: bill/u,
  );
});

// ------------------------------------------- beside what is stated of it

const short = (id: string) => id.replace('northstar.app:', '');
const local = (id: string, n: number) =>
  short(id)
    .replaceAll(`_${String(n)}`, '')
    .replaceAll('custom_', '');
/** What the contract and its pieces cannot do without, in words of both. */
const heldBy = (making: RecordMaking, n: number): string[] => {
  const { target: goal, chosen } = making;
  const each = goal.perLinked ?? goal.perLine;
  const press: Readonly<Record<string, string>> = {
    record: 'the record',
    read: 'as it was read',
    line: `some of ${local(String(each?.relationId), n)}`,
    linked: `some of ${local(String(each?.relationId), n)}`,
    short: 'a line that is short',
    calendar: `filled ${CALENDAR.id}`,
  };
  return [
    ...heldBehaviors(MAKE_RECORD, chosen).needs.map(
      ({ value }) => press[value]!,
    ),
    ...inTheirOrder(making).flatMap(({ contract }) =>
      heldBehaviors(contract, {}).needs.flatMap(({ value, said }) => {
        const [of] = said.neededWhen ?? [];
        // An answer that always has one beside it is never asked about.
        if (of)
          return contract.always[0]!.fills!.some(
            (fill) => fill.value === value && fill.mayFail,
          )
            ? [`a partner for ${local(of.value, n)}`]
            : [];
        return [
          value.includes(', the unit')
            ? `filled field.item_base_unit`
            : `filled ${local(value, n)}`,
        ];
      }),
    ),
  ].sort();
};
/** What the statement of the same act asks, in the same words. */
const statedOf = (n: number): string[] =>
  together(design)
    .acts.get(String(buttonOf(n).operationId))!
    .needs.flatMap(({ want, where, says }): string[] => {
      if (want.kind === 'filled') return [`filled ${local(want.value, n)}`];
      // What the button itself puts in is there.
      if (want.kind === 'met') return [];
      if (want.kind === 'some' && where.at === 'here')
        return [`some of ${local(where.relationId, n)}`];
      if (want.kind === 'limit' && want.values.length)
        return [`a partner for ${local(want.values[0]!, n)}`];
      if (/ needs more “Needed” than “There”$/u.test(says))
        return ['a line that is short'];
      return [says.replaceAll(` ${String(n)}`, '')];
    })
    .sort();
const without = (all: readonly string[], others: readonly string[]) => [
  ...new Set(all.filter((one) => !others.includes(one))),
];

/** What only the statement says: what the press itself holds (`again`, how many
 * at once), and what has to be there before something can be read at all. */
const onlyStated = ({ madeFor, again, lines }: Way, on: string): string[] =>
  [
    ...(again === 'once' ? [`“Make” can be pressed once on one ${on}`] : []),
    ...(lines === 'copied' || lines === 'short'
      ? ['“Make” takes over at most 100 lines at once']
      : []),
    // Without any line, none is short; without the box, none ever is.
    ...(lines === 'short'
      ? ['some of relation.kiln_lines_parent', 'filled field.kiln_lines_needed']
      : []),
    ...(madeFor === 'line' ? ['“Make” makes one of each line once'] : []),
    ...(madeFor === 'linked'
      ? [
          'it makes one for each Clay that is Dry',
          '“Make” makes one for each Clay once, and for at most 50 at a time',
        ]
      : []),
    // One without a line is no linked one that can be made.
    ...(lines === 'asItsOwnButton'
      ? [
          'one Clay at least needs a line to copy, because “Make it” makes it with its lines',
          '“Part” may be empty on a line of a Clay, and each new line needs it',
        ]
      : []),
  ].sort();
/** What only the contract says: the page always gives the first two. The must of
 * a linked one's line is stated as not followed, which is the line above. */
const onlyHeld = ({ lines }: Way): string[] => [
  'as it was read',
  ...(lines === 'asItsOwnButton' ? ['filled field.clay_lines_part'] : []),
  'the record',
];

test('the contract and its pieces ask for what is stated of the button, and the other way round', () => {
  let both = 0;
  for (const [k, way] of [...WAYS, TWO_LISTS].entries()) {
    const n = k + 1;
    const [held, stated] = [
      heldBy(recordMakingOf(design, buttonOf(n)), n),
      statedOf(n),
    ];
    const words = JSON.stringify(way);
    assert.deepEqual(without(held, stated), onlyHeld(way), words);
    const on = { kiln: 'Kiln', hall: 'Hall', shelf: 'Shelf' }[namesOf(n).from]!;
    assert.deepEqual(without(stated, held), onlyStated(way, on), words);
    both += new Set(held.filter((one) => stated.includes(one))).size;
  }
  // Made for the record 92, for its lines 9, for linked ones 22, two lists 4.
  assert.equal(both, 127);
});

test('the codes of the musts are those of the save and of the button', () => {
  const codes = (n: number) =>
    inTheirOrder(recordMakingOf(design, buttonOf(n))).map(({ contract }) =>
      heldBehaviors(contract, {}).needs.map(({ value, said }) => [
        local(value, n),
        said.refusal,
      ]),
    );
  const head = [
    ['field.kiln_name', MUST],
    ['field.kiln_word', MUST],
    ['relation.kiln_ware', MUST_LINK],
    ['field.tile_order, as it becomes there', SAID],
  ];
  const at = (lines: string) => WAYS.findIndex((way) => way.lines === lines);
  assert.deepEqual(codes(at('copied') + 1), [
    head,
    [['field.kiln_lines_part', MUST]],
  ]);
  // The one line of its own is asked first, and by the button.
  assert.deepEqual(codes(at('own') + 1), [
    [
      ['field.kiln_word', SAID],
      ['field.kiln_many', SAID],
      ['relation.kiln_ware', SAID],
      ['relation.kiln_ware, the unit of its own', SAID],
    ],
    head,
  ]);
});

test('what goes into a new record, and where, is what is stated of it', () => {
  let pairs = 0;
  for (const k of [...WAYS, TWO_LISTS].keys()) {
    const n = k + 1;
    const making = recordMakingOf(design, buttonOf(n));
    const acts = together(design).acts.get(String(buttonOf(n).operationId))!;
    const made = [making.record, ...making.lines];
    const stated = acts.alsoMakes!.filter(({ entityId }) =>
      made.some((piece) => piece.entityId === entityId),
    );
    assert.equal(stated.length, made.length);
    for (const { entityId, copies, parentId, gives, list } of made) {
      const said = stated.find((one) => one.entityId === entityId)!;
      // The lines of a linked one come from farther than a statement looks.
      if (making.chosen.lines === 'asItsOwnButton' && list) {
        assert.equal(said.copies, undefined);
        continue;
      }
      assert.deepEqual(
        said.copies,
        copies
          .filter(({ options }) => !options)
          .map(({ from, to }) => ({ from, to })),
      );
      // An answer that becomes another may be empty, and is not stated; a
      // line has a number of its own, and the link to its record.
      assert.deepEqual(
        said.gives!.map(({ to }) => local(to, n)).sort(),
        [
          ...gives.map(({ to }) => to),
          ...(parentId ? [parentId] : []),
          ...(parentId
            ? [
                `northstar.app:field.${entityId.split(':entity.')[1]!}_line_number`,
              ]
            : []),
        ]
          .map((to) => local(to, n))
          .sort(),
      );
      pairs += copies.length;
    }
  }
  assert.equal(pairs, 147);
});

// ------------------------------------------------------------ exact sums

test('a written number less another, exactly', () => {
  for (const [one, other, left] of [
    ['5', '2', '3'],
    ['5', '5', '0'],
    ['2', '5', '-3'],
    ['0.3', '0.1', '0.2'],
    ['2.50', '2.5', '0'],
    ['1', '0.0000000001', '0.9999999999'],
    ['0.05', '1', '-0.95'],
    ['-1.5', '-3', '1.5'],
    ['-1.5', '3', '-4.5'],
    ['-0', '0', '0'],
    ['-0.00', '0.0', '0'],
    ['100', '0', '100'],
    ['100.00', '0', '100'],
    ['007', '7', '0'],
    // Above what a number of the machine holds exactly.
    ['9007199254740993', '1', '9007199254740992'],
    ['9007199254740993', '9007199254740992', '1'],
    [
      '123456789012345678901234567890.05',
      '0.06',
      '123456789012345678901234567889.99',
    ],
    ['-99999999999999999999', '1', '-100000000000000000000'],
    // An empty one counts as nothing.
    [undefined, '2', '-2'],
    ['2', null, '2'],
    ['', '', '0'],
    [undefined, null, '0'],
    [5, '2.25', '2.75'],
  ] as const)
    assert.equal(
      lessWritten(one, other),
      left,
      `${String(one)} - ${String(other)}`,
    );
  for (const no of ['five', '1,5', '1.', '.5', '1e3', '+1', ' 1', '--1', '0x1'])
    for (const [one, other] of [
      [no, '1'],
      ['1', no],
    ] as const)
      assert.throws(
        () => lessWritten(one, other),
        new TypeError(`${no} is no written number`),
      );
});

// ------------------------------------- what the made-up buttons do not press

const X = 'northstar.app:';
const [HEAD, NEW, ROWS, NEW_ROWS] = ['vat', 'pail', 'vat_row', 'pail_row'].map(
  (one) => `${X}entity.${one}`,
) as [string, string, string, string];
const at = (one: string) => `${X}field.${one}`;
const to = (one: string) => `${X}relation.${one}`;
const ref = (targetId: string) => ({ targetId });
/** Types of the program's own, as the button that they bring along says it. */
const ours = {
  entities: [HEAD, NEW, ROWS, NEW_ROWS].map((entityId) => ({
    entityId,
    label: entityId.split('.').at(-1),
  })),
  fields: [
    ...[HEAD, 'vat_name'],
    ...[
      ROWS,
      'row_what',
      ROWS,
      'row_unit',
      ROWS,
      'row_needed',
      ROWS,
      'row_has',
    ],
    ...[NEW, 'pail_name', NEW, 'pail_on', NEW, 'pail_way'],
    ...[NEW_ROWS, 'pail_what', NEW_ROWS, 'pail_many'],
  ].reduce<Row[]>(
    (all, one, k, list) =>
      k % 2
        ? [
            ...all,
            {
              fieldId: at(one),
              label: one,
              entity: ref(list[k - 1]!),
              fieldType: { kind: 'textFieldType' },
              ...(one === 'pail_what' ? { presence: 'required' } : {}),
            },
          ]
        : all,
    [],
  ),
  relations: [
    [to('row_of'), ROWS, HEAD],
    [to('pail_row_of'), NEW_ROWS, NEW],
  ].map(([relationId, source, goal]) => ({
    relationId,
    sourceEntity: ref(source!),
    targetEntity: ref(goal!),
  })),
};
const ourButton = (entityId = NEW) => ({
  ...{ schemaVersion: 'v6', operationId: `${X}operation.fill`, label: 'Fill' },
  sourceEntityId: HEAD,
  target: {
    ...{ kind: 'create', entityId, repeat: 'once' },
    header: [{ from: at('vat_name'), to: at('pail_name') }],
    stampFieldIds: [at('pail_on')],
    mark: { fieldId: at('pail_way'), optionId: `${X}option.by_hand` },
    lines: {
      ...{ fromRelationId: to('row_of'), toRelationId: to('pail_row_of') },
      map: [{ from: at('row_what'), to: at('pail_what') }],
      shortfall: {
        ...{ neededFieldId: at('row_needed'), haveFieldId: at('row_has') },
        toFieldId: at('pail_many'),
      },
      unit: {
        ...{ fromFieldId: at('row_unit'), itemFieldId: at('row_what') },
        baseUnitFieldId: at('ware_unit'),
      },
    },
  },
});
const row = (
  recordId: string,
  what: string | undefined,
  unit: string | undefined,
  needed = '5',
  has = '2',
): ReadRecord => ({
  recordId,
  values: {
    ...{ [at('row_what')]: what, [at('row_unit')]: unit },
    ...{ [at('row_needed')]: needed, [at('row_has')]: has },
  },
});
const NOW = '2027-01-02T03:04:05.678Z';
/** Reads that are made up, and what was asked of them. */
const reads = (
  lines: readonly ReadRecord[],
  more: Partial<ReadForMaking> = {},
) => {
  const asked: string[] = [];
  const read: ReadForMaking = {
    record: { recordId: 'vat-1', values: { [at('vat_name')]: 'A vat' } },
    linesOf: async (relationId, recordId) => {
      asked.push(`lines ${short(relationId)} ${recordId}`);
      return lines;
    },
    each: async () => assert.fail('it makes one of the record itself'),
    ofLinked: async (relationId, recordId, fieldId) => {
      asked.push(`${short(relationId)} ${recordId} ${short(fieldId)}`);
      return { nut: 'ea', oil: 'kg' }[recordId];
    },
    zone: async () => assert.fail('the moment is written as it is'),
    now: () => NOW,
    ...more,
  };
  return { asked, read };
};
const refusal =
  (value: string, code = SAID) =>
  (error: unknown) => {
    assert.ok(error instanceof BehaviorRefusal, String(error));
    assert.deepEqual([error.code, error.value], [code, value]);
    return true;
  };

test('a button of the program: the moment as it is, its mark, and lines in the unit of their item', async () => {
  const making = recordMakingOf(ours, ourButton());
  assert.deepEqual(making.chosen, {
    ...{ madeFor: 'record', again: 'once', lines: 'short', moment: 'asItIs' },
  });
  const { asked, read } = reads([
    row('row-1', 'nut', 'ea'),
    // It has enough: neither copied nor asked for its unit.
    row('row-2', 'oil', 'barrel', '2', '2.00'),
    row('row-3', 'oil', 'kg', '0.5', ''),
  ]);
  assert.deepEqual(await makeRecord(making, read), [
    {
      madeFor: 'vat-1',
      entityId: NEW,
      values: {
        [at('pail_name')]: 'A vat',
        [at('pail_on')]: NOW,
        [at('pail_way')]: `${X}option.by_hand`,
      },
      lines: [
        ['nut', '3'],
        ['oil', '0.5'],
      ].map(([what, many]) => ({
        ...{ entityId: NEW_ROWS, parentId: to('pail_row_of') },
        values: { [at('pail_what')]: what, [at('pail_many')]: many },
      })),
    },
  ]);
  assert.deepEqual(asked, [
    'lines relation.row_of vat-1',
    'field.row_what nut field.ware_unit',
    'field.row_what oil field.ware_unit',
  ]);
});

test('a line in another unit, in none, or of an item that is not there, makes nothing', async () => {
  const making = recordMakingOf(ours, ourButton());
  for (const line of [
    row('row-2', 'nut', 'kg'),
    row('row-2', 'nut', undefined),
    // Written otherwise, it is another one: nothing is turned into it.
    row('row-2', 'nut', 'EA'),
    row('row-2', 'nobody', 'ea'),
    row('row-2', undefined, 'ea'),
    row('row-2', undefined, undefined),
  ])
    await assert.rejects(
      makeRecord(making, reads([row('row-1', 'nut', 'ea'), line]).read),
      refusal(at('row_unit')),
      JSON.stringify(line),
    );
  // None of them is short: that is said, and no unit is asked.
  const { asked, read } = reads([row('row-1', 'nut', 'kg', '2', '5')]);
  await assert.rejects(makeRecord(making, read), refusal('short'));
  assert.deepEqual(asked, ['lines relation.row_of vat-1']);
});

test('nothing but spaces: empty to a save that needs it, and something to the button itself', async () => {
  const button = ourButton();
  const own = recordMakingOf(ours, {
    ...button,
    target: {
      ...button.target,
      lines: undefined,
      ownLine: {
        toRelationId: to('pail_row_of'),
        map: [{ from: at('vat_name'), to: at('pail_many') }],
      },
    },
  });
  const press = (making: RecordMaking, name: string | null) =>
    makeRecord(
      making,
      reads([row('row-1', '  ', 'ea')], {
        record: { recordId: 'vat-1', values: { [at('vat_name')]: name } },
      }).read,
    );
  const [made] = await press(own, '  ');
  assert.equal(made!.values[at('pail_name')], '  ');
  assert.deepEqual(
    made!.lines.map(({ values }) => values),
    [{ [at('pail_many')]: '  ' }],
  );
  for (const none of ['', null])
    await assert.rejects(press(own, none), refusal(at('vat_name')));
  // A copied line has to say what it is of.
  const lines = { ...button.target.lines, unit: undefined };
  await assert.rejects(
    press(
      recordMakingOf(ours, {
        ...button,
        target: { ...button.target, lines },
      }),
      'A vat',
    ),
    refusal(at('row_what'), MUST),
  );
});

test('the moment on a type of the company is the one of its clock; of ours, as it is', async () => {
  // The same button, for a type that a company made.
  const own = `${X}entity.custom_pail`;
  const making = recordMakingOf(ours, ourButton(own));
  assert.equal(making.chosen.moment, 'asTyped');
  const lines = [row('row-1', 'nut', 'ea')];
  const [made] = await makeRecord(
    making,
    reads(lines, { zone: async () => 'Asia/Kolkata' }).read,
  );
  assert.deepEqual(made!.values[at('pail_on')], {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: '2027-01-02T08:34:05.678',
    offsetSeconds: 19_800,
  });
  await assert.rejects(
    makeRecord(making, reads(lines, { zone: async () => undefined }).read),
    refusal('calendar'),
  );
});
