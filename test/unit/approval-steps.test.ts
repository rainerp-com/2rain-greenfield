/**
 * APPROVAL-STEPS-1 without a database: which steps a record asks for, what is
 * asked because it cannot be told, what a yes covers, and what a design refuses.
 * All of it on a record type a company made, which no code names.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  approvalStepsAsked,
  approvalStepsNeeded,
} from '../../packages/canonical-model/src/approval-amount.js';
import {
  approvalStepValues,
  askedRounds,
  coveredValues,
  stepsInOrderNow,
  type KnownNow,
} from '../../packages/canonical-model/src/approval-steps.js';
import { operandKey } from '../../packages/canonical-model/src/condition.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compiledApprovalBindings,
  type CompiledMoveApproval,
} from '../../packages/canonical-model/src/move-approval.js';
import {
  applyCustomizationPatches,
  DRAFTER_KINDS,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  approvalSentences,
  type DiffDefinition,
} from '../../packages/customization/src/render.js';
import {
  above,
  ABROAD,
  field,
  inOrder,
  isCondition,
  KILN,
  KILN_DESIGN,
  LATE,
  NS,
  OWNER,
  relation,
  REMARKED,
  role,
  THREE,
  TRIAL,
} from '../helpers/approval-steps-design.js';
import {
  approvalArgumentsDigest,
  approvalStepBinding,
  stepImage,
} from '../../packages/postgres-provider/src/move-approval.js';

const released = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
const staff = (roleKey: string) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label: roleKey === 'shop' ? 'Shop' : 'Books',
    applicationPermissions: [`${NS}:permission.custom_kiln_order_read`],
  },
});
const applied = (base: Record<string, unknown>, patches: readonly unknown[]) =>
  applyCustomizationPatches(
    base,
    patches.map((patch) => {
      const parsed = parseCustomizationPatch(patch);
      assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
      return parsed.patch;
    }),
  );
const made = applied(released, [...KILN_DESIGN, staff('shop'), staff('books')]);
assert.ok(made.status === 'applied', JSON.stringify(made));
const BASE = made.authored as Record<string, unknown>;
const design = (...patches: readonly unknown[]) => {
  const next = applied(BASE, patches);
  assert.ok(next.status === 'applied', JSON.stringify(next));
  return normalizeApplicationPackage(
    next.authored as Parameters<typeof normalizeApplicationPackage>[0],
  );
};
const bound = (definition: unknown) =>
  compiledApprovalBindings(
    definition as Parameters<typeof compiledApprovalBindings>[0],
  );
const compiled = (
  steps: readonly Record<string, unknown>[],
  over = {},
): CompiledMoveApproval => {
  const { moves, problem } = bound(design(inOrder(steps, over)));
  assert.equal(problem, null);
  return moves.get(`${NS}:operation.custom_kiln_order_action_agree`)!;
};

const COUNTRY = `${relation('custom_kiln_order_grower')} ${field('custom_grower_country')}`;
const TOTAL = field('custom_kiln_order_total');
const HERE = `${NS}:option.custom_grower_country_here`;
const AWAY = `${NS}:option.custom_grower_country_abroad`;
const known = (values: Readonly<Record<string, KnownNow>>) =>
  new Map(Object.entries(values));
const cad = (value: string | null): KnownNow => ({ value, currency: 'CAD' });
const now = (
  approval: CompiledMoveApproval,
  values: Readonly<Record<string, KnownNow>>,
) => stepsInOrderNow(approval, known(values), '2026-12-29');
const asked = (
  approval: CompiledMoveApproval,
  values: Readonly<Record<string, KnownNow>>,
) =>
  approvalStepsAsked(approval, {
    amount: null,
    currency: null,
    steps: now(approval, values),
  });

test('a step can be asked by the record’s fields, its links, what they name and its own totals', () => {
  const offered = new Map(
    approvalStepValues(design(), KILN).map((one) => [
      operandKey(one.operand),
      one,
    ]),
  );
  assert.equal(offered.get(COUNTRY)?.kind, 'choice');
  assert.equal(offered.get(TOTAL)?.kind, 'money');
  assert.equal(offered.get(relation('custom_kiln_order_grower'))?.kind, 'link');
  assert.equal(offered.get(field('custom_kiln_order_delivery'))?.kind, 'day');
});

test('the stage of a linked record can be asked of, the record’s own cannot', () => {
  const linked = {
    kind: 'addLink',
    entity: KILN,
    label: 'Trial',
    target: TRIAL,
  };
  const of = design(linked);
  const labels = approvalStepValues(of, KILN).map(({ label }) => label);
  assert.ok(labels.includes('Trial (Glaze trial): Status'));
  assert.ok(
    !labels.includes('Status'),
    'an action starts from one stage, so its own stage asks nothing',
  );
  const passed = isCondition(
    {
      kind: 'path',
      schemaVersion: 'v6',
      relationIds: [relation('custom_kiln_order_trial')],
      fieldId: `${NS}:derived_state_field.machine.custom_glaze_trial`,
    },
    'equal',
    {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: {
        kind: 'text',
        value: `${NS}:state.custom_glaze_trial_passed`,
      },
    },
  );
  assert.equal(
    bound(design(linked, inOrder([{ approver: OWNER, when: passed }]))).problem,
    null,
  );
  const own = {
    ...passed,
    left: {
      kind: 'field',
      schemaVersion: 'v6',
      fieldId: `${NS}:derived_state_field.machine.custom_kiln_order`,
      select: 'value',
    },
  };
  for (const when of [
    own,
    { kind: 'all', schemaVersion: 'v6', terms: [REMARKED, own] },
  ])
    assert.match(
      bound(design(inOrder([{ approver: OWNER, when }]))).problem?.rule ?? '',
      /cannot go by the record’s own Status: an action starts from one stage/u,
    );
  // The assistant is told the same: what it is offered here is what stands.
  const [, ownFields, linkedFields] =
    /its field \{[^}]*\} \(([^)]*)\), a link .* a field of the record a link names \{[^}]*\} \(([^)]*)\)/u.exec(
      DRAFTER_KINDS.requireApproval.guidance,
    ) ?? [];
  assert.match(ownFields ?? '', /never its own stage: that is refused/u);
  assert.match(ownFields ?? '', /put the approval on the action that starts/u);
  assert.match(linkedFields ?? '', /^the stage of that linked record too$/u);
});

/** Worked out by the code of before the steps: a request or a yes that is
 * stored already must go on being the one it was. */
