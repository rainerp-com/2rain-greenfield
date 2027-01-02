/**
 * CURE-1: what every fix keeps to, whatever the fault. What it drops, what it lets
 * somebody reach and what it touches is told (C1 to C3); it gives no right, and
 * changes nothing that is stored. Every type here is made up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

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
import {
  CASES,
  compiles,
  liveTrial,
  storedBytes,
} from '../helpers/config-cure-run.js';
import {
  check,
  compare,
  designOf as made,
  entity,
  field,
  fixed,
  id,
  lines,
  link,
  operation,
  own,
  relation,
  role,
  stages,
  type,
  waits,
  whole,
  withHistory,
} from '../helpers/config-made-up.js';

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
  return cureOf(trial, finding, { stages: true, ...options }, asked);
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
  assert.equal(cures.length, 0, 'the compiler said no, and it is offered');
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

const ask = ({ says, goes, change, changes }: Cure) =>
  cureQuestion({ id: '', says, goes, change, changes });
test('C3: where two ways lead to a stage, each with its own check, a new one says both', () => {
  const given = (action: string, box: string) =>
    waits('permit', action, { kind: 'textGiven', field: field(box) });
  const trial = liveTrial(
    withHistory(() =>
      made([
        type('Permit', [
          { label: 'Seen by', type: 'text' },
          { label: 'Haste', type: 'text' },
        ]),
        stages(
          'permit',
          ['Asked', 'Given', 'Give'],
          ['Asked', 'Given', 'Give in haste'],
          ['Asked', 'Refused', 'Refuse'],
        ),
        given('Give', 'permit_seen_by'),
        given('Give in haste', 'permit_haste'),
        type('Voyage'),
        link('voyage', 'Permit', 'permit', true),
        stages(
          'voyage',
          ['Planned', 'Loaded', 'Load'],
          ['Loaded', 'Out', 'Sail'],
        ),
        waits('voyage', 'Sail', {
          kind: 'linkedIn',
          link: relation('voyage_permit'),
          states: ['Given'],
          whenEmpty: 'allow',
        }),
        lines('voyage', 'Stops', [
          { label: 'Stop', type: 'text', required: true },
        ]),
      ]),
    ),
  );
  const { cures } = curesOf(trial, 'when', 'voyage_action_sail');
  const round = ask(offered({ cures }, /“Make it Given”, from Refused/u));
  for (const [by, what] of [
    ['Give', 'Seen by'],
    ['Give in haste', 'Haste'],
  ])
    assert.ok(
      round.includes(
        `“Make it Given” brings Permit to “Given” without this, which “${by!}” asks for: “${what!}” has to be filled in.`,
      ),
      round,
    );
  // The lines of it are one sentence, and not one for each thing done to them.
  assert.match(
    ask(offered({ cures }, /can also be edited while it is Loaded/u)),
    /“New Stops”.* on Stops can then also be done while Voyage is “Loaded”/u,
  );
});

/** Sail waits for a permit that is given, and a loaded voyage keeps its permit. */
const VOYAGE = [
  type('Voyage'),
  link('voyage', 'Permit', 'permit', true),
  stages('voyage', ['Planned', 'Loaded', 'Load'], ['Loaded', 'Out', 'Sail']),
  waits('voyage', 'Sail', {
    kind: 'linkedIn',
    link: relation('voyage_permit'),
    states: ['Given'],
    whenEmpty: 'allow',
  }),
  lines('voyage', 'Stops', [{ label: 'Stop', type: 'text', required: true }]),
];
test('C3: back to a stage that was left: what was asked on the way there is not asked again', () => {
  const back = (from: string, permit: readonly unknown[]) =>
    ask(
      offered(
        curesOf(
          liveTrial(withHistory(() => made([...permit, ...VOYAGE] as Row[]))),
          'when',
          'voyage_action_sail',
        ),
        new RegExp(`“Make it Given”, from ${from}`, 'u'),
      ),
    );
  // A yes was for one press.
  assert.match(
    back('Revoked', [
      type('Permit'),
      stages(
        'permit',
        ['Asked', 'Given', 'Give'],
        ['Given', 'Revoked', 'Revoke'],
      ),
      { kind: 'requireApproval', entity: entity('permit'), action: 'Give' },
    ]),
    /to “Given” without this, which “Give” asks for: “Give” needs a yes/u,
  );
  // A value can be changed in between.
  assert.match(
    back('Torn up', [
      type('Permit', [{ label: 'Seen by', type: 'text' }]),
      lines('permit', 'Rows', [{ label: 'Row', type: 'text', required: true }]),
      stages(
        'permit',
        ['Asked', 'Given', 'Give'],
        ['Given', 'Back', 'Take back'],
        ['Back', 'Torn up', 'Tear up'],
      ),
      waits('permit', 'Give', {
        kind: 'textGiven',
        field: field('permit_seen_by'),
      }),
    ]),
    /to “Given” without this, which “Give” asks for: “Seen by”/u,
  );
  // What it did elsewhere can be undone.
  assert.match(
    back('Revoked', [
      type('Boat'),
      stages(
        'boat',
        ['Moored', 'At sea', 'Cast off'],
        ['At sea', 'Moored', 'Moor'],
      ),
      type('Permit'),
      link('permit', 'Boat', 'boat', true),
      stages(
        'permit',
        ['Asked', 'Given', 'Give'],
        ['Given', 'Revoked', 'Revoke'],
      ),
      {
        kind: 'addLinkedStep',
        entity: entity('permit'),
        action: 'Give',
        link: relation('permit_boat'),
        operation: operation('boat_action_cast_off'),
      },
    ]),
    /to “Given” and does not do “Cast off”, which “Give” does/u,
  );
});

