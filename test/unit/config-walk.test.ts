/**
 * SETUP-CHECK-4: one walk of a small world. The designs of the third reader, each
 * beside its twin: told by its name, not known, or with a way that can be pressed
 * (`config-ways.proof.ts` presses every one). Every type is made up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  type ConfigReport,
  type Finding,
} from '../../packages/canonical-model/src/config-check.js';
import { met } from '../../packages/canonical-model/src/config-contract.js';
import { stateFieldIdOf } from '../../packages/canonical-model/src/record-fact.js';
import {
  button,
  check,
  compare,
  designOf,
  entity,
  fixed,
  id,
  link,
  MADE_UP,
  operation,
  own,
  relation,
  stages,
  type,
  V,
  waits,
} from '../helpers/config-made-up.js';
import {
  DESIGNS,
  lockedStages,
  sets,
  step,
  type Made,
} from '../helpers/config-reader-three.js';
import { PAIRS } from '../helpers/config-reader.js';

const said = ({ answer, question, block }: Finding) =>
  `${answer} ${question} ${block}`;
const ARCHIVE = /only Archive is left/u;
const OPEN = 'notKnown open';
interface Told {
  /** What is told of the wrong one, and at which act. */
  readonly wrong?: readonly [told: string, act: string];
  /** It works on one way, or only Archive leads on: what is said beside it. */
  readonly hint?: readonly [act: string, story: RegExp];
  /** It works: every act of it is done on a way that is given. */
  readonly works?: true;
  /** Customize takes it from nobody. */
  readonly refused?: true;
  /** What stands against the right one, where it is not plainly fine. */
  readonly right?: string;
}
const THIRD: Readonly<Record<string, Told>> = {
  T01: { refused: true },
  // The reader's own mistake: they work.
  ...{ T02: { works: true }, T03: { works: true }, T07: { works: true } },
  T04: { wrong: ['doesNotHold when stage', 'reservation_action_arrive'] },
  // Return goes after somebody has taken the bicycle in by hand.
  T05: { works: true },
  T06: { wrong: ['doesNotHold order rule', 'purchase_create'] },
  T08: {
    wrong: ['doesNotHold marked condition noOther', 'patient_action_register'],
  },
  T09: { wrong: [`${OPEN} button`, 'agreement_work_generate'], right: OPEN },
  T10: { wrong: ['doesNotHold marked rule', 'party_action_confirm'] },
  T11: { wrong: [`${OPEN} rule`, 'feast_lines_create'], right: OPEN },
  T12: { hint: ['parcel_action_send', /“Kind” is Returned.*only Archive/u] },
  T13: { wrong: ['doesNotHold when rule', 'bouquet_action_post'] },
  // A button on the page of a type with lines and stages is not stated yet.
  T14: {
    wrong: ['doesNotHold order rule', 'ticket_lines_action_cook'],
    right: OPEN,
  },
  T15: { hint: ['round_action_close', ARCHIVE] },
  T16: { wrong: [`${OPEN} rule`, 'cupboard_action_order'], right: OPEN },
  T17: { refused: true },
  T18: { wrong: ['doesNotHold where stage', 'renewal_action_renew'] },
  T19: { refused: true },
  T20: { wrong: ['doesNotHold marked approval', 'arrival_action_receive'] },
  T21: { hint: ['load_action_send', ARCHIVE] },
  T22: {
    hint: [
      'task_action_finish',
      /refused while “Kind” is Repair, wherever the other records stand/u,
    ],
  },
  T23: { hint: ['voucher_action_send', /“Gift” is yes.*only Archive/u] },
  P01: {
    wrong: ['doesNotHold marked condition linkedActive', 'order_action_send'],
    right: 'doesNotHold marked',
  },
  P02: { wrong: ['doesNotHold when rule', 'site_action_go_on'] },
  P03: { wrong: ['doesNotHold when stage', 'visit_action_finish'] },
  M01: { wrong: ['doesNotHold when kept while', 'job_part_generate'] },
  M02: { wrong: ['doesNotHold who approval', 'drawing_update'] },
  ...{ R01: {}, R02: {}, R03: {}, R04: {}, R05: {}, R06: {} },
};
const ask = ([design, more]: Made, types: readonly string[]) => {
  const report = checkConfig(design, more);
  const holds = types.every((one) => report.types.get(entity(one)) === 'holds');
  return { report, holds };
};
/** Every type of which nothing was found has ways, on which every act of it is
 * done that somebody can press. */
