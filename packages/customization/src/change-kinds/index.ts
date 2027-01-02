import type {
  ChangeKindApplyContext,
  ChangeKindDescriptor,
  ChangeKindName,
} from './descriptor.js';
import type { CustomizationPatch, SingleCustomizationPatch } from '../patch.js';
import {
  statedTakenOff,
  type StatedKind,
  type TakenOff,
} from '../taken-off.js';
import type { Outcome, Json } from '../apply/shared.js';
import { boardView } from './board-view.js';
import { calendarView } from './calendar-view.js';
import { resourceRowsView } from './resource-rows-view.js';
import { timelineView } from './timeline-view.js';
import { bookingSet } from './booking-set.js';
import { menuKind } from './declare-menu.js';
import { liveChangeKind } from './declare-live-change.js';
import { recordTreeKind } from './declare-record-tree.js';
import { oddRuleKind } from './declare-odd-rule.js';
import { expectedNeedKind } from './declare-expected-need.js';
import { recordCopyKind } from './declare-record-copy.js';
import { takenLimitKind } from './declare-taken-limit.js';
import { newBesideKind } from './declare-new-beside.js';
import { menuCountKind } from './declare-menu-count.js';
import { readySetKind } from './declare-ready-set.js';
import { enginePartKind } from './declare-engine-part.js';
import { readyBeforeKind } from './declare-ready-before.js';
import { matchingKind } from './declare-matching.js';
import { rowRuleKind } from './declare-row-rule.js';
import { loadLimitsKind } from './declare-load-limits.js';
import { placePlanKind } from './declare-place-plan.js';
import { farDatesKind } from './declare-far-dates.js';
import { outsideFormKind } from './declare-outside-form.js';
import { erasingKind } from './declare-erasing.js';
import { outsidePageKind } from './declare-outside-page.js';
import { outsideViewKind } from './declare-outside-view.js';
import { companyLookKind } from './declare-company-look.js';
import { ownCompanyBillsKind } from './declare-own-company-bills.js';
import { clockAsksKind } from './declare-clock-asks.js';
import { costLinesKind } from './declare-cost-lines.js';
import { clockStartKind } from './declare-clock-start.js';
import { dueTermsKind } from './declare-due-terms.js';
import { followerKind } from './declare-follower.js';
import { resultMarkKind } from './declare-result-mark.js';
import { journalTaxKind } from './declare-journal-tax.js';
import { budgetKind } from './declare-budget.js';
import { orderedCostKind } from './declare-ordered-cost.js';
import { firstPageKind } from './declare-first-page.js';
import { stepDeadlineKind } from './declare-step-deadline.js';
import { heldMoneyKind } from './declare-held-money.js';
import { changeHistoryKind } from './declare-change-history.js';
import { fileImportKind } from './declare-file-import.js';
import { otherNamesKind } from './declare-other-names.js';
import { partnerCodesKind } from './declare-partner-codes.js';
import { recordCodesKind } from './declare-record-codes.js';
import { buyingOrdersKind } from './declare-buying-orders.js';
import { costPlanKind } from './declare-cost-plan.js';
import { madePlanKind } from './declare-made-plan.js';
import { numberingKind } from './declare-numbering.js';
import { clockStagesKind } from './declare-clock-stages.js';
import { timeCorrectionsKind } from './declare-time-corrections.js';
import { dayClockKind } from './declare-day-clock.js';
import { preparedBillsKind } from './declare-prepared-bills.js';
import { noBillYetKind } from './declare-no-bill-yet.js';
import { monthlyBooksKind } from './declare-monthly-books.js';
import { startingValueKind } from './declare-starting-value.js';
import { keptWhileKind } from './declare-kept-while.js';
import { keptLinksKind } from './declare-kept-links.js';
import { linkLaterKind } from './declare-link-later.js';
import { documentEmailKind } from './declare-document-email.js';
import { workPlanKind } from './add-work-plan.js';
import { meterReadingKind } from './add-meter-reading.js';
import { dueKind } from './declare-due.js';
import { stockCostsKind } from './declare-stock-costs.js';
import { labourCostKind } from './declare-labour-cost.js';
import { permissionByNameKind } from './declare-permission-by-name.js';
import { roleReadsKind } from './declare-role-reads.js';
import { openingBillsKind } from './opening-bills.js';