test('a link that may be changed later is kept from whoever may not edit, and its stages stay told', () => {
  const cures = (...more: readonly unknown[]) =>
    curesOf(
      liveTrial(
        withHistory(() =>
          made([
            type('Boat'),
            stages('boat', ['Moored', 'Ready', 'Make ready']),
            type('Permit'),
            link('permit', 'Boat', 'boat'),
            stages(
              'permit',
              ['Asked', 'Given', 'Give'],
              ['Given', 'Out', 'Go'],
            ),
            role('clerk', 'Clerk', [
              'permit_read',
              'permit_update',
              'boat_read',
            ]),
            ...more,
            waits('permit', 'Go', {
              kind: 'linkedIn',
              link: relation('permit_boat'),
              states: ['Ready'],
            }),
          ] as Row[]),
        ),
      ),
      'marked',
      'permit_action_go',
    );
  const later = /may be filled in or changed later/u;
  const narrowed = offered(
    cures({
      kind: 'narrowPermission',
      target: { kind: 'operation', id: operation('permit_update') },
      roleKey: 'clerk',
    }),
    later,
  );
  assert.deepEqual(narrowed.change.notFor, ['clerk']);
  assert.match(
    narrowed.changes.opens.join(' '),
    /and not by the role “Clerk”/u,
  );
  // The same without that is no fix: the role has the right, and not the action.
  const free = changed(narrowed.design as Row, (design) => {
    design.operationRoleNarrowings = (
      design.operationRoleNarrowings as Row[]
    ).filter(({ operationId }) => operationId === operation('permit_update'));
  });
  const before = changed(free, (design) => {
    design.operations = (design.operations as Row[]).filter(
      ({ operationId }) => !String(operationId).includes('permit_set_'),
    );
  });
  assert.match(rightProblem(before, free) ?? '', /“Clerk”.*taken from it/u);

  const some = offered(
    cures({
      kind: 'declareLinkLater',
      entity: entity('permit'),
      links: [relation('permit_boat')],
      change: 'yes',
      stages: [id('state.custom_permit_asked')],
    }),
    later,
  );
  assert.deepEqual(some.change.stages, [
    id('state.custom_permit_asked'),
    id('state.custom_permit_given'),
  ]);
  assert.match(
    some.changes.drops.join(' '),
    /“Change Boat” on Permit can then also be done while Permit is “Given”/u,
  );
});

