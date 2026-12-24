/**
 * PRICE-KIND-1: one choice, three ways in. The Builder's form, the assistant's
 * draft and Customize's own form make the same member; the staff worker
 * rebuilds it whole; and the author and the approver read the same sentences.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  staffDesignChoice,
  staffDesignControls,
} from '../../apps/web/src/staff-design-screen.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  draftBookedRecord,
  DRAFTER_KINDS,
  draftPriceRule,
  draftRatePlanBinding,
  GAPS_WORDS,
  matchesPriceRule,
  pinCompiledPostings,
  preparePatchForRecording,
  PRICED_BOOKED_WORDS,
  PRICED_BY_ORDER,
  pricePlan,
  priceRuleSentences,
  priceRuleTargets,
  ratePlanBindingTargets,
  renderReleaseDiff,
  type CustomizationPatch,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const stored = (authored: Row, change: CustomizationPatch) => {
  const recorded = preparePatchForRecording(change);
  const result = applyCustomizationPatches(
    authored,
    [recorded],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
  const patch = pinCompiledPostings(
    recorded,
    normalizeApplicationPackage(result.authored) as never,
  );
  assert.ok(patch);
  return { patch, authored: result.authored as Row };
};
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const hires = stored(
  stored(
    base,
    draftBookedRecord(base, {
      label: 'Hires',
      customer: { target: NS + 'entity.party', label: 'Customer' },
      booked: { newLabel: 'Pumps' },
    }),
  ).authored,
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Kinds',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: NS + 'entity.custom_pumps',
        label: 'Kind',
        target: NS + 'entity.custom_kinds',
      },
    ],
  } as unknown as CustomizationPatch,
).authored;
const SLOT = NS + 'slot.custom_hires_pumps';
const KIND = NS + 'relation.custom_pumps_kind';
const by = { item: { slotId: SLOT }, group: KIND } as const;
const choice = (over: Partial<PriceRuleChoice> = {}): PriceRuleChoice => ({
  record: NS + 'entity.custom_hires',
  name: 'Pump rates',
  unit: 'day',
  also: ['week', 'fourWeek'],
  eachPeriod: false,
  schedule: 'end',
  currency: 'CAD',
  customer: NS + 'relation.custom_hires_customer',
  currencyField: NS + 'field.custom_hires_currency',
  start: NS + 'field.custom_hires_starts_at',
  end: NS + 'field.custom_hires_ends_at',
  zone: 'America/Edmonton',
  slot: SLOT,
  early: 'actualEnd',
  pricedBy: by,
  invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
  ...over,
});
const bound = (change: CustomizationPatch) => {
  const member = change.kind === 'changeSet' && change.patches.at(-1);
  assert.ok(member && member.kind === 'bindRatePlan');
  return member;
};

test('the form offers what is booked and its kind; the change names them, and no choice is the rule as it was', () => {
  const everything = new Set(
    (hires.entities as Row[]).map((e) => String(e.entityId)),
  );
  const [target] = priceRuleTargets(hires, everything);
  assert.ok(
    target?.pricedBy?.some(
      ({ id, label }) =>
        id === `${SLOT}|${KIND}` &&
        label === 'each Pumps, and each Kind of Pumps',
    ),
    JSON.stringify(target?.pricedBy),
  );
  // Whoever may not read the kinds is not offered them.
  everything.delete(NS + 'entity.custom_kinds');
  assert.ok(
    !priceRuleTargets(hires, everything)[0]?.pricedBy?.some(({ id }) =>
      id.includes(KIND),
    ),
  );
  const { pricedBy, ...plain } = choice();
  assert.ok(pricedBy);
  const without = draftPriceRule(hires, plain);
  assert.ok(!('pricedBy' in bound(without)));
  const change = draftPriceRule(hires, choice());
  assert.deepEqual(bound(change).pricedBy, by);
  const { authored, patch } = stored(hires, change);
  const plan = (authored.billingPlans as Row[])[0]!;
  assert.deepEqual((plan.bindings as Row).pricedBy, {
    item: {
      source: { kind: 'booked', slotId: SLOT },
      entityId: NS + 'entity.custom_pumps',
      queryId: NS + 'query.custom_pumps_get',
      nameFieldId: NS + 'field.custom_pumps_name',
    },
    group: {
      relationId: KIND,
      entityId: NS + 'entity.custom_kinds',
      queryId: NS + 'query.custom_kinds_get',
      nameFieldId: NS + 'field.custom_kinds_name',
    },
  });
  assert.ok(matchesPriceRule(hires, patch), 'the worker does not rebuild it');
  const gaps = stored(hires, draftPriceRule(hires, choice({ fillGaps: true })));
  assert.ok(matchesPriceRule(hires, gaps.patch));
  // A change altered after it was drafted is not one the form makes.
  const altered = structuredClone(patch) as typeof patch;
  assert.ok(altered.kind === 'changeSet');
  (bound(altered).pricedBy as Row).group =
    NS + 'relation.custom_hires_customer';
  assert.equal(matchesPriceRule(hires, altered), false);
});

test('the assistant drafts the same member from the listed choices, and nothing that is not listed', () => {
  const { input, guidance } = DRAFTER_KINDS.bindRatePlan;
  assert.match(guidance, /Set pricedBy only when the person says/u);
  const change = draftPriceRule(hires, choice());
  assert.ok(change.kind === 'changeSet');
  const { schemaVersion, ...member } = bound(change);
  assert.ok(schemaVersion);
  assert.ok(input.safeParse(member).success, 'the assistant cannot draft it');
  const targets = ratePlanBindingTargets(
    stored(hires, {
      kind: 'changeSet',
      patches: change.patches.slice(0, -1),
    } as CustomizationPatch).authored,
  );
  assert.deepEqual(draftRatePlanBinding(targets, member), bound(change));
  const refused = (over: object, why: RegExp) =>
    assert.throws(
      () => draftRatePlanBinding(targets, { ...member, ...over }),
      why,
    );
  refused(
    { pricedBy: { group: NS + 'relation.custom_hires_customer' } },
    /Choose what the prices of Hires go by/u,
  );
  refused(
    { source: { kind: 'agreedInterval' } },
    /need a rule that bills the actual time of that same booking/u,
  );
  refused(
    { drafts: { ...member.drafts, wordsField: undefined } },
    /say which price was used/u,
  );
});

test('the author and the approver read the same: the order, what is left out, whose unit it is', () => {
  const approver = (over: Partial<PriceRuleChoice> = {}) =>
    renderReleaseDiff({
      diff: { changes: [] },
      storage: [],
      from: normalizeApplicationPackage(hires),
      to: normalizeApplicationPackage(
        stored(hires, draftPriceRule(hires, choice(over))).authored,
      ),
    } as never).text;
  const author = priceRuleSentences(hires, choice()).join(' ');
  for (const text of [author, approver()]) {
    assert.ok(text.includes('each Pumps, and each Kind of Pumps'), text);
    for (const words of [
      PRICED_BY_ORDER,
      GAPS_WORDS.leave,
      PRICED_BOOKED_WORDS,
    ])
      assert.ok(text.includes(words), words);
  }
  const filled = approver({ fillGaps: true });
  assert.ok(filled.includes(GAPS_WORDS.fromList));
  assert.ok(!filled.includes(GAPS_WORDS.leave));
});

test('the posted choice round-trips, and a form without it says one set for everything', () => {
  const posted = (of: PriceRuleChoice): Record<string, string> => ({
    previewBase: 'a'.repeat(64),
    ...Object.fromEntries(staffDesignControls({ kind: 'priceRule', ...of })),
  });
  const { eachPeriod, ...asked } = choice({ fillGaps: true });
  assert.equal(eachPeriod, false);
  assert.deepEqual(staffDesignChoice(posted(asked)), {
    kind: 'priceRule',
    ...asked,
  });
  const { designPricedBy, designFillGaps, ...older } = posted(asked);
  assert.ok(designPricedBy && designFillGaps);
  const { pricedBy, fillGaps, ...before } = asked;
  assert.ok(pricedBy && fillGaps);
  assert.deepEqual(staffDesignChoice(older), { kind: 'priceRule', ...before });
  assert.equal(staffDesignChoice({ ...older, designPricedBy: 'a|b|c' }), null);
});

test('a kind of work is a link of the record itself, with no booking', () => {
  const plan = pricePlan({
    name: 'Work rate',
    unit: 'hour',
    schedule: 'end',
    currency: 'CAD',
  });
  assert.equal(plan.slots.length, 1);
  const { slot, early, ...agreed } = choice({
    unit: 'hour',
    also: [],
    pricedBy: { group: NS + 'relation.custom_hires_customer' },
  });
  assert.ok(slot && early);
  assert.throws(
    () => draftPriceRule(hires, agreed),
    /Choose what the prices of Hires go by/u,
    'the customer was taken for a kind',
  );
});
