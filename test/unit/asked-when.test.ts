/**
 * OUTSIDE-1-A1 without a database: what "asked only when" can go by, what a
 * design keeps and refuses, what the approver reads, and what is asked because
 * it cannot be told. All of it on record types a company made.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  askedNow,
  askedOf,
  askedWhenValues,
  compiledAskedWhen,
  type CompiledAskedWhen,
} from '../../packages/canonical-model/src/asked-when.js';
import {
  conditionWords,
  valueKey,
  type Condition,
} from '../../packages/canonical-model/src/condition.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compiledMoveConditions,
  MAX_MOVE_CONDITIONS,
  moveConditionProblem,
} from '../../packages/canonical-model/src/move-condition.js';
import type { KnownNow } from '../../packages/canonical-model/src/record-known.js';
import { askedOfRecords } from '../../apps/web/src/customize-screen.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import {
  conditionOfRows,
  rowsOfCondition,
} from '../../packages/customization/src/condition-draft.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  describeDrafterKind,
  DRAFT_CUSTOMIZATION_TOOL,
  drafterToolSchema,
  draftPatchFromRequest,
  parseCustomizationPatch,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import {
  guardAskedLines,
  moveConditionLines,
} from '../../packages/customization/src/guard-move.js';
import {
  everyKindOpened,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  allOf,
  asks,
  compares,
  DEAR,
  field,
  HIRED,
  LINES,
  money,
  NOTE,
  NS,
  own,
  PLONK_AGREED,
  PLONK_NAMED,
  QUILLON,
  relation,
  SET,
  someLine,
  text,
  through,
  today,
  TOTAL_ABOVE,
  ZIBBET,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';

type Row = Record<string, unknown>;
const parsed = (patch: unknown) => {
  const read = parseCustomizationPatch(patch);
  assert.ok(read.status === 'parsed', JSON.stringify(read));
  return read.patch;
};
const applied = (base: Row, patches: readonly unknown[]) =>
  applyCustomizationPatches(base, patches.map(parsed));
const made = applied(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row,
  ZIBBET_DESIGN,
);
assert.ok(made.status === 'applied', JSON.stringify(made));
const BASE = made.authored as Row;
const authored = (...patches: readonly unknown[]): Row => {
  const next = applied(BASE, patches);
  assert.ok(next.status === 'applied', JSON.stringify(next));
  return next.authored as Row;
};
const refused = (...patches: readonly unknown[]): string => {
  const next = applied(BASE, patches);
  assert.ok(next.status !== 'applied', 'it was not refused');
  return JSON.stringify(next);
};
const normalized = (design: Row) =>
  normalizeApplicationPackage(
    design as Parameters<typeof normalizeApplicationPackage>[0],
  );
const machineOf = (design: Row, entity = ZIBBET) =>
  (design.stateMachines as Row[]).find(
    (one) => (one.entity as { targetId: string }).targetId === entity,
  )!;
const moveOf = (design: Row, label = 'Send', entity = ZIBBET) =>
  (machineOf(design, entity).transitions as Row[]).find(
    (one) => one.label === label,
  )!;
const guards = (design: Row) =>
  ((design.formulaRules ?? []) as Row[]).filter((one) =>
    String(one.ruleId).includes('custom_guard_zibbet'),
  );
const compiled = (when: object, entity = ZIBBET): CompiledAskedWhen => {
  const found = compiledAskedWhen(
    normalized(BASE),
    entity,
    when as unknown as Condition,
  );
  assert.ok(!('rule' in found), JSON.stringify(found));
  return found;
};
const row = (values: Readonly<Record<string, KnownNow>>) =>
  new Map(Object.entries(values));
const cad = (value: string | null, currency = 'CAD'): KnownNow => ({
  value,
  currency,
});
const DAY = '2026-12-30';
const WORTH = `${relation('custom_zibbet_lines_gadget')} ${field('custom_gadget_worth')}`;
const WAY = field('custom_zibbet_lines_way');
const hired = `${NS}:option.custom_zibbet_lines_way_hired`;
const sold = `${NS}:option.custom_zibbet_lines_way_sold`;

test('it can go by the record, the record a link names, its totals, each line and the record a line names', () => {
  const offered = new Map(
    askedWhenValues(normalized(BASE), ZIBBET).map((one) => [
      valueKey(one),
      [one.label, one.kind],
    ]),
  );
  assert.deepEqual(
    [
      field('custom_zibbet_fee'),
      field('custom_zibbet_back_on'),
      field('custom_zibbet_total'),
      relation('custom_zibbet_plonk'),
      `${relation('custom_zibbet_plonk')} ${NS}:derived_state_field.${String(machineOf(BASE, `${NS}:entity.custom_plonk`).machineId).split(':')[1]!}`,
      `${relation('custom_zibbet_plonk')} ${field('custom_plonk_trust')}`,
      `${LINES}/${field('custom_zibbet_lines_amount')}`,
      `${LINES}/${WAY}`,
      `${LINES}/${WORTH}`,
    ].map((key) => offered.get(key)),
    [
      ['Fee', 'money'],
      ['Back on', 'day'],
      ['Total', 'money'],
      ['Plonk', 'link'],
      ['Plonk: Status', 'choice'],
      ['Plonk: Trust', 'money'],
      ['Zibbet lines, on a line: Amount', 'money'],
      ['Zibbet lines, on a line: Way', 'choice'],
      ['Zibbet lines, on a line: Gadget: Worth', 'money'],
    ],
  );
  // A type without lines has none to offer.
  assert.ok(
    askedWhenValues(normalized(BASE), QUILLON).every(({ line }) => !line),
  );
});

test('a line above the value asks, whichever line it is, and the same line must meet it all', () => {
  const dear = compiled(DEAR());
  const lines = (...worth: readonly (string | null)[]) =>
    new Map([[LINES, worth.map((one) => row({ [WORTH]: cad(one) }))]]);
  assert.equal(
    askedNow(dear, row({}), lines('10', '50000'), DAY),
    false,
    'OUTSIDE-1-A1 line',
  );
  assert.equal(
    askedNow(dear, row({}), lines('10', '50000.01'), DAY),
    true,
    'OUTSIDE-1-A1 line',
  );
  assert.equal(
    askedNow(dear, row({}), lines('60000', '10'), DAY),
    true,
    'OUTSIDE-1-A1 line',
  );
  assert.equal(
    askedNow(dear, row({}), lines(), DAY),
    false,
    'OUTSIDE-1-A1 line none',
  );
  const both = compiled(
    someLine(
      allOf(
        HIRED,
        compares(
          own('custom_zibbet_lines_amount'),
          'greaterThan',
          money('100'),
        ),
      ),
    ),
  );
  const pairs = (...of: readonly (readonly [string, string])[]) =>
    new Map([
      [
        LINES,
        of.map(([way, amount]) =>
          row({
            [WAY]: { value: way },
            [field('custom_zibbet_lines_amount')]: cad(amount),
          }),
        ),
      ],
    ]);
  assert.equal(
    askedNow(both, row({}), pairs([hired, '50'], [sold, '500']), DAY),
    false,
    'OUTSIDE-1-A1 line same',
  );
  assert.equal(
    askedNow(both, row({}), pairs([hired, '50'], [hired, '500']), DAY),
    true,
  );
});

test('what cannot be told is asked, never left out', () => {
  const fee = compiled(
    compares(own('custom_zibbet_fee'), 'greaterThan', money('100')),
  );
  const at = (value: KnownNow) =>
    askedNow(fee, row({ [field('custom_zibbet_fee')]: value }), new Map(), DAY);
  assert.equal(at(cad('100')), false, 'OUTSIDE-1-A1 unknown');
  assert.equal(at(cad('100.01')), true, 'OUTSIDE-1-A1 unknown');
  assert.equal(at(cad(null)), true, 'OUTSIDE-1-A1 unknown empty');
  assert.equal(at(cad('5', 'USD')), true, 'OUTSIDE-1-A1 unknown currency');
  assert.equal(
    at({ value: null, unread: 'failed' }),
    true,
    'OUTSIDE-1-A1 unknown read',
  );
  assert.equal(
    askedNow(fee, row({}), new Map(), DAY),
    true,
    'OUTSIDE-1-A1 unknown there',
  );
  const dear = compiled(DEAR());
  const lines = (...of: readonly KnownNow[]) =>
    new Map([[LINES, of.map((one) => row({ [WORTH]: one }))]]);
  assert.equal(
    askedNow(dear, row({}), new Map(), DAY),
    true,
    'OUTSIDE-1-A1 unknown list',
  );
  assert.equal(
    askedNow(dear, row({}), lines(cad('1'), cad(null)), DAY),
    true,
    'OUTSIDE-1-A1 unknown',
  );
  assert.equal(
    askedNow(
      dear,
      row({}),
      lines(cad('1'), { value: null, unread: 'gone', record: 'x' }),
      DAY,
    ),
    true,
    'OUTSIDE-1-A1 unknown archived',
  );
});

test('it can go by words in a text and by a day of the month', () => {
  const at = (when: object, local: string, value: string | null) =>
    askedNow(
      compiled(when),
      row({ [field(local)]: { value } }),
      new Map(),
      DAY,
    );
  const words = {
    kind: 'hasWords',
    schemaVersion: 'v6',
    operand: own('custom_zibbet_note'),
    words: 'by hand',
  };
  const note = (value: string | null) => at(words, 'custom_zibbet_note', value);
  assert.equal(note('Made BY HAND, twice'), true);
  assert.equal(note('by handcart'), false);
  assert.equal(note(null), true, 'empty: it cannot be told, so it is asked');
  const month = {
    kind: 'dayOfMonth',
    schemaVersion: 'v6',
    operand: own('custom_zibbet_back_on'),
    first: 1,
    last: 7,
  };
  const day = (value: string | null) =>
    at(month, 'custom_zibbet_back_on', value);
  assert.equal(day('2027-02-07'), true);
  assert.equal(day('2027-02-08'), false);
  assert.equal(day(null), true);
  // On a line as well, and the approver reads it.
  const design = authored(
    asks(NOTE, words),
    asks(
      PLONK_NAMED,
      someLine({ ...words, operand: own('custom_zibbet_lines_what') }),
    ),
  );
  assert.match(
    conditionWords(
      (moveOf(design).conditions as Row[])[0]!.askedWhen as Condition,
      askedWhenValues(normalized(design), ZIBBET),
    ),
    /by hand/u,
  );
  const lines = compiled(
    someLine({ ...words, operand: own('custom_zibbet_lines_what') }),
  );
  const what = (value: string | null) =>
    askedNow(
      lines,
      row({}),
      new Map([
        [LINES, [row({ [field('custom_zibbet_lines_what')]: { value } })]],
      ]),
      DAY,
    );
  assert.deepEqual(
    [what('sewn by hand'), what('sewn'), what(null)],
    [true, false, true],
  );
});

test('a day beside today is the day of the company', () => {
  const soon = compiled(
    compares(own('custom_zibbet_back_on'), 'lessThan', today(7)),
  );
  assert.equal(soon.dated, true);
  const on = (value: string, day: string | null) =>
    askedNow(
      soon,
      row({ [field('custom_zibbet_back_on')]: { value } }),
      new Map(),
      day,
    );
  assert.equal(on('2027-01-05', DAY), true, 'OUTSIDE-1-A1 day');
  assert.equal(on('2027-01-06', DAY), false, 'OUTSIDE-1-A1 day');
  assert.equal(on('2027-01-06', null), true, 'OUTSIDE-1-A1 day unknown');
});

test('it stands beside a condition of the action and beside a guard rule alike', () => {
  const design = authored(
    asks(NOTE, TOTAL_ABOVE('1000')),
    asks(PLONK_NAMED, DEAR()),
    asks(PLONK_AGREED, DEAR('10')),
  );
  const conditions = moveOf(design).conditions as Row[];
  assert.equal(conditions.length, 1);
  assert.deepEqual(conditions[0]!.askedWhen, TOTAL_ABOVE('1000'));
  assert.deepEqual(
    guards(design).map((one) => one.askedWhen),
    [DEAR(), DEAR('10')],
  );
  const whole = normalized(design);
  const compiledMove = compiledMoveConditions(
    whole,
    machineOf(design) as never,
    moveOf(whole as unknown as Row),
    whole,
    askedOf(whole, ZIBBET),
  )!;
  const { askedWhen } = compiledMove[0]!;
  assert.equal(askedWhen?.words, 'Total is more than CAD 1000');
  assert.equal(askedWhen?.known[0]!.from.kind, 'total');
});

test('a design without it keeps every byte, and up to twelve things stand on one action', () => {
  const before = authored(asks(NOTE), asks(PLONK_NAMED));
  assert.ok(!JSON.stringify(before).includes('askedWhen'));
  assert.equal(MAX_MOVE_CONDITIONS, 12);
  const design = structuredClone(before);
  const move = moveOf(design);
  const [note] = move.conditions as Row[];
  const things = (many: number) =>
    Array.from({ length: many }, (_, at) => ({
      ...note,
      fieldId: field(`custom_zibbet_note_${String(at)}`),
    }));
  const wrong = (many: number) => {
    move.conditions = things(many);
    return moveConditionProblem(design, guardableMachineIds(design as never))
      ?.rule;
  };
  // Twelve are looked at one by one, a thirteenth is one too many.
  assert.notEqual(wrong(12), 'a move states each thing to look at once');
  assert.equal(wrong(13), 'a move states each thing to look at once');
});

test('of which records is said anew, taken off again, and never twice the same', () => {
  const first = asks(NOTE, TOTAL_ABOVE('1000'));
  const other = authored(first, asks(NOTE, TOTAL_ABOVE('2000')));
  const [only, ...more] = moveOf(other).conditions as Row[];
  assert.equal(more.length, 0);
  assert.deepEqual(only!.askedWhen, TOTAL_ABOVE('2000'));
  const every = authored(first, asks(NOTE, null));
  assert.deepEqual(moveOf(every), moveOf(authored(asks(NOTE))));
  assert.match(refused(first, first), /exactly these records already/u);
  assert.match(refused(asks(NOTE, null)), /does not ask this/u);
  assert.match(
    refused(asks(NOTE), asks(NOTE, null)),
    /of every record already/u,
  );
  // A design that is live has its parts in another order than one just written.
  const turned = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(turned)
      : typeof value === 'object' && value !== null
        ? Object.fromEntries(
            Object.entries(value)
              .reverse()
              .map(([key, one]) => [
                key,
                key === 'boundOperationIds'
                  ? [...(one as string[])].reverse()
                  : turned(one),
              ]),
          )
        : value;
  // Two actions lead into the stage, and a rule stands on both.
  const back = {
    kind: 'extendLifecycle',
    entity: ZIBBET,
    states: [],
    transitions: [{ label: 'Send again', from: 'Done', to: 'Sent' }],
  };
  const live = turned(
    authored(
      back,
      first,
      asks(PLONK_NAMED, DEAR()),
      asks(PLONK_AGREED, DEAR()),
    ),
  ) as Row;
  const changed = applied(live, [
    asks(NOTE, TOTAL_ABOVE('2000')),
    asks(PLONK_NAMED, null),
    asks(PLONK_AGREED, DEAR('7')),
  ]);
  assert.ok(changed.status === 'applied', JSON.stringify(changed));
  const after = changed.authored as Row;
  assert.deepEqual(
    [...(moveOf(after).conditions as Row[]), ...guards(after)].map(
      (one) => one.askedWhen,
    ),
    [TOTAL_ABOVE('2000'), undefined, DEAR('7')],
  );
  // A guard rule is changed where it stands, not written a second time.
  const guarded = authored(
    asks(PLONK_NAMED),
    asks(PLONK_NAMED, DEAR()),
    asks(PLONK_NAMED, DEAR('7')),
  );
  assert.deepEqual(
    guards(guarded).map((one) => one.askedWhen),
    [DEAR('7')],
  );
  assert.equal(
    guards(authored(asks(PLONK_NAMED, DEAR()), asks(PLONK_NAMED, null)))[0]!
      .askedWhen,
    undefined,
  );
});

test('an action added later does not ask it, and that is said', () => {
  const again = {
    kind: 'extendLifecycle',
    entity: ZIBBET,
    states: [],
    transitions: [{ label: 'Send again', from: 'Draft', to: 'Sent' }],
  };
  const agreed = { ...PLONK_AGREED, whenEmpty: 'allow' };
  // As a guard rule, and as a condition of the action.
  for (const rule of [PLONK_NAMED, PLONK_AGREED, agreed])
    for (const [first, when] of [
      [undefined, DEAR()],
      [DEAR(), DEAR('7')],
      [DEAR(), null],
    ] as const)
      for (const action of ['Send', 'Send again'])
        assert.match(
          refused(asks(rule, first), again, asks(rule, when, { action })),
          /do not all ask this: one was added or taken off since/u,
          'OUTSIDE-1-A1 later',
        );
  // A text is asked for by its own action alone.
  const both = authored(
    asks(NOTE),
    again,
    asks(NOTE, TOTAL_ABOVE('1000'), { action: 'Send again' }),
  );
  assert.equal((moveOf(both).conditions as Row[])[0]!.askedWhen, undefined);
});

test('what it cannot go by is refused in words', () => {
  const stage = String(machineOf(BASE).machineId).split(':')[1]!;
  assert.match(
    refused(
      asks(
        NOTE,
        compares(
          {
            ...own('custom_zibbet_fee'),
            fieldId: `${NS}:derived_state_field.${stage}`,
          },
          'equal',
          text(`${NS}:state.custom_zibbet_draft`),
        ),
      ),
    ),
    /cannot go by the record’s own Status/u,
  );
  assert.match(
    refused(
      asks(
        NOTE,
        compares(own('custom_zibbet_fee'), 'greaterThan', money('1', 'USD')),
      ),
    ),
    /not kept in USD/u,
  );
  assert.match(
    refused(asks(NOTE, someLine(HIRED, relation('custom_zibbet_plonk')))),
    /no such lines/u,
  );
  assert.match(
    refused(
      asks(
        NOTE,
        compares(own('custom_gadget_worth'), 'greaterThan', money('1')),
      ),
    ),
    /nothing by that name/u,
  );
  // What stays so afterwards is asked of every record.
  assert.match(
    refused(
      asks(
        {
          kind: 'linesIn',
          lines: LINES,
          field: WAY,
          answers: ['Hired'],
          stays: true,
        },
        TOTAL_ABOVE('1'),
      ),
    ),
    /Leave one of the two off/u,
  );
  // An approval and a list ask nothing of lines.
  const step = parseCustomizationPatch({
    kind: 'requireApproval',
    entity: ZIBBET,
    action: 'Send',
    inOrder: { steps: [{ approver: { kind: 'owner' }, when: DEAR() }] },
  });
  assert.notEqual(step.status, 'parsed');
});

test('the approver reads of which records, and what changes', () => {
  const when = allOf(
    TOTAL_ABOVE('1000'),
    compares(
      through('custom_zibbet_plonk', 'custom_plonk_kind'),
      'equal',
      text(`${NS}:option.custom_plonk_kind_new`),
    ),
    someLine(HIRED),
  );
  const plain = authored(asks(NOTE), asks(PLONK_NAMED));
  const some = authored(asks(NOTE), asks(PLONK_NAMED), asks(NOTE, when));
  const [added, ...none] = moveConditionLines(plain as never, some as never);
  assert.equal(none.length, 0);
  assert.match(
    added!,
    /^Send on Zibbet is refused while “Note” on the record is empty\..* It is asked only when Total is more than CAD 1000 and Plonk: Kind is New and on at least one line of “Zibbet lines” Way is Hired\. Where that cannot be told, it is asked\. Until now it was asked of every record\.$/u,
  );
  const [back] = moveConditionLines(some as never, plain as never);
  assert.match(back!, /now it is asked of every record\.$/u);
  const dear = authored(asks(NOTE), asks(PLONK_NAMED, DEAR()));
  const [line, ...more] = guardAskedLines(plain, dear);
  assert.equal(more.length, 0);
  assert.match(
    line!,
    /It is asked only when on at least one line of “Zibbet lines” Gadget: Worth is more than CAD 50000\. Where that cannot be told, it is asked\. Until now it was asked of every record\.$/u,
  );
});

test('the rows of the form say it, and show it again', () => {
  const values = askedWhenValues(normalized(BASE), ZIBBET);
  const said = (of: string, is: string, a = '', currency = '') => ({
    of,
    is,
    a,
    b: '',
    currency,
  });
  const rows = [
    said(field('custom_zibbet_total'), 'moreThan', '1000', 'CAD'),
    said(`${LINES}/${WAY}`, 'is', 'Hired'),
    said(field('custom_zibbet_note'), 'empty'),
    said(`${LINES}/${WORTH}`, 'moreThan', '50000', 'CAD'),
  ];
  const all = conditionOfRows(rows, 'all', values)!;
  assert.equal(
    conditionWords(all, values),
    'Total is more than CAD 1000 and (on at least one line of “Zibbet lines” Way is Hired and Gadget: Worth is more than CAD 50000) and Note is empty',
  );
  // The two rows of one list became one question about one line.
  assert.equal(all.kind === 'all' && all.terms.length, 3);
  const again = rowsOfCondition(all, values)!;
  assert.deepEqual(conditionOfRows(again.rows, again.match, values), all);
  const any = conditionOfRows(rows, 'any', values)!;
  assert.equal(any.kind === 'any' && any.terms.length, 4);
  assert.deepEqual(
    rowsOfCondition(any, values)?.rows.map(({ of }) => of),
    rows.map(({ of }) => of),
  );
});

test('the assistant and the form write the same change', async () => {
  const offered = customizationTargets(
    normalized(BASE) as never,
  ) as CustomizationTargets;
  const target = offered.guardMoves!.find((one) => one.entityId === ZIBBET)!;
  const action = target.moves.find(({ label }) => label === 'Send')!;
  const when = allOf(TOTAL_ABOVE('1000'), someLine(HIRED));
  const answers = [
    { name: CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: ['guardMove'] } },
    {
      name: DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'guardMove',
        entity: ZIBBET,
        action: action.operationId,
        textGiven: NOTE.field,
        askedWhen: when,
      },
    },
  ];
  const drafted = await draftPatchFromRequest(
    {
      modelId: 'asked-when-scripted',
      next() {
        const answer = answers.shift();
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: 'c' + answer.name, ...answer }] : [],
        });
      },
    },
    'Ask for a note only when a line is hired and it is over 1,000',
    offered,
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted),
  );
  assert.deepEqual(drafted.patch, parsed(asks(NOTE, when)));

  const form = {
    kind: 'guardMove',
    entityId: ZIBBET,
    operationId: action.operationId,
    requires: 'textGiven',
    askedOf: 'some',
  };
  assert.equal(askedOfRecords(target, { ...form, askedOf: '' }), null);
  assert.deepEqual(askedOfRecords(target, { ...form, askedOf: 'every' }), {
    askedWhen: null,
  });
  const page = askedOfRecords(target, form);
  assert.ok(page && 'ask' in page);
  // What was chosen before goes along, and every value can be named.
  assert.match(page.ask, /name="requires" value="textGiven"/u);
  assert.match(page.ask, /Zibbet lines, on a line: Gadget: Worth/u);
  const said = {
    ...form,
    askedSaid: 'yes',
    asked_match: 'all',
    asked_test_1_of: field('custom_zibbet_total'),
    asked_test_1_is: 'moreThan',
    asked_test_1_a: '1000',
    asked_test_1_currency: 'CAD',
    asked_test_2_of: `${LINES}/${WAY}`,
    asked_test_2_is: 'is',
    asked_test_2_a: 'hired',
  };
  assert.deepEqual(askedOfRecords(target, said), { askedWhen: when });
  const empty = askedOfRecords(target, { ...form, askedSaid: 'yes' });
  assert.ok(empty && 'ask' in empty);
  assert.match(empty.ask, /role="alert"/u);
});

test('it is closed for whoever signs in, also where rules on an action are open', () => {
  const plain = parsed(
    asks({ kind: 'linkedIn', link: relation('x'), states: ['Agreed'] }),
  );
  const some = parsed(
    asks(
      { kind: 'linkedIn', link: relation('x'), states: ['Agreed'] },
      TOTAL_ABOVE('1'),
    ),
  );
  const again = parsed(
    asks({ kind: 'linkedIn', link: relation('x'), states: ['Agreed'] }, null),
  );
  const open = new Set(['guardMove', 'changeSet']);
  assert.equal(everyKindOpened(plain, open), true);
  assert.equal(everyKindOpened(some, open), false, 'OUTSIDE-1-A1 closed');
  assert.equal(everyKindOpened(again, open), false);
  assert.equal(partWaits(some, open), false, 'no name opens it');
  // Inside a set no name opens it either, whatever the reader of the set says.
  const inSet = (...patches: readonly object[]) =>
    partWaits({ kind: 'changeSet', patches }, open);
  assert.equal(inSet(SET.signed, SET.beside), false);
  for (const when of [TOTAL_ABOVE('1000'), null])
    assert.equal(
      inSet({ ...SET.signed, askedWhen: when }, SET.beside),
      true,
      'OUTSIDE-1-A1 set',
    );
  // A set of a ready form is admitted by its kinds: it holds none of this.
  const signed = {
    kind: 'guardMove',
    entity: ZIBBET,
    action: 'Send',
    requires: { kind: 'signed', field: field('x') },
  };
  const set = (one: object) =>
    parseCustomizationPatch({
      kind: 'changeSet',
      patches: [one, ZIBBET_DESIGN[0]],
    }).status;
  assert.equal(set(signed), 'parsed');
  assert.equal(set({ ...signed, askedWhen: TOTAL_ABOVE('1') }), 'invalid');
});

test('the assistant reads the shape of a condition once, not at every depth', () => {
  // Written out in full it was more than 800 KB for this one kind.
  const words = describeDrafterKind('guardMove');
  const schema = JSON.stringify(drafterToolSchema(['guardMove']));
  assert.ok(words.length < 20_000, String(words.length));
  assert.ok(schema.length < 30_000, String(schema.length));
  for (const kind of [
    'required',
    'comparison',
    'hasWords',
    'dayOfMonth',
    'someLine',
    'not',
    'all',
    'any',
  ])
    assert.ok(schema.includes(`"const":"${kind}"`), kind);
});
