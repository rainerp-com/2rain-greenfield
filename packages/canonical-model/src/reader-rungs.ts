/**
 * HOT-FILES-1: the one registry of reader rungs (rule 13).
 *
 * Every numbered reader floor a projection family can demand is declared here,
 * once, as one line of a family table keyed by a generic name and sorted by
 * that name, so two packets that each take a rung add two different lines and
 * never meet in a merge. The feature modules export their familiar constants
 * (BOARD_READER, LINE_TOTALS_OPERATION_READER, ...) by reading this table, and
 * the runtime's maximum supported version per family is the highest rung
 * declared here (request-runtime-view.ts), so adding a rung is one line here
 * plus the alias in the feature's own module.
 *
 * The keys are generic on purpose: the name law keeps engine names out of
 * generic code, and this file is generic.
 *
 * A rung number is still a one-way choice inside a train: two packets that
 * both take the next free rung merge cleanly here and are refused by
 * test/unit/reader-rung-registry.test.ts (each rung of a family is owned by
 * exactly one key); the integrator renumbers one of them.
 *
 * Rungs with no entry are older readers that never had a constant (surface
 * 1-26 and 33, operation 1, 2 and 9, query 1-3, agent 1-4); their meaning is
 * recorded where they were introduced.
 */

/** One family table, frozen; its rungs are plain numbers, as the literal
 * constants they replace widened to. */
function rungTable<Key extends string>(
  table: Record<Key, number>,
): Readonly<Record<Key, number>> {
  return Object.freeze(table);
}

/** surface-manifest rungs read by the charge engine; a release without
 * plans never claims one of them. */
export const CHARGE_READER_RUNGS = rungTable({
  // 59 time billed in advance (BILLING-1 s3a-ii-c; assigned at TRAIN-AC).
  advanceTime: 59,
  // 36 binds agreed intervals to selected source fields.
  agreedInterval: 36,
  // 41 pins the terms and assignment at first allocation.
  chargeAllocation: 41,
  // 30 billing plans.
  chargePlans: 30,
  // 45 closed-cycle charge reviews and their source contracts.
  closedCycleReview: 45,
  // 56 per-component timing: a recurring fixed fee in advance under
  // keepPaidPeriod (BILLING-1 s3a-ii; assigned at TRAIN-Z).
  componentTiming: 56,
  // 57 pricing adjustments: a fee's minimum term, percent discounts and
  // percentage components (BILLING-1 s3a-ii-b; assigned at TRAIN-AB).
  pricingAdjustments: 57,
  // 54 rate rules and the service-use evidence source (BILLING-1 s3a-i;
  // assigned at TRAIN-X).
  rateRules: 54,
  // 60 roles read beyond the billed record: a customer link, a logical
  // dateTime start or end, a billed line's parent (G1-ENGINE-ROLE-BINDING;
  // assigned at TRAIN-AE).
  roleSources: 60,
});

/** surface-manifest reader rungs. */
export const SURFACE_READER_RUNGS = rungTable({
  // The charge rungs above.
  ...CHARGE_READER_RUNGS,
  // 31 Address fields, 32 map placements.
  addressField: 31,
  addressMap: 32,
  // 37 Board v2: chosen stages, moves and facts by stable ID.
  board: 37,
  // 42 company access indexes.
  companyAccessIndex: 42,
  // 39 tenant dateTime fields (ADR-0087).
  dateTimeField: 39,
  // 44 grouped reports.
  declaredReport: 44,
  // 27 internal document attachments.
  documentFiles: 27,
  // 38 document templates and governed PDF generation.
  documentTemplates: 38,
  // 58 the engineFactChanged workflow trigger member (ADR-0073 A1;
  // WORKFLOW-3 s1b, assigned at TRAIN-AC).
  engineFactTrigger: 58,
  // 28 record and form layout revisions.
  layout: 28,
  // 35 draft line create values.
  lineCreateValues: 35,
  // 53 logical fields on line tables and an amount whose currency is read
  // from the line header (CUSTOMIZE-6 s2; assigned at TRAIN-S).
  lineLogicalField: 53,
  // 49 declared logical value kinds (assigned at TRAIN-O).
  logicalField: 49,
  // 46 viewport declarations and Map views.
  mapView: 46,
  // 40 custom buttons that open a record Task.
  popup: 40,
  // 47 declared presentation: tone rules, column sizing, list density.
  presentation: 47,
  // 50 general workflow trigger members (ADR-0073 A1; WORKFLOW-2).
  recordCreatedTrigger: 50,
  // 48 versioned record templates at create (assigned at TRAIN-M).
  recordTemplate: 48,
  // 55 the recordTransitioned workflow trigger member (ADR-0073 A1;
  // WORKFLOW-3 s1, assigned at TRAIN-Y).
  recordTransitionedTrigger: 55,
  // 34 the versioned placement rule on replayed layouts.
  replayedLayout: 34,
  // 51 v2 reports (REPORTS-1).
  reportAnalysis: 51,
  // 52 named measures (REPORTS-1 s2).
  reportMeasure: 52,
  // 43 report sources.
  reportSource: 43,
  // 29 workflows.
  workflowSurface: 29,
});

/** operation-catalog reader rungs. */
export const OPERATION_READER_RUNGS = rungTable({
  // 5 operations that hold a resource for a period.
  commitmentOperation: 5,
  // 4 cross-field validation rules.
  crossFieldValidation: 4,
  // 11 the document-posting binding (DOCUMENT-POSTING).
  documentPosting: 11,
  // 6 fulfilment of a held resource.
  heldResourceFulfilment: 6,
  // 8 derived fields, create-only fields, money compared with zero and a
  // totalled relation's maximum and header lock (ADR-0094).
  lineTotals: 8,
  // 3 literal validation rules.
  literalValidation: 3,
  // 10 an operation's open-item binding, void, unapply and ledger bindings
  // (OPEN-ITEM-1 s2; 9 was its first slice).
  openItem: 10,
  // 7 versioned record templates applied at create.
  recordTemplate: 7,
});

/** query-catalog reader rungs. */
export const QUERY_READER_RUNGS = rungTable({
  // 4 calculated displays.
  calculatedDisplay: 4,
  // 6 optional read-model dependencies.
  optionalDependency: 6,
  // 5 an owner's usage of held resources.
  ownerUsage: 5,
  // 7 a get's on-read rollups (ADR-0094).
  rollup: 7,
});

/** agent-discovery reader rungs (2 confirmations, 3 saved list layouts and
 * 4 metric cards predate constants). */
export const AGENT_READER_RUNGS = rungTable({
  // 5 the reversibility declaration (AI-UNDO-1).
  reversibility: 5,
});

function highest(rungs: Readonly<Record<string, number>>): number {
  return Math.max(...Object.values(rungs));
}

/** The highest surface-manifest rung this runtime reads. */
export const SURFACE_READER_MAXIMUM = highest(SURFACE_READER_RUNGS);
/** The highest operation-catalog rung this runtime reads. */
export const OPERATION_READER_MAXIMUM = highest(OPERATION_READER_RUNGS);
/** The highest query-catalog rung this runtime reads. */
export const QUERY_READER_MAXIMUM = highest(QUERY_READER_RUNGS);
/** The highest agent-discovery rung this runtime reads. */
export const AGENT_READER_MAXIMUM = highest(AGENT_READER_RUNGS);
