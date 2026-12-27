/**
 * WRITTEN-AT-APPLY-1, test (b), what is taken off or replaced: a removal must
 * take off what the declaration it names put there. While the whole chain was
 * made again, the declaration was simply passed over; from the stored release
 * only the removal itself is applied. Every kind with a removal or a later
 * revision that passes an earlier change over: made, taken off, made again,
 * in changes of their own and in one set.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  draftResourcePlanChange,
  draftResourceStatusChange,
} from '../../packages/customization/src/booking-rules.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  draftBookingClass,
  draftResourceBlock,
  draftResourceEligibility,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { predecessorOf } from '../../packages/customization/src/report-revision.js';
import {
  bookingRuleChain,
  bookingRuleDrafts,
  equipmentId,
  holdId,
  statusId,
  statusValue,
} from '../helpers/booking-rule-fixture.js';
import {
  changeKindBase as base,
  changeKindCases,
  type ReplayCase,
} from '../helpers/change-kind-cases.js';
import {
  appliedToStored,
  assertSameBothWays,
  recordedChanges,
} from '../helpers/stored-start.js';

type Row = Record<string, unknown>;
/** A set holds two changes at least; one alone is published as it is. */
const set = (...patches: readonly unknown[]) =>
  patches.length > 1
    ? { kind: 'changeSet', patches: [...patches] }
    : patches[0];
const note = (label: string) => ({
  kind: 'addField',
  entity: equipmentId,
  field: { type: 'text', label },
  screens: 'record',
});
function designOf(chain: readonly unknown[]): Row {
  const made = applyCustomizationPatches(base, recordedChanges(chain));
  assert.ok(made.status === 'applied', JSON.stringify(made).slice(0, 600));
  return made.authored;
}
/** A chain, each change drafted on the design of the ones before it. */
function grown(
  start: readonly unknown[],
  ...drafts: readonly ((design: Row) => unknown)[]
): CustomizationPatch[] {
  const chain = [...start];
  for (const draft of drafts) chain.push(draft(designOf(chain)));
  return recordedChanges(chain);
}
const rules = (design: Row) =>
  customizationTargets(design as never).bookingRules!;
const block =
  (draft: unknown) =>
  (design: Row): unknown =>
    draftResourceBlock(rules(design), draft);
const noBlock = block({
  kind: 'declareResourceBlock',
  resourceBlock: { action: 'retire', resourceEntity: equipmentId },
});
const eligible =
  (draft: unknown) =>
  (design: Row): unknown =>
    draftResourceEligibility(rules(design), draft);
const notEligible = eligible({
  kind: 'declareResourceEligibility',
  eligibility: { action: 'retire', holdOperationId: holdId },
});
const booked = bookingRuleChain(base);
const units = {
  kind: 'addField',
  entity: equipmentId,
  field: { type: 'number', label: 'Units' },
};
const plan =
  (more: Row) =>
  (design: Row): unknown =>
    set(
      ...draftResourcePlanChange(rules(design), equipmentId, {
        capacityFieldId: equipmentId
          .replace(':entity.', ':field.')
          .concat('_units'),
        ...more,
      } as never),
    );
const noPlan = (design: Row): unknown =>
  set(
    ...draftResourcePlanChange(rules(design), equipmentId, undefined),
    note('Afterwards'),
  );

