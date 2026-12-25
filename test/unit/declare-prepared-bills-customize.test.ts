/**
 * REPEAT-BILL-1: `declarePreparedBills` on the price rules of a record type the
 * owner built, from the form and from the scripted assistant; what it writes,
 * what it leaves alone, and the three fixed amounts that repeat.
 */
import assert from 'node:assert/strict';
import { readyFormMember } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { staffDesignControls } from '../../apps/web/src/staff-design-screen.js';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  BILLING_PREPARED_SURFACE_READER,
  BillingPlansSchema,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import {
  billingPricingPlan,
  normalizeBillingPlan,
} from '../../packages/canonical-model/src/billing-normalization.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { preparedBillsKind } from '../../packages/customization/src/change-kinds/index.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { billingPlanDigest } from '../../packages/postgres-provider/src/billing-quote.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const NS = 'northstar.app:';
const AGREEMENTS = NS + 'entity.custom_agreements';
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const applied = (authored: Json, patch: unknown): Json => {
  const result = customization.applyCustomizationPatches(
    authored,
    [patch as customization.CustomizationPatch],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
  return result.authored as Json;
};
const field = (name: string) => `${NS}field.custom_agreements_${name}`;
const rule = (
  over: Partial<customization.PriceRuleChoice> = {},
): customization.PriceRuleChoice => ({
  record: AGREEMENTS,
  name: 'Monthly amount',
  unit: 'eachMonth',
  schedule: 'month',
  currency: 'CAD',
  customer: NS + 'relation.custom_agreements_customer',
  currencyField: field('currency'),
  start: field('starts_at'),
  end: field('ends_at'),
  zone: 'America/Edmonton',
  invoice: { newLabel: 'Agreement invoice', prefix: 'AI' },
  ...over,
});
const booked = applied(
  base,
  customization.draftBookedRecord(base, {
    label: 'Agreements',
    customer: { target: NS + 'entity.party', label: 'Customer' },
    booked: { newLabel: 'Places' },
  }),
);
const billed = applied(booked, customization.draftPriceRule(booked, rule()));
const prepare = (
  entity = AGREEMENTS,
  how: 'whenDue' | 'no' = 'whenDue',
): Json => ({ kind: 'declarePreparedBills', entity, prepare: how });
const prepared = applied(billed, prepare());
const plansOf = (authored: Json) =>
  BillingPlansSchema.parse(authored.billingPlans);
const refusalOf = (authored: Json, patch: Json) => {
  const result = customization.applyCustomizationPatches(authored, [
    patch as unknown as customization.CustomizationPatch,
  ]);
  assert.equal(result.status, 'refused');
  return result as unknown as { code: string; [key: string]: unknown };
};

test('it writes one word on the rules of the record type, and taking it off leaves no trace', () => {
  assert.deepEqual(
    plansOf(prepared).map((p) => p.bindings?.drafts?.prepared),
    ['whenDue'],
  );
  assert.equal(
    canonicalize(applied(prepared, prepare(AGREEMENTS, 'no')) as never),
    canonicalize(billed as never),
    'taking it off changes something else',
  );
  assert.equal(billingReleaseTerms(billed.billingPlans).floor < 204, true);
  assert.equal(
    billingReleaseTerms(prepared.billingPlans).floor,
    BILLING_PREPARED_SURFACE_READER,
  );
});

test('prices already published stay: neither the pricing plan nor its digest moves', () => {
  const [before] = plansOf(billed);
  const [after] = plansOf(prepared);
  assert.equal(
    canonicalize(billingPricingPlan(normalizeBillingPlan(after!)) as never),
    canonicalize(billingPricingPlan(normalizeBillingPlan(before!)) as never),
    'the prices of the rule would be lost',
  );
  assert.equal(billingPlanDigest(after!), billingPlanDigest(before!));
});

test('refused in words: no price rule, a built-in record type, twice, nothing to take off', () => {
  for (const [authored, patch] of [
    [booked, prepare()],
    [billed, prepare(NS + 'entity.custom_places')],
    [billed, prepare(NS + 'entity.party')],
    [prepared, prepare()],
    [billed, prepare(AGREEMENTS, 'no')],
  ] as const) {
    const refused = refusalOf(authored, patch);
    assert.equal(refused.code, 'CUSTOMIZE_PREPARED_BILLS_INVALID');
  }
});

test('the approver reads what it does, that an owner still has to allow it, and that nothing is issued', () => {
  const words = (from: Json, to: Json) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(from) as never,
      to: normalizeApplicationPackage(to) as never,
      storage: [],
    }).text;
  const on = words(billed, prepared);
  assert.match(
    on,
    /Prepares the draft “Agreement invoice” of each “Agreements”/u,
  );
  assert.match(on, /until an owner does, nothing is prepared/u);
  assert.match(on, /Nothing is issued, sent or posted without that/u);
  const off = words(prepared, billed);
  assert.match(off, /No longer prepares the draft “Agreement invoice”/u);
});