test('a link by which a role sees its own records is opened by no fix', () => {
  const trial = liveTrial(
    withHistory(() =>
      made([
        type('Permit'),
        {
          kind: 'addLink',
          entity: entity('permit'),
          label: 'Keeper',
          target: id('entity.party'),
        },
        stages('permit', ['Asked', 'Given', 'Give'], ['Given', 'Out', 'Go']),
        role('clerk', 'Clerk', ['permit_read', 'permit_update']),
        {
          kind: 'declareRoleReads',
          roleKey: 'clerk',
          entity: entity('permit'),
          hiddenFields: [],
          ownBy: relation('permit_keeper'),
        },
        waits('permit', 'Go', {
          kind: 'whenThen',
          then: { kind: 'link', link: relation('permit_keeper'), is: 'filled' },
        }),
      ]),
    ),
  );
  const { cures, refused } = curesOf(trial, 'marked', 'permit_action_go');
  assert.ok(!cures.some(({ says }) => says.includes('changed later')));
  assert.ok(
    refused.some(({ why }) => why.includes('sees their own records')),
    JSON.stringify(refused),
  );
});

test('the same of a link by which that passes down a tree', () => {
  const show = (...more: readonly unknown[]) =>
    curesOf(
      liveTrial(
        withHistory(() =>
          made([
            type('Cabin'),
            {
              kind: 'addLink',
              entity: entity('cabin'),
              label: 'Keeper',
              target: id('entity.party'),
            },
            type('Nook'),
            link('nook', 'Cabin', 'cabin'),
            type('Trinket'),
            link('trinket', 'Nook', 'nook'),
            stages(
              'trinket',
              ['Kept', 'Shown', 'Show'],
              ['Shown', 'Gone', 'Go'],
            ),
            ...more,
            waits('trinket', 'Go', {
              kind: 'whenThen',
              then: {
                kind: 'link',
                link: relation('trinket_nook'),
                is: 'filled',
              },
            }),
          ] as Row[]),
        ),
      ),
      'marked',
      'trinket_action_go',
    ).cures.some(({ says }) => says.includes('changed later'));
  assert.ok(show(), 'without a tree it is a fix');
  assert.ok(
    !show(
      {
        kind: 'declareRecordTree',
        stands: 'yes',
        name: 'Where it is',
        links: [relation('nook_cabin'), relation('trinket_nook')],
      },
      role('warden', 'Warden', ['cabin_read', 'nook_read', 'trinket_read']),
      {
        kind: 'declareRoleReads',
        roleKey: 'warden',
        entity: entity('cabin'),
        hiddenFields: [],
        ownBy: relation('cabin_keeper'),
      },
      {
        kind: 'declareRoleReads',
        roleKey: 'warden',
        entity: entity('trinket'),
        hiddenFields: [],
        ownUnder: id('record_tree.custom_where_it_is'),
      },
    ),
  );
});

test('C3: a stage in which a record can be changed again says what was asked before it', () => {
  const trial = liveTrial(
    withHistory(() =>
      made([
        type('Trial', [
          { label: 'Cost', type: 'number' },
          { label: 'Score', type: 'number' },
        ]),
        lines('trial', 'Notes', [
          { label: 'Note', type: 'text', required: true },
        ]),
        stages('trial', ['Begun', 'Done', 'Finish'], ['Done', 'Filed', 'File']),
        check(
          'trial',
          'cost',
          compare(own('trial_cost'), 'lessThan', whole(1000)),
          ['action_finish'],
        ),
        check(
          'trial',
          'score',
          compare(own('trial_score'), 'greaterThan', whole(9)),
          ['action_file'],
        ),
      ]),
    ),
  );
  const again = ask(
    offered(
      curesOf(trial, 'when', 'trial_action_file'),
      /can also be edited while it is Done/u,
    ),
  );
  assert.match(
    again,
    /“Cost” of Trial can be written again while it is “Done”, and then it goes on without this, which “Finish” asks for: the check “The check cost/u,
  );
});

