/**
 * CURE-1: what does not fit in a set-up, and what is offered to put it right. Every
 * type here is made up; no code names one. Each fix is compiled by today's compiler.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  dropConfigBlock,
  OWN,
  registerConfigBlock,
} from '../../packages/canonical-model/src/config-contract.js';
import {
  faultKey,
  isFault,
} from '../../packages/canonical-model/src/config-told.js';
import {
  readChanges,
  rightProblem,
  storedProblem,
} from '../../packages/customization/src/config-cure-changes.js';
import {
  cureQuestion,
  curesFor,
  isCuresFound,
} from '../../packages/customization/src/config-cure-told.js';
import {
  askedOf,
  cureOf,
  inUse,
  type Change,
  type Cure,
  type CureOptions,
  type Trial,
} from '../../packages/customization/src/config-cure.js';
import { askingOf } from '../../packages/customization/src/lifecycle-action.js';
import { hireBase, type Row } from '../helpers/company-rule-fixture.js';
import { EXPECTED } from '../helpers/config-cure-expected.js';
import {
  CASES,
  compiles,
  cureCase,
  liveTrial,
  storedBytes,
} from '../helpers/config-cure-run.js';
import {
  designOf as made,
  entity,
  field,
  id,
  lines,
  link,
  operation,
  relation,
  role,
  stages,
  type,
  waits,
  withHistory,
} from '../helpers/config-made-up.js';

test('every fault on purpose has its line in the table', () => {
  assert.deepEqual(
    CASES.map(({ road, name }) => `${road}: ${name}`).sort(),
    Object.keys(EXPECTED).sort(),
  );
});
for (const one of CASES) {
  const name = `${one.road}: ${one.name}`;
  test(`the fix: ${name}`, () => {
    const expected = EXPECTED[name]!;
    if (typeof expected === 'string') {
      assert.throws(
        () => cureCase(one),
        expected === 'notStorable'
          ? /CANON_SCHEMA_INVALID/u
          : (error: Error) => !/CANON_SCHEMA_INVALID/u.test(error.message),
      );
      return;
    }
    const { trial, answers } = cureCase(one);
    const { used } = askedOf(trial);
    assert.deepEqual(
      answers.map(({ cures: [first] }) =>
        first ? `${first.goes}: ${first.says}` : null,
      ),
      expected,
      JSON.stringify(answers.map(({ refused }) => refused)),
    );
    for (const { cures, finding } of answers)
      for (const { says, design, changes } of cures) {
        assert.match(says, /^\S.*\.$/u);
        assert.equal(storedProblem(inUse(trial.live), used, design), null);
        assert.equal(rightProblem(used, design), null);
        // It is gone there, and nobody takes it for a change that does nothing.
        assert.ok(
          !checkConfig(design).findings.some(
            (still) => isFault(still) && faultKey(still) === faultKey(finding),
          ),
        );
        assert.ok(changes.touches.length > 0);
      }
  });
}

const open = (...pending: readonly unknown[]): Trial => ({
  live: hireBase(),
  pending: pending as readonly Change[],
});
/** The fixes of the one fault that is about this. */
function curesOf(
  trial: Trial,
  question: string,
  subject: string,
  options: CureOptions = {},
) {
  const asked = askedOf(trial);
  const finding = asked.report.findings.find(
    (one) =>
      isFault(one) &&
      one.question === question &&
      one.subject.includes(subject),
  );
  assert.ok(finding, JSON.stringify(asked.report.findings.map(faultKey)));
  return cureOf(trial, finding, options, asked);
}
const offered = (
  { cures }: { readonly cures: readonly Cure[] },
  says: RegExp,
) => {
  const found = cures.find((one) => says.test(one.says));
  assert.ok(found, JSON.stringify(cures.map((one) => one.says)));
  return found;
};
const changed = (design: Row, change: (design: Row) => void): Row => {
  const copy = structuredClone(design);
  change(copy);
  return copy;
};
const rowOf = (design: Row, section: string, key: string, value: string) =>
  (design[section] as Row[]).find((one) => one[key] === value)!;
