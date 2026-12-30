import { devices } from '@playwright/test';
/** The default project ignores the specs owned by operations, inventory and
 * the composed-application projects. Each selector matches the file name.
 */
export const operationsBrowserSpecs = /(?:purchase|receiv|inventory|payable|composed-application|expected-receipts|order-lists|order-pages|item-stock|price-list)[^/]*\.spec\.ts$/u;
/** The composed-application journeys; every one also matches the rule above. */
export const composedApplicationSpecs = /composed-application\.spec\.ts$/u;
export const customizationRulesSpecs = /(?:^|\/)customize-(?:rules|formulas|inspection)\.composed-application\.spec\.ts$/u;
// CI-12: the Customize journeys are three spec files, one CI job each.
export const customizationBrowserSpecs = /(?:^|\/)customize-journey-screens\.composed-application\.spec\.ts$/u;
export const customizationFieldsSpecs = /(?:^|\/)customize-journey-fields\.composed-application\.spec\.ts$/u;
export const customizationOrdersSpecs = /(?:^|\/)customize-journey-orders\.composed-application\.spec\.ts$/u;
/**
 * The inventory and item stock specs; every one also matches the rule above.
 * INTEGRATION split them from the operations job when the union's operations
 * specs ran 19.5 minutes and the job passed its 20-minute bound (CI run
 * 37366491594).
 */
export const inventoryBrowserSpecs = /(?:inventory|item-stock)[^/]*\.spec\.ts$/u;
/**
 * RUN-FASTER-1: the inventory job took 16 to 18 of its 20 minutes. Replenishment,
 * valuation, warehouse mode and item stock, about half of that time, run in a
 * job of their own; every one also matches the inventory rule above.
 */
export const stockBrowserSpecs = /(?:^|\/)(?:inventory-(?:replenishment|valuation|warehouse-mode)|item-stock)[^/]*\.spec\.ts$/u;
/**
 * CI-BROWSER-SPLIT: the slowest Sales and platform specs, moved out of the
 * default job when it ran 16.5-19.5 minutes against its 20-minute bound. None
 * of them matches the operations rule. The default job ignores them.
 * TRAIN-9 moved customer defaults and declared lists here after the default
 * runner exhausted its 20 minutes with one of 108 tests still in progress.
 * Keep order pricing in the default Sales job. On the two-worker surfaces
 * runner the map fixture can then start as soon as dispatch finishes, while
 * the other worker finishes order entry (run 49917708992, attempt 1).
 * SCREENS-JOIN-1: stage totals came here too, for the default runner took
 * 1,066 of its 1,200 seconds and this one 685 (run 52304295097).
 */
export const surfacesBrowserSpecs = /(?:^|\/)(?:customer-defaults|declared-list|order-entry|planner-map|dispatch-day|stage-total)\.spec\.ts$/u;
/**
 * BATCH-258: the purchase, supplier bill and price list specs; every one also
 * matches the operations rule. The operations job took 14 to 16.5 of its 20
 * minutes and was cut off once on a slow machine, one second after its last
 * test passed (run 51245461750). These four files are about half of it.
 */
export const purchasingBrowserSpecs = /(?:purchase|payable|price-list)[^/]*\.spec\.ts$/u;
/**
 * What the operations job leaves to the composed and inventory jobs: the
 * union of the two rules above, as one pattern.
 */
export const composedOrInventorySpecs = /(?:composed-application|(?:inventory|item-stock)[^/]*)\.spec\.ts$/u;
/**
 * Everything the browser jobs share except which specs they select. The
 * reporters are the named producer's: its raw report and its unfiltered-run
 * check, which records the invocation under that producer's id.
 */
export function browserSuiteConfig(producer) {
    return {
        expect: { timeout: 5_000 },
        fullyParallel: false,
        reporter: [
            ['list'],
            [
                'json',
                {
                    outputFile: `../../test-results/reachability/${producer}.raw.json`,
                },
            ],
            ['../../test/helpers/playwright-unfiltered-reporter.ts', { producer }],
        ],
        testDir: './test/browser',
        timeout: 20_000,
        use: {
            ...devices['Desktop Chrome'],
            headless: true,
        },
    };
}
