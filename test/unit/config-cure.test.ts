/**
 * CONFIG-2 (proof): a design does not hold, and what cures it. Every type here
 * is made up; no code names one. Each cure is compiled by today's compiler.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CodeRing } from '../../packages/canonical-model/src/code-ring.js';
import {
  checkConfig,
  type Finding,
} from '../../packages/canonical-model/src/config-check.js';
import {
  dropConfigBlock,
  OWN,
  registerConfigBlock,
} from '../../packages/canonical-model/src/config-contract.js';
import { cureStatement } from '../../packages/customization/src/config-cure-code.js';
import {
  readChanges,
  storedProblem,
} from '../../packages/customization/src/config-cure-changes.js';
import {
  cureAll,
  cureOf,
  designOf,
  type Change,
  type CureSort,
  type Trial,
} from '../../packages/customization/src/config-cure.js';
import { hireBase, type Row } from '../helpers/company-rule-fixture.js';
import { CASES, compiles, cureCase } from '../helpers/config-cure-run.js';
import {
  designOf as made,
  entity,
  field,
  link,
  operation,
  relation,
  stages,
  type,
  waits,
  wickPrice,
} from '../helpers/config-made-up.js';

/** What the rule says of each fault; the first cure in its own words. */
const SORTS: Readonly<Record<string, readonly [CureSort, RegExp?]>> = {
  'live: a must that no form shows': ['none'],
  'live: a link that is a must, to a type nobody can make': ['none'],
  'live: a move waits for a stage whose action was taken off': [
    'yes',
    /“Give again”/u,
  ],
  'live: a move waits for a stage that is not there': [
    'yes',
    /the stage “Stamped”/u,
  ],
  'live: two records wait for each other': ['none'],
  'live: two types that each have to be there first': ['none'],
  'live: a good answer that nobody can choose any more': [
    'alone',
    /gets the answer “Clean”/u,
  ],
  'live: an answer on the lines that no form of theirs shows': ['none'],
  'live: a line is asked for while lines are still closed': [
    'yes',
    /can also be edited while it is Open/u,
  ],
  'live: the named approver has no right to approve': [
    'yes',
    /“Clerk” gets the right/u,
  ],
  'live: a company of one person, and an approval by another': [
    'yes',
    /may approve it too/u,
  ],
  'live: the right to approve was taken off': ['yes', /is put back/u],
  'live: an action also does something that was taken off': [
    'yes',
    /“Leave” does that one/u,
  ],
  'live: a step begins where the other record never stands': [
    'yes',
    /“Cast off again”/u,
  ],
  'live: a step over a link that may stay empty': [
    'yes',
    /no longer does “Cast off”/u,
  ],
  'live: a button copies what nobody can fill in': ['none'],
  'live: a button needs what its form does not ask for': [
    'alone',
    /shown only when “Seen on”/u,
  ],
  'live: an end waits for records that never get there': [
    'yes',
    /“Stand down again”/u,
  ],
  'live: two checks that can never both pass': ['none'],
  'live: one check that never passes': ['none'],
  'live: own code reads a field that may stay empty': ['none'],
  'live: own code reads a field that was taken off': [
    'yes',
    /a new box “Hours \(new\)”/u,
  ],
  'live: a stage nobody can ever reach': ['none'],
  'live: an action whose right was taken off': ['none'],
  'live: an action taken from everybody who had it': [
    'yes',
    /no longer taken from/u,
  ],
  'live: two workflows start each other': ['yes', /is taken off/u],
  'live: a workflow waits for the answer to an act that nobody can do': [
    'yes',
    /is taken off/u,
  ],
  'live: a workflow makes a record of a type that was taken off': ['none'],
  'live: a paper is sent to a customer who may be missing': ['none'],
  'live: a list is read by a query that was taken off': ['none'],
  'live: a reason that a button leaves out and nobody can add later': ['none'],
  'open: a step over a link that may stay empty': [
    'choice',
    /“Boat” becomes a must/u,
  ],
  'open: an action that needs a reason no box speaks of': [
    'alone',
    /asks for “Reason” itself/u,
  ],
  'open: a check before an action, and its box may stay empty': [
    'choice',
    /“Crew” becomes a must/u,
  ],
  'open: a button needs what its form does not ask for': [
    'alone',
    /shown only when “Seen on”/u,
  ],
  'open: own code reads a field that may stay empty': [
    'alone',
    /“Hours” becomes a must/u,
  ],
  'open: two checks that can never both pass': ['yes', /without the check/u],
  'open: one check that never passes': ['yes', /without the check/u],
  'open: two types that each have to be there first': [
    'yes',
    /may stay empty on Harbour/u,
  ],
  'open: a company of one person, and an approval by another': [
    'yes',
    /may approve it too/u,
  ],
};
test('every fault on purpose has its line here', () => {
  assert.deepEqual(
    CASES.map(({ road, name }) => `${road}: ${name}`).sort(),
    Object.keys(SORTS).sort(),
  );
});
for (const one of CASES)
  test(`the cure: ${one.road}: ${one.name}`, () => {
    const [sort, says] = SORTS[`${one.road}: ${one.name}`]!;
    const trial = one.trial();
    const before = JSON.stringify(trial.live);
    const { cures, ...answer } = cureCase(one);
    assert.equal(answer.sort, sort, JSON.stringify(answer.refused));
    assert.equal(cures.length > 0, sort !== 'none');
    if (says) assert.match(cures[0]!.says, says);
    for (const cure of cures) {
      assert.match(cure.says, /^\S.*\.$/u);
      // It is made of ordinary changes alone, and they give this design.
      assert.equal(
        JSON.stringify(
          designOf({ ...trial, pending: [...cure.pending, ...cure.more] }),
        ),
        JSON.stringify(cure.design),
      );
      assert.equal(
        storedProblem(trial.live, designOf(trial), cure.design),
        null,
      );
    }
    // Nothing is changed by looking, so it is taken back by leaving it out.
    assert.equal(JSON.stringify(trial.live), before);
  });

