/**
 * SETUP-CHECK-5: a box that is closed is asked for what closes it. The designs of
 * the fourth reader, each beside its twin, and every way in which a box can be
 * closed on made-up types: the stage, a yes that was given, a line that somebody
 * else made, a record that is kept, a check that never passes there, fixed once,
 * worked out. `config-ways.proof.ts` presses what reads “nothing found”.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  HINT_KINDS,
  type Finding,
  type Hint,
} from '../../packages/canonical-model/src/config-check.js';
import { conditionsCan } from '../../packages/canonical-model/src/config-condition.js';
import {
  dropConfigBlock,
  met,
  registerConfigBlock,
} from '../../packages/canonical-model/src/config-contract.js';
import {
  button,
  check,
  compare,
  designOf,
  entity,
  field,
  fixed,
  lines,
  link,
  operation,
  own,
  relation,
  role,
  stages,
  type,
  V,
  waits,
  whole,
} from '../helpers/config-made-up.js';
import { FOURTH } from '../helpers/config-reader-four.js';
import {
  choice,
  f,
  given,
  over,
  sets,
  stageOf,
  state,
  step,
  text,
} from '../helpers/config-reader-three.js';

const said = ({ answer, question, block }: Finding) =>
  `${answer} ${question} ${block}`;
type Told = readonly [what: string, act: string];
interface Expected {
  /** What stands against it, and at which act; none: nothing is found. */
  readonly wrong?: Told;
  readonly right?: Told;
  /** Said beside it, of the wrong one or of the right one. */
  readonly hint?: readonly [Hint['kind'], act: string];
  readonly rightHint?: readonly [Hint['kind'], act: string];
}
const NOT_KNOWN = 'notKnown open';
const EXPECTED: Readonly<Record<string, Expected>> = {
  U01: { hint: ['onlyArchive', 'contract_action_start'] },
  U02: { wrong: ['doesNotHold what rule', 'parcel_action_load'] },
  U03: { hint: ['neverThere', 'stay_update'] },
  U04: { wrong: ['doesNotHold when kept while', 'booking_set_room'] },
  U05: { wrong: ['doesNotHold when kept while', 'job_service_generate'] },
  // Right by the ruling: a line may be there without an answer.
  U06: {
    wrong: ['doesNotHold when condition linesIn', 'order_action_send'],
    right: ['doesNotHold marked condition linesIn', 'order_action_send'],
  },
  U07: {
    wrong: ['doesNotHold when condition textGiven', 'request_action_order'],
    rightHint: ['fillIn', 'request_action_agree'],
  },
  U08: {
    wrong: ['doesNotHold when condition linkedHereIn', 'pupil_action_leave'],
    rightHint: ['nobodyHere', 'diploma_create'],
  },
  U09: { wrong: ['doesNotHold when stage', 'exchange_action_swap'] },
  // CHECK-JOIN-2: following the card's own renewal needs one more
  // card than this walk has. Keep the separate ending hint too.
  U10: {
    wrong: [`${NOT_KNOWN} button`, 'card_card_generate'],
    right: [`${NOT_KNOWN} button`, 'card_card_generate'],
    hint: ['onlyArchive', 'card_action_end'],
  },
  // Right by the ruling: an order can be made without that line.
  U11: {
    wrong: ['doesNotHold when rule', 'parcel_action_arrive'],
    right: [
      'doesNotHold marked condition linkedActive',
      'parcel_action_arrive',
    ],
  },
  U12: {
    wrong: [`${NOT_KNOWN} rule`, 'party_create'],
    right: [`${NOT_KNOWN} rule`, 'party_create'],
  },
  V01: { hint: ['neverThere', 'job_service_generate'] },
  V02: { wrong: ['doesNotHold what rule', 'part_action_pass_as_fine'] },
  V03: { wrong: ['doesNotHold when condition linesIn', 'order_action_send'] },
  // A hint about Archive stands beside it, and hides it no more.
  V04: {
    wrong: [`${NOT_KNOWN} the check`, 'visit'],
    right: [`${NOT_KNOWN} the check`, 'visit'],
    hint: ['onlyArchive', 'visit_action_finish'],
  },
  V05: { wrong: ['doesNotHold when kept while', 'fitting_action_fit'] },
};
const about = (subject: string, act: string) =>
  subject === operation(act) || subject === entity(act);