const movesOf = (design: Row) =>
  (design.stateMachines as Row[]).flatMap((one) => one.transitions as Row[]);

const TRIP = [
  type('Boat'),
  stages('boat', ['Moored', 'At sea', 'Cast off']),
  type('Trip'),
  link('trip', 'Boat', 'boat'),
  stages('trip', ['Planned', 'Out', 'Leave']),
  {
    kind: 'addLinkedStep',
    entity: entity('trip'),
    action: 'Leave',
    link: relation('trip_boat'),
    operation: operation('boat_action_cast_off'),
  },
];
const trip = () => open({ kind: 'changeSet', patches: TRIP });

test('it stops after so many tries, and says so instead of guessing', () => {
  const none = curesOf(trip(), 'marked', 'trip_action_leave', { most: 0 });
  assert.deepEqual([none.cures.length, none.tried, none.cut], [0, 0, true]);
  const one = curesOf(trip(), 'marked', 'trip_action_leave', { most: 1 });
  assert.deepEqual([one.tried, one.cut], [1, true]);
  assert.equal(curesOf(trip(), 'marked', 'trip_action_leave').cut, false);
});

test('a fix that the compiler does not take is not offered', () => {
  const { cures, refused } = curesOf(trip(), 'marked', 'trip_action_leave', {
    compiles: () => 'not today',
  });
  assert.equal(cures.length, 0);
  assert.ok(refused.some(({ why }) => why.includes('not today')));
});

test('a fix that only takes the open change back is not offered', () => {
  const trial: Trial = {
    live: made(TRIP.slice(0, -1)),
    pending: TRIP.slice(-1) as readonly Change[],
  };
  const { cures, refused } = curesOf(trial, 'marked', 'trip_action_leave');
  assert.equal(cures.length, 0);
  assert.ok(
    refused.some(({ why }) => why.includes('it takes back all that')),
    JSON.stringify(refused),
  );
});

test('a kind of block nobody knows gets its fix by what it asks, not by its name', () => {
  registerConfigBlock({
    block: 'tides',
    reads: { stateMachines: 'tides' },
    states: () => ({
      needs: [
        {
          actId: operation('trip_action_return'),
          need: {
            block: 'tides',
            says: 'the tide has to be known',
            where: OWN,
            want: { kind: 'filled', value: field('trip_tide') },
            otherwise: 'refuse',
            cure: 'Say the tide.',
          },
        },
      ],
    }),
  } as unknown as Parameters<typeof registerConfigBlock>[0]);
  try {
    const trial = open({
      kind: 'changeSet',
      patches: [
        type('Trip', [{ label: 'Tide', type: 'number' }]),
        lines('trip', 'Stops', [
          { label: 'Stop', type: 'text', required: true },
        ]),
        stages('trip', ['Planned', 'Out', 'Leave'], ['Out', 'Home', 'Return']),
      ],
    });
    const { report } = askedOf(trial);
    const finding = report.findings.find(({ block }) => block === 'tides');
    assert.ok(finding, JSON.stringify(report.findings));
    const { cures } = cureOf(trial, finding);
    assert.deepEqual(
      cures.map(({ says }) => says),
      [
        '“Return” asks for “Tide” itself, and is refused without it.',
        // The action before it asks, while the record can still be written.
        '“Leave” asks for “Tide” itself, and is refused without it.',
        '“Tide” has to be filled in when somebody makes a Trip.',
      ],
    );
  } finally {
    dropConfigBlock('tides');
  }
});