/** A trial that is locked once it is done, and is filed with a cost. */
const TRIAL = (...more: readonly unknown[]) =>
  liveTrial(
    withHistory(() =>
      made([
        type('Trial', [
          { label: 'Cost', type: 'number' },
          { label: 'Seen by', type: 'text' },
        ]),
        lines('trial', 'Notes', [
          { label: 'Note', type: 'text', required: true },
        ]),
        stages(
          'trial',
          ['Begun', 'Done', 'Finish'],
          ['Done', 'Weighed', 'Weigh'],
          ['Weighed', 'Filed', 'File'],
        ),
        ...more,
        waits('trial', 'File', {
          kind: 'whenThen',
          then: { kind: 'field', field: field('trial_cost'), is: 'filled' },
        }),
      ] as Row[]),
    ),
  );
test('C3: an action on the way that asks for a value says what was asked about it before', () => {
  const weigh = (...more: readonly unknown[]) =>
    offered(
      curesOf(TRIAL(...more), 'marked', 'trial_action_file'),
      /“Weigh” asks for “Cost” itself/u,
    );
  assert.match(
    ask(
      weigh({
        ...waits('trial', 'Finish', {
          kind: 'whenThen',
          when: { kind: 'field', field: field('trial_cost'), is: 'filled' },
          then: { kind: 'field', field: field('trial_seen_by'), is: 'filled' },
        }),
      }),
    ),
    /“Cost” of Trial can be written again while it is “Done”, by “Weigh”, and then it goes on without this, which “Finish” asks for/u,
  );
  assert.match(
    ask(
      weigh({
        kind: 'requireApproval',
        entity: entity('trial'),
        action: 'Finish',
      }),
    ),
    /“Cost” of Trial can be written again while it is “Done”.*“Finish” needs a yes/u,
  );
  // Nothing was asked of it: then there is nothing to say but that it is asked.
  assert.match(ask(weigh()), /Write it as a draft\?$/u);
  const clerk = weigh(
    role('clerk', 'Clerk', [
      'trial_read',
      'trial_update',
      'trial_action_weigh',
    ]),
    {
      kind: 'narrowPermission',
      target: { kind: 'operation', id: operation('trial_update') },
      roleKey: 'clerk',
    },
  );
  assert.match(
    clerk.changes.opens.join(' '),
    /lets the role “Clerk” write “Cost”, which may not edit Trial/u,
  );
});

test('C3: what a new way opens behind the stage it leads to is said too', () => {
  const given = (action: string, box: string) =>
    waits('permit', action, { kind: 'textGiven', field: field(box) });
  const live = withHistory(() =>
    made([
      type('Permit', [
        { label: 'Seen by', type: 'text' },
        { label: 'Haste', type: 'text' },
      ]),
      stages(
        'permit',
        ['Asked', 'Ready', 'Check'],
        ['Asked', 'Ready', 'Hurry'],
        ['Asked', 'Refused', 'Refuse'],
      ),
      given('Check', 'permit_seen_by'),
      given('Hurry', 'permit_haste'),
    ]),
  );
  const trial: Trial = {
    ...liveTrial(live),
    pending: [
      {
        kind: 'extendLifecycle',
        entity: entity('permit'),
        states: [{ label: 'On hold' }],
        transitions: [{ label: 'Release', from: 'On hold', to: 'Ready' }],
      },
    ],
  };
  const round = ask(
    offered(
      curesOf(trial, 'whole', 'permit_on_hold'),
      /“Make it On hold”, from Refused/u,
    ),
  );
  for (const [by, what] of [
    ['Check', 'Seen by'],
    ['Hurry', 'Haste'],
  ])
    assert.ok(
      round.includes(
        `“Make it On hold” opens a way for Permit to “Ready” without this, which “${by!}” asks for: “${what!}”`,
      ),
      round,
    );
});

