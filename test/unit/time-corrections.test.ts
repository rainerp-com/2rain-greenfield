/**
 * CLOCK-FIX-1: "Correct time", as the form, the assistant, the approver and
 * the compiler see it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  timeClockDeclarationProblem,
} from '../../packages/canonical-model/src/index.js';
import {
  CLOCK_STAGE_OPERATION_READER,
  CORRECTED_TIME_SURFACE_READER,
} from '../../packages/canonical-model/src/clock-stages.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  settleTime,
  timeCents,
} from '../../packages/canonical-model/src/time-corrected.js';
import * as customization from '../../packages/customization/src/index.js';
import { timeCorrectionsKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  CALL,
  timeBillingAuthored,
  VISIT,
} from '../helpers/time-billing-fixture.js';
import {
  CORRECT,
  CORRECT_PERMISSION,
  correctionSteps,
  CREDIT,
} from '../helpers/time-corrections-fixture.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.${local}`;
const before = timeBillingAuthored(undefined, correctionSteps.slice(0, 1))
  .authored as Json;
const PATCH = {
  kind: 'declareTimeCorrections',
  entity: entity(VISIT),
  credit: entity(CREDIT),
} as const;
const run = (design: Json, patch: unknown) =>
  customization.applyCustomizationPatches(design, [
    customization.CustomizationPatchSchema.parse(patch),
  ]);
const applied = (design: Json, patch: unknown) => {
  const outcome = run(design, patch);
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 500),
  );
  return (outcome as { authored: Json }).authored;
};
const refused = (design: Json, patch: unknown) => {
  const outcome = run(design, patch);
  assert.equal(outcome.status, 'refused');
  return (outcome as { message: string }).message;
};
const after = applied(before, PATCH);
const normal = (design: Json) =>
  normalizeApplicationPackage(structuredClone(design) as never);
const targetsOf = (design: Json) =>
  customization.customizationTargets(normal(design) as never);
const operation = (design: Json) =>
  (design.operations as Json[]).find(
    (one) => one.operationId === `${NS}:operation.${CORRECT(VISIT)}`,
  )!;

test('the right is new, given by name only, and the owner’s seat is left out', () => {
  const right = (after.permissions as Json[]).find(
    (one) => one.permissionId === CORRECT_PERMISSION(VISIT),
  )!;
  assert.equal(right.label, 'Correct Visits time');
  assert.equal(right.byNameOnly, true);
  assert.deepEqual(
    (after.operationRoleNarrowings as Json[]).filter(
      (one) => one.operationId === operation(after).operationId,
    ),
    [{ operationId: operation(after).operationId, roleKey: 'staff-owner' }],
  );
  // Nothing but the block is added: each list keeps what it had, unchanged.
  for (const key of [
    'permissions',
    'operations',
    'queries',
    'entities',
    'fields',
  ])
    for (const [at, row] of (before[key] as Json[]).entries())
      assert.equal(
        JSON.stringify((after[key] as Json[])[at]),
        JSON.stringify(row),
        `${key} ${String(at)} changed`,
      );
  assert.equal(
    (after.staffRoles as Json[] | undefined)?.length,
    (before.staffRoles as Json[] | undefined)?.length,
    'a role was given the right',
  );
});

test('only a design with it asks for the new reader', () => {
  const floors = (design: Json) => postingOperationReaderFloors(normal(design));
  assert.ok(floors(after).includes(CLOCK_STAGE_OPERATION_READER));
  assert.ok(!floors(before).includes(CLOCK_STAGE_OPERATION_READER));
  assert.equal(CORRECTED_TIME_SURFACE_READER, CLOCK_STAGE_OPERATION_READER);
});

test('the compiler refuses the right without its marks', () => {
  const said = (change: (design: Json) => void) => {
    const design = structuredClone(after);
    change(design);
    return timeClockDeclarationProblem(normal(design) as never)?.rule ?? '';
  };
  assert.equal(
    said(() => undefined),
    '',
  );
  assert.match(
    said((design) => {
      for (const one of design.permissions as Json[])
        if (one.permissionId === CORRECT_PERMISSION(VISIT))
          delete one.byNameOnly;
    }),
    /given by name only/u,
    'a role with every permission could hold the right',
  );
  assert.match(
    said((design) => {
      const left = (design.operationRoleNarrowings as Json[]).filter(
        (one) => one.operationId !== operation(after).operationId,
      );
      if (left.length) design.operationRoleNarrowings = left;
      else delete design.operationRoleNarrowings;
    }),
    /never through the owner’s seat/u,
    'the owner’s seat could hold the right',
  );
  assert.match(
    said((design) => {
      operation(design).permission = {
        ...(operation(design).permission as Json),
        targetId: `${NS}:permission.${VISIT}_clock`,
      };
    }),
    /permission of its own/u,
    'whoever clocks in could correct time',
  );
});

test('what cannot be said is refused in words', () => {
  const kind = 'declareTimeCorrections';
  assert.match(
    refused(before, { kind, entity: entity('custom_billing_rates') }),
    /that has time entries/u,
  );
  assert.match(
    refused(after, { kind, entity: entity(VISIT) }),
    /can be corrected already/u,
  );
  assert.match(refused(after, PATCH), /has no such button yet/u);
  assert.match(
    refused(before, { ...PATCH, credit: entity('custom_customer_bill') }),
    /take back lines of the invoice/u,
  );
  // Without a credit note the block stands; its button can follow later.
  const alone = applied(before, { kind, entity: entity(VISIT) });
  assert.deepEqual(
    targetsOf(alone).timeCorrectionsOffers!.find(
      (o) => o.entityId === entity(VISIT),
    ),
    {
      entityId: entity(VISIT),
      label: 'Visits',
      declared: true,
      credits: [{ id: entity(CREDIT), label: 'Credit notes' }],
    },
  );
  assert.equal(
    (applied(alone, PATCH).operations as Json[]).length,
    (after.operations as Json[]).length,
  );
});

test('the approver reads the right by its name, who will hold it, and what follows', () => {
  const lines = (from: Json, to: Json) =>
    JSON.stringify(
      customization.renderReleaseDiff({
        diff: { changes: [] } as never,
        from: from as never,
        storage: [],
        to: to as never,
      }),
    );
  const read = lines(before, after);
  for (const sentence of [
    'New permission, given by name only: “Correct Visits time”. Nobody holds it when this goes live.',
    'not a role with all permissions, and the owner does not hold it either',
    'can correct, add and remove time entries of Visits, in the companies they hold it in, each time with a reason',
    'It gives no pay rates, costs, invoices or approvals, and nothing on another record type.',
    'Only while a person is the only one who can give rights in a company may they give themselves a role that holds this right and nothing else; the history shows it.',
    'An issued invoice never changes',
    'Draft a credit for corrected time',
    'Nothing is issued, refunded or used by itself.',
  ])
    assert.ok(
      read.includes(JSON.stringify(sentence).slice(1, -1)),
      `${sentence}\n---\n${read}`,
    );
});

test('the form and the assistant propose the same change', async () => {
  const targets = targetsOf(before);
  const offer = targets.timeCorrectionsOffers!.find(
    (one) => one.entityId === entity(VISIT),
  )!;
  const input = customization.changeKindFormInput(timeCorrectionsKind, offer, {
    credit: entity(CREDIT),
  });
  assert.deepEqual(input, PATCH);
  const [built] = customization.changeKindMembers(
    timeCorrectionsKind,
    input,
    targets,
  );
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareTimeCorrections'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  let asked = 0;
  const drafted = await customization.draftPatchFromRequest(
    {
      modelId: 'time-corrections',
      next: () => {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Someone has to be able to fix a forgotten clock-out on a visit',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 400),
  );
  assert.deepEqual(drafted.patch, built);
  // Calls are billed onto the same invoice; theirs is a change of its own.
  assert.ok(
    targets.timeCorrectionsOffers!.some((o) => o.entityId === entity(CALL)),
  );
});
test('what a correction owes, to the cent, and once', () => {
  const at64 = { rate: '64', rounding: 'exact' } as const;
  assert.equal(timeCents([7200], at64), 12_800n);
  assert.equal(timeCents([5400], at64), 9_600n);
  assert.equal(timeCents([3300, 2100], at64), 9_600n);
  // 1 h 5 min to the started quarter: 1.25 h; two entries are rounded apart.
  assert.equal(
    timeCents([3900], { rate: '64', rounding: 'quarterHourUp' }),
    8_000n,
  );
  assert.equal(
    timeCents([60, 60], { rate: '64', rounding: 'quarterHourUp' }),
    3_200n,
  );
  assert.equal(timeCents([7200], {}), undefined);
  // [billed, given back by the button, credited by hand], oldest line first.
  const settle = (owed: bigint, ...lines: [bigint, bigint?, bigint?][]) => {
    const { toBill, takes } = settleTime(
      owed,
      lines.map(([cents, back = 0n, other = 0n], at) => ({
        lineId: 'ABC'[at]!,
        cents,
        back,
        other,
      })),
    );
    return [toBill, takes.map((one) => [one.lineId, one.cents])];
  };
  assert.deepEqual(settle(12_800n, [12_800n]), [0n, []]);
  assert.deepEqual(settle(9_600n, [12_800n]), [0n, [['A', 3_200n]]]);
  assert.deepEqual(settle(9_600n, [12_800n, 3_200n]), [0n, []]);
  // Given back 32.00, then 1:45 instead of 1:30: 16.00 more, once.
  assert.deepEqual(settle(11_200n, [12_800n, 3_200n]), [1_600n, []]);
  assert.deepEqual(settle(11_200n, [12_800n, 3_200n], [1_600n]), [0n, []]);
  // Then removed: 112.00, from each line no more than is left of it.
  assert.deepEqual(settle(0n, [12_800n, 3_200n], [1_600n]), [
    0n,
    [
      ['B', 1_600n],
      ['A', 9_600n],
    ],
  ]);
  // 2:30 billed as 128.00 and 32.00. Without the first 128.00 is due again,
  // without the second 32.00.
  assert.deepEqual(settle(16_000n, [3_200n]), [12_800n, []]);
  assert.deepEqual(settle(16_000n, [12_800n]), [3_200n, []]);
  // 20.00 of goodwill lessens what goes back and is never billed again.
  assert.deepEqual(settle(9_600n, [12_800n, 0n, 2_000n]), [
    0n,
    [['A', 1_200n]],
  ]);
  assert.deepEqual(settle(12_800n, [12_800n, 0n, 2_000n]), [0n, []]);
});
