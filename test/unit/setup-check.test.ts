/**
 * SETUP-CHECK-1: M1 to M9 and B4 of the independent reader, the five things that
 * “did not fit” between the two contracts, and new faults of the same kinds.
 * Every wrong design stands beside a right one, so that neither a false “fine”
 * nor a false alarm passes. Every type is made up; no code names one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { ActContract } from '../../packages/canonical-model/src/act-behavior.js';
import {
  checkConfig,
  VERDICT_WORDS,
  type CheckInput,
  type Finding,
} from '../../packages/canonical-model/src/config-check.js';
import {
  dropConfigBlock,
  notKnownYet,
  registerConfigBlock,
  type Act,
  type Inside,
  type Person,
} from '../../packages/canonical-model/src/config-contract.js';
import { documentAttachPermission } from '../../packages/canonical-model/src/documents.js';
import { rows } from '../../packages/canonical-model/src/record-fact.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  button,
  check,
  code,
  compare,
  designOf,
  entity,
  field,
  fixed,
  id,
  lines,
  link,
  MADE_UP,
  operation,
  own,
  permission,
  relation,
  role,
  stages,
  type,
  V,
  waits,
  whole,
  wickPrice,
} from '../helpers/config-made-up.js';
import { WRONG } from '../helpers/config-wrong.js';

// ------------------------------------------------ the 28 designs of the reader
/** What has to be told of each: the question and the block; `notKnown` where
 * the design alone cannot say; `refused` where Customize takes it from nobody;
 * `only Archive` where that alone leads on, which is a hint; `holds` for the one
 * that is right. */
const TOLD: Readonly<Record<string, string>> = {
  'photo-after-three': 'refused',
  'photo-no-box-says-so': 'notKnown open documentFields',
  'photo-nobody-may-add': 'doesNotHold who record',
  'reason-hidden-from-who-gives-it': 'refused',
  'when-then-no-star': 'doesNotHold marked rule',
  'must-on-the-linked-record': 'doesNotHold marked rule',
  'no-other-in-a-locked-stage': 'doesNotHold when condition noOther',
  'links-that-never-agree-again': 'only Archive',
  'demanded-and-refused': 'notKnown open rule',
  'approver-is-the-only-asker': 'doesNotHold who approval',
  'button-into-a-check': 'doesNotHold what rule',
  'approver-left': 'doesNotHold who approval',
  'approver-in-other-company': 'doesNotHold who approval',
  'always-no-beside-approval': 'notKnown open own code',
  'answer-that-sticks': 'doesNotHold when rule',
  'number-that-sticks': 'doesNotHold when rule',
  'step-behind-a-check': 'doesNotHold what rule',
  'step-needs-a-yes': 'doesNotHold marked approval',
  'approval-on-a-shared-record': 'doesNotHold who approval',
  'link-to-what-it-cannot-open': 'doesNotHold who record',
  'button-onto-what-it-cannot-make': 'doesNotHold who record',
  'acts-on-what-it-cannot-open': 'doesNotHold who stage',
  'workflow-too-early': 'doesNotHold who workflow',
  'workflow-needs-a-yes': 'doesNotHold who workflow',
  'workflow-makes-without-a-must': 'notKnown open workflow',
  'longer-than-the-box': 'doesNotHold what rule',
  'a-part-nobody-stated': 'notKnown open permitStops',
  'two-lines-of-approvers': 'doesNotHold who approval',
  'archived-target': 'holds',
};
const said = ({ answer, question, block }: Finding) =>
  `${answer} ${question} ${block}`;

