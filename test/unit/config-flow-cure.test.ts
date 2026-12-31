/**
 * SAY-FLOW-CURE: what the first statements left out, in the check: a new record
 * that lines go into, boxes that a condition or a check of the company keeps
 * filled, who has to be able to read what a check looks at, and for every fault
 * that these statements tell one change that takes it away. Pressed in
 * `config-flow-cure.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ANSWERS_OPEN,
  statedMake,
} from '../../packages/canonical-model/src/config-blocks-flow.js';
import {
  checkConfig,
  together,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import {
  CALENDAR,
  type Need,
} from '../../packages/canonical-model/src/config-contract.js';
import { rows } from '../../packages/canonical-model/src/record-fact.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  asks,
  chest,
  cleaner,
  FAULTS,
  framer,
  inWords,
  joiner,
  movers,
  movesOf,
  shed,
  shedRoles,
} from '../helpers/config-flow-cure.js';
import {
  eachLine,
  eachLinked,
  gathered,
  movedLines,
  oneOfItsOwn,
  stamped,
  undone,
  whatIsShort,
} from '../helpers/config-flow.js';
import {
  asksFor,
  created,
  HEAT_OFF,
  isDue,
  makesAsh,
  NOTE,
  notes,
  saved,
  stoves,
} from '../helpers/config-flow-runs.js';
import {
  check,
  compare,
  designOf,
  entity,
  field,
  operation,
  own,
  role,
  whole,
} from '../helpers/config-made-up.js';
import { flowRelease, type FlowMade } from '../helpers/workflow-flow-world.js';

const READY: CheckInput = {
  companies: [{ name: 'north', setUp: [CALENDAR.id] }],
};
const actOf = (button: string, apart = false) =>
  `${operation(`${button}_generate`)}${apart ? ' apart' : ''}`;
const told = (design: Row, button: string, apart = false, input = READY) =>
  checkConfig(design, input).findings.filter(
    ({ subject }) => subject === actOf(button, apart),
  );
const wrongs = (found: ReturnType<typeof told>) =>
  found.filter(({ answer }) => answer === 'doesNotHold');
const who = (design: Row, act: string) =>
  checkConfig(design, READY)
    .can.filter(({ act: { actId } }) => actId === act)
    .flatMap(({ by }) => by)
    .map((one) => /“(.+)”/u.exec(one)?.[1] ?? one);

// ---------------------------------------------- each fault can be got rid of

for (const { name, button, apart, says, wrong, cure } of FAULTS)
  test(`a fault, and one change that takes it away: ${name}`, () => {
    const found = wrongs(told(designOf(wrong), button, apart));
    assert.ok(
      found.some(({ story }) => says.test(story)),
      found.map(({ story }) => story).join('\n'),
    );
    const cured = designOf('anew' in cure ? cure.anew : [...wrong, ...cure]);
    assert.deepEqual(
      wrongs(told(cured, button, apart)).map(({ story }) => story),
      [],
    );
  });

/** Of each thing that these statements ask and that could be a fault: the test
 * of its cure, or why nobody can be stuck with it. */