export * from './descriptor.js';
export * from './builder.js';
export { boardView, calendarView, resourceRowsView, timelineView, bookingSet };
export { menuKind } from './declare-menu.js';
export { liveChangeKind } from './declare-live-change.js';
export { recordTreeKind } from './declare-record-tree.js';
export { oddRuleKind } from './declare-odd-rule.js';
export { expectedNeedKind } from './declare-expected-need.js';
export { recordCopyKind } from './declare-record-copy.js';
export { takenLimitKind } from './declare-taken-limit.js';
export { newBesideKind } from './declare-new-beside.js';
export { menuCountKind } from './declare-menu-count.js';
export { readySetKind } from './declare-ready-set.js';
export { enginePartKind } from './declare-engine-part.js';
export { readyBeforeKind } from './declare-ready-before.js';
export { matchingKind } from './declare-matching.js';
export { loadLimitsKind } from './declare-load-limits.js';
export { placePlanKind } from './declare-place-plan.js';
export { farDatesKind } from './declare-far-dates.js';
export { outsideFormKind } from './declare-outside-form.js';
export { erasingKind } from './declare-erasing.js';
export { outsidePageKind } from './declare-outside-page.js';
export { outsideViewKind } from './declare-outside-view.js';
export { companyLookKind } from './declare-company-look.js';
export { ownCompanyBillsKind } from './declare-own-company-bills.js';
export { clockAsksKind } from './declare-clock-asks.js';
export { costLinesKind } from './declare-cost-lines.js';
export { clockStartKind } from './declare-clock-start.js';
export { dueTermsKind } from './declare-due-terms.js';
export { followerKind } from './declare-follower.js';
export { resultMarkKind } from './declare-result-mark.js';
export { journalTaxKind } from './declare-journal-tax.js';
export { budgetKind } from './declare-budget.js';
export { orderedCostKind } from './declare-ordered-cost.js';
export { firstPageKind } from './declare-first-page.js';
export { stepDeadlineKind } from './declare-step-deadline.js';
export { heldMoneyKind, heldMoneySentences } from './declare-held-money.js';
export { changeHistoryKind } from './declare-change-history.js';
export { fileImportKind } from './declare-file-import.js';
export { otherNamesKind } from './declare-other-names.js';
export { partnerCodesKind } from './declare-partner-codes.js';
export { recordCodesKind } from './declare-record-codes.js';
export { buyingOrdersKind } from './declare-buying-orders.js';
export { costPlanKind } from './declare-cost-plan.js';
export { madePlanKind } from './declare-made-plan.js';
export { numberingKind } from './declare-numbering.js';
export { startingValueKind } from './declare-starting-value.js';
export { clockStagesKind } from './declare-clock-stages.js';
export { timeCorrectionsKind } from './declare-time-corrections.js';
export { dayClockKind } from './declare-day-clock.js';
export { preparedBillsKind } from './declare-prepared-bills.js';
export { noBillYetKind } from './declare-no-bill-yet.js';
export { monthlyBooksKind } from './declare-monthly-books.js';
export { keptWhileKind } from './declare-kept-while.js';
export { keptLinksKind } from './declare-kept-links.js';
export { linkLaterKind } from './declare-link-later.js';
export { documentEmailKind } from './declare-document-email.js';
export { workPlanKind } from './add-work-plan.js';
export { meterReadingKind } from './add-meter-reading.js';
export { dueKind } from './declare-due.js';
export { stockCostsKind } from './declare-stock-costs.js';
export { labourCostKind } from './declare-labour-cost.js';
export { permissionByNameKind } from './declare-permission-by-name.js';
export { roleReadsKind } from './declare-role-reads.js';
export { openingBillsKind } from './opening-bills.js';

/**
 * CHANGE-KIND-SCAFFOLD-1: every change kind declared by a descriptor, in
 * registry order. `scripts/new-change-kind.mjs` appends a new kind here; the
 * registries that derive from this list pick it up without an edit.
 */
