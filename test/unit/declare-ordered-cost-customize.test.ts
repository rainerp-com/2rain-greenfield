/**
 * SMALL-GAPS-271, REPAIR S33: "Ordered cost" in Customize. What it offers,
 * what it refuses in words, what the approver reads, the compiled block, and
 * the words on the page. `ordered-cost` places real orders on a database.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { orderedWords } from '../../apps/web/src/record-ordered.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  bindOrderedCosts,
  orderedCostProblem,
  orderedPartsDeclared,
  stillOrdered,
} from '../../packages/canonical-model/src/ordered-cost.js';
import { decimalUnits } from '../../packages/canonical-model/src/line-stock.js';
import { recordOrderedRead } from '../../packages/postgres-provider/src/record-ordered-read.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { REQUEST_RUNTIME_PROJECTION_FAMILIES } from '../../packages/runtime/src/request-runtime-view.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { projectionPayload } from '../compiler/helpers.js';
import * as customization from '../../packages/customization/src/index.js';
import { orderedCostSentences } from '../../packages/customization/src/apply/declare-ordered-cost.js';
import { orderedCostKind } from '../../packages/customization/src/change-kinds/index.js';
import {
  AMOUNT,
  ASSEMBLY,
  changed,
  countsByQuantity,
  countsForAssemblies,
  countsForJobs,
  entity,
  field,
  FOR_ASSEMBLY,
  JOB,
  ORDER,
  orderedCostBase,
  orderedPartsBase,
  relation,
  stage,
  SUBCONTRACT,
  type Json,
} from '../helpers/ordered-cost-designs.js';

const base = orderedCostBase();
const normalized = (authored: Json) =>
  normalizeApplicationPackage(structuredClone(authored) as never) as never;
const targetsOf = (authored: Json) =>
  customization.customizationTargets(normalized(authored));
const refusal = (patch: Json, on: Json = base) => {
  const result = customization.applyCustomizationPatches(on, [
    customization.CustomizationPatchSchema.parse(patch),
  ]);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  return result.status === 'refused' ? result.message : '';
};
const both = changed(changed(base, countsForJobs), countsForAssemblies);

test('it is offered for a record that collects costs, by the links whose bill can take its place', () => {
  const offers = targetsOf(base).orderedCostOffers!;
  assert.deepEqual(
    offers.map((offer) => [offer.entityId, offer.link, offer.counts]),
    [
      [entity(ASSEMBLY), relation(FOR_ASSEMBLY), false],
      [entity(JOB), countsForJobs.link, false],
    ],
  );
  assert.deepEqual(offers[0]!.amounts, [{ value: AMOUNT, label: 'Amount' }]);
  assert.deepEqual(
    offers[0]!.stages.map(({ label }) => label),
    ['Draft', 'Open', 'Closed', 'Cancelled'],
  );
  assert.equal(targetsOf(both).orderedCostOffers![0]!.counts, true);
});

test('each trade is resolved to its own order, link and bill', () => {
  const [jobs, assemblies] = bindOrderedCosts(both);
  assert.equal(jobs!.recordLine!.entityId, entity(`${JOB}_lines`));
  assert.deepEqual(
    jobs!.bills.map((bill) => bill.entityId),
    [entity('custom_outside_bill')],
  );
  assert.equal(assemblies!.recordLine, undefined);
  assert.deepEqual(
    assemblies!.bills.map((bill) => bill.entityId),
    [entity(SUBCONTRACT)],
  );
  assert.equal(jobs!.orderEntityId, entity(ORDER));
  assert.equal(jobs!.item!.relationId, relation(`${ORDER}_lines_product`));
});

test('what cannot hold is refused in words, on the form and in the compiler', () => {
  assert.equal(
    refusal({ ...countsForJobs, stages: [] }),
    'Choose the amount of an ordered line and the stages of the order at which it counts.',
  );
  assert.equal(
    refusal({
      ...countsForJobs,
      amountField: field(`${ORDER}_lines_unit_rate`),
    }),
    'Choose the amount of a line of Orders: a number with two decimal places.',
  );
  assert.equal(
    refusal({ ...countsForJobs, link: relation(`${ORDER}_lines_parent`) }),
    'Choose a link from the lines of an order to Jobs, or to a line of it.',
  );
  assert.match(
    refusal({ ...countsForJobs, entity: entity('custom_arrivals') }),
    /^Arrivals does not collect costs yet\./u,
  );
  assert.equal(
    refusal({ ...countsForJobs }, both),
    'What is ordered counts in this way already.',
  );
  assert.equal(
    refusal({ ...countsForJobs, remove: 'yes' }),
    'Nothing ordered counts by this link, so there is nothing to take off.',
  );
  // Without a bill that names the ordered line the work would count twice.
  const unbilled = structuredClone(both);
  unbilled.relations = (unbilled.relations as Json[]).filter(
    ({ relationId }) =>
      relationId !== relation(`${SUBCONTRACT}_lines_ordered_as`),
  );
  assert.match(
    orderedCostProblem(unbilled)!.message,
    /^No bill can take the place of what is ordered: .* the work would count twice once it is billed\.$/u,
  );
});

test('the approver reads what it shows, who sees it, and that it is taken off', () => {
  const [said] = orderedCostSentences(base, changed(base, countsForJobs));
  assert.equal(
    said,
    'A page of Jobs shows, beside the posted cost, what is ordered for the record and not billed: “Amount” of every line of Orders whose “For Jobs” names it, while the order is Open. An issued Outside bill whose line names the ordered line and the record takes the place of what it bills; when that is void, it bills nothing. The ordered amount less what is billed still counts, never below zero. No supplier’s credit gives anything back to what is ordered: none has lines with a link to the line of a bill and the record as their cost. What is left counts until a person takes the order out of Open: nobody else knows that nothing more comes. Goods kept in stock are left out: they cost the record when they are taken. It is shown under its own name, is never posted and changes no margin. Only who may read the orders, the bills and the posted cost sees it.',
  );
  const off = changed(both, { ...countsForAssemblies, remove: 'yes' });
  assert.deepEqual(orderedCostSentences(both, off), [
    'A page of Assembly no longer shows what is ordered on Orders and not billed. No posted cost changes.',
  ]);
  assert.equal(orderedCostSentences(both, both).length, 0);
  // Changing the stages says it whole again.
  assert.match(
    orderedCostSentences(
      both,
      changed(both, { ...countsForJobs, stages: [stage('closed')] }),
    )[0]!,
    /while the order is Closed\./u,
  );
});

test('the form and the assistant propose the same change', async () => {
  const targets = targetsOf(base);
  const offers = customization.changeKindOffers(orderedCostKind, targets);
  const offer = offers.find(
    (one) => (one as { link: string }).link === countsForJobs.link,
  );
  const input = customization.changeKindFormInput(orderedCostKind, offer, {
    amountField: countsForJobs.amountField,
    [`stages:${stage('open')}`]: 'yes',
  } as never);
  assert.deepEqual(input, {
    ...countsForJobs,
    billedQuantities: [],
    billedUnits: [],
  });
  const [built] = customization.changeKindMembers(
    orderedCostKind,
    input,
    targets,
  );
  let asked = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareOrderedCost'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const drafted = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-ordered-cost',
      next: () => {
        const answer = answers[(asked += 1) - 1];
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Show the grinding we ordered in the cost of the job',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in drafted && drafted.status === 'parsed',
    JSON.stringify(drafted).slice(0, 400),
  );
  assert.deepEqual(drafted.patch, built);
});

const line = {
  orderEntityId: entity(ORDER),
  orderId: 'o',
  order: 'Order 1',
  line: 'Grinding',
  currency: 'CAD',
  amount: '120.00',
};
const ready = {
  status: 'ready' as const,
  totals: [{ currency: 'CAD', amount: '120.00' }],
  lines: [line],
  billed: [],
  stocked: 0,
  withoutAmount: 0,
  billedElsewhere: 0,
  creditsAside: 0,
  stages: [{ orderEntityId: entity(ORDER), stateIds: [stage('open')] }],
};
const posted = (cost?: string) =>
  ({
    status: 'available',
    totals: cost ? [{ currency: 'CAD', cost }] : [],
  }) as never;

test('posted and ordered are never one figure without a name, and nothing is told without the posted cost', () => {
  const ordered = orderedWords(ready, posted());
  assert.deepEqual(ordered.rows, [['CAD', '0.00', '120.00', '120.00']]);
  assert.deepEqual(
    ordered.open.map(({ words }) => words),
    ['Grinding, Order 1: 120.00 CAD'],
  );
  const billed = orderedWords(
    {
      ...ready,
      totals: [{ currency: 'CAD', amount: '10.00' }],
      lines: [{ ...line, amount: '10.00' }],
      billed: [{ ...line, billed: '110.00', rest: '10.00' }],
    },
    posted('110.00'),
  );
  assert.deepEqual(billed.rows, [['CAD', '110.00', '10.00', '120.00']]);
  assert.ok(
    billed.notes.includes(
      'Grinding, Order 1: ordered 120.00, billed 110.00 CAD. The other 10.00 still counts as ordered.',
    ),
  );
  for (const [answer, cost] of [
    [ready, { status: 'withheld' }],
    [{ status: 'withheld' }, posted('5.00')],
    [{ status: 'tooMany' }, posted('5.00')],
  ] as const) {
    const hidden = orderedWords(answer as never, cost as never);
    assert.deepEqual([hidden.rows, hidden.open], [[], []]);
    assert.doesNotMatch(
      hidden.notes.join(' '),
      /\d/u,
      'a hidden cost was told by what is ordered',
    );
  }
});

const NOTHING_LEFT = 'Nothing is ordered for this record that is not billed.';
const told = (more: Json, cost?: string) =>
  orderedWords(
    { ...ready, totals: [], lines: [], ...more } as never,
    posted(cost),
  );

test('a bill for a part never reads as if nothing more were to come', () => {
  const half = told(
    {
      totals: [{ currency: 'CAD', amount: '60.00' }],
      lines: [{ ...line, amount: '60.00' }],
      billed: [{ ...line, billed: '60.00', rest: '60.00' }],
    },
    '60.00',
  );
  assert.deepEqual(half.rows, [['CAD', '60.00', '60.00', '120.00']]);
  assert.deepEqual(
    half.notes,
    [
      'What is ordered is not posted and is in no margin on this page. An issued bill takes the place of what it bills.',
      'What is left counts while the order is Open. Only a person knows that nothing more comes, and ends it by moving the order out of Open, for example by closing it.',
      'Grinding, Order 1: ordered 120.00, billed 60.00 CAD. The other 60.00 still counts as ordered.',
    ],
    'the page says that nothing is to come while 60.00 may be',
  );
  for (const billed of ['120.00', '135.00'])
    assert.equal(
      told({ billed: [{ ...line, billed, rest: '0.00' }] }, billed).notes[0],
      NOTHING_LEFT,
    );
  assert.deepEqual(told({}).notes, [NOTHING_LEFT]);
  // Billed in dollars of another country: no amount is made up for it.
  const other = {
    ...line,
    billed: '0.00',
    rest: '0.00',
    otherCurrency: true,
  };
  assert.deepEqual(told({ billed: [other] }).notes, [
    'Grinding, Order 1: ordered 120.00 CAD, billed in another currency, so the two are not compared. The bill counts, what was ordered no longer does.',
  ]);
});

test('what the page cannot count is said, and never that nothing is ordered', () => {
  assert.deepEqual(told({ withoutAmount: 1 }).notes, [
    '1 ordered line has no amount and is not counted here.',
  ]);
  assert.deepEqual(told({ stocked: 2 }).notes, [
    '2 ordered lines of goods kept in stock are not counted here: they cost this record when they are taken.',
  ]);
});

const parts = orderedPartsBase();
const byQuantity = changed(parts, countsByQuantity);

test('without the right to one list the figure is made of, or with only their own of it, nothing is read and nothing told', async () => {
  // The credits a figure leaves out are a part of it like the bills.
  const authored = byQuantity;
  const { compiled } = parseCompiledApplication(
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      {
        ...authored,
        package: {
          ...(authored.package as Json),
          provenance: 'firstParty',
        },
      },
      customization.customPermissionBindings(authored),
    ),
  ).application;
  const pinned = (familyId: string, family: string) => {
    const payload = projectionPayload<Json>(compiled, family as never);
    return {
      familyId,
      payload,
      payloadSchemaVersion: String(payload.schemaVersion),
    };
  };
  const view = {
    projections: {
      query: pinned(
        REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
        PROJECTION_FAMILY_IDS.queryCatalog,
      ),
      surface: pinned(
        REQUEST_RUNTIME_PROJECTION_FAMILIES.surface,
        PROJECTION_FAMILY_IDS.surfaceManifest,
      ),
    },
  } as never;
  const [bound] = bindOrderedCosts(normalized(authored));
  const listOf = (id: string) => id.replace(':entity.', ':query.') + '_list';
  const list = listOf(bound!.bills[0]!.lineEntityId);
  const credits = listOf(bound!.credits![0]!.lineEntityId);
  const told = async (refused: string | null, own: string | null) => {
    let reads = 0;
    const answer = await recordOrderedRead({
      previewEligibility: (_view: unknown, queryId: string) =>
        Promise.resolve(queryId === refused ? 'denied' : 'eligible'),
      previewOwnRecordsOnly: (_view: unknown, queryId: string) =>
        Promise.resolve(queryId === own),
      invoke: () => {
        reads += 1;
        return Promise.reject(new Error('read'));
      },
    } as never)(view, 'company', {
      entityId: bound!.entityId,
      recordId: 'record',
    });
    return { answer, read: reads > 0 };
  };
  const nothing = { answer: { status: 'withheld' }, read: false };
  // With every right the lines are asked for.
  assert.equal((await told(null, null)).read, true);
  assert.deepEqual(
    await told(list, null),
    nothing,
    'what is ordered was looked up for somebody who may not read the bills',
  );
  assert.deepEqual(
    await told(null, list),
    nothing,
    'somebody who sees only their own bills was told a part as the whole',
  );
  assert.deepEqual(
    [await told(credits, null), await told(null, credits)],
    [nothing, nothing],
    'somebody who may not read every credit was told what they leave out',
  );
});

const cad = decimalUnits;
const part = (amount: string, quantity: string | null = null) => ({
  amount: cad(amount),
  quantity: quantity === null ? null : cad(quantity),
});

test('what is still to come goes by quantity, or by the amounts, never by a mix', () => {
  const rest = (
    amount: string,
    quantity: string | null,
    parts: readonly ReturnType<typeof part>[],
  ) =>
    stillOrdered(cad(amount), quantity === null ? null : cad(quantity), parts)
      .rest;
  // 10 at 12.00: half billed at 13.00, all of it, more than all of it.
  assert.equal(rest('120', '10', []), cad('120'));
  assert.equal(rest('120', '10', [part('65', '5')]), cad('60'));
  assert.equal(rest('120', '10', [part('130', '10')]), 0n);
  assert.equal(rest('120', '10', [part('100', '10')]), 0n);
  assert.equal(rest('120', '10', [part('156', '12')]), 0n);
  // One line without a quantity: the amounts for all of it.
  assert.equal(rest('120', '10', [part('65', '5'), part('10')]), cad('45'));
  assert.equal(rest('120', null, [part('65', '5')]), cad('55'));
  assert.equal(rest('120', '0', [part('65', '5')]), cad('55'));
  // By the amounts, never below zero, and never more than was ordered.
  assert.equal(rest('120', null, [part('60')]), cad('60'));
  assert.equal(rest('120', null, [part('60'), part('75')]), 0n);
  assert.equal(rest('120', null, [part('-20')]), cad('120'));
  assert.equal(rest('120', '10', [part('-13', '-1')]), cad('120'));
  // Whole cents, half to even: 100.00 for 3, and 0.05 for 2.
  assert.equal(rest('100', '3', [part('33.33', '1')]), cad('66.67'));
  assert.equal(rest('0.05', '2', [part('0.02', '1')]), cad('0.02'));
  assert.equal(rest('0.07', '2', [part('0.04', '1')]), cad('0.04'));
  // An ordered line that takes something off.
  assert.equal(rest('-10', null, [part('-4')]), cad('-6'));
  assert.equal(rest('-10', '2', [part('-5', '1')]), cad('-5'));
});

test('the quantities and units are the owner’s own choice, all four or none', () => {
  const offer = targetsOf(parts).orderedCostOffers!.find(
    ({ link }) => link === countsForJobs.link,
  )!;
  const labels = (choices: readonly { readonly label: string }[]) =>
    choices.map(({ label }) => label);
  // No money, and no price with more places than a quantity has.
  assert.deepEqual(labels(offer.quantities), ['Requested']);
  assert.deepEqual(labels(offer.billedQuantities), [
    'Outside bill: Quantity',
    'Outside credit: Quantity',
  ]);
  assert.ok(labels(offer.billedUnits).includes('Outside bill: Unit'));
  // No bill of an assembly says how much: nothing to choose.
  const none = targetsOf(parts).orderedCostOffers!.find(
    ({ link }) => link === countsForAssemblies.link,
  )!;
  assert.deepEqual(
    [none.quantities, none.units, none.billedQuantities, none.billedUnits],
    [[], [], [], []],
  );
  const form = customization.changeKindFormInput(orderedCostKind, offer, {
    amountField: AMOUNT,
    [`stages:${stage('open')}`]: 'yes',
    quantityField: countsByQuantity.quantityField,
    unitField: countsByQuantity.unitField,
    ...Object.fromEntries(
      [
        ...countsByQuantity.billedQuantities.map(
          (id) => `billedQuantities:${id}`,
        ),
        ...countsByQuantity.billedUnits.map((id) => `billedUnits:${id}`),
      ].map((name) => [name, 'yes']),
    ),
  } as never);
  assert.deepEqual(form, countsByQuantity);

  const all =
    /^To go by quantity, choose the quantity and the unit of an ordered line,/u;
  const { unitField, ...unitless } = countsByQuantity;
  assert.ok(unitField);
  assert.match(refusal(unitless, parts), all);
  assert.match(refusal({ ...countsByQuantity, billedUnits: [] }, parts), all);
  assert.match(
    refusal(
      {
        ...countsByQuantity,
        billedUnits: [
          field('custom_outside_bill_lines_unit'),
          field('custom_outside_bill_lines_item'),
        ],
      },
      parts,
    ),
    all,
  );
  assert.match(
    refusal({ ...countsByQuantity, quantityField: AMOUNT }, parts),
    /^Choose the quantity of a line of Orders and its unit:/u,
  );
  assert.match(
    refusal(
      {
        ...countsByQuantity,
        billedQuantities: [field('custom_outside_bill_lines_amount')],
        billedUnits: [field('custom_outside_bill_lines_unit')],
      },
      parts,
    ),
    /^Choose one quantity with its unit for each bill or credit:/u,
    'an amount of money was taken for a quantity',
  );
  assert.match(
    refusal(
      {
        ...countsByQuantity,
        billedQuantities: [field('custom_outside_credit_lines_quantity')],
        billedUnits: [field('custom_outside_credit_lines_unit')],
      },
      parts,
    ),
    /^Choose the quantity of a bill’s line too/u,
  );
});

test('each bill and credit is bound with its own quantity and link, and an older reader refuses it', () => {
  const [bound] = bindOrderedCosts(byQuantity);
  assert.deepEqual(bound!.bills[0]!.quantity, {
    fieldId: field('custom_outside_bill_lines_quantity'),
    unitFieldId: field('custom_outside_bill_lines_unit'),
  });
  const [credit] = bound!.credits!;
  assert.deepEqual(credit!.quantity, {
    fieldId: field('custom_outside_credit_lines_quantity'),
    unitFieldId: field('custom_outside_credit_lines_unit'),
  });
  assert.deepEqual(credit!.billRelations, [
    {
      relationId: relation('custom_outside_credit_lines_bill_line'),
      lineEntityId: entity('custom_outside_bill_lines'),
    },
  ]);
  assert.equal(orderedPartsDeclared(byQuantity), true);
  // Without a credit or a quantity the release is the one it was.
  assert.equal(orderedPartsDeclared(both), false);
  assert.ok(bindOrderedCosts(both).every((one) => !('credits' in one)));
  assert.equal(orderedPartsDeclared(base), false);
});

test('the approver reads how a part billed counts, and which credit gives back', () => {
  const [said] = orderedCostSentences(parts, byQuantity);
  assert.match(
    said!,
    /An issued Outside bill whose line names the ordered line and the record takes the place of what it bills; when that is void, it bills nothing\. Where the ordered line and every line that bills it say a quantity in the same unit \(“Requested” in “Unit” of Orders; “Quantity” in “Unit” of Outside bill; “Quantity” in “Unit” of Outside credit\), the quantity not billed yet counts at the ordered price, and a credit gives back the quantity it says: none if it says none, as for a lower price; otherwise the ordered amount less what is billed still counts, never below zero\. A line of an issued Outside credit that names the line of the bill and the record gives back what it credits; any other credit gives nothing back\./u,
  );
  assert.match(
    said!,
    /Only who may read the orders, the bills, the credits and/u,
  );
  // Taking the quantities off again is a change that is said.
  assert.equal(
    orderedCostSentences(byQuantity, changed(byQuantity, countsForJobs)).length,
    1,
  );
});

test('the page says the quantity, what was credited, and a credit that changes nothing', () => {
  const some = {
    ...line,
    billed: '39.00',
    rest: '84.00',
    credited: '26.00',
    counted: { ordered: '10', billed: '3', unit: 'EA' },
  };
  assert.ok(
    told({ billed: [some] }).notes.includes(
      'Grinding, Order 1: 10 EA ordered for 120.00, 3 EA billed for 39.00 CAD, after 26.00 the supplier credited. The 7 EA not billed yet still count, at the ordered price: 84.00.',
    ),
  );
  const all = {
    ...line,
    billed: '130.00',
    rest: '0.00',
    counted: { ordered: '10', billed: '10', unit: 'EA' },
  };
  assert.ok(
    told({ billed: [all] }).notes.includes(
      'Grinding, Order 1: 10 EA ordered for 120.00, 10 EA billed for 130.00 CAD. All of it is billed, so nothing of it counts as ordered.',
    ),
  );
  assert.ok(
    told({ creditsAside: 2 }).notes.includes(
      '2 lines of a supplier’s credit give nothing back to what is ordered: only a credit that names the line of the bill does, for the same record and in the same currency.',
    ),
  );
  // Two stages are ticked: closing the order may not end it.
  const [, ends] = orderedWords(
    {
      ...ready,
      stages: [
        {
          orderEntityId: entity(ORDER),
          stateIds: [stage('open'), stage('closed')],
        },
      ],
    },
    posted(),
  ).notes;
  assert.equal(
    ends,
    'What is left counts while the order is Open or Closed. Only a person knows that nothing more comes, and ends it by moving the order out of these stages.',
  );
});
