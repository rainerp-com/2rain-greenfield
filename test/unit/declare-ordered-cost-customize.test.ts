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
} from '../../packages/canonical-model/src/ordered-cost.js';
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
  countsForAssemblies,
  countsForJobs,
  entity,
  field,
  FOR_ASSEMBLY,
  JOB,
  ORDER,
  orderedCostBase,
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
    'A page of Jobs shows, beside the posted cost, what is ordered for the record and not billed: “Amount” of every line of Orders whose “For Jobs” names it, while the order is Open. An issued Outside bill whose line names the ordered line and the record takes its place whole, whatever it comes to, also when it bills a part; when that is void, the ordered line counts again. Goods kept in stock are left out: they cost the record when they are taken. It is shown under its own name, is never posted and changes no margin. Only who may read the orders, the bills and the posted cost sees it.',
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
  assert.deepEqual(input, countsForJobs);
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
      totals: [],
      lines: [],
      billed: [{ ...line, billed: '110.00' }],
    },
    posted('110.00'),
  );
  assert.deepEqual(billed.rows, [['CAD', '110.00', '0.00', '110.00']]);
  assert.ok(
    billed.notes.includes(
      'Grinding, Order 1: ordered 120.00, billed 110.00 CAD, 10.00 less. The bill counts, what was ordered no longer does. If the other 10.00 is still to be billed, it is not in this figure.',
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
  const half = told({ billed: [{ ...line, billed: '60.00' }] }, '60.00');
  assert.deepEqual(half.rows, [['CAD', '60.00', '0.00', '60.00']]);
  assert.deepEqual(
    half.notes,
    [
      'Grinding, Order 1: ordered 120.00, billed 60.00 CAD, 60.00 less. The bill counts, what was ordered no longer does. If the other 60.00 is still to be billed, it is not in this figure.',
    ],
    'the page says that nothing is to come while 60.00 may be',
  );
  for (const billed of ['120.00', '135.00'])
    assert.equal(
      told({ billed: [{ ...line, billed }] }, billed).notes[0],
      NOTHING_LEFT,
    );
  assert.deepEqual(told({}).notes, [NOTHING_LEFT]);
  // Billed in dollars of another country: no amount is made up for it.
  const other = { ...line, billed: '0.00', otherCurrency: true };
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

test('without the right to one list the figure is made of, or with only their own of it, nothing is read and nothing told', async () => {
  const { compiled } = parseCompiledApplication(
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      {
        ...both,
        package: {
          ...(both.package as Json),
          provenance: 'firstParty',
        },
      },
      customization.customPermissionBindings(both),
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
  const [bound] = bindOrderedCosts(normalized(both));
  const list =
    bound!.bills[0]!.lineEntityId.replace(':entity.', ':query.') + '_list';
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
});