const pairs: Record<string, () => CustomizationPatch[]> = {
  'a status that stops bookings': () =>
    grown(
      booked,
      block(bookingRuleDrafts.RB01),
      noBlock,
      block(bookingRuleDrafts.RB02),
      (design) =>
        set(
          ...draftResourceStatusChange(rules(design), equipmentId, {
            fieldId: statusId,
            values: [statusValue('held')],
          }),
        ),
      noBlock,
    ),
  'a status field made after the unit was booked': () => {
    const condition = {
      kind: 'addField',
      entity: equipmentId,
      field: {
        type: 'choice',
        label: 'Condition',
        options: ['Sound', 'Worn'],
        required: true,
      },
      screens: 'record',
    };
    const field = equipmentId.replace(':entity.', ':field.') + '_condition';
    const worn = block({
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: equipmentId,
        fieldId: field,
        values: [field.replace(':field.', ':option.') + '_worn'],
      },
    });
    return grown(
      [...booked, condition],
      worn,
      noBlock,
      block(bookingRuleDrafts.RB01),
      noBlock,
      worn,
    );
  },
  'the stage of a lifecycle made after the unit was booked': () => {
    const stage = equipmentId.replace(
      ':entity.',
      ':derived_state_field.machine.',
    );
    const down = block({
      kind: 'declareResourceBlock',
      resourceBlock: {
        action: 'declare',
        resourceEntity: equipmentId,
        fieldId: stage,
        values: [equipmentId.replace(':entity.', ':state.') + '_repair'],
      },
    });
    return grown(
      [
        ...booked,
        {
          kind: 'declareLifecycle',
          entity: equipmentId,
          initial: 'Yard',
          states: [{ label: 'Yard' }, { label: 'Repair' }],
          transitions: [
            { label: 'Send to repair', from: 'Yard', to: 'Repair' },
            { label: 'Bring back', from: 'Repair', to: 'Yard' },
          ],
        },
      ],
      down,
      noBlock,
      down,
    );
  },
  'who may be booked for what': () =>
    grown(
      booked,
      eligible(bookingRuleDrafts.RE01),
      notEligible,
      eligible(bookingRuleDrafts.RE02),
      block(bookingRuleDrafts.RB01),
      notEligible,
      noBlock,
    ),
  'a plan with overbooking, changed and taken off in sets': () =>
    grown(
      [...booked, units],
      plan({ overbook: true }),
      plan({
        overbook: true,
        calendar: { days: [1, 2, 3], from: '08:00', to: '17:00' },
      }),
      noPlan,
      plan({ overbook: true }),
      plan({}),
      noBlock,
    ),
  'a plan beside a status and a condition': () =>
    grown(
      [...booked, units],
      eligible(bookingRuleDrafts.RE01),
      block(bookingRuleDrafts.RB01),
      plan({ overbook: true }),
      noPlan,
      notEligible,
      noBlock,
    ),
  'a reservable class': () => {
    const { change } = (changeKindCases as Record<string, ReplayCase>)
      .declareBookingClass!;
    const off = (design: Row) =>
      draftBookingClass(
        customizationTargets(normalizeApplicationPackage(design))
          .bookingClasses!,
        {
          kind: 'declareBookingClass',
          bookingClass: { action: 'retire', classEntity: equipmentId },
        },
      );
    const type = {
      kind: 'addRecordType',
      label: 'Equipment',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Status', type: 'choice', options: ['Ready', 'Held'] },
      ],
    };
    return grown(
      [type, change],
      off,
      () => change,
      (design) => set(off(design), change, note('Afterwards')),
      off,
    );
  },
};

for (const [name, chain] of Object.entries(pairs))
  test(`${name}: made, taken off and made again gives the same design from the stored release`, () => {
    assertSameBothWays(name, base, chain());
  });

test('the owner takes a plan off, and nobody can overbook any more', () => {
  const chain = grown([...booked, units], plan({ overbook: true }), noPlan);
  const before = designOf(chain.slice(0, -1));
  const after = appliedToStored(normalizeApplicationPackage(before), chain);
  assert.ok(after.status === 'applied', JSON.stringify(after).slice(0, 600));
  const operations = after.authored.operations as Row[];
  const overbook = operations.filter(
    ({ booking }) => (booking as Row | undefined)?.overbook,
  );
  assert.equal(overbook.length, 1);
  assert.equal(
    overbook[0]!.lifecycle,
    'retired',
    'people go on overbooking after the plan was taken off',
  );
  assert.ok(
    operations.every(
      ({ booking }) =>
        (booking as Row | undefined)?.overbook ||
        !(booking as Row | undefined)?.resourcePlan,
    ),
  );
});

test('a removal that takes nothing off is refused in words, never done', () => {
  const chain = grown(booked, block(bookingRuleDrafts.RB01), noBlock);
  // The rule is not in the design the removal is given.
  const refused = appliedToStored(
    normalizeApplicationPackage(designOf(booked)),
    chain,
  );
  assert.ok(
    refused.status === 'refused',
    'a removal that took nothing off was done',
  );
  assert.match(refused.message, /does not take it out/u);
});

test('a later revision of a view, a report or an arrangement stands in for the one before it', () => {
  const seen: string[] = [];
  for (const [kind, example] of Object.entries<ReplayCase>(changeKindCases)) {
    const change = example.change as Row;
    // A paper and an arrangement are never passed over: each stands alone.
    if (
      !('revisionId' in change) ||
      kind === 'addDocumentTemplateRevision' ||
      kind === 'addLayoutRevision'
    )
      continue;
    const next = (from: Row, state: 'active' | 'retired'): Row => ({
      ...from,
      revisionId: randomUUID(),
      ...('predecessorDigest' in from
        ? { predecessorDigest: predecessorOf(from as never) }
        : { predecessor: from.revisionId }),
      ...('lifecycle' in from && { lifecycle: state }),
      ...('status' in from &&
        (from.status !== 'trial' || state === 'retired') && { status: state }),
    });
    const second = next(change, 'active');
    const third = next(second, 'retired');
    const chain = [...(example.prefix ?? []), change, second, third];
    const parsed = recordedChanges(chain);
    const whole = applyCustomizationPatches(example.source ?? base, parsed);
    assert.ok(
      whole.status === 'applied',
      `${kind}: ${JSON.stringify(whole).slice(0, 500)}`,
    );
    assertSameBothWays(kind, example.source ?? base, parsed);
    seen.push(kind);
  }
  assert.ok(seen.length >= 10, seen.join());
});