const ASKED: readonly (readonly [says: RegExp, cure: string])[] = [
  [/because “.+” makes a line from it$/u, 'a line from an empty box'],
  [
    /^“.+” has to be filled in, because the new .+ needs it$/u,
    'an empty link that the new record needs',
  ],
  [
    /filled in on every line, because each new/u,
    'two lists, with an empty box on each',
  ],
  [
    /^it makes one for each .+ that is/u,
    'linked records of a stage that nothing leads to',
  ],
  [
    /makes it with its lines, and has to be there too/u,
    'its own button is not there in those stages',
  ],
  [
    /is there only when its own condition holds$/u,
    'a condition that keeps the button away wherever it could work',
  ],
  // Customize, or the form, sees to it.
  [
    /needs at least one line/u,
    '- every list has an act of its own that adds a line',
  ],
  [
    /^the lines need a box for/u,
    '- no change of Customize takes a box off a form',
  ],
  [/because the new line is counted in it$/u, '- a ware always has its unit'],
  [
    /^“.+” needs at least one .+ that links here$/u,
    '- a type that somebody makes',
  ],
  [
    /that stands where it began$/u,
    '- the press that it undoes brings it there',
  ],
  [
    /^the record has to stand where/u,
    '- the press that it undoes brings it there',
  ],
  [/only while it is a draft$/u, '- a bill begins as one'],
  [
    /because “.+” gathers by it$/u,
    '- no change of Customize takes a box off a form',
  ],
  // In a test of its own below, for the design itself has to be spoiled first.
  [/^“.+” has to fit what it undoes$/u, 'undo'],
  [/^it has to fit the design, or it rests/u, 'workflows'],
  [/^“.+” needs an? .+$/u, 'workflows'],
  [/^a day is told by the business calendar/u, 'workflows'],
  [/^a yes is taken only where people do not sign in/u, 'workflows'],
];
test('nothing that these statements ask is without a cure, or a reason why it needs none', () => {
  const { authored: hearth } = flowRelease(stoves(true));
  const flows = [
    ...[makesAsh(), notes('a', isDue), asksFor('b', HEAT_OFF)],
    asksFor('c', NOTE),
  ];
  const calledOff = { ...designOf(undone()) } as Row & { stateMachines: Row[] };
  calledOff.stateMachines = calledOff.stateMachines.map((one) => ({
    ...one,
    transitions: rows(one, 'transitions').map(({ meaning, ...move }) => {
      void meaning;
      return move;
    }),
  }));
  const seen = new Set<RegExp>();
  for (const design of [
    designOf([
      ...[...stamped(), ...eachLine(), ...whatIsShort(), ...oneOfItsOwn()],
      ...[...eachLinked(true), ...undone(), ...movedLines(), ...gathered()],
    ]),
    ...[calledOff, designOf(eachLinked(true, true, ['old']))],
    ...[designOf(inWords('link')), designOf(joiner('filled'))],
    { ...hearth, workflows: flows.map(saved) },
  ])
    for (const act of together(design as Row).acts.values())
      for (const { block, says, want } of act.needs) {
        if (!['button', 'made record', 'workflow run'].includes(block))
          continue;
        if (!['filled', 'never', 'stage', 'some', 'holds'].includes(want.kind))
          continue;
        const of = ASKED.filter(([words]) => words.test(says));
        assert.ok(of.length, `${act.label}: ${says}: how is it cured?`);
        for (const [words] of of) seen.add(words);
      }
  const names = new Set(FAULTS.map(({ name }) => name));
  for (const [words, cure] of ASKED) {
    assert.ok(seen.has(words), `nothing asks this any more: ${String(words)}`);
    assert.ok(
      cure.startsWith('- ') ||
        names.has(cure) ||
        /^(?:undo|workflows)$/u.test(cure),
      cure,
    );
  }
});

test('the cure of an undo: the action means again that the work is called off', () => {
  const says = (cancels: boolean) => ({
    ...{ kind: 'extendLifecycle', entity: entity('lamp_paper') },
    ...{ states: [], transitions: [] },
    meanings: [{ action: 'Call off', cancels }],
  });
  const button = 'lamp_lease_undo_lamp_lease_lamp_paper_generate';
  const off = [...undone(), says(false)];
  assert.match(
    wrongs(told(designOf(off), button))[0]!.story,
    /No action calls a Lamp paper off/u,
  );
  assert.deepEqual(wrongs(told(designOf([...off, says(true)]), button)), []);
});

test('the cure of a workflow is the workflow saved again, or a calendar', () => {
  const { authored: hearth } = flowRelease(stoves(true));
  const faults = (one: FlowMade, setUp = [CALENDAR.id, ANSWERS_OPEN.id]) =>
    checkConfig(
      { ...hearth, workflows: [saved(one)] },
      { companies: [{ name: 'north', setUp }] },
    ).findings.filter(
      ({ block, answer }) =>
        block === 'workflow run' && answer === 'doesNotHold',
    ).length;
  const ash = makesAsh();
  assert.equal(faults(ash), 1);
  // A new shed starts it, and the ash is tied to that one.
  assert.equal(
    faults({ ...ash, trigger: { ...created, recordTypeId: entity('shed') } }),
    0,
  );
  assert.equal(faults(asksFor('c', NOTE)), 1);
  assert.equal(faults(notes('c', created)), 0);
  assert.equal(faults(asksFor('b', HEAT_OFF), [CALENDAR.id]), 1);
  assert.equal(faults(notes('b', created), [CALENDAR.id]), 0);
  assert.equal(faults(notes('a', isDue), []), 1);
  assert.equal(faults(notes('a', isDue)), 0);
});

