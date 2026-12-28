/**
 * RUNNING-CHARGE-2: the charge so far of a billed record.
 *
 * - The figure adds up cents the billing engine returned, split into billed
 *   and not yet billed; two currencies are never summed.
 * - Customize `saveListView` `chargeSoFar` adds the column for a record type a
 *   price rule drafts charges for, caps the page at 25, refuses otherwise, and
 *   the AI drafter is offered it where the form offers it.
 * - The canonical model refuses a charge column that is not an unsorted money
 *   value over such a rule's quote.
 * - A release with the column lifts the surface reader to its rung; one
 *   without it keeps its floor.
 * - The change preview says where the number comes from and who sees it.
 */
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CanonicalModelError,
  chargeFigureId,
  listNeedsRunningChargeReader,
  normalizeApplicationPackage,
  RUNNING_CHARGE_PAGE_LIMIT,
} from '../../packages/canonical-model/src/index.js';
import { RUNNING_CHARGE_SURFACE_READER } from '../../packages/canonical-model/src/billing.js';
import {
  centsAmount,
  chargeSoFarOf,
  dueNote,
  type ReviewedCharge,
} from '../../packages/canonical-model/src/billing-running-charge.js';
import { dueArrearsCycle } from '../../packages/domain/src/billing/arrears.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  AGREEMENT_LIST,
  billingDraftsAuthored,
  chargeSoFarView,
  WEEKLY_PLAN,
} from '../helpers/billing-drafts-fixture.js';
import { compileOpenItems } from '../helpers/open-item-fixture.js';

type Json = Record<string, unknown>;
const NS = 'northstar.app';
const FIGURE = chargeFigureId(`${NS}:entity.custom_agreement`);
const QUOTE = `${NS}:query.custom_agreement_billing_quote`;

const rule = (over: Partial<ReviewedCharge> = {}): ReviewedCharge => ({
  live: [],
  drafting: [],
  currency: 'CAD',
  asOf: '2026-12-01T00:00:00.000Z',
  reviewStatus: 'due',
  charged: false,
  waitsForEnd: false,
  ...over,
});

test('the charge so far adds up the engine’s cents, split into billed and not yet billed', () => {
  assert.deepEqual(
    chargeSoFarOf([
      rule({
        live: [{ cents: '21000' }],
        drafting: [{ cents: '5', currency: 'CAD' }],
      }),
      rule({
        drafting: [{ cents: '2500', currency: 'CAD' }],
        asOf: '2026-12-01T00:00:01.000Z',
        reviewStatus: 'notDue',
      }),
    ]),
    {
      status: 'charge',
      total: '235.05',
      billed: '210.00',
      unbilled: '25.05',
      currency: 'CAD',
      asOf: '2026-12-01T00:00:01.000Z',
      nothingDueYet: false,
      atEnd: null,
    },
  );
  const none = chargeSoFarOf([rule({ reviewStatus: 'notDue' })]);
  assert.ok(none.status === 'charge' && none.nothingDueYet);
  assert.equal(none.total, '0.00');
  // The sentence under the figure is about what is due, and always true.
  const noteOf = (...rules: Partial<ReviewedCharge>[]) => {
    const charge = chargeSoFarOf(rules.map(rule));
    assert.ok(charge.status === 'charge');
    return dueNote(charge);
  };
  assert.equal(
    noteOf({ reviewStatus: 'notDue' }),
    'No billing period is due yet.',
  );
  assert.equal(
    noteOf({
      reviewStatus: 'notDue',
      charged: true,
      live: [{ cents: '7000' }],
    }),
    'Nothing more is due now.',
    'a fully billed record must not say that nothing is due yet',
  );
  const waits = { reviewStatus: 'notDue', waitsForEnd: true };
  assert.equal(noteOf(waits), 'Billed once, when it ends.');
  assert.equal(noteOf(waits, {}), 'One part is billed once, when it ends.');
  assert.equal(noteOf({ drafting: [{ cents: '1', currency: 'CAD' }] }), '');
  for (const mixed of [
    [rule(), rule({ currency: 'USD' })],
    [rule({ drafting: [{ cents: '1', currency: 'USD' }] })],
    [],
  ])
    assert.equal(chargeSoFarOf(mixed).status, 'refused');
  assert.equal(centsAmount(-5n), '-0.05');
  assert.equal(centsAmount(123456n), '1234.56');
});

