/**
 * SAY-FLOW: what the making of papers and the workflows state, in the check: a
 * set-up that has everything, and one planted fault for each kind, told by its
 * right name. The types are made up; no code names one. They are pressed in
 * `config-flow.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { World } from '../../packages/canonical-model/src/config-walk.js';
import { ANSWERS_OPEN } from '../../packages/canonical-model/src/config-blocks-flow.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  eachLine,
  eachLinked,
  gathered,
  lampRoles,
  movedLines,
  oneOfItsOwn,
  option,
  stamped,
  returnVisit,
  undone,
  whatIsShort,
} from '../helpers/config-flow.js';
import {
  asksFor,
  comesTo,
  COOL,
  created,
  HEAT_OFF,
  isDue,
  isHot,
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
  fixed,
  operation,
  own,
  relation,
  role,
  stages,
  type,
  whole,
} from '../helpers/config-made-up.js';
import { flowRelease, type FlowMade } from '../helpers/workflow-flow-world.js';

const READY = { companies: [{ name: 'north', setUp: [CALENDAR.id] }] };
/** What is told of a button. */
const told = (design: Row, button: string, input: object = READY) =>
  checkConfig(design, input).findings.filter(
    ({ subject }) => subject === operation(`${button}_generate`),
  );
const says = (found: ReturnType<typeof told>) =>
  found.map(({ answer, of, story }) => `${answer} ${String(of)} ${story}`);

test('a button that makes a record: nothing is found where all is there', () => {
  const design = designOf([
    ...stamped(),
    ...eachLine(),
    ...whatIsShort(),
    ...oneOfItsOwn(),
    ...eachLinked(false),
  ]);
  for (const button of [
    ...['lamp_call_lamp_visit', 'lamp_round_lamp_task'],
    ...['lamp_list_lamp_wish', 'lamp_list_lamp_plan'],
    ...['lamp_need_lamp_work', 'lamp_street_lamp_repair'],
  ])
    assert.deepEqual(says(told(design, button)), [], button);
});

test('a moment that it stamps: not known without a word of the calendar, and a fault without one', () => {
  const design = designOf(stamped());
  const button = 'lamp_call_lamp_visit';
  const [open] = told(design, button, {});
  assert.equal(open?.answer, 'notKnown');
  assert.match(open.story, /business calendar/u);
  const [none] = told(design, button, {
    companies: [{ name: 'north', setUp: [] }],
  });
  assert.equal(none?.answer, 'doesNotHold');
});

test('planted faults: a box that may stay empty, and that the new record cannot do without', () => {
  for (const [patches, button, box, block] of [
    [eachLine(false), 'lamp_round_lamp_task', 'Street', 'button'],
    [whatIsShort(false), 'lamp_list_lamp_plan', 'Who', 'made record'],
    [oneOfItsOwn(false), 'lamp_need_lamp_work', 'has to be', 'made record'],
    [eachLinked(false, false), 'lamp_street_lamp_repair', 'Height', 'button'],
  ] as const) {
    const [first] = told(designOf(patches), button);
    assert.equal(first?.answer, 'doesNotHold', button);
    assert.equal(first.block, block);
    assert.match(first.story, new RegExp(box, 'u'));
  }
});

test('one for each linked record: made as its own button makes it', () => {
  // That one copies lines: one at least has to have some, and one without is
  // left out, which is said and refuses nobody.
  const linked = designOf(eachLinked(true));
  assert.deepEqual(told(linked, 'lamp_street_lamp_repair'), []);
  const makes = together(linked).acts.get(
    operation('lamp_street_lamp_repair_generate'),
  )!;
  assert.ok(
    makes.needs.some(
      ({ want, where }) => want.kind === 'line' && where.at === 'here',
    ),
  );
  assert.match(makes.tells![0]!.says, /without a line to copy is left out/u);
  // And never, where its own button is not there in those stages.
  const apart = told(
    designOf(eachLinked(true, true, ['old'])),
    'lamp_street_lamp_repair',
  );
  assert.ok(
    apart.some(
      ({ answer, story }) =>
        answer === 'doesNotHold' && /in any of the stages/u.test(story),
    ),
    says(apart).join('\n'),
  );
});

