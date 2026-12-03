/**
 * SPEED-1 page budgets: the most database work each page may cause, counted
 * by the request work meter (`packages/postgres-provider/src/request-work-meter.ts`)
 * on the order-pages fixture, warm (the third load of a page; a task step's
 * one request). `test/performance/page-budget.test.ts` fails when a page
 * exceeds any ceiling.
 *
 * Lower a ceiling in the commit that earns it. Added feature reads require a
 * measured value and reason beside the changed pin; unrelated regressions are
 * refused. `null` is not measured yet: the test fails until it is pinned.
 *
 * Targets at the end of SPEED-1: PO detail and PO list ≤ 3 transactions,
 * ≤ 40 statements, 0 repeats; a task step the same for its read, plus one
 * write transaction that re-authorizes.
 */
export interface PageBudget {
  readonly authorization: number | null;
  readonly repeats: number | null;
  readonly statements: number | null;
  readonly transactions: number | null;
  /** Warm parses of each pinned catalog (LOOP-1's `catalogParseCount`). */
  readonly operationCatalogParses: number | null;
  readonly queryCatalogParses: number | null;
  readonly surfaceManifestParses: number | null;
  /** At most the number of distinct surfaces the page binds. */
  readonly surfaceBindingParses: number | null;
}

export const PAGE_BUDGET_NAMES = [
  'home',
  'purchase order list',
  'purchase order detail',
  'new purchase order',
  'stock by item',
  'sales order detail',
  'task: open',
  'task: review',
  'task: confirm',
] as const;

export type PageBudgetName = (typeof PAGE_BUDGET_NAMES)[number];

/**
 * SPEED-1 slices 2-4 (2026-11-17): one read snapshot per page, request-scoped
 * read decisions, no repeated work. Before: PO detail 169 transactions, 1,384
 * statements, 135 policy reads, 153 repeats (CI 44185510253; the sales order
 * detail 259 / 2,139 at d097ca9d after LOOP-1 slice 2). Catalog parse columns
 * from LOOP-1's `catalogParseCount()`; a binding parse is at most one per
 * surface the page binds (memoised per request view). Re-measured after LOOP-1
 * slices 3-5 merged (home's Today tiles, one more surface).
 */
export const PAGE_BUDGETS: Readonly<Record<PageBudgetName, PageBudget>> =
  Object.freeze({
    // LOOP-1 slice 5's Today tiles read their counts inside the snapshot.
    // Raised once, by the sidebar's queue counts (orchestrator-ruled, option
    // (a)): every page but home reads Today's first three counts in its
    // snapshot, +5 statements and no transaction; home's tiles are the same
    // reads, answered once. A snapshot sends an identical statement once, so
    // the sales order detail's queues and its own five repeats cost nothing.
    // INTERACT-1 slice 4: five To receive rows use the existing List page
    // query in this snapshot: +1 statement and +1 record-surface binding.
    // CI 44510567072 / job 135513434195 measured both warm loads at
    // 4 transactions, 43 statements, 6 authorization reads, 0 repeats and
    // 50 bindings. The registry-only formatting repair changes no reads.
    // DOCUMENT-POSTING slice 1: Books' journal draft and lines add six
    // surfaces to the composed manifest, so every page parses more surface
    // bindings (+2 to +6); no statement, transaction or authorization read
    // changes. Measured by CI 46149784858 (full run on 7f9d7e0a9).
    home: budget([4, 43, 6, 0], [0, 0, 0, 52]),
    'purchase order list': budget([2, 35, 3, 0], [0, 0, 0, 98]),
    'purchase order detail': budget([2, 38, 3, 0], [0, 0, 0, 100]),
    'new purchase order': budget([2, 23, 3, 0], [0, 0, 0, 106]),
    'stock by item': budget([2, 28, 3, 0], [0, 0, 0, 76]),
    'sales order detail': budget([2, 56, 3, 0], [0, 0, 0, 104]),
    // A task step's page shows the day's queues too (orchestrator ruling):
    // their counts are read in the step's snapshot, +5 statements, no
    // transaction (ADR-0071 as amended: a read-only step reads in one).
    // INTERACT-1 slice 2: stock position and location reads add 5 statements,
    // no transactions, authorization reads or repeats. Measured by CI
    // 44426260000 / job 135231781159 on the same warm fixture.
    'task: open': budget([2, 46, 3, 0], [0, 0, 0, 78]),
    'task: review': budget([2, 46, 3, 0], [0, 0, 0, 78]),
    // Raised once, by the security fix round (S1, orchestrator-ruled): every
    // decision on Confirm's write path is now read live in its own transaction.
    // Then +5 statements: its page's queues, read after the posting in its
    // read-back snapshot (orchestrator ruling).
    // WORKFLOW-2 slice 4b: +7 statements. Each governed write transaction
    // names its creation action (+3), each generic create records its
    // occurrence (+2), and the posting kernel records its companion
    // transaction and line (+2), for the per-record occurrence writer
    // (ADR-0073 A1 owner ruling). Measured by CI 45624214462 and 45637187547.
    // WRITE-FENCE-1 A1 (orchestrator ruling): the fence's definer call in both
    // transaction owners adds 3 statements and 2 repeats on Confirm.
    'task: confirm': budget([21, 302, 17, 19], [0, 0, 0, 78]),
  });

/**
 * `work`: transactions, statements, policy reads, repeats. `parses`: the
 * operation catalog, query catalog, surface manifest and surface bindings.
 */
function budget(
  [transactions, statements, authorization, repeats]: readonly [
    number,
    number,
    number,
    number,
  ],
  [
    operationCatalogParses,
    queryCatalogParses,
    surfaceManifestParses,
    surfaceBindingParses,
  ]: readonly [number, number, number, number],
): PageBudget {
  return Object.freeze({
    authorization,
    operationCatalogParses,
    queryCatalogParses,
    repeats,
    statements,
    surfaceBindingParses,
    surfaceManifestParses,
    transactions,
  });
}