test('the designs of the reader: none is called good that is not, and each is told by its right name', async (t) => {
  assert.deepEqual(
    WRONG.map(({ key }) => key).sort(),
    Object.keys(TOLD).sort(),
  );
  for (const { key, about, types, people, design } of WRONG)
    await t.test(key, () => {
      const wanted = TOLD[key]!;
      if (wanted === 'refused') {
        assert.throws(design);
        return;
      }
      const report = checkConfig(design(), people ? { people } : {});
      const verdicts = types.map((one) => report.types.get(entity(one)));
      if (wanted === 'holds' || wanted === 'only Archive') {
        assert.ok(verdicts.every((one) => one === 'holds'));
        assert.equal(
          report.hints.some(
            ({ subject, story }) =>
              about.test(subject) && story.includes('only Archive is left'),
          ),
          wanted !== 'holds',
        );
        return;
      }
      assert.ok(
        verdicts.some((one) => one !== 'holds'),
        'called good',
      );
      const found = report.findings.filter((one) =>
        [one.subject, one.entityId, ...(one.entityIds ?? [])].some(
          (what) => what !== undefined && about.test(what),
        ),
      );
      assert.ok(
        found.some((one) => said(one) === wanted),
        JSON.stringify(found.map(said)),
      );
    });
});

// --------------------------------------------------- M1 to M9, wrong and right
const later = (design: Row, change: (design: Row) => void): Row => {
  const copy = structuredClone(design);
  change(copy);
  return copy;
};
const list = (design: Row, key: string) => design[key] as Row[];
const over = (relationId: string, fieldId: string) => ({
  ...{ ...V, kind: 'path' },
  ...{ relationIds: [relationId], fieldId },
});
const step = (
  owner: string,
  action: string,
  over_: string,
  does: string,
  more: Row = {},
) => ({
  ...{ kind: 'addLinkedStep', entity: entity(owner), action },
  ...{ link: relation(over_), operation: operation(does) },
  ...more,
});
const holds = (
  roleKey: string,
  companies: readonly string[] | 'all' = 'all',
): Person['roles'][number] => ({ roleKey, companies });
const flow = (workflowId: string, makes: string, does: string[]) => ({
  ...{ schemaVersion: 'v6', workflowId, bodyDigest: '0'.repeat(64) },
  trigger: {
    ...{ kind: 'recordCreated', triggerVersion: 'v1' },
    recordTypeId: entity(makes),
  },
  grants: { operations: does.map(operation), queries: [] },
});
const note = { label: 'Note', type: 'text', required: true };
const score = (...more: (readonly [string, string, string])[]) =>
  designOf([
    type('Trial', [{ label: 'Score', type: 'number', required: true }]),
    lines('trial', 'Notes', [note]),
    stages(
      'trial',
      ['Begun', 'Done', 'Finish'],
      ['Done', 'Filed', 'File'],
      ...more,
    ),
    check(
      'trial',
      'high',
      compare(own('trial_score'), 'greaterThan', whole(9)),
      ['action_file'],
    ),
  ]);
const parcel = (...more: (readonly [string, string, string])[]) =>
  designOf([
    type('Parcel'),
    lines('parcel', 'Notes', [note]),
    stages(
      'parcel',
      ['Written', 'Read', 'Hand in'],
      ['Read', 'Given', 'Give'],
      ...more,
    ),
    waits('parcel', 'Give', {
      ...{ kind: 'noOther', same: [field('parcel_name')] },
      states: ['Written', 'Read', 'Given'],
    }),
  ]);
const credit = (required: boolean) =>
  designOf([
    type('Buyer', [{ label: 'Credit', type: 'number', required }]),
    type('Order'),
    link('order', 'Buyer', 'buyer', true),
    stages('order', ['Written', 'Sent', 'Send']),
    check(
      'order',
      'credit',
      compare(
        over(relation('order_buyer'), field('buyer_credit')),
        'greaterThan',
        whole(9),
      ),
      ['action_send'],
    ),
  ]);
const report = (from: number) =>
  designOf([
    type('Sighting', [{ label: 'Count', type: 'number', required: true }]),
    type('Report', [{ label: 'Count', type: 'number', required: true }]),
    link('report', 'Sighting', 'sighting'),
    button('sighting', 'Write a report', 'report', 'sighting', [
      ['name', 'name'],
      ['count', 'count'],
    ]),
    check(
      'sighting',
      'small',
      compare(own('sighting_count'), 'lessThan', whole(10)),
    ),
    check(
      'report',
      'large',
      compare(own('report_count'), 'greaterThan', whole(from)),
    ),
  ]);
