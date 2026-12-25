/**
 * SEVERAL-UNITS-1, slice 1: a price on a line, by the functions behind the
 * forms. One Generate on the record drafts it, who pays is the record's, and
 * the same thing is never charged twice, whichever of the two is added last.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { chargedTwiceProblem } from '../../packages/canonical-model/src/billing-family.js';
import {
  BILLING_WITHIN_SURFACE_READER,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  draftPriceRule,
  matchesPriceRule,
  pinCompiledPostings,
  preparePatchForRecording,
  priceRuleTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  priceRuleSentences,
  type PriceRuleChoice,
} from '../../packages/customization/src/booked-record-draft.js';
import { entity, field, relation, type Json } from '../helpers/proof-names.js';
import {
  INVOICE,
  ORDER,
  RULE,
  UNIT,
  UNIT_STEPS,
  price,
  priceOf,
} from '../helpers/several-units-steps.js';
import {
  threeInOneInitial,
  tryStepsOn,
  type Step,
} from '../helpers/three-in-one-setup.js';

const app = () =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
const made = (steps: readonly Step[]) => {
  const done = tryStepsOn(app(), steps);
  assert.deepEqual(done.failed, []);
  return done.authored;
};
const refused = (steps: readonly Step[]) =>
  JSON.stringify(tryStepsOn(app(), steps).failed.at(-1) ?? null);
const drafted = (choice: PriceRuleChoice, name = choice.name): Step => ({
  name,
  draft: (authored) => draftPriceRule(authored, choice),
});
/** A price of the order itself. */
const OWN: PriceRuleChoice = {
  record: entity(ORDER),
  name: 'Deposit',
  unit: 'atStart',
  schedule: 'end',
  currency: 'CAD',
  customer: relation(`${ORDER}_customer`),
  currencyField: field(`${ORDER}_currency`),
  start: field(`${ORDER}_from`),
  end: field(`${ORDER}_until`),
  zone: 'America/Edmonton',
  invoice: { target: entity(INVOICE) },
};
const orderDates: Step = {
  name: 'The order has dates of its own',
  draft: () => ({
    kind: 'changeSet',
    patches: (['From', 'Until'] as const).map((label) => ({
      kind: 'addDateTimeField',
      schemaVersion: 'northstar.date-time-field/v1',
      target: { kind: 'tenantRecordType', recordTypeId: entity(ORDER) },
      fieldId: field(`${ORDER}_${label.toLowerCase()}`),
      label,
      required: true,
      zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    })),
  }),
};
const everyType = (authored: Json) =>
  new Set((authored.entities as Json[]).map((e) => String(e.entityId)));

test('the one Generate stands on the record, never on its line', () => {
  const authored = made([...UNIT_STEPS, price]);
  const generates = (authored.operations as Json[]).filter((o) =>
    JSON.stringify(o.effect).includes('billing:capability.generate'),
  );
  assert.deepEqual(
    generates.map((o) => [o.operationId, (o.readBack as Json).targetId]),
    [
      [
        `northstar.app:operation.${ORDER}_billing_generate`,
        `northstar.app:query.${ORDER}_get`,
      ],
    ],
  );
  const buttons = (authored.surfaces as Json[]).filter((s) =>
    JSON.stringify(s).includes('_billing_generate"'),
  );
  assert.deepEqual(
    buttons.map((s) => s.surfaceId),
    [`northstar.app:surface.${ORDER}_detail`],
  );
  assert.equal(
    billingReleaseTerms(authored.billingPlans).floor,
    BILLING_WITHIN_SURFACE_READER,
  );
  threeInOneInitial([...UNIT_STEPS, price]);
});

test('who pays and in what currency is offered of the record, by its name', () => {
  const authored = made(UNIT_STEPS);
  const offer = priceRuleTargets(authored, everyType(authored)).find(
    (t) => t.record === entity(UNIT),
  )!;
  assert.deepEqual(
    [offer.within, offer.customers, offer.currencies],
    [
      'Orders',
      [{ id: relation(`${ORDER}_customer`), label: 'Customer (of Orders)' }],
      [{ id: field(`${ORDER}_currency`), label: 'Currency (of Orders)' }],
    ],
  );
  // The lines of a built-in record have no page of the owner's to bill from.
  assert.ok(
    priceRuleTargets(authored, everyType(authored)).every(({ record }) =>
      record.includes(':entity.custom_'),
    ),
  );
});