const faultsOf = (trial: Trial): Finding[] =>
  checkConfig(designOf(trial)).findings.filter(
    ({ answer }) => answer === 'doesNotHold',
  );
const open = (...pending: readonly unknown[]): Trial => ({
  live: hireBase(),
  pending: pending as readonly Change[],
});
const reasons = () =>
  open(
    type('Trip', [
      { label: 'Reason', type: 'text' },
      { label: 'Why late', type: 'text' },
    ]),
    stages(
      'trip',
      ['Planned', 'Out', 'Leave'],
      ['Planned', 'Dropped', 'Drop'],
      ['Out', 'Home', 'Come home'],
    ),
    waits('trip', 'Drop', { kind: 'textGiven', field: field('trip_reason') }),
    waits('trip', 'Come home', {
      kind: 'textGiven',
      field: field('trip_why_late'),
    }),
  );

test('one after another, what may go in alone does, and it ends', () => {
  const start = reasons();
  assert.equal(faultsOf(start).length, 2);
  const cured = cureAll(start, { compiles });
  assert.deepEqual(
    cured.answers.map(({ sort }) => sort),
    ['alone', 'alone'],
  );
  assert.deepEqual(faultsOf(cured.trial), []);
  assert.equal(cured.stopped, false);
  // Asked again it has nothing to do.
  assert.equal(cureAll(cured.trial).answers.length, 0);
});

test('it stops after so many tries, and then says so instead of guessing', () => {
  const trial = reasons();
  const [finding] = faultsOf(trial);
  const none = cureOf(trial, finding!, { most: 0 });
  assert.deepEqual([none.sort, none.tried], ['none', 0]);
  const { tried, refused } = cureOf(trial, finding!, { most: 1 });
  assert.equal(tried, 1);
  assert.match(refused[0]!.why, /^Customize refuses it: /u);
});

test('a cure that the compiler does not take is not offered', () => {
  const trial = reasons();
  const [finding] = faultsOf(trial);
  const answer = cureOf(trial, finding!, { compiles: () => 'not today' });
  assert.equal(answer.sort, 'none');
  assert.ok(answer.refused.some(({ why }) => why.endsWith('not today')));
});

test('a kind of block nobody knows gets its cure by what it asks, not by its name', () => {
  const pending = [
    type('Trip', [{ label: 'Tide', type: 'number' }]),
    stages('trip', ['Planned', 'Out', 'Leave']),
  ];
  registerConfigBlock({
    block: 'tides',
    reads: ['tides'],
    states: () => ({
      needs: [
        {
          actId: operation('trip_action_leave'),
          need: {
            block: 'tides',
            says: 'the tide has to be known',
            where: OWN,
            want: { kind: 'filled', id: field('trip_tide') },
            otherwise: 'refuse',
            cure: 'Say the tide.',
          },
        },
      ],
    }),
  });
  try {
    const trial = open(...pending);
    const [finding] = faultsOf(trial);
    assert.equal(finding!.block, 'tides');
    const { sort, cures } = cureOf(trial, finding!);
    // The tide of the day is not known when a trip is planned: a question.
    assert.equal(sort, 'choice');
    assert.equal(
      cures[0]!.says,
      '“Tide” becomes a must when somebody makes a Trip.',
    );
    assert.match(cures[0]!.changes.closes[0]!, /before anybody knows it/u);
  } finally {
    dropConfigBlock('tides');
  }
});