const boat = (...more: unknown[]) =>
  designOf([
    type('Boat', [{ label: 'Fuel', type: 'number', required: true }]),
    stages(
      'boat',
      ['Moored', 'At sea', 'Cast off'],
      ['At sea', 'Moored', 'Moor'],
    ),
    type('Trip'),
    link('trip', 'Boat', 'boat', true),
    stages('trip', ['Planned', 'Out', 'Leave']),
    step('trip', 'Leave', 'trip_boat', 'boat_action_cast_off'),
    ...more,
  ]);
const kim: Person = { name: 'Kim', roles: [holds('keeper')] };
const orders = () =>
  designOf([
    type('Oil order'),
    stages('oil_order', ['Written', 'Sent', 'Send']),
    role('clerk', 'Clerk', [
      ...['oil_order_create', 'oil_order_read', 'oil_order_update'],
      'oil_order_action_send',
    ]),
    { kind: 'requireApproval', entity: entity('oil_order'), action: 'Send' },
    role('keeper', 'Keeper', ['oil_order_read', 'oil_order_approve_send']),
  ]);
/** A program that a button makes work without the value it reads. */
const wicks = (copied: boolean) =>
  designOf([
    type('Coil', [{ label: 'Hours', type: 'number', required: true }]),
    type('Wick', [
      { label: 'Hours', type: 'number' },
      { label: 'Length', type: 'number' },
    ]),
    link('wick', 'Coil', 'coil'),
    code(wickPrice()),
    button('coil', 'Cut a wick', 'wick', 'coil', [
      ['name', 'name'],
      ...(copied ? ([['hours', 'hours']] as const) : []),
    ]),
  ]);
const wantsLinked = (required: boolean) =>
  designOf([
    type('Shed', [{ label: 'Key', type: 'text', required }]),
    type('Visit', [
      {
        ...{ label: 'Kind', type: 'choice', required: true },
        options: ['Inside', 'Outside'],
      },
    ]),
    link('visit', 'Shed', 'shed', true),
    stages('visit', ['Planned', 'Done', 'Go']),
    check(
      'visit',
      'key',
      {
        ...{ ...V, kind: 'any' },
        terms: [
          compare(
            own('visit_kind'),
            'equal',
            fixed({
              kind: 'text',
              value: id('option.custom_visit_kind_outside'),
            }),
          ),
          {
            ...{ ...V, kind: 'required' },
            operand: over(relation('visit_shed'), field('shed_key')),
          },
        ],
      },
      ['action_go'],
    ),
  ]);

