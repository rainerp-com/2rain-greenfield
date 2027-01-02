/**
 * CHECK-JOIN-1: what the contract could not say of records that are made on the
 * way: one that is made and brought on in one press, one that begins in a later
 * stage, one that only a button makes; what a workflow needs of the record that
 * starts it; a line of any that links here; and a hint that is no refusal.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  dropConfigBlock,
  registerConfigBlock,
  type Act,
  type Need,
  type Statement,
} from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { mill, reel, SET_UP } from '../helpers/config-later.js';
import {
  entity,
  field,
  id,
  operation,
  relation,
} from '../helpers/config-made-up.js';

const GRIND = operation('sack_action_grind');
const UNDO = operation('reel_action_undo_it');
const REEL = entity('reel');
/** The check, with one more statement beside those there are. */
const beside = (design: Row, said: (acts: readonly Act[]) => Statement) => {
  const acts = checkConfig(design).can.map(({ act }) => act);
  registerConfigBlock({
    block: 'more',
    reads: { entities: 'entityId' },
    states: () => said(acts),
  });
  try {
    return checkConfig(design);
  } finally {
    dropConfigBlock('more');
  }
};
const need = (says: string, want: Need['want'], more: Partial<Need> = {}) =>
  ({
    ...{ block: 'more', says, want, where: { at: 'own' }, cure: 'So.' },
    ...{ otherwise: 'refuse', ...more },
  }) as Need;
const asks = (actId: string, one: Need) => (): Statement => ({
  needs: [{ actId, need: one }],
});

test('made and sent off in one press: what the second step asks is asked of what was just made', () => {
  const right = checkConfig(mill());
  for (const one of ['sack', 'slip'])
    assert.equal(right.types.get(entity(one)), 'holds');
  // The way says what the slip will need, where the sack is made.
  const way = right.ways
    .get(entity('sack'))!
    .find((one) => one.at(-1)!.act.actId === GRIND)!;
  assert.equal(way[0]!.values[field('sack_goes_to')], true);

  const wrong = checkConfig(mill(false));
  // Once it is weighed nobody can fill it in, and only Archive is left.
  const [only] = wrong.hints.filter(
    ({ subject, kind }) => subject === GRIND && kind === 'onlyArchive',
  );
  assert.match(only?.story ?? '', /“Goes to” has to be filled in/u);
});

test('two moves one after another on what the same press made', () => {
  const { types, findings, ways } = checkConfig(mill(true, true));
  assert.deepEqual(
    findings.filter(({ subject }) => subject === GRIND),
    [],
  );
  assert.equal(types.get(entity('sack')), 'holds');
  assert.ok(
    ways.get(entity('sack'))!.some((way) => way.at(-1)!.act.actId === GRIND),
  );
});

/** The reel stands in this stage when the loom's button makes it. */
const madeIn = (stage: string | undefined) => (acts: readonly Act[]) => ({
  acts: acts
    .filter(({ actId }) => actId === SET_UP)
    .map((act) => ({
      ...act,
      alsoMakes: act.alsoMakes!.map((one) => ({
        ...one,
        ...(stage === undefined ? {} : { stage }),
      })),
    })),
});
test('a record that begins in a later stage than its first is walked from there', () => {
  const dry = id('state.custom_reel_dry');
  const wayTo = (stage?: string) =>
    beside(reel(), madeIn(stage))
      .ways.get(REEL)!
      .find((way) => way.at(-1)!.act.actId === UNDO)!
      .map(({ act }) => act.label);
  assert.deepEqual(wayTo(), ['New Reel', 'Wind', 'Dry it', 'Undo it']);
  // Three presses instead of four: it is the shorter way.
  assert.deepEqual(wayTo(dry), ['New Loom', 'Set up a reel', 'Undo it']);
  // Without a link back nobody knows from which record: not known, never good.
  const loose = beside(reel(), (acts) => {
    const { acts: made } = madeIn(dry)(acts);
    return {
      acts: [
        ...acts
          .filter(({ actId }) => actId === operation('reel_action_dry_it'))
          .map((act): Act => ({
            ...act,
            by: { kind: 'step', says: 'nobody' },
          })),
        ...made.map((act) => ({
          ...act,
          alsoMakes: act.alsoMakes.map(({ back, ...one }) => {
            assert.ok(back);
            return one;
          }),
        })),
      ],
    };
  });
  assert.equal(loose.types.get(REEL), 'notKnown');
});