// ------------------------------------------------------------ into a new one

test('lines go into another record, or into a new one: whoever may make one does that', () => {
  const act = actOf(movesOf('chest'));
  const design = designOf([
    ...chest('Chest', { must: true, most: 3 }),
    ...movers('chest'),
  ]);
  assert.deepEqual(told(design, movesOf('chest')), []);
  assert.deepEqual(told(design, movesOf('chest'), true), []);
  assert.deepEqual(who(design, act), [
    'the owner',
    'Admin',
    'Helper',
    'Keeper',
  ]);
  assert.deepEqual(who(design, `${act} apart`), [
    'the owner',
    'Admin',
    'Keeper',
  ]);
  const { needs } = together(design).acts.get(act)!;
  assert.ok(needs.some(({ says }) => /at most 3 .+“Books in it”/u.test(says)));
  // Nobody here may make a chest: another one can take them, and a new one is
  // made by nobody, until a role gets that right.
  const packs = (...more: readonly string[]) =>
    designOf([
      ...chest('Chest', { must: true, most: 3 }),
      role('packer', 'Packer', [
        ...['chest_read', 'chest_update', 'chest_lines_read', ...more],
        ...['chest_lines_create', 'chest_lines_update'],
      ]),
    ]);
  const people = {
    ...READY,
    people: [
      {
        name: 'Lou',
        roles: [{ roleKey: 'packer', companies: 'all' as const }],
      },
    ],
  };
  const nobody = (one: Row, apart: boolean) =>
    wrongs(told(one, movesOf('chest'), apart, people)).filter(
      ({ question }) => question === 'who',
    ).length;
  assert.deepEqual([nobody(packs(), false), nobody(packs(), true)], [0, 1]);
  assert.equal(nobody(packs('chest_create'), true), 0);
});

test('what a new record takes over: every must, what has to be alike, and what the button copies', () => {
  const made = (patches: readonly unknown[], of: string) => {
    const design = designOf(patches);
    const button = rows(design, 'documentGenerations').find(
      ({ operationId }) => operationId === actOf(movesOf(of)),
    )!;
    const [one] = statedMake(design, button)!.apart!.alsoMakes;
    return {
      copies: one!.copies!.map(({ from }) => from).sort(),
      gives: one!.gives,
    };
  };
  const name = [{ to: field('trunk_name') }];
  assert.deepEqual(made(chest('Trunk'), 'trunk'), { copies: [], gives: name });
  for (const how of [{ must: true }, { copies: true }])
    assert.deepEqual(made(chest('Trunk', how), 'trunk'), {
      ...{ copies: [field('trunk_shelf')], gives: name },
    });
  assert.deepEqual(made(movedLines(), 'lamp_box').copies, [
    ...[field('lamp_box_colour'), field('lamp_box_size')],
  ]);
  // A check asks for what is taken over: it is there.
  const design = designOf(chest('Trunk', { checked: true, copies: true }));
  assert.deepEqual(told(design, movesOf('trunk'), true), []);
});

// ------------------------------------------------- what a check keeps filled

test('a check that asks for a box beside one answer only keeps nothing: not known', () => {
  const either = (list: string, box: string) => ({
    ...{ schemaVersion: 'v6', kind: 'any' },
    terms: [
      { schemaVersion: 'v6', kind: 'required', operand: own(`${list}_${box}`) },
      compare(own(`${list}_line_number`), 'lessThan', whole(5)),
    ],
  });
  const design = designOf([
    ...cleaner(),
    check('glass_round_lines', 'either', either('glass_round_lines', 'street')),
  ]);
  const found = told(design, 'glass_round_glass_task');
  assert.ok(found.length);
  assert.ok(found.every(({ answer }) => answer === 'notKnown'));
});