const waysCover = ({ types, ways, can }: ConfigReport, local: string) => {
  const id = entity(local);
  assert.equal(types.get(id), 'holds');
  const done = new Set(
    ways.get(id)!.flatMap((way) => way.map(({ act }) => act.actId)),
  );
  for (const { act } of can)
    if (act.entityId === id && !act.unasked && act.by.kind === 'person')
      assert.ok(done.has(act.actId), `${act.label} is on no way`);
  for (const way of ways.get(id)!)
    for (const step of way) assert.ok(step.by, `${step.act.label}: by nobody`);
};
test('the third reader’s designs: told by the right name, not known, or a way', async (t) => {
  assert.deepEqual(
    DESIGNS.map(({ key }) => key.slice(0, 3)).sort(),
    Object.keys(THIRD).sort(),
  );
  for (const { key, types, wrong, right } of DESIGNS)
    await t.test(key, () => {
      const told = THIRD[key.slice(0, 3)]!;
      if (told.refused) assert.throws(wrong!);
      else if (wrong) {
        const { report, holds } = ask(wrong(), types);
        const own = report.findings.filter(({ subject }) =>
          subject.includes('custom_'),
        );
        assert.equal(holds, told.wrong === undefined);
        if (told.wrong)
          assert.ok(
            own.some(
              (one) =>
                said(one) === told.wrong![0] &&
                one.subject === operation(told.wrong![1]),
            ),
            JSON.stringify(own.map((one) => [said(one), one.subject])),
          );
        else for (const one of types) waysCover(report, one);
        if (told.hint)
          assert.ok(
            report.hints.some(
              ({ subject, story }) =>
                subject === operation(told.hint![0]) &&
                told.hint![1].test(story),
            ),
            JSON.stringify(report.hints.map(({ story }) => story)),
          );
      }
      const twin = ask(right(), types);
      assert.equal(twin.holds, told.right === undefined);
      for (const one of twin.report.findings.filter((one) =>
        types.some((of) => one.entityId === entity(of)),
      ))
        assert.ok(told.right && said(one).startsWith(told.right), one.story);
      if (twin.holds) for (const one of types) waysCover(twin.report, one);
    });
});

test('the ten small designs: every act of each is on a way that is given', () => {
  for (const { types, patches } of MADE_UP) {
    const report = checkConfig(designOf(patches()));
    for (const one of types) if (one !== 'wick') waysCover(report, one);
  }
});

const permits = (...more: (readonly [string, string, string])[]) =>
  designOf([
    type('Permit'),
    stages('permit', ['Asked', 'Given', 'Give'], ...more),
    type('Dig'),
    link('dig', 'Permit', 'permit', true),
    stages('dig', ['Planned', 'Begun', 'Begin'], ['Begun', 'Done', 'End']),
    waits('dig', 'Begin', {
      kind: 'linkedIn',
      link: relation('dig_permit'),
      states: ['Given'],
    }),
  ]);
test('a way starts with nothing there, and brings the other record along first', () => {
  const [way] = checkConfig(permits()).ways.get(entity('dig'))!;
  assert.deepEqual(
    way!.map(({ act, record }) => `${act.label} | ${record}`),
    [
      'New Permit | Permit',
      'New Dig | Dig',
      'Give | Permit',
      'Begin | Dig',
      'End | Dig',
    ],
  );
  assert.deepEqual(way![1]!.links, { [relation('dig_permit')]: 'Permit' });
});