test('whoever presses it for all of them holds the right of their own button too', () => {
  const act = together(
    designOf([...eachLinked(true), ...lampRoles()]),
  ).acts.get(operation('lamp_street_lamp_repair_generate'))!;
  assert.ok(act.by.kind === 'person');
  assert.deepEqual(
    act.by.rights.map(({ permissionId, to }) => [
      permissionId.split('custom_')[1],
      to,
    ]),
    [
      ['lamp_street_lamp_repair_generate', 'press'],
      ['lamp_street_read', 'read'],
      ['lamp_post_read', 'read'],
      ['lamp_post_lamp_repair_generate', 'inside'],
    ],
  );
});

test('nothing to make one from: that no act of the design adds a line is told', () => {
  const design = structuredClone(designOf(eachLine()));
  design.operations = (design.operations as Row[]).filter(
    ({ operationId }) => operationId !== operation('lamp_round_lines_create'),
  );
  const [first] = told(design, 'lamp_round_lamp_task');
  assert.equal(first?.answer, 'notKnown');
  assert.equal(first.block, 'made record');
});

test('an answer without a partner is a hint, and an amount somebody said yes to is not known', () => {
  const act = (design: Row) =>
    together(design).acts.get(operation('lamp_call_lamp_visit_generate'))!;
  const partner = ({ says: words }: { says: string }) =>
    /has no partner for/u.test(words);
  assert.ok(!act(designOf(stamped())).needs.some(partner));
  assert.ok(act(designOf(stamped(true))).needs.some(partner));
});

test('an answer that becomes another one is not taken for the same in the checks of the new record', () => {
  const button = 'lamp_call_lamp_visit';
  const design = structuredClone(
    designOf([
      ...stamped(),
      type('Lamp size', [{ label: 'Wide', type: 'number' }]),
      check(
        'lamp_size',
        'wide',
        compare(own('lamp_size_wide'), 'greaterThan', whole(1)),
      ),
    ]),
  );
  // The same check, of the choice of the new record.
  const rule = (design.formulaRules as Row[]).find(({ targetId }) =>
    String(targetId).endsWith('lamp_size'),
  )!;
  Object.assign(rule, {
    targetId: entity('lamp_visit'),
    boundOperationIds: [operation('lamp_visit_create')],
    predicate: compare(
      own('lamp_visit_order'),
      'equal',
      fixed({ kind: 'text', value: option('lamp_visit_order_first') }),
    ),
  });
  const found = told(design, button);
  assert.deepEqual(
    found.map(({ answer }) => answer),
    ['notKnown'],
    says(found).join('\n'),
  );
});

const { authored: hearth } = flowRelease(stoves(true));
const OPEN = {
  companies: [{ name: 'north', setUp: [CALENDAR.id, ANSWERS_OPEN.id] }],
};
/** What the check says of these workflows beside what stands in their code. */
const toldOf = (
  all: readonly FlowMade[],
  input: CheckInput = OPEN,
  design = hearth,
) => {
  const { findings, types, ways } = checkConfig(
    { ...design, workflows: all.map(saved) },
    input,
  );
  const own = findings.filter(({ block }) => block === 'workflow run');
  return {
    ...{ types, ways, own },
    faults: own.filter(({ answer }) => answer === 'doesNotHold'),
    words: own.map(({ story }) => story).join('\n'),
  };
};

test('a workflow: what stands in its own code is not known, and nothing else is told of one that fits', () => {
  for (const one of [
    notes('a', created),
    notes('b', comesTo('cold')),
    notes('c', isDue),
    notes('d', isHot),
    asksFor('e', HEAT_OFF),
  ]) {
    const { own, faults, types, ways } = toldOf([one]);
    assert.deepEqual([own.length, faults.length], [1, 0], one.workflowId);
    assert.equal(types.get(entity('stove')), 'notKnown');
    // Nobody presses a workflow: no way of the check goes over one.
    assert.ok(
      [...ways.values()]
        .flat(2)
        .every(({ act }) => act.block !== 'workflow run'),
    );
  }
});

test('planted faults of a workflow: a link to another record, no calendar, closed answers', () => {
  const ash = toldOf([makesAsh()]);
  assert.match(ash.faults[0]!.story, /“New Ash” needs a Shed/u);
  assert.equal(ash.types.get(entity('stove')), 'doesNotHold');
  const without = { companies: [{ name: 'north', setUp: [] }] };
  assert.match(
    toldOf([notes('c', isDue)], without).faults[0]!.story,
    /without one it never starts/u,
  );
  assert.match(
    toldOf([asksFor('e', HEAT_OFF)], without).faults[0]!.story,
    /people do not sign in/u,
  );
});