interface Pair {
  readonly name: string;
  readonly type: string;
  readonly told: string;
  readonly wrong: () => readonly [Row, CheckInput?];
  readonly right: () => readonly [Row, CheckInput?];
}
const PAIRS: readonly Pair[] = [
  {
    name: 'M2 the must stands on the linked record, whose box says nothing',
    ...{ type: 'order', told: 'doesNotHold marked rule' },
    wrong: () => [credit(false)],
    right: () => [credit(true)],
  },
  {
    name: 'M2 new: needed on the linked record in one case of the own one',
    ...{ type: 'visit', told: 'doesNotHold marked rule' },
    wrong: () => [wantsLinked(false)],
    right: () => [wantsLinked(true)],
  },
  {
    name: 'M3 a value that fails sticks; a way back mends it',
    ...{ type: 'trial', told: 'doesNotHold when rule' },
    wrong: () => [score()],
    right: () => [score(['Done', 'Begun', 'Give back'])],
  },
  {
    name: 'M4 two of the same name, and the name is locked; a way back mends it',
    ...{ type: 'parcel', told: 'doesNotHold when condition noOther' },
    wrong: () => [parcel()],
    right: () => [parcel(['Read', 'Written', 'Give back'])],
  },
  {
    name: 'M5 a button copies what the other form never takes',
    ...{ type: 'sighting', told: 'doesNotHold what rule' },
    wrong: () => [report(20)],
    right: () => [report(5)],
  },
  {
    name: 'M5 new: a button leaves out what a program of the other type reads',
    ...{ type: 'coil', told: 'doesNotHold what own code' },
    wrong: () => [wicks(false)],
    // Without a ring a program is never good; the button is.
    right: () => [designOf([type('Coil')])],
  },
  {
    name: 'M6 a step over a check that never passes',
    ...{ type: 'trip', told: 'doesNotHold what rule' },
    wrong: () => [
      boat(
        check('boat', 'low', compare(own('boat_fuel'), 'lessThan', whole(5))),
        check(
          'boat',
          'full',
          compare(own('boat_fuel'), 'greaterThan', whole(9)),
          ['action_cast_off'],
        ),
      ),
    ],
    right: () => [boat()],
  },
  {
    name: 'M6 new: a step onto a record that every company shares, pressed by a role alone',
    ...{ type: 'trip', told: 'doesNotHold who stage' },
    wrong: () => [
      designOf([
        { ...type('Buoy'), companyOwnership: 'tenantShared' },
        stages('buoy', ['Free', 'Used', 'Take']),
        type('Trip'),
        link('trip', 'Buoy', 'buoy', true),
        stages('trip', ['Planned', 'Out', 'Leave']),
        step('trip', 'Leave', 'trip_buoy', 'buoy_action_take'),
        role('keeper', 'Keeper', [
          ...['trip_create', 'trip_read', 'trip_update', 'trip_action_leave'],
          ...['buoy_read', 'buoy_action_take'],
        ]),
      ]),
      { people: [kim] },
    ],
    right: () => [
      designOf([
        type('Trip'),
        stages('trip', ['Planned', 'Out', 'Leave']),
        role('keeper', 'Keeper', [
          ...['trip_create', 'trip_read', 'trip_update', 'trip_action_leave'],
        ]),
      ]),
      { people: [kim] },
    ],
  },
  {
    name: 'M7 the only approver works in the other company',
    ...{ type: 'oil_order', told: 'doesNotHold who approval' },
    wrong: () => [
      orders(),
      {
        people: [
          { name: 'Lou', roles: [holds('clerk', ['shop'])] },
          { name: 'Kim', roles: [holds('keeper', ['harbour'])] },
        ],
        companies: [{ name: 'shop' }],
      },
    ],
    right: () => [
      orders(),
      {
        people: [
          { name: 'Lou', roles: [holds('clerk', ['shop'])] },
          { name: 'Kim', roles: [holds('keeper', ['harbour', 'shop'])] },
        ],
        companies: [{ name: 'shop' }],
      },
    ],
  },
  {
    name: 'M8 who may press it may not read the record',
    ...{ type: 'oil_order', told: 'doesNotHold who stage' },
    wrong: () => [
      later(orders(), (d) => {
        const clerk = list(d, 'staffRoles').find((r) => r.roleKey === 'clerk')!;
        clerk.applicationPermissions = (
          clerk.applicationPermissions as string[]
        ).filter((one) => one !== permission('oil_order_read'));
      }),
      { people: [{ name: 'Lou', roles: [holds('clerk')] }, kim] },
    ],
    right: () => [
      orders(),
      { people: [{ name: 'Lou', roles: [holds('clerk')] }, kim] },
    ],
  },
  {
    name: 'M9 a workflow presses an action by itself',
    ...{ type: 'trial', told: 'doesNotHold who workflow' },
    wrong: () => [
      later(score(['Done', 'Begun', 'Give back']), (d) => {
        d.workflows = [flow('file-it', 'trial', ['trial_action_finish'])];
      }),
    ],
    right: () => [score(['Done', 'Begun', 'Give back'])],
  },
];
for (const { name, type: local, told, wrong, right } of PAIRS)
  test(name, () => {
    const [bad, more] = wrong();
    const report = checkConfig(bad, more);
    assert.ok(
      report.findings.some((one) => said(one) === told),
      JSON.stringify(
        report.findings
          .filter((one) => JSON.stringify(one).includes('custom_'))
          .map((one) => [said(one), one.story]),
      ),
    );
    assert.equal(report.types.get(entity(local)), 'doesNotHold');
    const good = checkConfig(...right());
    assert.equal(
      good.types.get(entity(local)),
      'holds',
      JSON.stringify(
        good.findings.filter((one) => one.entityId === entity(local)),
      ),
    );
  });