test('C1: an approval that is asked in another way still asks for its reason', () => {
  const trial: Trial = {
    ...liveTrial(
      withHistory(() =>
        made([
          type('Oil order', [{ label: 'Reason', type: 'text' }]),
          stages('oil_order', ['Written', 'Sent', 'Send']),
          {
            kind: 'requireApproval',
            entity: entity('oil_order'),
            action: 'Send',
            argumentFields: [field('oil_order_reason')],
          },
        ]),
      ),
      [{ name: 'the owner', seat: 'owner', roles: [] }],
    ),
  };
  const asks = (design: Row) =>
    movesOf(design)
      .filter(({ approval, label }) => approval && label === 'Send')
      .map((move) => askingOf(move).asks);
  const cure = offered(
    curesOf(trial, 'who', 'oil_order_action_send', { compiles }),
    /may approve it too/u,
  );
  assert.deepEqual(asks(cure.design as Row), [[field('oil_order_reason')]]);
  assert.match(cure.changes.drops.join(' '), /no second person looks at it/u);
  // And one that did leave it out would say so.
  const without = changed(cure.design as Row, (design) => {
    for (const move of movesOf(design)) {
      delete move.argumentFields;
      if (move.approval) delete (move.approval as Row).argumentFields;
    }
  });
  assert.match(
    readChanges(cure.design, without).drops.join(' '),
    /“Send” on Oil order no longer shows “Reason”/u,
  );
});

test('C2: what differs beyond the harmless parts is told, whatever it is called', () => {
  const before = inUse(
    made([
      type('Permit', [{ label: 'Cost', type: 'number' }]),
      stages('permit', ['Asked', 'Given', 'Give']),
      role('keeper', 'Keeper', ['permit_read']),
    ]),
  ) as Row;
  const nothing = readChanges(before, before);
  assert.deepEqual(Object.values(nothing).flat(), []);
  for (const [name, change] of [
    [
      'a block that was added next month is taken off',
      (design: Row) => {
        design.someNewGuard = [{ entityId: entity('permit') }];
      },
    ],
    [
      'a cost that is hidden from a role',
      (design: Row) => {
        design.roleReads = [
          { roleKey: 'keeper', hiddenFields: [field('permit_cost')] },
        ];
      },
    ],
    [
      'a files box',
      (design: Row) => {
        design.documentFields = [
          { fieldId: field('permit_photos'), entityId: entity('permit') },
        ];
      },
    ],
  ] as const)
    assert.ok(
      readChanges(changed(before, change), before).touches.length > 0,
      name,
    );
});

/** “Sail” waits for a stage that is not there. The short way to it goes round what
 * “Check” asks for one stage earlier. */
const goesRound = () =>
  liveTrial(
    withHistory(() =>
      changed(
        made([
          type('Permit', [{ label: 'Seen by', type: 'text' }]),
          stages('permit', ['Asked', 'Checked', 'Check']),
          waits('permit', 'Check', {
            kind: 'textGiven',
            field: field('permit_seen_by'),
          }),
          type('Voyage'),
          link('voyage', 'Permit', 'permit', true),
          stages('voyage', ['Planned', 'Out', 'Sail']),
          waits('voyage', 'Sail', {
            kind: 'linkedIn',
            link: relation('voyage_permit'),
            states: ['Checked'],
            whenEmpty: 'allow',
          }),
        ]),
        (design) => {
          const sail = movesOf(design).find(({ label }) => label === 'Sail')!;
          (sail.conditions as Row[])[0]!.stateIds = [
            id('state.custom_permit_given'),
          ];
        },
      ),
    ),
  );