test('a check that is asked at one of two saves keeps nothing', () => {
  const late = asks('glass_round_lines', 'street');
  late.rule.boundOperationIds.pop();
  assert.equal(
    wrongs(told(designOf([...cleaner(), late]), 'glass_round_glass_task'))
      .length,
    1,
  );
  // And one of another box says nothing of this one.
  assert.equal(
    wrongs(
      told(
        designOf([...framer(), asks('frame_job_lines', 'who')]),
        'frame_job_frame_plan',
      ),
    ).length,
    1,
  );
});

// ----------------------------------------------------- who reads, and limits

test('whoever does what a check looks at another record for has to be able to read that', () => {
  const design = designOf([...shed(), ...shedRoles()]);
  for (const act of [
    ...['tool_loan_create', 'tool_loan_action_hand_out'],
    ...['tool_request_tool_loan_generate', 'tool_request_tool_set_generate'],
    'tool_bag_action_shut_it',
  ])
    assert.deepEqual(
      who(design, operation(act)),
      ['the owner', 'Admin', 'Smith'],
      act,
    );
  // An edit asks it only of a change of what is compared, and says so.
  const edit = operation('tool_loan_update');
  assert.deepEqual(who(design, edit), ['the owner', 'Admin', 'Desk', 'Smith']);
  const hint = ({ says, want }: Need) =>
    want.kind === 'limit' && /able to see a Tool/u.test(says);
  assert.ok(together(design).acts.get(edit)!.needs.some(hint));
});

test('a line of a bill says only what whoever gathers may read', () => {
  const act = operation('trip_bills_collect_generate');
  const reads = (design: Row) => {
    const { by } = together(design).acts.get(act)!;
    return (by.kind === 'person' ? by.rights : [])
      .filter(({ to }) => to === 'read')
      .map(({ permissionId }) => permissionId.split('custom_')[1]);
  };
  assert.deepEqual(reads(designOf(gathered(true))), ['trip_bills_read']);
  assert.ok(reads(designOf(inWords('own'))).includes('wick_trip_read'));
  assert.ok(reads(designOf(inWords('link'))).includes('wick_guide_read'));
});

test('a limit beside a check of the company is not known', () => {
  const button = 'shed_list_shed_wish';
  assert.deepEqual(told(designOf(shed()), button), []);
  const [never] = told(designOf(shed(true)), button);
  assert.equal(never?.answer, 'notKnown');
  assert.match(never.story, /has a say in “Needed” too/u);
  // The same of the days of a bill that gathers, and of what a trip comes to.
  const day = (is: string, other: string) =>
    compare(own(`trip_bills_${is}`), 'greaterThan', own(`trip_bills_${other}`));
  const design = designOf([
    ...gathered(true),
    check('trip_bills', 'days', day('from', 'until')),
    check(
      ...(['wick_trip', 'hours'] as const),
      compare(own('wick_trip_hours'), 'lessThan', own('wick_trip_price')),
    ),
  ]);
  const open = together(design)
    .acts.get(operation('trip_bills_collect_generate'))!
    .needs.filter(({ want }) => want.kind === 'open')
    .map(({ says }) => says)
    .join('\n');
  assert.match(open, /“From” may not be after “Until”/u);
  assert.match(open, /no Wick trip may come to less than nothing/u);
});

test('an approval in steps by a condition holds what those read, as one by an amount does', () => {
  const design = structuredClone(designOf(gathered(true)));
  const asked = (approval: unknown) => {
    const one = structuredClone(design);
    const machine = (one.stateMachines as Row[]).find(
      (all) => (all.entity as Row).targetId === entity('wick_trip'),
    )!;
    Object.assign((machine.transitions as Row[])[0]!, { approval });
    return together(one)
      .acts.get(operation('trip_bills_collect_generate'))!
      .needs.some(({ says }) => /somebody said yes to/u.test(says));
  };
  const owner = { approver: { kind: 'owner' } };
  const when = { kind: 'filled', fieldId: field('wick_trip_hours') };
  assert.equal(asked({ inOrder: { steps: [{ ...owner, when }] } }), true);
  assert.equal(asked({ inOrder: { steps: [owner] } }), false);
  assert.equal(asked({ amount: { fieldId: field('wick_trip_price') } }), true);
});