test('M1 what nobody stated takes the answer from every type it names, and from all when it names none', () => {
  const design = designOf([
    ...MADE_UP.slice(0, 2).flatMap(({ patches }) => patches()),
  ]);
  const all = ['harbour', 'lantern', 'permit', 'voyage'] as const;
  const answers = (more: Row) => {
    const { types, verdict } = checkConfig({ ...design, ...more });
    assert.notEqual(verdict, 'holds');
    return all.map((one) => types.get(entity(one)));
  };
  assert.deepEqual(answers({}), ['holds', 'holds', 'holds', 'holds']);
  assert.deepEqual(answers({ tides: [{ at: field('lantern_height') }] }), [
    ...['holds', 'notKnown', 'holds', 'holds'],
  ]);
  // A voyage looks at its permit: what is not known of that is not known here.
  assert.deepEqual(answers({ tides: [{ at: entity('permit') }] }), [
    ...['holds', 'holds', 'notKnown', 'notKnown'],
  ]);
  assert.deepEqual(answers({ tides: [{ height: 3 }] }), [
    ...['notKnown', 'notKnown', 'notKnown', 'notKnown'],
  ]);
  // One honest line beside the kind says why, and changes nothing else.
  notKnownYet('tides', 'nobody has pressed it yet.');
  try {
    const { findings, types } = checkConfig({
      ...design,
      tides: [{ at: entity('harbour') }],
    });
    assert.equal(types.get(entity('harbour')), 'notKnown');
    assert.ok(
      findings.some(
        ({ subject, story }) =>
          subject === 'tides' && story.includes('nobody has pressed it yet'),
      ),
    );
  } finally {
    dropConfigBlock('tides');
  }
  assert.equal(VERDICT_WORDS.holds, 'nothing found');
});

test('M6 a step that needs a yes nobody can give stops the press; one that somebody can give is told as unsaid', () => {
  const design = boat(
    role('keeper', 'Keeper', ['boat_read', 'trip_read']),
    { kind: 'requireApproval', entity: entity('boat'), action: 'Cast off' },
    role('keeper', 'Keeper', [
      ...['boat_read', 'trip_read', 'boat_approve_cast_off'],
    ]),
  );
  const owner: Person = { name: 'Olive', seat: 'owner', roles: [] };
  const of = (people: Person[]) =>
    checkConfig(design, { people })
      .findings.filter(
        ({ subject }) => subject === operation('trip_action_leave'),
      )
      .map(said);
  assert.deepEqual(of([owner, kim]), ['doesNotHold marked approval']);
  assert.deepEqual(of([owner]), ['doesNotHold who approval']);
});

test('M7 what is wrong in one company alone says in which', () => {
  const { findings, types } = checkConfig(orders(), {
    people: [
      { name: 'Lou', roles: [holds('clerk')] },
      { name: 'Kim', roles: [holds('keeper', ['harbour'])] },
    ],
    companies: [{ name: 'shop' }, { name: 'harbour' }],
  });
  const [found] = findings.filter(
    ({ subject }) => subject === operation('oil_order_action_send'),
  );
  assert.match(found!.story, /^In shop: /u);
  assert.equal(types.get(entity('oil_order')), 'doesNotHold');
});

test('M9 a workflow that makes a record: what it puts in is not known, and what it can never do is told', () => {
  const [a, b] = ['harbour', 'lantern'];
  const design = designOf(MADE_UP[0]!.patches());
  const run = (does: string[], change: (d: Row) => void = () => undefined) => {
    const { findings, types } = checkConfig(
      later(design, (d) => {
        d.workflows = [flow('light-it', a!, does)];
        change(d);
      }),
    );
    return [
      findings.filter(({ subject }) => subject === 'light-it').map(said),
      types.get(entity(b!)),
    ];
  };
  assert.deepEqual(run([`${b!}_create`]), [
    ['notKnown open workflow', 'notKnown open workflow run'],
    'notKnown',
  ]);
  assert.deepEqual(
    run([`${b!}_create`], (d) => {
      list(d, 'permissions').find(
        (one) => one.permissionId === permission('lantern_create'),
      )!.lifecycle = 'retired';
    }),
    [['doesNotHold who workflow', 'notKnown open workflow run'], 'doesNotHold'],
  );
});

