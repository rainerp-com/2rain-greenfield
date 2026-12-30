import { defineConfig } from '@playwright/test';
import { browserSuiteConfig, composedOrInventorySpecs, purchasingBrowserSpecs, } from './playwright.shared.js';
// BATCH-258: purchase orders, supplier bills and price lists, beside the
// operations specs rather than after them, under the same bound.
export default defineConfig({
    ...browserSuiteConfig('browser-purchasing'),
    projects: [
        {
            name: 'purchasing',
            testIgnore: composedOrInventorySpecs,
            testMatch: purchasingBrowserSpecs,
        },
    ],
});