test('C3: the question says which stage is reached without a check that stood before it', () => {
  const { cures } = curesOf(goesRound(), 'what', 'voyage_action_sail');
  const round = offered({ cures }, /“Make it Given”, from Asked/u);
  assert.match(
    round.changes.reaches.join(' '),
    /“Make it Given” brings Permit to “Given” without this, which “Check” asks for: “Seen by”/u,
  );
  const ask = ({ says, goes, change, changes }: Cure) =>
    cureQuestion({ id: '', says, goes, change, changes });
  assert.match(
    ask(round),
    /brings Permit to “Given” without this.*Write it as a draft all the same\?$/u,
  );
  // The way behind the check goes round nothing, and stands before it.
  const behind = offered({ cures }, /“Make it Given”, from Checked/u);
  assert.deepEqual(behind.changes.reaches, []);
  assert.match(ask(behind), /Write it as a draft\?$/u);
  assert.ok(cures.indexOf(behind) < cures.indexOf(round));
});

test('what is stored or guarded and would change closes a fix', () => {
  const live = inUse(
    made([
      type('Boat', [
        { label: 'Kind', type: 'choice', options: ['Sail', 'Oar'] },
      ]),
      type('Trip', [{ label: 'Reason', type: 'text' }]),
      stages(
        'trip',
        ['Planned', 'Out', 'Leave'],
        ['Planned', 'Dropped', 'Drop'],
      ),
      link('trip', 'Boat', 'boat'),
    ]),
  ) as Row;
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
        (
          (d.stateMachines as Row[]).find(
            (one) => (one.entity as Row).targetId === entity('trip'),
          )!.states as Row[]
        ).pop();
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

test('a fix gives nobody a right, and takes off no limit of one', () => {
  const asked = inUse(
    made([
      type('Permit', [{ label: 'Cost', type: 'number' }]),
      role('keeper', 'Keeper', ['permit_read']),
      {
        kind: 'declareRoleReads',
        roleKey: 'keeper',
        entity: entity('permit'),
        hiddenFields: [field('permit_cost')],
      },
    ]),
  ) as Row;
  assert.equal(rightProblem(asked, asked), null);
  const more = changed(asked, (design) => {
    const keeper = (design.staffRoles as Row[]).find(
      ({ roleKey }) => roleKey === 'keeper',
    )!;
    (keeper.applicationPermissions as string[]).push(
      id('permission.custom_permit_update'),
    );
  });
  assert.match(rightProblem(asked, more) ?? '', /“Keeper”/u);
  const shown = changed(asked, (design) => {
    delete design.roleReads;
  });
  assert.ok(rightProblem(asked, shown), 'a hidden cost is shown');
});

test('money: a record type of the books is named', () => {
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

test('across the thread: what is live is worked out by the server between two rounds', () => {
  const trial = CASES.find(
    ({ name, road }) =>
      road === 'live' && name === 'a step over a link that may stay empty',
  )!.trial();
  const { report } = askedOf(trial);
  const finding = report.findings.find(isFault)!;
  const job = {
    live: storedBytes(trial.live as Row),
    chain: trial.chain!,
    origins: [],
    standing: trial.standing!,
    pending: [],
    fault: faultKey(finding),
    worked: [],
  };
  const first = curesFor(structuredClone(job));
  assert.ok(first.is === 'wants' && first.wants.length, JSON.stringify(first));
  assert.ok(isCuresFound(first));
  const second = curesFor(
    structuredClone({
      ...job,
      worked: first.wants.map(
        (sent) => [JSON.stringify(sent), trial.work!(sent)!] as const,
      ),
    }),
  );
  assert.ok(second.is === 'found' && isCuresFound(second));
  const [cure] = second.cures;
  assert.match(cure!.says, /on every new Trip from now on/u);
  // What the server made of it is made again by the draft, and never sent.
  assert.deepEqual(Object.keys(cure!.change).sort(), [
    'instead',
    'kind',
    'member',
    'of',
  ]);
  assert.deepEqual(curesFor({ ...job, fault: 'another' }), { is: 'gone' });
  for (const wrong of [
    null,
    {},
    { is: 'found', cut: false, cures: [{ ...cure, id: 'x' }] },
    { is: 'found', cut: false, cures: [{ ...cure, changes: {} }] },
  ])
    assert.equal(isCuresFound(wrong), false);
});