test('a fix that changes the way through the stages is offered to nobody yet', () => {
  const trial = goesRound();
  const asked = askedOf(trial);
  const offers = (options: CureOptions) =>
    asked.report.findings
      .filter(isFault)
      .flatMap((finding) => cureOf(trial, finding, options, asked).cures);
  assert.ok(offers({ stages: true }).some(({ says }) => /Make it/u.test(says)));
  const more = JSON.stringify(offers({}).map(({ change }) => change));
  assert.ok(!/"transitions":\[\{|editableIn/u.test(more), more);
});

/** The open change brings a stage “On hold”, and no way to it. */
const onHold = (
  permit: readonly unknown[],
  release: Row,
  more: Row = {},
): Trial => ({
  ...liveTrial(withHistory(() => made(permit as Row[]))),
  pending: [
    {
      kind: 'extendLifecycle',
      entity: entity('permit'),
      states: [{ label: 'On hold' }],
      transitions: [{ label: 'Release', from: 'On hold', ...release }],
      ...more,
    } as unknown as Change,
  ],
});
const held = (from: string, ...trial: Parameters<typeof onHold>) =>
  ask(
    offered(
      curesOf(onHold(...trial), 'whole', 'permit_on_hold'),
      new RegExp(`“Make it On hold”, from ${from}`, 'u'),
    ),
  );
const PERMIT = [
  type('Permit', [
    { label: 'Seen by', type: 'text' },
    { label: 'Cost', type: 'number' },
  ]),
  stages('permit', ['Asked', 'Checked', 'Check'], ['Checked', 'Filed', 'File']),
];
const ROWS = lines('permit', 'Rows', [
  { label: 'Row', type: 'text', required: true },
]);
const YES = {
  kind: 'requireApproval',
  entity: entity('permit'),
  action: 'Check',
};
const SEEN = waits('permit', 'Check', {
  kind: 'textGiven',
  field: field('permit_seen_by'),
});
test('C3: what a stage that nobody could reach lets somebody write is said', () => {
  const cost = [field('permit_cost')];
  assert.match(
    held('Checked', [...PERMIT, ROWS, YES], {
      to: 'Filed',
      asks: cost,
      mustFill: cost,
    }),
    /“Cost” of Permit can be written again while it is “On hold”, by “Release”, and then it goes on without this, which “Check” asks for: “Check” needs a yes/u,
  );
  const editable = { editableIn: ['On hold'] };
  assert.match(
    held('Checked', [...PERMIT, ROWS, SEEN], { to: 'Filed' }, editable),
    /“Seen by” of Permit can be written again while it is “On hold”, and then it goes on without this, which “Check” asks for/u,
  );
  // Where it can always be edited nothing that was asked is lost.
  assert.match(
    held('Checked', [...PERMIT, SEEN], { to: 'Filed' }),
    /On hold”, from Checked\. Write it as a draft\?$/u,
  );
});

test('C3: a check on a figure that is worked out holds no longer once what it is of is written', () => {
  const few = {
    ...check(
      'permit',
      'few',
      compare(own('permit_rows_in_it'), 'greaterThan', whole(0)),
      ['action_check'],
    ),
  };
  const count = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity('permit'),
    value: {
      kind: 'total',
      label: 'Rows in it',
      operator: 'count',
      relationId: relation('permit_lines_parent'),
    },
  };
  assert.match(
    held(
      'Checked',
      [...PERMIT, ROWS, count, few],
      { to: 'Filed' },
      { editableIn: ['On hold'] },
    ),
    /can be written again while it is “On hold”, and then it goes on without this, which “Check” asks for: the check “The check few/u,
  );
});

test('what the check cannot follow is gone round by no fix', () => {
  const some = {
    ...SEEN,
    askedWhen: compare(
      own('permit_cost'),
      'greaterThan',
      fixed({
        ...{ kind: 'decimal', value: '1000', precision: 18, scale: 6 },
        ...{ unit: null, currency: null },
      }),
    ),
  };
  for (const [name, trial, question, subject] of [
    [
      'a new way',
      onHold([...PERMIT, ROWS, some], { to: 'Filed' }),
      'whole',
      'permit_on_hold',
    ],
    [
      'a value on the way',
      liveTrial(
        withHistory(() =>
          made([
            PERMIT[0],
            stages(
              'permit',
              ['Asked', 'Checked', 'Check'],
              ['Checked', 'Weighed', 'Weigh'],
              ['Weighed', 'Filed', 'File'],
            ),
            ROWS,
            some,
            waits('permit', 'File', {
              kind: 'whenThen',
              then: {
                kind: 'field',
                field: field('permit_seen_by'),
                is: 'filled',
              },
            }),
          ] as Row[]),
        ),
      ),
      'marked',
      'permit_action_file',
    ],
  ] as const) {
    const { refused } = curesOf(trial, question, subject);
    assert.ok(
      refused.some(({ why }) => why.includes('cannot follow all')),
      `${name}: ${JSON.stringify(refused)}`,
    );
  }
});

test('nothing is told of a way that the fix leaves as it was, nor of one that still asks', () => {
  const at = ['Ant', 'Bee', 'Cat', 'Dog', 'Eel', 'Fox'];
  const ways = at
    .slice(0, -1)
    .flatMap((from, index) =>
      ['a', 'b'].map(
        (by) => [from, at[index + 1]!, `By ${by} from ${from}`] as const,
      ),
    );
  const many = liveTrial(
    withHistory(() =>
      made([
        type('Job', [{ label: 'Crew', type: 'text' }]),
        stages('job', ...ways, ['Fox', 'Shut', 'Shut']),
        ...ways.map(([, , action]) => ({
          kind: 'requireApproval',
          entity: entity('job'),
          action,
        })),
        waits('job', 'Shut', {
          kind: 'whenThen',
          then: { kind: 'field', field: field('job_crew'), is: 'filled' },
        }),
        lines('job', 'Rows', [{ label: 'Row', type: 'text', required: true }]),
      ] as Row[]),
    ),
  );
  const must = offered(
    curesOf(many, 'marked', 'job_action_shut'),
    /has to be filled in on every new Job/u,
  );
  assert.deepEqual(must.changes.reaches, []);
  // Whoever takes the boat off before “Go” is asked for it there.
  const boat = liveTrial(
    withHistory(() =>
      made([
        type('Boat'),
        type('Permit'),
        link('permit', 'Boat', 'boat'),
        stages('permit', ['Asked', 'Given', 'Give'], ['Given', 'Gone', 'Go']),
        waits('permit', 'Go', {
          kind: 'whenThen',
          then: { kind: 'link', link: relation('permit_boat'), is: 'filled' },
        }),
      ] as Row[]),
    ),
  );
  const { reaches } = offered(
    curesOf(boat, 'marked', 'permit_action_go'),
    /may be filled in or changed later/u,
  ).changes;
  assert.equal(reaches.length, 1, JSON.stringify(reaches));
  assert.match(reaches[0]!, /while it is “Gone”/u);
});

test('C3: of two ways on, each with its own check, a stage further on loses neither', () => {
  const given = (action: string, box: string) =>
    waits('permit', action, { kind: 'textGiven', field: field(box) });
  const said = held(
    'Refused',
    [
      type(
        'Permit',
        ['Seen', 'Haste', 'Paid', 'Waived'].map((label) => ({
          label,
          type: 'text',
        })),
      ),
      stages(
        'permit',
        ['Asked', 'Ready', 'Check'],
        ['Asked', 'Ready', 'Hurry'],
        ['Ready', 'Given', 'Pay'],
        ['Ready', 'Given', 'Waive'],
        ['Asked', 'Refused', 'Refuse'],
      ),
      given('Check', 'permit_seen'),
      given('Hurry', 'permit_haste'),
      given('Pay', 'permit_paid'),
      given('Waive', 'permit_waived'),
    ],
    { to: 'Ready' },
  );
  assert.match(said, /“Seen”.*“Haste”/u);
  assert.doesNotMatch(said, /Paid|Waived/u);
});

test('a link that is changed beside editing says what editing asks', () => {
  const trial = liveTrial(
    withHistory(() =>
      made([
        type('Boat'),
        type('Permit'),
        link('permit', 'Boat', 'boat'),
        stages('permit', ['Asked', 'Given', 'Give'], ['Given', 'Out', 'Go']),
        {
          kind: 'requireApproval',
          entity: entity('permit'),
          changes: true,
          whileIn: ['Given'],
        },
        waits('permit', 'Go', {
          kind: 'whenThen',
          then: { kind: 'link', link: relation('permit_boat'), is: 'filled' },
        }),
      ] as Row[]),
    ),
  );
  assert.match(
    ask(
      offered(
        curesOf(trial, 'marked', 'permit_action_go'),
        /may be filled in or changed later/u,
      ),
    ),
    /“Change Boat” on Permit writes “Boat” without this, which “Edit Permit” asks for:.*needs a yes/u,
  );
});

test('the same where that link is changed in one stage more', () => {
  const trial = liveTrial(
    withHistory(() =>
      made([
        type('Boat'),
        type('Permit'),
        link('permit', 'Boat', 'boat'),
        stages('permit', ['Asked', 'Given', 'Give'], ['Given', 'Out', 'Go']),
        {
          kind: 'declareLinkLater',
          entity: entity('permit'),
          links: [relation('permit_boat')],
          change: 'yes',
          stages: [id('state.custom_permit_asked')],
        },
        {
          kind: 'requireApproval',
          entity: entity('permit'),
          changes: true,
          whileIn: ['Given'],
        },
        waits('permit', 'Go', {
          kind: 'whenThen',
          then: { kind: 'link', link: relation('permit_boat'), is: 'filled' },
        }),
      ] as Row[]),
    ),
  );
  assert.match(
    ask(
      offered(
        curesOf(trial, 'marked', 'permit_action_go'),
        /may be filled in or changed later/u,
      ),
    ),
    /“Change Boat” on Permit writes “Boat” without this, which “Edit Permit” asks for:.*needs a yes/u,
  );
});

test('a role from which an action was taken gets no other way to the same stage', () => {
  const trial = liveTrial(
    withHistory(() =>
      made([
        type('Permit'),
        stages(
          'permit',
          ['Asked', 'Given', 'Give'],
          ['Given', 'Revoked', 'Revoke'],
        ),
        {
          kind: 'narrowPermission',
          target: { kind: 'operation', id: operation('permit_action_give') },
          roleKey: 'admin',
        },
        ...VOYAGE,
      ] as Row[]),
    ),
  );
  const { cures, refused } = curesOf(trial, 'when', 'voyage_action_sail');
  assert.ok(!cures.some(({ says }) => says.includes('Make it Given')));
  assert.ok(
    refused.some(({ why }) => /“Admin” bring a record where/u.test(why)),
    JSON.stringify(refused),
  );
});

test('nor in two steps', () => {
  const { cures, refused } = curesOf(
    onHold(
      [
        type('Permit'),
        stages('permit', ['Asked', 'Given', 'Give'], ['Given', 'Gone', 'Go']),
        {
          kind: 'narrowPermission',
          target: { kind: 'operation', id: operation('permit_action_give') },
          roleKey: 'admin',
        },
      ],
      { to: 'Given' },
    ),
    'whole',
    'permit_on_hold',
  );
  assert.ok(!cures.some(({ says }) => says.includes('from Asked')));
  // From where it was given already, nothing was taken from anybody.
  assert.ok(cures.some(({ says }) => says.includes('from Given')));
  assert.ok(refused.some(({ why }) => /“Admin” bring a record/u.test(why)));
});

test('an approval in steps is not made anew without its steps, and who is asked no more is named', () => {
  const steps = [
    role('keeper', 'Keeper', ['oil_order_read']),
    role('master', 'Master', ['oil_order_read']),
  ];
  const live = (approval: Row) =>
    made([
      type('Oil order'),
      stages('oil_order', ['Written', 'Sent', 'Send']),
      ...steps,
      {
        kind: 'requireApproval',
        entity: entity('oil_order'),
        action: 'Send',
        ...approval,
      },
      role('keeper', 'Keeper', ['oil_order_read', 'oil_order_approve_send']),
    ]);
  const both = {
    inOrder: {
      steps: ['keeper', 'master'].map((roleKey) => ({
        approver: { kind: 'role', roleKey },
      })),
    },
  };
  const trial = liveTrial(withHistory(() => live(both)));
  const { cures } = curesOf(trial, 'who', 'oil_order_action_send');
  assert.deepEqual(
    cures.map(({ says }) => says),
    [],
    'both steps would be gone',
  );
  const { drops } = readChanges(
    inUse(live(both)),
    inUse(live({ requesterMayDecide: true })),
  );
  for (const who of ['the role “Keeper”', 'the role “Master”'])
    assert.ok(
      drops.includes(
        `${who} is not asked for a yes to “Send” on Oil order any more`,
      ),
      JSON.stringify(drops),
    );
});

test('a way that the check itself breaks on takes no other way with it', () => {
  // The link as a must closes a ring, on which the check never ends.
  const trial = liveTrial(
    withHistory(() =>
      made([
        type('Boat'),
        type('Permit'),
        link('permit', 'Boat', 'boat', true),
        type('Voyage'),
        link('voyage', 'Permit', 'permit', true),
        link('boat', 'Voyage', 'voyage'),
        stages('voyage', ['Planned', 'Out', 'Sail']),
        stages('boat', ['Moored', 'Ready', 'Make ready']),
        waits('boat', 'Make ready', {
          kind: 'linkedIn',
          link: relation('boat_voyage'),
          states: ['Out'],
        }),
      ]),
    ),
  );
  const { cures, refused } = curesOf(trial, 'marked', 'boat_action_make_ready');
  assert.ok(cures.length > 0);
  assert.ok(
    refused.some(({ why }) => why.includes('the check breaks on it')),
    JSON.stringify(refused),
  );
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

test('a fix that would give a right, or take one away that is live, is not offered', () => {
  const of = (name: string) =>
    CASES.find((one) => one.road === 'live' && one.name === name)!.trial();
  const send = 'oil_order_action_send';
  const given = curesOf(of('the right to approve was taken off'), 'who', send);
  assert.ok(
    !given.cures.some(({ says }) => says.includes('approve it too')),
    'a right is given',
  );
  assert.ok(
    given.refused.some(({ why }) => /gives the role “Keeper”/u.test(why)),
    JSON.stringify(given.refused),
  );
  const gone = curesOf(
    of('a company of one person, and an approval by another'),
    'who',
    send,
  );
  assert.ok(
    !gone.cures.some(({ says }) => says.includes('needs no approval')),
    'a right that is live goes',
  );
  assert.ok(
    gone.refused.some(({ why }) => /is live and would be gone/u.test(why)),
    JSON.stringify(gone.refused),
  );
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