test('the fourth reader’s designs: each is told by its name, and its twin is not called wrong', async (t) => {
  assert.deepEqual(
    FOURTH.map(({ key }) => key.slice(0, 3)),
    Object.keys(EXPECTED),
  );
  for (const design of FOURTH)
    for (const which of ['wrong', 'right'] as const)
      await t.test(`${design.key} (${which})`, () => {
        const expected = EXPECTED[design.key.slice(0, 3)]!;
        const report = checkConfig(...design[which]());
        const told = expected[which];
        const holds = design.types.every(
          (one) => report.types.get(entity(one)) === 'holds',
        );
        const own = report.findings.filter(({ subject }) =>
          subject.includes('custom_'),
        );
        assert.equal(holds, told === undefined, JSON.stringify(own));
        if (told)
          assert.ok(
            own.some(
              (one) => said(one) === told[0] && about(one.subject, told[1]),
            ),
            JSON.stringify(own.map((one) => [said(one), one.subject])),
          );
        const hint = which === 'wrong' ? expected.hint : expected.rightHint;
        if (hint)
          assert.ok(
            report.hints.some(
              ({ kind, subject }) =>
                kind === hint[0] && about(subject, hint[1]),
            ),
            JSON.stringify(report.hints),
          );
      });
});

test('a hint has a kind out of a short list, and what weighs most comes first', () => {
  const kinds = Object.keys(HINT_KINDS);
  assert.deepEqual(kinds.slice(0, 2), ['onlyArchive', 'neverThere']);
  for (const { wrong, right } of FOURTH)
    for (const made of [wrong(), right()]) {
      const at = checkConfig(...made).hints.map(({ kind }) =>
        kinds.indexOf(kind),
      );
      assert.ok(!at.includes(-1));
      assert.deepEqual(
        at,
        [...at].sort((a, b) => a - b),
      );
    }
});

const decimal = (value: string) => ({
  ...{ kind: 'decimal', value, precision: 38, scale: 18 },
  ...{ currency: null, unit: null },
});
test('a box takes only so many digits and letters: what it cannot say is no case of it', () => {
  const can = (
    operator: string,
    scalar: Record<string, unknown>,
    size: Record<string, unknown>,
  ) => {
    const answer = conditionsCan(
      [
        {
          predicate: compare(own('jar_size'), operator, fixed(scalar)),
          strict: true,
        },
      ],
      () => ({ empty: true, filled: met('box'), ...size }),
    );
    assert.notEqual(answer.can, 'tooMany');
    return [
      answer.can,
      'example' in answer ? answer.example?.[field('jar_size')] : undefined,
    ];
  };
  const digits = (precision: number, scale: number) => ({
    digits: { precision, scale },
  });
  assert.deepEqual(can('greaterThan', decimal('999.99'), digits(5, 2)), [
    'never',
    undefined,
  ]);
  assert.deepEqual(can('greaterThan', decimal('999.98'), digits(5, 2)), [
    'surely',
    '999.99',
  ]);
  // Far past its end, and what lies between two that can be said.
  assert.equal(can('lessThan', decimal('5000'), digits(5, 2))[0], 'surely');
  assert.equal(can('lessThan', decimal('-5000'), digits(5, 2))[0], 'never');
  assert.equal(can('equal', decimal('0.005'), digits(5, 2))[0], 'never');
  assert.equal(can('equal', decimal('0.005'), digits(5, 3))[0], 'surely');
  assert.equal(can('greaterThan', decimal('0.005'), digits(5, 2))[0], 'surely');
  // A text that is longer than its box is never typed there.
  const word = { kind: 'text', value: 'longer than four' };
  assert.equal(can('equal', word, { longest: 4 })[0], 'never');
  assert.equal(can('equal', word, { longest: 40 })[0], 'surely');
  assert.equal(can('notEqual', word, { longest: 1 })[0], 'surely');
});

/** A lid is Loose, then Tight; its Seal is asked for by “Ship”. */
const lids = (...more: Record<string, unknown>[]) =>
  designOf([
    type('Shelf'),
    stages('shelf', ['Open', 'Full', 'Fill']),
    type('Lid', [f('text', 'Seal')]),
    link('lid', 'Shelf', 'shelf', true),
    stages('lid', ['Loose', 'Tight', 'Tighten'], ['Tight', 'Gone', 'Ship']),
    waits('lid', 'Ship', { kind: 'textGiven', field: field('lid_seal') }),
    ...more,
  ]);