// --------------------------------- an engine's act behind an action of a design
/** “Put it right”: what is counted, why, and the calendar of the company. */
const PUT_RIGHT: ActContract = {
  ...{ act: 'example.own:act.put_right', label: 'Put the oil right' },
  values: {
    ...{ much: 'how much', why: 'the reason', batch: 'the batch' },
    days: {
      ...{ label: 'the calendar', is: 'setUp', page: 'Days and hours' },
      permissionId: permission('storm_check_update'),
    },
  },
  rights: [
    { permissionId: permission('storm_check_action_post'), to: 'inside' },
  ],
  always: [
    {
      ...{ id: 'core', label: 'Putting oil right' },
      needs: [
        { value: 'much', refusal: 'oil.noAmount' },
        { value: 'days', refusal: 'oil.noCalendar' },
      ],
      shows: [{ value: 'much', must: true }],
    },
  ],
  choices: [
    {
      ...{ id: 'reason', label: 'Whether a reason is wanted' },
      ...{ width: 'company', setting: 'oil.reason' },
      answers: [
        { id: 'never', label: 'never' },
        {
          ...{ id: 'always', label: 'always' },
          needs: [{ value: 'why', refusal: 'oil.noReason' }],
          shows: [{ value: 'why', must: true }],
        },
      ],
    },
    {
      ...{ id: 'followed', label: 'Whether oil has batches', width: 'company' },
      answers: [
        {
          ...{ id: 'off', label: 'no' },
          refuses: [{ value: 'batch', refusal: 'oil.noBatches' }],
        },
        {
          ...{ id: 'on', label: 'yes' },
          needs: [{ value: 'batch', refusal: 'oil.batchMissing' }],
          shows: [{ value: 'batch', must: true }],
        },
      ],
    },
  ],
};
const binds = {
  much: field('storm_check_count'),
  why: field('storm_check_reason'),
};
/** A made-up record whose action runs it, stated by a block of the test. */
const stormChecks = (
  reasonMust: boolean,
  inside: Partial<Inside>,
  roles: readonly string[] = ['storm_check_action_put_it_right'],
) =>
  later(
    designOf([
      type('Storm check', [
        { label: 'Count', type: 'number', required: true },
        {
          label: 'Reason',
          type: 'text',
          ...(reasonMust && { required: true }),
        },
        { label: 'Batch', type: 'text' },
      ]),
      stages(
        'storm_check',
        ['Open', 'Put right', 'Put it right'],
        ['Put right', 'Posted', 'Post'],
      ),
      role('keeper', 'Keeper', [
        ...['storm_check_create', 'storm_check_read', 'storm_check_update'],
        ...roles,
      ]),
    ]),
    (d) => {
      d.oilActs = [
        {
          actId: operation('storm_check_action_put_it_right'),
          inside: {
            contract: PUT_RIGHT,
            answers: [{ chosen: { followed: 'off' } }],
            binds,
            ...inside,
          },
        },
      ];
    },
  );