test('planted faults of a workflow: what starts it is gone, and an act that it may not propose', () => {
  const nowhere = toldOf([notes('b', comesTo('molten'))]);
  assert.match(nowhere.faults[0]!.story, /No action brings a Stove/u);
  // A new record is made by the workflow itself, or by a button.
  const makes = toldOf([asksFor('e', NOTE)]);
  assert.match(makes.faults[0]!.story, /cannot propose/u);
});

test('what a proposed act asks for is filled in beside the yes', () => {
  const asked = (design: Row) =>
    [
      ...together({ ...design, workflows: [saved(asksFor('f', COOL))] }).acts,
    ].flatMap(([, { block, needs }]) =>
      block === 'workflow run'
        ? needs.filter(({ says }) => /beside “Say yes”/u.test(says))
        : [],
    );
  assert.deepEqual(
    asked(hearth).map(({ says, refusal }) => `${says} ${String(refusal)}`),
    [
      '“Why” has to be filled in beside “Say yes”, because “Cool” asks for it MODULE_REQUIRED_FIELD_MISSING',
    ],
  );
  assert.deepEqual(toldOf([asksFor('f', COOL)]).faults, []);
  // One that may stay empty is refused by nobody.
  assert.deepEqual(asked(flowRelease(stoves()).authored), []);
});

test('whoever says yes has to hold the act and every read of the workflow together', () => {
  const people = (...all: readonly (readonly string[])[]): CheckInput => ({
    ...OPEN,
    people: all.map((_, at) => ({
      name: `P${String(at)}`,
      roles: [{ roleKey: `r${String(at)}`, companies: 'all' as const }],
    })),
  });
  const holds = [['stove_action_heat_off'], ['stove_read']] as const;
  const withRoles = (all: readonly (readonly string[])[]) =>
    flowRelease([
      ...stoves(),
      ...all.map((rights, at) =>
        role(`r${String(at)}`, `Role ${String(at)}`, rights),
      ),
    ]).authored;
  const one = [asksFor('e', HEAT_OFF, { read: true })];
  const apart = toldOf(one, people(...holds), withRoles(holds));
  assert.ok(
    apart.faults.some(({ question }) => question === 'who'),
    apart.words,
  );
  const both = [holds.flat()];
  assert.deepEqual(
    toldOf(one, people(...both), withRoles(both)).faults.map(
      ({ story }) => story,
    ),
    [],
  );
});

test('a workflow that a value starts, and that makes such a record itself, may start again', () => {
  const again = {
    ...notes('c', isDue),
    grants: { operations: [operation('stove_create')], queries: [] },
  };
  assert.match(
    toldOf([again]).words,
    /whether what “c” makes starts it again/u,
  );
});

test('a generated record occupies its place according to its current stage', () => {
  const owner = 'lamp_plan';
  const moves = stages(
    owner,
    ['New', 'Planned', 'Plan'],
    ['Planned', 'New', 'Restart'],
    ['Planned', 'Stopped', 'Cancel'],
    ['Stopped', 'Planned', 'Bring back'],
    ['Planned', 'Over', 'Finish'],
    ['New', 'Over', 'Abandon'],
    ['New', 'Refused', 'Refuse'],
    ['Planned', 'Withdrawn', 'Withdraw'],
  );
  const design = designOf([
    type('Lamp plan'),
    {
      ...moves,
      transitions: moves.transitions.map((move) => ({
        ...move,
        ...(['Restart', 'Cancel', 'Abandon', 'Withdraw'].includes(move.label)
          ? { cancels: true }
          : {}),
      })),
    },
  ]);
  const stage = (input: Row, label: string) => {
    const states = together(input).stages.get(entity(owner))!.states;
    return states.find((one) => one.label === label)!;
  };
  // A return to New and a stage with both kinds of entry still count.
  for (const name of ['New', 'Planned', 'Over', 'Refused'])
    assert.equal(stage(design, name).calledOff, undefined, name);
  // A cancelled stage frees it even with a way out. Bringing it back holds it again.
  for (const name of ['Stopped', 'Withdrawn'])
    assert.equal(stage(design, name).calledOff, true, name);
  const blocked = { value: stage(design, 'Refused').stateId, role: 'blocked' };
  const shown = { list: { columns: [{ statusRoles: [blocked] }] } };
  const mark = (extra: Row) => ({
    ...design,
    surfaces: [...(design.surfaces as Row[]), extra],
  });
  assert.equal(stage(mark(shown), 'Refused').calledOff, true);
  assert.equal(
    stage(mark({ ...shown, lifecycle: 'retired' }), 'Refused').calledOff,
    undefined,
  );
  const retired = {
    ...design,
    operations: (design.operations as Row[]).map((op) =>
      op.operationId === operation('lamp_plan_action_finish')
        ? { ...op, lifecycle: 'retired' }
        : op,
    ),
  };
  assert.equal(stage(retired, 'Over').calledOff, true);
});

