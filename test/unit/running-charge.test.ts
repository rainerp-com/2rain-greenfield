/**
 * RUNNING-CHARGE-1: a running charge column on a List, read per row from a
 * bound rate plan's quote (design: docs/design-notes/RUNNING-CHARGE.md).
 *
 * - The cell adds up the quote's own lines (no second formula) and refuses in
 *   words when the quote is not a charge, never as a zero.
 * - Customize `saveListView` `runningCharge` adds the column for a plan bound
 *   to the list's record type, caps the page at 50, and is refused otherwise.
 * - The canonical model refuses a charge column that is not an unsorted money
 *   value over a bound quote of the List's own record type.
 * - A release with the column lifts the surface reader to its rung; one
 *   without it keeps its floor.
 * - The change preview says where the number comes from and who sees it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CanonicalModelError,
  listNeedsRunningChargeReader,
  normalizeApplicationPackage,
  RUNNING_CHARGE_PAGE_LIMIT,
} from '../../packages/canonical-model/src/index.js';
import { RUNNING_CHARGE_SURFACE_READER } from '../../packages/canonical-model/src/billing.js';
import {
  centsAmount,
  runningChargeOf,
} from '../../packages/canonical-model/src/billing-running-charge.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  AGREEMENT_LIST,
  billingDraftsAuthored,
  runningChargeView,
  WEEKLY_PLAN,
} from '../helpers/billing-drafts-fixture.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const QUOTE = `${NS}:query.custom_agreement_billing_quote`;

const line = (cents: string, currency = 'CAD') => ({
  entitlementCents: cents,
  currency,
});

test('a running charge adds up the quote lines and refuses in words', () => {
  assert.deepEqual(
    runningChargeOf({
      lines: [line('21000'), line('5')],
      inputs: { evidence: { currency: 'CAD' } },
    }),
    { status: 'charge', amount: '210.05', currency: 'CAD' },
  );
  // An arrears review wraps the quote of its due cycle.
  assert.deepEqual(
    runningChargeOf({ status: 'due', quote: { lines: [line('300')] } }),
    { status: 'charge', amount: '3.00', currency: 'CAD' },
  );
  // A due quote with no line is a zero charge in the plan currency.
  assert.deepEqual(
    runningChargeOf({
      status: 'due',
      quote: { lines: [], inputs: { evidence: { currency: 'EUR' } } },
    }),
    { status: 'charge', amount: '0.00', currency: 'EUR' },
  );
  assert.deepEqual(runningChargeOf({ status: 'notDue' }), {
    status: 'refused',
    reason: 'Nothing is due yet: no billing period has closed.',
  });
  assert.deepEqual(runningChargeOf({ status: 'pendingReadings' }), {
    status: 'refused',
    reason: 'Waiting for meter readings.',
  });
  // Two currencies, or a line that is not whole cents, is never summed.
  for (const broken of [
    { lines: [line('1'), line('2', 'USD')] },
    { lines: [line('1.5')] },
    { lines: 'none' },
    null,
  ])
    assert.equal(runningChargeOf(broken).status, 'refused');
  assert.equal(centsAmount(-5n), '-0.05');
  assert.equal(centsAmount(123456n), '1234.56');
});

const bound = () =>
  billingDraftsAuthored({ member: true }).authored as unknown as Json;

const apply = (authored: Json, patches: unknown[]) =>
  customization.applyCustomizationPatches(
    authored,
    patches.map((p) => customization.CustomizationPatchSchema.parse(p)),
  );

const listOf = (authored: Json) =>
  (authored.surfaces as Json[]).find((s) => s.surfaceId === AGREEMENT_LIST)!
    .list as Json;

test('saveListView adds the running charge column for a bound plan, caps the page, and refuses an unbound one', () => {
  const authored = bound();
  const view = runningChargeView(authored as never);
  const applied = apply(authored, [view]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const list = listOf((applied as { authored: Json }).authored);
  const charge = (list.columns as Json[]).find((c) => c.charge)!;
  assert.deepEqual(
    {
      label: charge.label,
      format: charge.format,
      sortable: charge.sortable,
      role: charge.role,
      query: (charge.charge as { query: { targetId: string } }).query.targetId,
      field: charge.field,
    },
    {
      label: 'Running charge (before tax)',
      format: 'money',
      sortable: false,
      role: 'value',
      query: QUOTE,
      field: `${NS}:metric.custom_agreement_billing_explanation`,
    },
  );
  assert.ok(Number(list.pageSize) <= RUNNING_CHARGE_PAGE_LIMIT);
  const saved = (list.views as Json[]).find((v) => v.label === 'Charges')!;
  assert.ok(
    (saved.layout as { columns: string[] }).columns.includes(
      String(charge.columnId),
    ),
    'the view shows the charge column',
  );
  // A second view over the same plan reuses the one column.
  const again = apply((applied as { authored: Json }).authored, [
    { ...view, label: 'More charges' },
  ]);
  assert.equal(again.status, 'applied', JSON.stringify(again));
  assert.equal(
    (listOf((again as { authored: Json }).authored).columns as Json[]).filter(
      (c) => c.charge,
    ).length,
    1,
  );
  // The plan exists but is not bound: refused in words, nothing saved.
  const unbound = billingDraftsAuthored({ unbound: true })
    .authored as unknown as Json;
  const refused = apply(unbound, [runningChargeView(unbound as never)]);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { message: string }).message,
    "Choose a rate plan bound to this list's record type.",
  );
  const missing = apply(authored, [
    { ...view, runningCharge: { plan: 'no-such-plan' } },
  ]);
  assert.equal(missing.status, 'refused');
});

test('the canonical model refuses a running charge column that is not an unsorted money value over a bound quote', () => {
  const applied = apply(bound(), [runningChargeView(bound() as never)]);
  assert.equal(applied.status, 'applied');
  const good = (applied as { authored: Json }).authored;
  const normalize = (authored: Json) =>
    normalizeApplicationPackage({
      ...authored,
      package: {
        ...(authored.package as Json),
        provenance: 'firstParty',
      },
    });
  normalize(good);
  assert.equal(listNeedsRunningChargeReader(listOf(good)), true);
  const mutate = (change: (list: Json, charge: Json) => void) => {
    const copy = structuredClone(good);
    const list = listOf(copy);
    change(
      list,
      (list.columns as Json[]).find((c) => c.charge)!,
    );
    return copy;
  };
  const refusedWith = (authored: Json, reason: RegExp) =>
    assert.throws(
      () => normalize(authored),
      (error: unknown) =>
        error instanceof CanonicalModelError &&
        error.diagnostics.some((d) => reason.test(d.rule)),
    );
  const quoteReason = /bound rate plan's quote of the List's record type/u;
  const moneyReason = /unsorted money value/u;
  refusedWith(
    mutate((list) => {
      list.pageSize = RUNNING_CHARGE_PAGE_LIMIT + 1;
    }),
    /at most 50 rows a page/u,
  );
  refusedWith(
    mutate((_, c) => {
      c.sortable = true;
    }),
    moneyReason,
  );
  refusedWith(
    mutate((_, c) => {
      delete c.format;
    }),
    moneyReason,
  );
  // The quote's explanation is the cell, nothing else.
  refusedWith(
    mutate((_, c) => {
      c.field = `${NS}:field.custom_agreement_name`;
    }),
    quoteReason,
  );
  // Another query, or a quote no plan is bound through, is refused.
  refusedWith(
    mutate((_, c) => {
      (c.charge as { query: Json }).query.targetId =
        `${NS}:query.custom_agreement_get`;
    }),
    quoteReason,
  );
  const unboundPlan = structuredClone(good);
  for (const plan of unboundPlan.billingPlans as Json[])
    if (plan.id === WEEKLY_PLAN)
      (plan.bindings as Json).quoteQueryId = `${NS}:query.custom_agreement_get`;
  refusedWith(unboundPlan, quoteReason);
});

test('a release with a running charge column lifts the surface reader; one without keeps its floor; the preview says who sees it', () => {
  const floorOf = (authored: Json) => {
    const { bindings } = billingDraftsAuthored({ member: true });
    const compiled = compileOpenItems(authored as never, bindings);
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(compiled).slice(0, 1500),
    );
    if (compiled.status !== 'compiled') throw new Error('not compiled');
    return compiled.bundle.releaseManifest.projections.find(
      (projection) =>
        projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  };
  const without = floorOf(bound());
  assert.ok(
    without < RUNNING_CHARGE_SURFACE_READER,
    'a release without the column moved its floor',
  );
  const authored = bound();
  const applied = apply(authored, [runningChargeView(authored as never)]);
  assert.equal(applied.status, 'applied');
  const withColumn = (applied as { authored: Json }).authored;
  assert.equal(floorOf(withColumn), RUNNING_CHARGE_SURFACE_READER);
  const definition = (a: Json) =>
    normalizeApplicationPackage({
      ...a,
      package: { ...(a.package as Json), provenance: 'firstParty' },
    }) as unknown as customization.DiffDefinition;
  const preview = customization.renderReleaseDiff({
    diff: {
      changes: [
        {
          constructKind: 'surfaceDefinition',
          changeKind: 'changed',
          subjectId: AGREEMENT_LIST,
        },
      ],
    } as never,
    from: definition(authored),
    to: definition(withColumn),
    storage: [],
  }).text;
  assert.match(
    preview,
    /Running charge \(before tax\) is the "agreement-weekly" rate plan's quote for each row shown: the charge to date, including amounts already drafted, read with each person's own access\. It is shown only, never posted; people who cannot see the quote do not see the column\. Pages show at most \d+ rows\./u,
  );
});