const shop = {
  name: 'shop',
  settings: { 'oil.reason': 'always' },
  setUp: ['days'],
};
const withOilActs = (work: () => void) => {
  registerConfigBlock({
    block: 'oil',
    reads: { oilActs: 'actId inside@any' },
    states: (design) => ({
      acts: rows(design, 'oilActs').map((one): Act => {
        const machine = rows(design, 'stateMachines').find((m) =>
          String(m.machineId).endsWith('storm_check'),
        )!;
        const [move] = rows(machine, 'transitions');
        return {
          ...{
            actId: String(one.actId),
            block: 'stage',
            label: 'Put it right',
          },
          entityId: entity('storm_check'),
          by: {
            kind: 'person',
            rights: [
              {
                permissionId: permission('storm_check_action_put_it_right'),
                to: 'press',
              },
              { permissionId: permission('storm_check_read'), to: 'read' },
            ],
          },
          from: [String((move!.fromState as Row).targetId)],
          to: String((move!.toState as Row).targetId),
          ...{ shows: [], fills: [], needs: [] },
          inside: one.inside as Inside,
        };
      }),
    }),
  });
  try {
    work();
  } finally {
    dropConfigBlock('oil');
  }
};
test('an engine’s act behind an action: every answer, setting, right and set-up of a company is asked', () =>
  withOilActs(() => {
    const ask = (design: Row, input: CheckInput = { companies: [shop] }) => {
      const { findings, types } = checkConfig(design, input);
      return [
        types.get(entity('storm_check')),
        ...findings
          .filter(
            ({ subject }) =>
              subject === operation('storm_check_action_put_it_right'),
          )
          .map(({ answer, question }) => `${answer} ${question}`),
      ];
    };
    assert.deepEqual(ask(stormChecks(true, {})), ['holds']);
    // The reason has a box that does not say so, and can be filled in there.
    assert.deepEqual(ask(stormChecks(false, {})), ['holds']);
    assert.ok(
      checkConfig(stormChecks(false, {}), { companies: [shop] }).hints.some(
        ({ story }) => /“Reason” may stay empty; whoever/u.test(story),
      ),
    );
    // (3) The answer is the setting: a copy that says something else is told.
    assert.deepEqual(
      ask(stormChecks(false, {}), {
        companies: [{ ...shop, settings: { 'oil.reason': 'never' } }],
      }),
      ['holds'],
    );
    assert.deepEqual(
      ask(
        stormChecks(true, {
          answers: [{ chosen: { followed: 'off', reason: 'never' } }],
        }),
      ),
      ['doesNotHold', 'doesNotHold what'],
    );
    assert.deepEqual(
      ask(stormChecks(true, {}), {
        companies: [{ name: 'shop', setUp: ['days'] }],
      }),
      ['notKnown', 'notKnown open'],
    );
    // CHECK-JOIN-1: a setting that says something nobody stated, an answer and
    // a question that the contract does not have: not known, and never met.
    assert.deepEqual(
      ask(stormChecks(true, {}), {
        companies: [{ ...shop, settings: { 'oil.reason': 'atFullMoon' } }],
      }),
      ['notKnown', 'notKnown open'],
    );
    for (const chosen of [
      { followed: 'atFullMoon' },
      { followed: 'off', moon: 'full' },
    ])
      assert.deepEqual(
        [...new Set(ask(stormChecks(true, { answers: [{ chosen }] })))],
        ['notKnown', 'notKnown open'],
      );
    // CHECK-JOIN-1: what only one answer of an untold setting needs is open, and
    // no fault; what every answer needs is asked for sure.
    const silent = { companies: [{ name: 'shop', setUp: ['days'] }] };
    const { why, ...noReason } = binds;
    assert.ok(why);
    assert.deepEqual(
      [...new Set(ask(stormChecks(true, { binds: noReason }), silent))],
      ['notKnown', 'notKnown open'],
    );
    assert.deepEqual(
      ask(stormChecks(true, { binds: noReason }), { companies: [shop] }),
      ['doesNotHold', 'doesNotHold what'],
    );
    const { much, ...noAmount } = binds;
    assert.ok(much);
    assert.equal(
      ask(stormChecks(true, { binds: noAmount }), silent)[0],
      'doesNotHold',
    );
    // B4: the calendar stands on another page.
    assert.deepEqual(
      ask(stormChecks(true, {}), { companies: [{ ...shop, setUp: [] }] }),
      ['doesNotHold', 'doesNotHold where'],
    );
    const { setUp, ...unsaid } = shop;
    assert.equal(setUp.length, 1);
    assert.deepEqual(ask(stormChecks(true, {}), { companies: [unsaid] }), [
      ...['notKnown', 'notKnown open'],
    ]);
    // Nothing is bound to the batch, and the action does not ask for it.
    const followed = { answers: [{ chosen: { followed: 'on' } }] };
    assert.deepEqual(ask(stormChecks(true, followed)), [
      ...['doesNotHold', 'doesNotHold what'],
    ]);
    // (1), (4) Two companies and one box: one needs it, the other refuses it.
    const both = stormChecks(true, {
      answers: [
        { company: 'shop', chosen: { followed: 'off' } },
        { company: 'harbour', chosen: { followed: 'on' } },
      ],
      binds: { ...binds, batch: field('storm_check_batch') },
    });
    assert.deepEqual(
      ask(both, { companies: [shop, { ...shop, name: 'harbour' }] }).sort(),
      ['doesNotHold', 'doesNotHold refused'].sort(),
    );
    const { findings } = checkConfig(both, {
      companies: [shop, { ...shop, name: 'harbour' }],
    });
    assert.match(
      findings.find(({ question }) => question === 'refused')!.story,
      /^In shop: .*whoever fills it in is refused/u,
    );
    // (2) The engine's own right: Kim may press it, and may not post.
    const input = { companies: [shop], people: [kim] };
    assert.deepEqual(ask(stormChecks(true, {}), input), [
      ...['doesNotHold', 'doesNotHold who'],
    ]);
    const able = stormChecks(true, {}, [
      ...['storm_check_action_put_it_right', 'storm_check_action_post'],
    ]);
    assert.deepEqual(ask(able, input), ['holds']);
    // (5) A workflow does it by itself.
    assert.equal(
      checkConfig(
        later(able, (d) => {
          d.workflows = [
            flow('put-right', 'storm_check', [
              'storm_check_action_put_it_right',
            ]),
          ];
        }),
        input,
      ).types.get(entity('storm_check')),
      'doesNotHold',
    );
  }));

