/**
 * FACTS-OF-DATES-1: the designs of the date half compile, read in words, and
 * refuse what has no meaning.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { CALENDAR_COUNT_OPERATION_READER } from '../../packages/canonical-model/src/derived-calculation.js';
import {
  bindLineTotals,
  evaluateDerivedField,
  lineTotalsReaderFloors,
  MAXIMUM_DERIVED_DEPTH,
} from '../../packages/canonical-model/src/line-totals.js';
import {
  applyCustomizationPatches,
  bookedTimeOffers,
  CustomizationPatchSchema,
  customizationTargets,
  draftBookedTime,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import {
  CONTRACT,
  DATE_STEPS,
  HIRE,
  HIRE_SLOT,
  VISIT,
  VISIT_CONTRACT,
  VISIT_LINES,
} from '../helpers/facts-of-dates-steps.js';
import { entity, field } from '../helpers/proof-names.js';
import { composeSteps, normalized } from '../helpers/three-in-one-setup.js';

const made = composeSteps(DATE_STEPS);
const design = normalized(made.authored);

test('the design composes step by step', () => {
  const targets = customizationTargets(design as never);
  const visit = targets.validationTargets!.find(
    (t) => t.entityId === entity(VISIT),
  )!;
  assert.ok(visit.linkFields!.some((f) => f.label === 'Began' && f.date));
  assert.ok(
    targets
      .validationTargets!.find((t) => t.entityId === entity(VISIT_LINES))!
      .headerFields!.some((f) => f.label === 'Out' && f.date),
  );
  assert.deepEqual(
    targets.bookedTimes?.map((o) => o.entityId),
    [entity(HIRE.local)],
  );
});

test('the approver reads each figure in words', () => {
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalized(made.base) as never,
    to: design as never,
    storage: [],
  });
  for (const one of [
    'the whole calendar months from “Out” to “Back”, a started day counting as a day (the same date twice is 0 days); empty when the second is before the first',
    "the whole weeks left after its whole months from the header's “Out” to “Checked”",
    'the “Began” of the linked Contract (read when this record is saved)',
    'the whole months, by the calendar, from the first hand-over of “Pumps” until its charge ended (when it was stopped, else collected, else back)',
    'Empty while its charge goes on. It follows a corrected hand-over, stop, collection or return; what is already billed stays.',
  ])
    assert.ok(text.includes(one), one);
});

test('264 hours from the owner’s own formula, on one record', () => {
  const bound = bindLineTotals(design);
  assert.ok(bound.status === 'bound', JSON.stringify(bound).slice(0, 600));
  const allowed = bound.binding.derived
    .get(entity(VISIT))!
    .find((one) => one.fieldId === field(`${VISIT}_hours_allowed`))!;
  const value = (out: string | null, back: string | null) =>
    evaluateDerivedField(allowed, {
      [field(`${VISIT}_out`)]: out,
      [field(`${VISIT}_back`)]: back,
    });
  assert.deepEqual(value('2026-06-03', '2026-07-20').kind, 'value');
  assert.equal(
    (value('2026-06-03', '2026-07-20') as { value: unknown }).value,
    '264',
  );
  assert.equal(value('2026-07-20', '2026-06-03').kind, 'absent');
  assert.equal(value('2026-06-03', null).kind, 'absent');
  assert.equal(MAXIMUM_DERIVED_DEPTH, 4);
});

test('an older runtime refuses the release; one without the part keeps its floor', () => {
  assert.ok(
    postingOperationReaderFloors(design as never, 0).includes(
      CALENDAR_COUNT_OPERATION_READER,
    ),
  );
  assert.equal(lineTotalsReaderFloors(design)?.bookedTimes, true);
  const before = normalized(made.base);
  assert.ok(
    !postingOperationReaderFloors(before as never, 0).includes(
      CALENDAR_COUNT_OPERATION_READER,
    ),
  );
  assert.equal(lineTotalsReaderFloors(before)?.bookedTimes, false);
});

test('what has no meaning is refused in words', () => {
  const refused = (value: Record<string, unknown>, of = VISIT) => {
    const result = applyCustomizationPatches(structuredClone(made.authored), [
      CustomizationPatchSchema.parse({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(of),
        value,
      }),
    ]);
    if (result.status !== 'applied') return JSON.stringify(result);
    const bound = bindLineTotals(normalized(result.authored as never));
    assert.equal(bound.status, 'refused', JSON.stringify(value));
    return JSON.stringify(bound);
  };
  const count = (from: unknown, to: unknown) => ({
    kind: 'total',
    label: 'X',
    source: { kind: 'booking', slotId: from, count: to },
  });
  assert.match(
    refused(count(`${HIRE_SLOT}_other`, 'months'), HIRE.local),
    /no such booking role/u,
  );
  assert.match(refused(count(HIRE_SLOT, 'months')), /no such booking role/u);
  assert.match(
    refused({ ...count(HIRE_SLOT, 'months'), scale: 2 }, HIRE.local),
    /names nothing but the booking role/u,
  );
  // A date is no number, and a number no date, also through a link.
  const target = structuredClone(made.authored);
  (target.derivedDecimals as Record<string, unknown>[]).find(
    (one) => one.fieldId === field(`${VISIT}_contract_months`),
  )!.expression = {
    kind: 'path',
    relationIds: [VISIT_CONTRACT],
    fieldId: field(`${CONTRACT}_began`),
  };
  const bound = bindLineTotals(normalized(target));
  assert.equal(bound.status, 'refused');
  assert.match(JSON.stringify(bound), /not a number/u);
});

test('the form refuses two figures of one name and an allowance that is no number', () => {
  const offers = bookedTimeOffers(design);
  const choice = {
    entityId: entity(HIRE.local),
    slotId: HIRE_SLOT,
    labels: { months: 'A', weeks: 'B', days: 'C' },
  };
  assert.ok(draftBookedTime(offers, choice));
  assert.equal(
    draftBookedTime(offers, {
      ...choice,
      labels: { months: 'A', weeks: 'a', days: 'C' },
    }),
    null,
  );
  assert.equal(
    draftBookedTime(offers, {
      ...choice,
      allowance: { label: 'D', months: '160', weeks: 'many', days: '8' },
    }),
    null,
  );
  assert.equal(draftBookedTime(offers, { ...choice, slotId: 'other' }), null);
});