test('an older approval keeps its bytes and its digest', () => {
  const approver = { kind: 'role', roleKey: 'lead' } as const;
  const decides = { deciderPermissionId: 'p' };
  const over = [
    {
      lineId: 'l',
      line: '1 Pot',
      what: 'Price',
      value: '12',
      against: 'Agreed',
      limit: '10',
      currency: 'CAD',
      theirCurrency: 'CAD',
    },
  ];
  const input = {
    recordId: 'r',
    expectedRevision: 3,
    arguments: { note: 'x' },
  };
  const image = { digest: 'the image of the record', company: null };
  for (const [approval, at, step, bytes, digest] of [
    [
      {
        ...decides,
        amount: {},
        steps: [
          { above: '500.00', approver: OWNER },
          { above: '999.99', approver },
        ],
      },
      { amount: '1200.50', currency: 'CAD' },
      2,
      '{"step":2,"of":2,"amount":"1200.50","currency":"CAD"}',
      '942921e0fa0b88036927904c53e59ffb597e3df2a32dc44369b28e780171448a',
    ],
    [
      { ...decides, steps: [{ lines: true as const, approver: OWNER }] },
      { amount: null, currency: null, over },
      1,
      '{"step":1,"of":1,"over":[{"lineId":"l","line":"1 Pot","what":"Price","value":"12","against":"Agreed","limit":"10","currency":"CAD","theirCurrency":"CAD"}]}',
      '573b8542b80c7905c619a9b702a0a5a8bf15051a434cd5d229645fcd302cc74d',
    ],
    [
      decides,
      undefined,
      1,
      undefined,
      'c1645bd0d58c4862730a96bace41ac3b32c8c2d3a1dcedb17249205ea36fa0c3',
    ],
  ] as const) {
    const older: Parameters<typeof approvalStepBinding>[0] = approval;
    const stored = approvalStepBinding(older, at, step, step);
    assert.equal(JSON.stringify(stored), bytes);
    assert.equal(
      approvalArgumentsDigest('move', input, undefined, [], stored),
      digest,
    );
    assert.equal(
      stepImage(older, at, step, image, KILN, 'r', {
        release: { releaseId: 'one' },
        pointer: { fence: '1' },
      } as never),
      image.digest,
    );
  }
});