const ship = (design: ReturnType<typeof lids>) => {
  const { hints, findings } = checkConfig(design);
  const mine = <T extends { readonly subject: string }>(all: readonly T[]) =>
    all.filter(({ subject }) => subject === operation('lid_action_ship'));
  return {
    fillIn: mine(hints).some(({ kind }) => kind === 'fillIn'),
    fault: mine(findings).some(({ answer }) => answer === 'doesNotHold'),
  };
};
test('“fill it in there” is told only where the box is open there, whatever closes it', () => {
  assert.deepEqual(ship(lids()), { fillIn: true, fault: false });
  const never = { fillIn: false, fault: true };
  // The record is kept as it is while its shelf is full.
  const kept = (...named: string[]) => ({
    ...{ kind: 'declareKeptWhile', entity: entity('lid') },
    link: relation('lid_shelf'),
    linkedStates: [state('shelf', 'full')],
    states: [state('lid', 'tight')],
    actions: named,
  });
  const goes = `northstar.app:transition.custom_lid_`;
  assert.deepEqual(
    ship(lids(kept(`${goes}tighten`, `${goes}ship`))),
    never,
    'kept while',
  );
  // A check at its save that does not pass any more once the shelf is full.
  const open = compare(
    over('lid_shelf', stageOf('shelf')),
    'equal',
    text(state('shelf', 'open')),
  );
  assert.deepEqual(
    ship(
      lids({
        ...check('lid', 'shelf', {
          ...V,
          kind: 'all',
          terms: [given('lid_name'), open],
        }),
        whenThen: true,
      }),
    ),
    never,
    'a check at the save',
  );
});
test('what stands in a closed box was saved before the press, and is not asked again after it', () => {
  const [design] = FOURTH.find(({ key }) => key.startsWith('U03'))!.right();
  const { types, findings } = checkConfig(design);
  assert.equal(types.get(entity('stay')), 'holds');
  assert.ok(
    !findings.some(
      ({ answer, subject }) =>
        answer === 'doesNotHold' && subject.includes('custom_'),
    ),
  );
});

const written = (...more: Record<string, unknown>[]) => {
  const report = checkConfig(
    designOf([
      type('Tank', [
        f('exactDecimal', 'Used', false, { precision: 8, scale: 2 }),
        f('text', 'Left'),
      ]),
      stages('tank', ['Asked', 'Agreed', 'Agree']),
      type('Trip'),
      link('trip', 'Tank', 'tank', true),
      stages('trip', ['Planned', 'Driven', 'Drive']),
      waits('trip', 'Drive', {
        kind: 'linkedIn',
        link: relation('trip_tank'),
        states: ['Agreed'],
      }),
      step(
        'trip',
        'Drive',
        'trip_tank',
        'tank_update',
        sets('tank_left', 'no'),
      ),
      ...more,
    ]),
  );
  return report.findings.filter(
    ({ subject, answer }) =>
      subject === operation('trip_action_drive') && answer === 'doesNotHold',
  );
};
test('a step that writes is refused for whatever refuses an edit there', () => {
  assert.deepEqual(written(), []);
  // What the system works out nobody writes.
  const [worked] = written({
    ...{ kind: 'addDerivedValue', schemaVersion: 'v6' },
    entity: entity('tank'),
    value: {
      ...{ kind: 'derived', fieldId: field('tank_left') },
      expression: {
        kind: 'conditional',
        when: {
          ...{ kind: 'compare', operator: 'greaterThan' },
          left: { kind: 'field', fieldId: field('tank_used') },
          right: { kind: 'decimalLiteral', value: '5' },
        },
        then: { kind: 'textLiteral', value: 'no' },
        else: { kind: 'textLiteral', value: 'yes' },
      },
    },
  });
  assert.match(worked!.story, /The system fills that in by itself/u);
  // What a yes went by stays as it was agreed.
  const by = compare(own('tank_left'), 'equal', text('much'));
  const [agreed] = written(
    role('keeper', 'Keeper', ['tank_read']),
    {
      ...{ kind: 'requireApproval', entity: entity('tank'), action: 'Agree' },
      inOrder: {
        steps: [{ approver: { kind: 'role', roleKey: 'keeper' }, when: by }],
      },
    },
    role('keeper', 'Keeper', ['tank_read', 'tank_approve_agree']),
  );
  assert.match(agreed!.story, /“Left” stays as it is there/u);
});