test('the change is rebuilt from the choices it states', () => {
  const before = made(UNIT_STEPS);
  // As Customize saves it: IDs assigned, its posting pinned.
  const saved = preparePatchForRecording(
    price.draft(before) as CustomizationPatch,
  );
  const after = applyCustomizationPatches(before, [saved], undefined, true);
  assert.ok(after.status === 'applied', JSON.stringify(after).slice(0, 400));
  const pinned = pinCompiledPostings(
    saved,
    normalizeApplicationPackage(after.authored) as never,
  );
  assert.ok(matchesPriceRule(before, pinned));
  // A stage or a record another hand wrote in is no change of the form's.
  const forged = structuredClone(pinned) as unknown as { patches: Json[] };
  delete (forged.patches.at(-1)!.within as Json).stages;
  delete forged.patches.at(-1)!.stages;
  assert.equal(matchesPriceRule(before, forged), false);
  const said = priceRuleSentences(before, priceOf()).join(' ');
  for (const words of [
    'A person presses Generate charges on one of the Orders.',
    'Each line of the invoice says which of the Units it is for.',
    'is left out and named; the others are billed.',
    'Of the Units, those that are “Agreed” or “Closed” are billed',
    'sees the sum of all Units on it',
  ])
    assert.ok(said.includes(words), `${words}\n${said}`);
});

test('a price of the record joins the Generate of its lines, and the other way', () => {
  for (const steps of [
    [price, drafted(OWN)],
    [
      drafted({ ...OWN, invoice: { newLabel: 'Order invoice', prefix: 'OI' } }),
      drafted({ ...priceOf(), invoice: { target: entity(INVOICE) } }),
    ],
  ]) {
    const all = [...UNIT_STEPS, orderDates, ...steps];
    const plans = made(all).billingPlans as { bindings: Json }[];
    assert.equal(
      new Set(plans.map((p) => (p.bindings.drafts as Json).generateOperationId))
        .size,
      1,
    );
    threeInOneInitial(all);
  }
});

test('the record and its lines go onto one invoice, in one currency', () => {
  const other = drafted({
    ...OWN,
    invoice: { newLabel: 'Deposit invoice', prefix: 'DI' },
  });
  assert.match(
    refused([...UNIT_STEPS, orderDates, price, other]),
    /drafts onto one invoice type/u,
  );
  assert.match(
    refused([
      ...UNIT_STEPS,
      orderDates,
      price,
      drafted({ ...OWN, currency: 'USD' }),
    ]),
    /one currency; its other binding charges in CAD/u,
  );
});

test('agreed days of the record beside the time of its lines are refused', () => {
  const days = drafted({ ...OWN, name: 'Order days', unit: 'day' });
  assert.match(
    refused([...UNIT_STEPS, orderDates, price, days]),
    /price rule “Order days” bills the time of the Orders itself/u,
  );
  assert.match(
    refused([
      ...UNIT_STEPS,
      orderDates,
      drafted({
        ...OWN,
        name: 'Order days',
        unit: 'day',
        invoice: { newLabel: 'Order invoice', prefix: 'OI' },
      }),
      drafted({ ...priceOf(), invoice: { target: entity(INVOICE) } }),
    ]),
    /price rule “Order days” bills the time of the Orders itself/u,
  );
});

test('a fee of the record is no time: it stands beside the time of its lines', () => {
  const authored = made([...UNIT_STEPS, orderDates, price, drafted(OWN)]);
  assert.equal(chargedTwiceProblem(authored as never), null);
  assert.equal((authored.billingPlans as Json[]).length, 2);
  assert.ok((authored.billingPlans as Json[]).some((p) => p.id === RULE));
});

test('a stage of a line means only what the design says of it', () => {
  const billedIn = (steps: readonly Step[]) => {
    const plans = made([...steps, price]).billingPlans as Json[];
    const within = plans
      .map(
        (p) =>
          (p.bindings as { drafts?: { within?: Json } } | undefined)?.drafts
            ?.within,
      )
      .find((one) => one !== undefined)!;
    return (within.stages as Json | undefined)?.states;
  };
  const state = (label: string) => `northstar.app:state.${UNIT}_${label}`;
  // Stages nobody tied anything to: a line is billed in each of them.
  const unmarked = UNIT_STEPS.filter((s) => !/agreed unit books/u.test(s.name));
  assert.equal(unmarked.length, UNIT_STEPS.length - 1);
  assert.equal(billedIn(unmarked), undefined);
  assert.deepEqual(billedIn(UNIT_STEPS), [state('agreed'), state('closed')]);
  // A shortcut past the agreed stage changes nothing of that.
  const shortcut = UNIT_STEPS.map((step): Step =>
    step.name !== `Stages of ${UNIT}`
      ? step
      : {
          ...step,
          draft: (authored) => {
            const lifecycle = step.draft(authored) as Json;
            return {
              ...lifecycle,
              transitions: [
                ...(lifecycle.transitions as Json[]),
                { label: 'Close at once', from: 'Draft', to: 'Closed' },
              ],
            };
          },
        },
  );
  assert.deepEqual(billedIn(shortcut), [state('agreed'), state('closed')]);
});