test('the middle step is left out up to its limit and asked one cent above it', () => {
  const approval = compiled(THREE);
  const of = (country: string, total: string) =>
    asked(approval, { [COUNTRY]: { value: country }, [TOTAL]: cad(total) });
  assert.deepEqual(of(AWAY, '9000'), [1, 3]);
  assert.deepEqual(of(AWAY, '10000.0000'), [1, 3]);
  assert.deepEqual(of(AWAY, '10000.01'), [1, 2, 3]);
  assert.deepEqual(of(HERE, '9000'), [3]);
  const [shop, books] = now(approval, {
    [COUNTRY]: { value: HERE },
    [TOTAL]: cad('9400'),
  });
  assert.equal(shop?.because, 'not');
  assert.deepEqual(books?.values, [
    { key: TOTAL, label: 'Total', shown: '9,400.00 CAD' },
  ]);
  assert.match(books?.words ?? '', /^Total is more than CAD 10000$/u);
});

test('what cannot be told is asked and says why, never left out', () => {
  const approval = compiled(THREE);
  const said = (values: Readonly<Record<string, KnownNow>>) =>
    now(approval, values)
      .slice(0, 2)
      .map(({ asked: is, because, unknown }) => [is, because, unknown]);
  assert.deepEqual(said({ [COUNTRY]: { value: null }, [TOTAL]: cad(null) }), [
    [true, 'unknown', ['Grower: Country is empty']],
    [true, 'unknown', ['Total is empty']],
  ]);
  assert.deepEqual(
    said({
      [COUNTRY]: { value: null, unread: 'gone' },
      [TOTAL]: { value: '5', currency: 'USD' },
    }),
    [
      [
        true,
        'unknown',
        ['Grower: Country: the linked record is no longer there'],
      ],
      [true, 'unknown', ['Total is in USD, not in CAD']],
    ],
  );
  // Nothing at hand at all: every step, and never “not needed”.
  assert.deepEqual(asked(approval, {}), [1, 2, 3]);
  assert.equal(approvalStepsNeeded(approval, undefined), null);
});

test('whether something is filled in cannot be told of what could not be read', () => {
  const filled = compiled([{ approver: OWNER, when: REMARKED }]);
  const remark = field('custom_kiln_order_remark');
  assert.deepEqual(asked(filled, { [remark]: { value: null } }), []);
  assert.deepEqual(
    asked(filled, { [remark]: { value: null, unread: 'failed' } }),
    [1],
  );
  const empty = compiled([
    {
      approver: OWNER,
      when: { kind: 'not', schemaVersion: 'v6', term: REMARKED },
    },
  ]);
  assert.deepEqual(asked(empty, { [remark]: { value: 'x' } }), []);
  assert.deepEqual(
    asked(empty, { [remark]: { value: null, unread: 'failed' } }),
    [1],
  );
});

test('two days of the record are compared with each other', () => {
  const approval = compiled([{ approver: OWNER, when: LATE }]);
  const of = (delivery: string | null) =>
    asked(approval, {
      [field('custom_kiln_order_promised')]: { value: '2027-01-10' },
      [field('custom_kiln_order_delivery')]: { value: delivery },
    });
  assert.deepEqual(of('2027-01-10'), []);
  assert.deepEqual(of('2027-01-11'), [1]);
  assert.deepEqual(of(null), [1]);
});