test('a return visit can be replaced when cancelled, or order its own return', (t) => {
  // Observe the walk the checker actually made. The report only shows the first
  // way to use each button, so a second press has to be tried on that walk.
  const run = t.mock.method(World.prototype, 'run');
  const owner = entity('lamp_visit');
  checkConfig(designOf(returnVisit()), READY);
  const world = run.mock.calls
    .map((call) => call.this as World)
    .findLast((one) => one.entityId === owner)!;
  assert.ok(world);
  let state = world.reached[0]!.state;
  const step = (n: number, label: string) => {
    const act = world.ground.of.get(owner)!.find((one) => one.label === label)!;
    const ways: (string | undefined)[] = [];
    world.tries(state, n, act, (edge) => {
      if (!ways.length) state = edge.state;
      ways.push(edge.why);
    });
    return ways;
  };
  for (const act of ['New Lamp visit', 'Prepare', 'Visit again'])
    assert.deepEqual(step(0, act), [undefined], act);
  assert.deepEqual(step(0, 'Visit again'), []);
  assert.deepEqual(step(1, 'Call off'), [undefined]);
  assert.deepEqual(step(0, 'Visit again'), [undefined]);
  assert.deepEqual(step(0, 'Visit again'), []);
  assert.deepEqual(step(1, 'Prepare'), [undefined]);
  // Being made by the first visit is not a refusal of the next visit.
  // Whether it can be followed depends on how far the walk goes.
  const third = step(1, 'Visit again');
  assert.equal(third.length, 1);
  if (world.slots.length < 3) assert.match(third[0]!, /not followed/u);
});

test('a button that undoes a press: what it calls off, and by whom; only what that press made counts', () => {
  const design = designOf(undone());
  for (const [button, rights] of [
    ['lamp_lease_undo_lamp_lease_lamp_paper_generate', ['lamp_paper']],
    [
      'lamp_loan_undo_lamp_loan_action_hand_over',
      ['lamp_key', 'lamp_loan_action_not_yet'],
    ],
  ] as const) {
    const found = told(design, button);
    assert.deepEqual(
      found.map(({ answer, block }) => `${answer} ${block}`),
      [],
      says(found).join('\n'),
    );
    const { by } = together(design).acts.get(operation(`${button}_generate`))!;
    const inside = (by.kind === 'person' ? by.rights : [])
      .filter(({ to }) => to === 'inside')
      .map(({ permissionId }) => permissionId.split('custom_')[1]);
    assert.deepEqual(inside, [
      `${rights[0]}_action_call_off`,
      ...rights.slice(1),
    ]);
  }
  // The way goes over the press: a paper made by hand would not do.
  assert.deepEqual(
    checkConfig(design, READY)
      .ways.get(entity('lamp_lease'))!
      .map((way) => way.map(({ act }) => act.label))
      .find((way) => way.at(-1) === 'Undo papers'),
    ['New Lamp lease', 'New Parts', 'Write papers', 'Undo papers'],
  );
  assert.deepEqual(
    checkConfig(design, READY)
      .ways.get(entity('lamp_loan'))!
      .map((way) => way.map(({ act }) => act.label))
      .find((way) => way.at(-1) === 'Undo it'),
    ['New Lamp loan', 'Hand over', 'Undo it'],
  );
});

