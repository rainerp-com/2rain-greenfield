import { defineConfig } from '@playwright/test';
import { browserSuiteConfig, composedOrInventorySpecs, operationsBrowserSpecs, purchasingBrowserSpecs, } from './playwright.shared.js';
// Receiving, receivables and the order Lists and pages, in a CI job of their
// own beside the Sales and platform specs. The composed application's journeys,
// the inventory specs and the purchasing specs match the same rule and run in
// jobs of their own (playwright.composed.config.ts,
// playwright.inventory.config.ts, playwright.purchasing.config.ts), so this
// one ignores them.
export default defineConfig({
    ...browserSuiteConfig('browser-operations'),
    projects: [
        {
            name: 'operations',
            testIgnore: [composedOrInventorySpecs, purchasingBrowserSpecs],
            testMatch: operationsBrowserSpecs,
        },
    ],
});
