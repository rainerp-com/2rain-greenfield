/**
 * RUNNING-CHARGE-2: the charge so far of a billed record.
 *
 * - The figure adds up cents the billing engine returned, split into billed
 *   and not yet billed; two currencies are never summed.
 * - Customize `saveListView` `chargeSoFar` adds the column for a record type a
 *   price rule drafts charges for, caps the page at 25, refuses otherwise, and
 *   the AI drafter is offered it where the form offers it.
 * - It is a figure of the catalogue (SMART-LIST-1): the canonical model refuses
 *   a column that shows it in another way or on another record type.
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
  engineCatalogue,
  figureColumnProblem,
  normalizeApplicationPackage,
  RUNNING_CHARGE_PAGE_LIMIT,
  SOURCE_LIST_SURFACE_READER,
} from '../../packages/canonical-model/src/index.js';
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
const LIST = `${NS}:query.custom_agreement_list`;
const FIGURE = chargeFigureId(`${NS}:entity.custom_agreement`);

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
  const charge = (list.columns as Json[]).find((c) => c.figure)!;
  const declared = engineCatalogue(authored).figures.get(FIGURE)!;
  assert.deepEqual(
    {
      label: charge.label,
      format: charge.format,
      sortable: charge.sortable,
      role: charge.role,
      query: declared.rests.queryIds,
      field: charge.field,
    },
    {
      label: 'Charge so far (before tax)',
      format: 'money',
      sortable: false,
      role: 'value',
      query: [LIST],
      field: FIGURE,
    },
  );
  // Naming the figure's column says the same as the older spelling.
  const { chargeSoFar, ...plain } = view;
  assert.equal(chargeSoFar, true);
  assert.deepEqual(
    listOf(
      (
        apply(authored, [{ ...plain, columns: [...view.columns, FIGURE] }]) as {
          authored: Json;
        }
      ).authored,
    ),
    list,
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
      (c) => c.figure,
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
  assert.equal(offered(authored), true);
  assert.equal(offered(unbound), false);
});

test('the canonical model refuses a charge so far column that is not an unsorted money value of its own record type', () => {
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
  const mutate = (change: (list: Json, charge: Json) => void) => {
    const copy = structuredClone(good);
    const list = listOf(copy);
    change(
      list,
      (list.columns as Json[]).find((c) => c.figure)!,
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
  const moneyReason = /A figure is shown as its engine declares it/u;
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
  // A figure of another record type is refused on this list.
  const stranger = structuredClone(good);
  const plan = (stranger.billingPlans as Json[]).find(
    ({ id }) => id === WEEKLY_PLAN,
  )!;
  const quote = (stranger.queries as Json[]).find(
    ({ queryId }) => queryId === (plan.bindings as Json).quoteQueryId,
  )!;
  (quote.sourceEntity as Json).targetId = `${NS}:entity.custom_fee_note`;
  const list = listOf(stranger);
  const column = (list.columns as Json[]).find((c) => c.figure)!;
  column.field = column.columnId = chargeFigureId(
    `${NS}:entity.custom_fee_note`,
  );
  assert.equal(
    figureColumnProblem(
      list as never,
      `${NS}:entity.custom_agreement`,
      engineCatalogue(stranger),
      true,
    )?.rule,
    '“Charge so far (before tax)” is a figure of another record type.',
  );
  // Without a price rule that bills it there is no such figure: the column is
  // idle and nothing is shown in its place.
  const unboundPlan = structuredClone(good);
  for (const one of unboundPlan.billingPlans as Json[])
    if (one.id === WEEKLY_PLAN) delete (one.bindings as Json).drafts;
  assert.equal(engineCatalogue(unboundPlan).figures.has(FIGURE), false);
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
    without < SOURCE_LIST_SURFACE_READER,
    'a release without the column moved its floor',
  );
  const authored = bound();
  const applied = apply(authored, [chargeSoFarView(authored as never)]);
  assert.equal(applied.status, 'applied');
  const withColumn = (applied as { authored: Json }).authored;
  assert.equal(
    floorOf(withColumn),
    SOURCE_LIST_SURFACE_READER,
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
    /Charge so far \(before tax\) is what each row shown has been charged so far: .* people who may not see what it rests on do not see the column\. Pages show at most 25 rows\./u,
  );
});