test('a fault carries the shortest way to the place where it stops', () => {
  const [design] = DESIGNS.find(({ key }) => key.startsWith('T04'))!.wrong!();
  const fault = checkConfig(design).findings.find(
    ({ subject }) => subject === operation('reservation_action_arrive'),
  )!;
  assert.deepEqual(
    fault.way!.map(({ act }) => act.label),
    ['New Table', 'New Reservation', 'Confirm'],
  );
  assert.match(fault.story, /presses “Confirm”\. It is Confirmed now\./u);
});

test('what another person does in between is a step like any other: a permit that ended first', () => {
  const report = checkConfig(permits(['Given', 'Ended', 'End it']));
  assert.equal(report.types.get(entity('dig')), 'holds');
  assert.ok(
    report.hints.some(({ story }) =>
      /“Begin”.* When Permit is Ended, .*only Archive is left/u.test(story),
    ),
  );
});

test('“nothing asks for it” is said in one place, by what was looked at', () => {
  // @ts-expect-error only `whereAsked` says it, and it is handed the needs
  assert.ok(met('notAsked'));
});

/** A saw is lent out and brought back by a job that may name none. */
const saws = () =>
  designOf([
    type('Saw'),
    stages(
      'saw',
      ['Free', 'Out', 'Give out'],
      ['Out', 'Free', 'Take in'],
      ['Free', 'Sold', 'Sell'],
    ),
    type('Job'),
    link('job', 'Saw', 'saw'),
    lockedStages(
      'job',
      ['Begun'],
      ['Planned', 'Begun', 'Begin'],
      ['Begun', 'Done', 'End'],
    ),
    step('job', 'Begin', 'job_saw', 'saw_action_give_out'),
    step('job', 'End', 'job_saw', 'saw_action_take_in'),
  ]);
test('what an earlier act needed is there: only the first one is told', () => {
  const told = checkConfig(saws()).findings.filter(
    ({ question }) => question === 'marked',
  );
  assert.deepEqual(
    told.map(({ subject }) => subject),
    [operation('job_action_begin')],
  );
});

test('what has a record that can be booked is never refused for where it stands; who else frees it is not known', () => {
  const refused = ({ hints }: ConfigReport) =>
    hints.some(({ story }) => /“End”.* When Saw is Sold, that/u.test(story));
  assert.ok(refused(checkConfig(saws())));
  const design = structuredClone(saws()) as {
    operations: Record<string, unknown>[];
    stateMachines: {
      entity: { targetId: string };
      states: { stateId: string; label: string }[];
    }[];
  };
  const machine = design.stateMachines.find(
    ({ entity: of }) => of.targetId === entity('saw'),
  )!;
  design.operations[0]!.booking = {
    resourceEntity: entity('saw'),
    resourceBlocks: {
      fieldId: stateFieldIdOf(machine),
      values: machine.states
        .filter(({ label }) => label === 'Out')
        .map(({ stateId }) => stateId),
    },
  };
  const booked = checkConfig(design);
  assert.ok(!refused(booked));
  assert.ok(
    booked.findings.some(
      ({ subject, answer, block }) =>
        subject === operation('saw_action_take_in') &&
        answer === 'notKnown' &&
        block === 'held',
    ),
  );
});

test('where a step may write is said like where a step may move', () => {
  const report = checkConfig(
    designOf([
      type('Kiln', [{ label: 'Note', type: 'text' }]),
      lockedStages(
        'kiln',
        ['Hot'],
        ['Cold', 'Hot', 'Heat'],
        ['Hot', 'Cold', 'Cool'],
      ),
      type('Batch'),
      link('batch', 'Kiln', 'kiln', true),
      stages('batch', ['Laid', 'Fired', 'Fire'], ['Laid', 'Broken', 'Break']),
      step(
        'batch',
        'Fire',
        'batch_kiln',
        'kiln_update',
        sets('kiln_note', 'x'),
      ),
    ]),
  );
  assert.ok(
    report.hints.some(
      ({ subject, story }) =>
        subject === operation('batch_action_fire') &&
        /“Edit Kiln”, which begins at Cold\. Elsewhere it is refused/u.test(
          story,
        ),
    ),
  );
});