test('planted faults: nothing calls off what a press made any more, and lines nobody may edit', () => {
  const design = structuredClone(designOf([...undone(), ...movedLines()]));
  for (const machine of design.stateMachines as Row[])
    for (const move of machine.transitions as Row[])
      if (JSON.stringify(move).includes('lamp_paper')) delete move.meaning;
  const [off] = told(design, 'lamp_lease_undo_lamp_lease_lamp_paper_generate');
  assert.equal(off?.answer, 'doesNotHold');
  assert.match(off.story, /No action calls a Lamp paper off/u);
  design.operations = (design.operations as Row[]).filter(
    ({ operationId }) => operationId !== operation('lamp_box_lines_update'),
  );
  const [stay] = told(design, 'lamp_box_move_lamp_box_lines');
  assert.equal(stay?.answer, 'doesNotHold');
  assert.match(stay.story, /cannot be edited/u);
});

test('lines that go to another record: nothing is found, but where something may stand on them', () => {
  const button = 'lamp_box_move_lamp_box_lines';
  assert.deepEqual(says(told(designOf(movedLines()), button)), []);
  const design = structuredClone(
    designOf([...movedLines(), ...eachLine()]),
  ) as Row & { documentGenerations: Row[] };
  // Another button of the box takes over the very same lines.
  const hand = design.documentGenerations.find(
    ({ label }) => label === 'Hand out',
  )!;
  hand.sourceEntityId = entity('lamp_box');
  Object.assign(hand.target as Row, {
    perLine: { relationId: relation('lamp_box_lines_parent') },
  });
  const found = told(design, button);
  assert.ok(
    found.some(({ story }) => /something stands on stays/u.test(story)),
    says(found).join('\n'),
  );
});

test('a bill that gathers: what it asks of itself is stated, and what it finds is not known', () => {
  const button = 'trip_bills_collect';
  const design = designOf(gathered(true));
  const found = told(design, button);
  assert.deepEqual(
    found.map(({ answer }) => answer),
    ['notKnown'],
    says(found).join('\n'),
  );
  assert.match(found[0]!.story, /on no bill yet/u);
  const says_ = (act: string, from = design) =>
    together(from)
      .acts.get(operation(act))!
      .needs.map((need) => need.says)
      .join('\n');
  // On an issued one its days cannot be typed any more, and nobody asks for them.
  const draft = 'northstar.app:state.custom_trip_bills_draft';
  for (const need of together(design).acts.get(operation(`${button}_generate`))!
    .needs)
    if (need.want.kind === 'filled')
      assert.deepEqual(need.whileIn, [draft], need.says);
  // One that may stay empty stops the press for all of them.
  assert.doesNotMatch(says_(`${button}_generate`), /stops “Gather trips”/u);
  assert.match(
    says_(`${button}_generate`, designOf(gathered())),
    /a Wick trip without a “Hours” stops “Gather trips” for all of them/u,
  );
  // And what it gathered is kept on both sides.
  assert.match(says_('trip_bills_action_issue'), /has to be as it was then/u);
  for (const act of ['update', 'archive', 'action_reopen'])
    assert.match(says_(`wick_trip_${act}`), /keeps what it was billed by/u);
  assert.doesNotMatch(says_('wick_trip_action_finish'), /was billed by/u);
});

test('planted faults: a bill that gathers and is none, and a day that no form of it shows', () => {
  const button = 'trip_bills_collect';
  const none = structuredClone(designOf(gathered(true)));
  none.openItems = [];
  const [is] = told(none, button);
  assert.equal(is?.answer, 'doesNotHold');
  assert.match(is.story, /is no bill/u);
  const hidden = structuredClone(designOf(gathered(true)));
  const query = (hidden.queries as Row[]).find(
    ({ sourceEntity, queryType }) =>
      (sourceEntity as Row).targetId === entity('trip_bills') &&
      queryType === 'get',
  )!;
  for (const surface of hidden.surfaces as Row[])
    if ((surface.dataSource as Row | undefined)?.targetId === query.queryId)
      surface.form = {
        ...(surface.form as Row),
        omit: [field('trip_bills_from')],
      };
  const box = told(hidden, button).find(
    ({ answer }) => answer === 'doesNotHold',
  );
  assert.match(String(box?.story), /“From” has to be filled in/u);
});