test('the Customize form and the assistant propose the same member', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(billed) as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(preparedBillsKind, targets);
  assert.equal(offers.length, 1, 'only a record type with a price rule');
  const input = customization.changeKindFormInput(
    preparedBillsKind,
    offers[0],
    { prepare: 'whenDue' },
  );
  assert.deepEqual(input, prepare());
  const [built] = customization.changeKindMembers(
    preparedBillsKind,
    input,
    targets,
  );
  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declarePreparedBills'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-prepared-bills',
      next(request) {
        seen.push(request);
        const answer = answers[seen.length - 1];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [{ id: `c${String(seen.length)}`, ...answer }]
            : [],
        });
      },
    },
    'Prepare the monthly invoices of agreements by themselves',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});

test('a fixed amount every month, 28 days or 3 months: whole periods, billed when each has ended', () => {
  for (const [unit, schedule, cadence] of [
    ['eachMonth', 'month', { kind: 'anniversary', months: 1 }],
    ['each28Days', 'days28', { kind: 'fixedDays', days: 28 }],
    ['eachQuarter', 'quarter', { kind: 'anniversary', months: 3 }],
  ] as const) {
    assert.equal(customization.usualPriceSchedule({ unit }), schedule);
    const choice = rule({ unit, schedule });
    const change = customization.draftPriceRule(booked, choice);
    const [plan] = plansOf(applied(booked, change));
    const saved = customization.pinCompiledPostings(
      customization.preparePatchForRecording(change),
      normalizeApplicationPackage(applied(booked, change)) as never,
    );
    assert.deepEqual(plan!.schedule, cadence);
    assert.equal(customization.planPriceUnit(plan!), unit);
    assert.ok(customization.matchesPriceRule(booked, saved));
    assert.match(
      customization.priceRuleSentences(booked, choice).join(' '),
      /charged whole, also when the agreement is stopped on its second day/u,
    );
  }
  assert.throws(
    () =>
      customization.draftPriceRule(
        booked,
        rule({ unit: 'eachQuarter', schedule: 'month' }),
      ),
    /billed every 3 months from the start, or once/u,
  );
  assert.throws(
    () => customization.draftPriceRule(booked, rule({ also: ['day'] })),
    /A fixed amount that repeats is a rule of its own/u,
  );
});

test('ticked on the price rule form, it is the same member, and the saved change is rebuilt from it', () => {
  const choice = rule({ prepared: true });
  const change = customization.draftPriceRule(booked, choice);
  const made = applied(booked, change);
  assert.equal(
    canonicalize(made as never),
    canonicalize(prepared as never),
    'the form and the change of its own make two different designs',
  );
  const saved = customization.pinCompiledPostings(
    customization.preparePatchForRecording(change),
    normalizeApplicationPackage(made) as never,
  );
  assert.ok(customization.matchesPriceRule(booked, saved));
  assert.match(
    customization.priceRuleSentences(booked, choice).join(' '),
    /Nothing is issued or sent by itself/u,
  );
  // BATCH-268: closed for a signed-in owner until a review of its own: its form
  // does not ask for it, and the worker takes no such part from a ready form.
  assert.ok(saved?.kind === 'changeSet');
  assert.deepEqual(
    saved.patches.filter((m) => !readyFormMember(m)).map((m) => m.kind),
    ['declarePreparedBills'],
  );
  assert.ok(
    !staffDesignControls({ kind: 'priceRule', ...choice }).some(
      ([name]) => name === 'designPrepared',
    ),
  );
  // A second rule of the record type shares it.
  const fee = customization.draftPriceRule(
    made,
    rule({
      name: 'Entry fee',
      unit: 'atStart',
      schedule: 'end',
      prepared: true,
      invoice: { target: NS + 'entity.custom_agreement_invoice' },
    }),
  );
  assert.ok(fee.kind === 'changeSet');
  assert.ok(!fee.patches.some((m) => m.kind === 'declarePreparedBills'));
});

test('NUMBER-OWN-1: the drafts it prepares are invoices, numbered when they are issued', () => {
  const invoice = (prepared.entities as Json[]).find(
    ({ label }) => label === 'Agreement invoice',
  )!;
  const refused = customization.applyCustomizationPatches(prepared, [
    {
      kind: 'declareNumbering',
      entity: String(invoice.entityId),
      label: 'My number',
      prefix: 'A',
      start: '1',
    } as customization.CustomizationPatch,
  ]);
  assert.equal(refused.status, 'refused');
  assert.match(
    (refused as { message: string }).message,
    /Agreement invoice already gets its number when it is issued/u,
  );
});