test('“made by this press”: one that was made by hand cannot be undone so', () => {
  const only = need('only what the loom set up is undone', {
    ...{ kind: 'made', by: [SET_UP] },
  });
  const { can, findings } = beside(reel(), asks(UNDO, only));
  // It goes on one that the loom set up; one made by hand is dry for ever.
  assert.ok(can.some(({ act }) => act.actId === UNDO));
  const [stuck, ...more] = findings.filter(
    ({ answer, subject }) => answer === 'doesNotHold' && subject === UNDO,
  );
  assert.equal(more.length, 0);
  assert.deepEqual(
    stuck!.way!.map(({ act }) => act.label),
    ['New Reel', 'Wind', 'Dry it'],
  );
  const gone = beside(
    reel(),
    asks(UNDO, need('…', { kind: 'made', by: ['gone'] })),
  );
  assert.equal(gone.types.get(REEL), 'doesNotHold');
});

test('a line of any record that links here is asked, and its way brings one', () => {
  const marked = need(
    'one of its reels needs a mark',
    {
      ...{ kind: 'line', relationId: relation('reel_lines_parent') },
      ...{ one: true, answers: [] },
    },
    { where: { at: 'here', relationId: relation('reel_loom') } },
  );
  const EDIT = operation('loom_update');
  const report = beside(reel(), asks(EDIT, marked));
  assert.equal(report.types.get(entity('loom')), 'holds');
  const way = report.ways
    .get(entity('loom'))!
    .find((one) => one.at(-1)!.act.actId === EDIT)!;
  assert.deepEqual(
    way.map(({ act }) => act.label),
    ['New Loom', 'New Reel', 'New Marks', 'Edit Loom'],
  );
});

test('what an act leaves out without refusing is told as a hint, and as no refusal', () => {
  const report = beside(reel(), (acts) => ({
    acts: acts
      .filter(({ actId }) => actId === SET_UP)
      .map((act) => ({
        ...act,
        tells: [
          { says: 'a loom without a name is left out, and that is said.' },
        ],
      })),
  }));
  const [only] = report.hints.filter(({ kind }) => kind === 'tells');
  assert.equal(
    only?.story,
    '“Set up a reel”: a loom without a name is left out, and that is said.',
  );
  assert.equal(report.types.get(entity('loom')), 'holds');
});

test('what a workflow needs of the record that starts it is asked there', () => {
  const run = (one: Need, startedBy: object = {}) =>
    beside(reel(), () => ({
      runs: [
        {
          ...{ runId: 'wind-it', block: 'more', label: 'Wind it by night' },
          startedBy: {
            ...{ entersStage: id('state.custom_reel_wound'), entityId: REEL },
            ...startedBy,
          } as never,
          ...{ does: [], proposes: [], decides: false, needs: [one] },
        },
      ],
    }));
  const named = need('it needs a name', {
    ...{ kind: 'filled', value: field('reel_name') },
  });
  const good = run(named);
  assert.equal(good.types.get(REEL), 'holds');
  // It is no act that somebody presses: no way ends with it.
  assert.ok(!good.can.some(({ act }) => act.runs));
  assert.ok(![...good.ways.get(REEL)!].flat().some(({ act }) => act.runs));
  const bad = run(need('it needs the moon', { kind: 'never', why: 'None.' }));
  assert.equal(bad.types.get(REEL), 'doesNotHold');
  assert.ok(bad.findings.some(({ subject }) => subject === 'run wind-it'));
  const loose = beside(reel(), () => ({
    runs: [
      {
        ...{ runId: 'tick', block: 'more', label: 'Each night' },
        startedBy: { other: 'clock' },
        ...{ does: [], proposes: [], decides: false, needs: [named] },
      },
    ],
  }));
  assert.equal(loose.types.get(REEL), 'notKnown');
});