test('a yes covers what its condition reads, however a number is written', () => {
  const approval = compiled(THREE);
  const covers = (step: number, total: string, country = AWAY) =>
    coveredValues(
      approval,
      step,
      known({ [COUNTRY]: { value: country }, [TOTAL]: cad(total) }),
    );
  assert.deepEqual(covers(2, '12000'), covers(2, '12000.0000'));
  assert.notDeepEqual(covers(2, '12000'), covers(2, '12000.01'));
  assert.deepEqual(covers(1, '12000'), covers(1, '99'), 'the shop’s yes');
  assert.notDeepEqual(covers(1, '12000'), covers(1, '12000', HERE));
  // Another grower in the same country is another grower.
  const grower = (record: string) =>
    coveredValues(approval, 1, known({ [COUNTRY]: { value: AWAY, record } }));
  assert.notDeepEqual(grower('a'), grower('b'));
  // Left out, the whole record is covered; ticked, not where it cannot be told.
  const only = compiled([
    { ...THREE[0], onlyWhatItReads: true },
    THREE[1],
    THREE[2],
  ]);
  const kept = (value: string | null) =>
    now(only, { [COUNTRY]: { value }, [TOTAL]: cad('1') }).map(
      (one) => one.only ?? false,
    );
  assert.deepEqual(kept(AWAY), [true, false, false]);
  assert.deepEqual(kept(null), [false, false, false]);
});

test('steps of one round are asked together', () => {
  const approval = compiled([
    THREE[0],
    { ...THREE[1], withPrevious: true },
    THREE[2],
  ]);
  assert.deepEqual(askedRounds(approval.steps, [1, 2, 3]), [[1, 2], [3]]);
  assert.deepEqual(askedRounds(approval.steps, [2, 3]), [[2], [3]]);
  assert.deepEqual(askedRounds([{ above: '1.00', approver: OWNER }], [1]), [
    [1],
  ]);
});

test('a design refuses, in words, what cannot stand', () => {
  const problem = (steps: readonly Record<string, unknown>[]) =>
    bound(design(inOrder(steps))).problem?.rule ?? null;
  assert.match(
    problem([{ approver: OWNER, withPrevious: true }])!,
    /none before it/u,
  );
  assert.match(
    problem([{ approver: OWNER, onlyWhatItReads: true }])!,
    /covers the whole record/u,
  );
  assert.match(
    problem([{ approver: OWNER }, { approver: OWNER }])!,
    /same step stands there twice/u,
  );
  assert.match(
    problem([{ approver: OWNER, when: above('5', 'USD') }])!,
    /not kept in USD/u,
  );
  assert.match(
    problem([
      {
        approver: OWNER,
        when: isCondition(
          {
            kind: 'field',
            schemaVersion: 'v6',
            fieldId: field('nowhere'),
            select: 'value',
          },
          'equal',
          {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: { kind: 'text', value: 'x' },
          },
        ),
      },
    ])!,
    /nothing by that name/u,
  );
  const missing = applied(BASE, [inOrder([{ approver: role('nobody') }])]);
  assert.equal(missing.status, 'refused');
  const both = parseCustomizationPatch({
    ...inOrder([{ approver: OWNER }]),
    amount: { fieldId: TOTAL },
    steps: [{ above: '1.00', approver: OWNER }],
  });
  assert.equal(both.status, 'invalid');
});

test('the reviewer reads each step, what a yes covers, and what waits', () => {
  const read = (from: unknown, to: unknown) =>
    approvalSentences(from as DiffDefinition, to as DiffDefinition).join(' ');
  const first = design(inOrder(THREE));
  const on = read(design(), first);
  assert.match(
    on,
    /1\. the staff role "Shop", when Grower: Country is not Here; 2\. then the staff role "Books", when Total is more than CAD 10000; 3\. then the owner, always/u,
  );
  assert.match(on, /cannot be told/u);
  assert.match(on, /One person gives one step/u);
  const fewer = design(inOrder([THREE[0], THREE[2]], { severalByOne: true }));
  const off = read(first, fewer);
  assert.match(off, /have to be asked for again. None goes through by itself/u);
  assert.match(off, /one person may give several of them/u);
  assert.doesNotMatch(off, /One person gives one step/u);
  assert.match(read(first, design()), /no longer needs an approval/u);
  const ticked = read(
    design(),
    design(inOrder([{ ...THREE[0], onlyWhatItReads: true }])),
  );
  assert.match(ticked, /It covers only: Grower: Country\. Everything else/u);
  assert.match(ticked, /After the last yes these things can change/u);
  void ABROAD;
});