test('a button that works once stays pressed: the action that presses it too waits for an archive', () => {
  const tents = (also: boolean) =>
    designOf([
      type('Tent'),
      stages('tent', ['Ordered', 'Sewn', 'Sew']),
      type('Label'),
      link('label', 'Tent', 'tent', true),
      button('tent', 'Make label', 'label', 'tent', [['name', 'name']]),
      ...(also
        ? [
            {
              kind: 'addLinkedStep',
              entity: entity('tent'),
              action: 'Sew',
              operation: operation('tent_label_generate'),
            },
          ]
        : []),
    ]);
  const left = (also: boolean) =>
    checkConfig(tents(also)).hints.some(
      ({ subject, story }) =>
        subject === operation('tent_action_sew') && ARCHIVE.test(story),
    );
  assert.ok(left(true));
  assert.ok(!left(false));
});

test('a link that is changed on its own page is saved like an edit, with the new link in it', () => {
  const report = checkConfig(
    designOf([
      type('Mast'),
      stages('mast', ['Raw', 'Dry', 'Dry it']),
      type('Sail'),
      link('sail', 'Mast', 'mast'),
      check('sail', 'dry', {
        ...V,
        kind: 'any',
        terms: [
          {
            ...V,
            kind: 'not',
            term: { ...V, kind: 'required', operand: own('sail_mast') },
          },
          { ...V, kind: 'required', operand: own('sail_name') },
        ],
      }),
      {
        kind: 'declareLinkLater',
        entity: entity('sail'),
        links: [relation('sail_mast')],
        change: 'yes',
      },
    ]),
  );
  assert.ok(
    report.hints.some(
      ({ subject, story }) =>
        subject === operation('sail_set_mast') && /check dry/u.test(story),
    ),
    JSON.stringify(report.hints.map(({ subject }) => subject)),
  );
});

test('what a yes went by stays as it was agreed', () => {
  const agreed = (key: string) => {
    const pair = PAIRS.find((one) => one.key.startsWith(key))!;
    return checkConfig(...pair.right()).hints.some(
      ({ subject, story }) =>
        subject === operation('order_update') &&
        /went by \(“Panes”\) stays as it was agreed/u.test(story),
    );
  };
  // The second step is asked for large ones alone; in 01 nothing decides it.
  assert.ok(agreed('03'));
  assert.ok(!agreed('01'));
});

test('a check at the save over a link says nothing about later: the other record moves on', () => {
  const state = { ...V, kind: 'path', relationIds: [relation('tram_depot')] };
  const report = checkConfig(
    designOf([
      type('Depot'),
      stages('depot', ['Shut', 'Open', 'Open it'], ['Open', 'Shut', 'Shut it']),
      type('Tram'),
      link('tram', 'Depot', 'depot', true),
      stages('tram', ['Parked', 'Out', 'Leave']),
      {
        ...check('tram', 'open', {
          ...V,
          kind: 'all',
          terms: [
            { ...V, kind: 'required', operand: own('tram_name') },
            compare(
              {
                ...state,
                fieldId:
                  'northstar.app:derived_state_field.machine.custom_depot',
              },
              'equal',
              fixed({ kind: 'text', value: id('state.custom_depot_open') }),
            ),
          ],
        }),
        whenThen: true,
      },
      waits('tram', 'Leave', {
        kind: 'linkedIn',
        link: relation('tram_depot'),
        states: ['Shut'],
      }),
    ]),
  );
  waysCover(report, 'tram');
});