export const CHANGE_KINDS = Object.freeze([
  boardView,
  calendarView,
  resourceRowsView,
  timelineView,
  permissionByNameKind,
  labourCostKind,
  meterReadingKind,
  dueKind,
  bookingSet,
  keptWhileKind,
  keptLinksKind,
  documentEmailKind,
  workPlanKind,
  stockCostsKind,
  changeHistoryKind,
  fileImportKind,
  recordCodesKind,
  partnerCodesKind,
  otherNamesKind,
  roleReadsKind,
  startingValueKind,
  preparedBillsKind,
  buyingOrdersKind,
  monthlyBooksKind,
  noBillYetKind,
  madePlanKind,
  costPlanKind,
  numberingKind,
  clockStagesKind,
  timeCorrectionsKind,
  dayClockKind,
  journalTaxKind,
  budgetKind,
  openingBillsKind,
  orderedCostKind,
  firstPageKind,
  heldMoneyKind,
  stepDeadlineKind,
  companyLookKind,
  dueTermsKind,
  followerKind,
  linkLaterKind,
  clockStartKind,
  clockAsksKind,
  costLinesKind,
  ownCompanyBillsKind,
  resultMarkKind,
  expectedNeedKind,
  menuCountKind,
  matchingKind,
  rowRuleKind,
  farDatesKind,
  recordCopyKind,
  takenLimitKind,
  newBesideKind,
  outsideViewKind,
  outsidePageKind,
  outsideFormKind,
  oddRuleKind,
  enginePartKind,
  readyBeforeKind,
  placePlanKind,
  loadLimitsKind,
  erasingKind,
  recordTreeKind,
  menuKind,
  liveChangeKind,
  readySetKind,
] as const);

export type DescribedChangeKind = (typeof CHANGE_KINDS)[number]['kind'];
export type DescribedPatch = Extract<
  SingleCustomizationPatch,
  { kind: DescribedChangeKind }
>;

const BY_KIND: ReadonlyMap<string, ChangeKindDescriptor> = new Map(
  CHANGE_KINDS.map((d) => [d.kind, d as unknown as ChangeKindDescriptor]),
);

export function changeKindDescriptor(
  kind: unknown,
): ChangeKindDescriptor | undefined {
  return typeof kind === 'string' ? BY_KIND.get(kind) : undefined;
}

/** UPGRADE-REPAIR-1: what a kind states about being without it. Each member of
 * a set is asked by itself. */
export function takenOffOf(
  kind: Exclude<CustomizationPatch['kind'], 'changeSet'>,
): TakenOff {
  const stated = BY_KIND.get(kind)?.takenOff ?? statedTakenOff(kind);
  // Neither a type nor a test let one through; it is not left out in silence.
  if (!stated) throw new TypeError(`${kind} does not say what goes without it`);
  return stated as TakenOff;
}
/** Red where a kind has neither a descriptor nor a statement of its own. */
type Unsaid = Exclude<
  SingleCustomizationPatch['kind'],
  DescribedChangeKind | StatedKind
>;
const everyKindSaysIt: [Unsaid] extends [never] ? true : Unsaid = true;
void everyKindSaysIt;

export function isDescribedPatch(
  patch: SingleCustomizationPatch,
): patch is DescribedPatch {
  return BY_KIND.has(patch.kind);
}

/** The descriptor kinds whose surface revision is checked like a Board. */
export function isDescribedBoardRevision(
  patch: SingleCustomizationPatch,
): patch is Extract<DescribedPatch, { revisionId: string }> {
  return BY_KIND.get(patch.kind)?.boardRevision === true;
}

/** The apply dispatch of every described kind (apply.ts applyOne). */
export function applyDescribed(
  authored: Json,
  patch: DescribedPatch,
  context: ChangeKindApplyContext,
): Outcome | null {
  const descriptor = BY_KIND.get(patch.kind) as ChangeKindDescriptor<
    typeof patch.kind
  >;
  return descriptor.apply(authored, patch as never, context);
}

/** What a kind asks of a change only while it is drafted. */
export function askedOnce(
  authored: Json,
  patch: SingleCustomizationPatch,
): Outcome | null {
  if (!isDescribedPatch(patch)) return null;
  const descriptor = BY_KIND.get(patch.kind) as ChangeKindDescriptor<
    typeof patch.kind
  >;
  return descriptor.askedOnce?.(authored, patch as never) ?? null;
}

/** Board-revision supersession sets keyed by every described board kind. */
export function describedBoardSupersession<T>(
  superseded: () => T,
): Partial<Record<ChangeKindName, T>> {
  return Object.fromEntries(
    CHANGE_KINDS.filter((d) => 'boardRevision' in d && d.boardRevision).map(
      (d) => [d.kind, superseded()],
    ),
  );
}