test('a value that is a file, and a right of the platform that stands in no design', () => {
  const [photos, category] = [
    field('job_photos'),
    id('category.custom_job_photo'),
  ];
  const design = designOf([
    type('Job'),
    stages('job', ['Open', 'Closed', 'Close']),
    {
      kind: 'changeSet',
      patches: [
        {
          ...{ kind: 'addDocumentField', type: 'files', label: 'Photos' },
          schemaVersion: 'northstar.document-field/v1',
          ...{ entityId: entity('job'), fieldId: photos, maxCount: 5 },
          ...{ required: false, allowedCategoryIds: [category] },
        },
        {
          ...{ kind: 'addUploadCategory', label: 'Photo', maxBytes: 5_000_000 },
          schemaVersion: 'northstar.document-category/v1',
          ...{ categoryId: category, entityId: entity('job'), fieldId: photos },
          ...{ contentTypes: ['image/jpeg'], maxCount: 5, required: false },
          retentionClass: id('retention.standard'),
          ...{ visibility: 'internal', documentExpiryDate: null },
        },
      ],
    },
    waits('job', 'Close', { kind: 'filesGiven', field: photos }),
  ]);
  const attach = documentAttachPermission(entity('job'));
  const states = (must: boolean) => {
    registerConfigBlock({
      block: 'files box (test)',
      reads: { documentFields: 'fieldId' },
      states: () => ({
        values: [
          { id: photos, label: 'Photos', is: 'file', entityId: entity('job') },
        ],
        rights: [{ permissionId: attach, with: permission('job_update') }],
        acts: [
          {
            ...{ actId: 'add a file', block: 'files box (test)' },
            ...{ label: 'Add a file', entityId: entity('job') },
            by: {
              kind: 'person',
              rights: [{ permissionId: attach, to: 'press' }],
            },
            shows: [{ value: photos, must }],
            ...{ fills: [], needs: [] },
          },
        ],
      }),
    });
    try {
      const { findings, hints } = checkConfig(design);
      return [
        ...findings
          .filter(({ entityId }) => entityId === entity('job'))
          .map(({ answer, question }) => `${answer} ${question}`),
        ...hints.flatMap(({ story }) =>
          /“Photos” is empty\. Whoever is refused/u.test(story) ? ['hint'] : [],
        ),
      ];
    } finally {
      dropConfigBlock('files box (test)');
    }
  };
  // Whoever is refused can add one there, and press again.
  assert.deepEqual(states(false), ['hint']);
  assert.deepEqual(states(true), []);
});