test('who may link there and is not followed is no “no”', () => {
  // The crate stands two links away from the lorry that waits for the depot.
  const report = checkConfig(
    designOf([
      type('Depot'),
      stages('depot', ['Empty', 'Full', 'Fill'], ['Full', 'Sealed', 'Seal']),
      type('Crate'),
      link('crate', 'Depot', 'depot', true),
      stages('crate', ['Here', 'Gone', 'Send']),
      waits('depot', 'Fill', {
        kind: 'linkedHereIn',
        link: relation('crate_depot'),
        states: ['Here'],
      }),
      type('Lorry'),
      link('lorry', 'Depot', 'depot', true),
      stages('lorry', ['Waiting', 'Loaded', 'Load']),
      waits('lorry', 'Load', {
        kind: 'linkedIn',
        link: relation('lorry_depot'),
        states: ['Empty', 'Full'],
      }),
    ]),
  );
  waysCover(report, 'lorry');
  assert.ok(
    report.hints.some(
      ({ subject, story }) =>
        subject === operation('lorry_action_load') &&
        /When Depot is Sealed, .*only Archive/u.test(story),
    ),
  );
});

test('a button copies what the new record has to have: its checks are asked with that filled in', () => {
  const report = checkConfig(
    designOf([
      type('Bolt', [{ label: 'Width', type: 'number' }]),
      type('Cut', [
        { label: 'Least', type: 'number', required: true },
        { label: 'Most', type: 'number', required: true },
      ]),
      link('cut', 'Bolt', 'bolt', true),
      check(
        'cut',
        'order',
        compare(own('cut_least'), 'lessThan', own('cut_most')),
      ),
      button('bolt', 'Make cut', 'cut', 'bolt', [
        ['name', 'name'],
        ['width', 'least'],
        ['width', 'most'],
      ]),
    ]),
  );
  assert.notEqual(report.types.get(entity('bolt')), 'holds');
});

test('a record is told stuck where it stops, and not at a stage before that', () => {
  const report = checkConfig(
    designOf([
      type('Oven'),
      stages('oven', ['Cold', 'Hot', 'Heat']),
      type('Shelf'),
      stages('shelf', ['Free', 'Gone', 'Take down']),
      type('Loaf'),
      link('loaf', 'Oven', 'oven', true),
      link('loaf', 'Shelf', 'shelf', true),
      stages('loaf', ['Shaped', 'Baked', 'Bake'], ['Baked', 'Sold', 'Sell']),
      waits('loaf', 'Bake', {
        kind: 'linkedIn',
        link: relation('loaf_oven'),
        states: ['Hot'],
      }),
      waits('loaf', 'Sell', {
        kind: 'linkedIn',
        link: relation('loaf_shelf'),
        states: ['Free'],
      }),
    ]),
  );
  const stuck = (act: string) =>
    [...report.hints, ...report.findings].some(
      ({ subject, story }) =>
        subject === operation(`loaf_action_${act}`) &&
        /never comes any more/u.test(story),
    );
  assert.ok(stuck('sell'));
  // The oven can still be heated: it is not there that the loaf stops.
  assert.ok(!stuck('bake'));
});

test('what a check reads behind the followed records is no “yes” either: the world grows', () => {
  const report = checkConfig(
    designOf([
      type('Quay'),
      stages('quay', ['Open', 'Closed', 'Close']),
      type('Ship'),
      link('ship', 'Quay', 'quay', true),
      stages('ship', ['Home', 'Out', 'Leave'], ['Out', 'Home', 'Come back']),
      waits('ship', 'Come back', {
        kind: 'linkedIn',
        link: relation('ship_quay'),
        states: ['Open'],
      }),
      type('Load'),
      link('load', 'Ship', 'ship', true),
      stages('load', ['Packed', 'Handed in', 'Hand in']),
      waits('load', 'Hand in', {
        kind: 'linkedIn',
        link: relation('load_ship'),
        states: ['Home'],
      }),
    ]),
  );
  waysCover(report, 'load');
  assert.ok(
    report.hints.some(
      ({ subject, story }) =>
        subject === operation('load_action_hand_in') &&
        /When Ship is Out, .*only Archive/u.test(story),
    ),
  );
});