test('MERGE-RECORDS-1: time that can still bring a charge names the day of its next bill; ended service names none', () => {
  const zone = 'America/Edmonton';
  const time = { kind: 'time', id: 'time' };
  const ask = (
    schedule: object,
    evidence: { anchor: string; asOf: string; serviceEnd: string | null },
    components: object[] = [time],
  ) => {
    const next = dueArrearsCycle(
      { schedule, components } as unknown as Parameters<
        typeof dueArrearsCycle
      >[0],
      { zone, periodStart: evidence.anchor, ...evidence },
      { upcoming: true },
    );
    return next && { day: next.nextBill && next.nextBill.slice(0, 10) };
  };
  const every28 = { kind: 'fixedDays', days: 28 };
  const start = '2026-06-01T06:00:00.000Z';
  const day20 = '2026-06-21T06:00:00.000Z';
  const open = { anchor: start, asOf: day20, serviceEnd: null };
  assert.deepEqual(ask(every28, open), { day: '2026-06-29' });
  assert.deepEqual(ask({ kind: 'fixedDays', days: 7 }, open), {
    day: '2026-06-22',
  });
  assert.deepEqual(ask({ kind: 'anniversary', months: 1 }, open), {
    day: '2026-07-01',
  });
  // Exactly on a boundary the cycle before it is due now: the next is named.
  assert.deepEqual(
    ask(every28, { ...open, asOf: '2026-06-29T06:00:00.000Z' }),
    { day: '2026-07-27' },
  );
  // An end that is known and still ahead closes the cycle it falls in.
  const agreed = { ...open, serviceEnd: '2026-06-25T06:00:00.000Z' };
  assert.deepEqual(ask(every28, agreed), { day: '2026-06-25' });
  assert.deepEqual(ask({ kind: 'onServiceEnd' }, agreed), {
    day: '2026-06-25',
  });
  assert.deepEqual(ask({ kind: 'onServiceEnd' }, open), { day: null });
  // Before it starts; a fee billed in advance is owed when it does.
  const ahead = { ...open, asOf: '2026-05-20T06:00:00.000Z' };
  assert.deepEqual(ask(every28, ahead), { day: '2026-06-29' });
  const fee = {
    kind: 'fixed',
    id: 'fee',
    occurrence: {
      kind: 'recurring',
      cadence: { kind: 'anniversary', months: 1 },
    },
    timing: { when: 'advance' },
  };
  assert.deepEqual(ask(every28, ahead, [time, fee]), { day: '2026-06-01' });
  // Ended, at the very instant or before it: what it owes is due by now.
  for (const serviceEnd of [day20, start.replace('06-01', '06-10')])
    assert.equal(ask(every28, { ...open, serviceEnd }), null);

  const running = (...upcoming: ({ day: string | null } | null)[]) => {
    const cell = chargeSoFarOf(upcoming.map((u) => rule({ upcoming: u })));
    assert.ok(cell.status === 'charge');
    return cell.running;
  };
  assert.equal(running(null, null), undefined);
  assert.deepEqual(running(null, { day: null }), { nextBill: null });
  assert.deepEqual(running({ day: '2026-07-01' }, { day: '2026-06-29' }), {
    nextBill: '2026-06-29',
  });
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

test('saveListView adds the charge so far column where a price rule drafts charges, caps the page, and refuses an unbound one', () => {
  const authored = bound();
  const view = chargeSoFarView(authored as never);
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
      label: 'Charge so far (before tax)',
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
  const refused = apply(unbound, [chargeSoFarView(unbound as never)]);
  assert.equal(refused.status, 'refused');
  assert.equal(
    (refused as { message: string }).message,
    "Nothing bills this list's record type yet. Add a price rule that drafts onto an invoice first.",
  );
  // The form and the drafter are offered it in the same place.
  const offered = (from: Json) =>
    customization
      .customizationTargets(from as never)
      .lists.find((l) => l.surfaceId === AGREEMENT_LIST)!
      .savedView!.columns.some(({ columnId }) => columnId === FIGURE);
  // SMART-LIST-1: as a column like any other, once.
  assert.equal(offered(authored), true);
  assert.equal(offered(unbound), false);
  assert.equal(offered((applied as { authored: Json }).authored), false);
  const { chargeSoFar, ...plain } = view;
  assert.equal(chargeSoFar, true);
  const named = { ...plain, columns: [...view.columns, FIGURE] };
  assert.equal(apply(authored, [named]).status, 'applied');
  for (const [on, twice] of [
    [authored, { ...named, chargeSoFar }],
    [(applied as { authored: Json }).authored, { ...named, label: 'Twice' }],
  ] as const) {
    const again = apply(on, [twice]);
    assert.equal(again.status, 'refused');
    assert.match((again as { message: string }).message, /already/u);
  }
});

test('the canonical model refuses a charge so far column that is not an unsorted money value over a bound quote', () => {
  const applied = apply(bound(), [chargeSoFarView(bound() as never)]);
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
  const quoteReason =
    /quote of a price rule that drafts charges for the List's record type/u;
  const moneyReason = /unsorted money value/u;
  refusedWith(
    mutate((list) => {
      list.pageSize = RUNNING_CHARGE_PAGE_LIMIT + 1;
    }),
    /at most 25 rows a page/u,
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

test('a release with a charge so far column lifts the surface reader; one without keeps its floor; the preview says who sees it', () => {
  const floorOf = (authored: Json) => {
    const { bindings } = billingDraftsAuthored({ member: true });
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    const compiled = compileOpenItems(
      withoutNumberInputs(authored) as never,
      bindings,
    );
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
  const applied = apply(authored, [chargeSoFarView(authored as never)]);
  assert.equal(applied.status, 'applied');
  const withColumn = (applied as { authored: Json }).authored;
  assert.equal(
    floorOf(withColumn),
    RUNNING_CHARGE_SURFACE_READER,
    'the column must raise the reader floor',
  );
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
    /Charge so far \(before tax\) is what each row shown has been charged so far: .* people who cannot see the prices and the invoices do not see the column\. Pages show at most 25 rows\./u,
  );
});