test('a button that copies: what the new record asks is filled in before, on the way too', () => {
  const report = checkConfig(
    designOf([
      type('Cask', [f('number', 'Litres'), f('text', 'Mark')]),
      stages('cask', ['Laid', 'Drawn', 'Draw']),
      type('Bottle', [f('number', 'Litres', true), f('text', 'Mark')]),
      link('bottle', 'Cask', 'cask', true),
      check(
        'bottle',
        'small',
        compare(own('bottle_litres'), 'lessThan', whole(5)),
      ),
      check('bottle', 'mark', given('bottle_mark')),
      button('cask', 'Fill a bottle', 'bottle', 'cask', [
        ['name', 'name'],
        ['litres', 'litres'],
        ['mark', 'mark'],
      ]),
      {
        kind: 'addLinkedStep',
        entity: entity('cask'),
        action: 'Draw',
        operation: operation('cask_bottle_generate'),
      },
    ]),
  );
  for (const one of ['cask', 'bottle'])
    assert.equal(report.types.get(entity(one)), 'holds');
  const [first] = report.ways
    .get(entity('cask'))!
    .filter((way) => way.some(({ act }) => act.label === 'Draw'));
  assert.equal(first![0]!.values[field('cask_litres')], '4');
  assert.equal(first![0]!.values[field('cask_mark')], true);
});

test('another one that says the same may leave: then it is no wait for ever', () => {
  const start = (...moves: (readonly [string, string, string])[]) =>
    checkConfig(
      designOf([
        type('Berth'),
        type('Boat'),
        link('boat', 'Berth', 'berth', true),
        stages('boat', ['Away', 'Moored', 'Moor'], ...moves),
        waits('boat', 'Moor', {
          kind: 'noOther',
          same: [relation('boat_berth')],
          states: ['Moored'],
        }),
      ]),
    ).hints.some(
      ({ kind, subject }) =>
        kind === 'onlyArchive' && subject === operation('boat_action_moor'),
    );
  assert.ok(start());
  assert.ok(!start(['Moored', 'Away', 'Cast off']));
});

test('a line of a record that is kept: a need on where records stand closes its boxes too', () => {
  // As packet KIND-1 states it (`kept lines`): no stage of the line itself, but
  // of the record it stands on, and of the one that record links to.
  const design = designOf([
    type('Deal'),
    stages('deal', ['Open', 'Agreed', 'Agree']),
    type('Order'),
    link('order', 'Deal', 'deal', true),
    lines('order', 'Goods', [
      f('text', 'Article', true),
      choice('State', ['Packed', 'Missing']),
    ]),
    stages('order', ['New', 'Sent', 'Send']),
    waits('order', 'Send', {
      kind: 'linkedIn',
      link: relation('order_deal'),
      states: ['Agreed'],
    }),
    waits('order', 'Send', {
      kind: 'linesIn',
      lines: relation('order_lines_parent'),
      field: field('order_lines_state'),
      answers: ['Packed'],
    }),
  ]);
  const outside = (links: readonly string[], of: string, stage: string) =>
    compare(
      { ...V, kind: 'path', relationIds: links, fieldId: stageOf(of) },
      'notEqual',
      text(state(of, stage)),
    );
  const up = relation('order_lines_parent');
  const stuck = () =>
    checkConfig(design).findings.some(
      ({ subject, question, story }) =>
        subject === operation('order_action_send') &&
        question === 'when' &&
        /When “State” is empty, that never comes any more/u.test(story),
    );
  assert.ok(!stuck());
  registerConfigBlock({
    block: 'a made-up kept line',
    reads: { stateMachines: 'madeUp' },
    states: () => ({
      needs: ['create', 'update', 'archive'].map((does) => ({
        actId: operation(`order_lines_${does}`),
        need: {
          ...{ block: 'a made-up kept line', where: { at: 'own' } as const },
          says: 'the lines stay as they are while the deal is agreed',
          want: {
            ...{ kind: 'holds' as const, strict: false },
            predicate: {
              ...{ ...V, kind: 'any' },
              terms: [
                outside([up], 'order', 'new'),
                outside([up, relation('order_deal')], 'deal', 'agreed'),
              ],
            },
          },
          ...{ otherwise: 'refuse' as const, cure: 'Change them before.' },
        },
      })),
    }),
  });
  try {
    assert.ok(stuck());
  } finally {
    dropConfigBlock('a made-up kept line');
  }
});