test('a cure never writes on what is live: a must on a live type is not even offered', () => {
  const live = made(reasons().pending);
  const [finding] = checkConfig(live).findings.filter(
    ({ answer }) => answer === 'doesNotHold',
  );
  const { cures, refused } = cureOf({ live, pending: [] }, finding!);
  assert.equal(cures.length, 0);
  assert.ok(!refused.some(({ says }) => says.includes('becomes a must')));
});

const changed = (design: Row, change: (design: Row) => void): Row => {
  const copy = structuredClone(design);
  change(copy);
  return copy;
};
const rowOf = (design: Row, section: string, key: string, value: string) =>
  (design[section] as Row[]).find((one) => one[key] === value)!;

test('what is stored or guarded and would change closes a cure', () => {
  const live = made([
    ...reasons().pending,
    type('Boat', [{ label: 'Kind', type: 'choice', options: ['Sail', 'Oar'] }]),
    link('trip', 'Boat', 'boat'),
  ]);
  const problem = (change: (design: Row) => void) =>
    storedProblem(live, live, changed(live, change));
  assert.equal(
    problem(() => undefined),
    null,
  );
  for (const [name, change] of [
    [
      'a field that goes',
      (d: Row) => {
        rowOf(d, 'fields', 'fieldId', field('trip_reason')).lifecycle =
          'retired';
      },
    ],
    [
      'a box that becomes a must for records that are there',
      (d: Row) => {
        rowOf(d, 'fields', 'fieldId', field('trip_reason')).presence =
          'required';
      },
    ],
    [
      'a link that leads elsewhere',
      (d: Row) => {
        (
          rowOf(d, 'relations', 'relationId', relation('trip_boat'))
            .targetEntity as Row
        ).targetId = entity('trip');
      },
    ],
    [
      'an answer that goes',
      (d: Row) => {
        (
          rowOf(d, 'fields', 'fieldId', field('boat_kind')).fieldType as {
            options: Row[];
          }
        ).options.pop();
      },
    ],
    [
      'a stage that goes',
      (d: Row) => {
        ((d.stateMachines as Row[]).at(-1)!.states as Row[]).pop();
      },
    ],
    [
      'a right that an action takes',
      (d: Row) => {
        (
          rowOf(d, 'operations', 'operationId', operation('trip_action_drop'))
            .permission as Row
        ).targetId = 'northstar.app:permission.custom_trip_update';
      },
    ],
    [
      'a read that no longer asks which company',
      (d: Row) => {
        delete rowOf(
          d,
          'queries',
          'queryId',
          'northstar.app:query.custom_trip_get',
        ).legalEntityScope;
      },
    ],
    [
      'records that belong to every company',
      (d: Row) => {
        rowOf(d, 'entities', 'entityId', entity('trip')).companyOwnership =
          'tenantShared';
      },
    ],
  ] as const)
    assert.match(problem(change) ?? '', /is live and would be/u, name);
});

test('money: a cure on a record type of the books never goes in alone', () => {
  const before = made([type('Sighting', [{ label: 'Seen on', type: 'date' }])]);
  const after = made(
    [
      {
        kind: 'addField',
        entity: entity('sighting'),
        field: { label: 'More', type: 'text' },
      },
    ],
    before,
  );
  assert.deepEqual(readChanges(before, after).money, []);
  const books = (design: Row) =>
    changed(design, (d) => {
      d.postingRules = [{ entityId: entity('sighting') }];
    });
  assert.deepEqual(readChanges(books(before), books(after)).money, [
    'Sighting',
  ]);
});

test('own code: a no it never stated, and a help that is gone, are stated; a right is never filled in', () => {
  const block = wickPrice(
    {
      outputs: [
        { key: 'length', label: 'Length', type: 'integer' },
        { key: 'fits', label: 'Fits', type: 'boolean' },
      ],
    },
    { guards: [{ port: 'fits', message: 'The wick is too long.' }] },
  ) as unknown as Parameters<typeof cureStatement>[0];
  const ring: CodeRing = {
    logicBlockId: 'wick-length',
    answers: {
      length: { kind: 'between', least: 0, most: 100 },
      fits: { kind: 'yesNo' },
    },
    refuses: [],
    without: { permissionId: 'northstar.app:permission.custom_wick_update' },
  };
  const there = new Set([field('wick_hours')]);
  const cured = cureStatement(block, ring, there);
  assert.deepEqual(cured!.ring.refuses, [
    {
      reason: 'fits',
      says: 'The wick is too long.',
      helps: { kind: 'change', fieldIds: [field('wick_hours')] },
    },
  ]);
  assert.deepEqual(cured!.ring.without, ring.without);
  // Nothing to state, or nothing it reads is there: no cure.
  assert.equal(cureStatement(block, cured!.ring, there), null);
  assert.equal(cureStatement(block, ring, new Set()), null);
  // An answer nobody stated is for its author to say.
  assert.equal(cureStatement(block, { ...ring, answers: {} }, there), null);
});
