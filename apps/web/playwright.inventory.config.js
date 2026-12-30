import { defineConfig } from '@playwright/test';
import { browserSuiteConfig, composedApplicationSpecs, inventoryBrowserSpecs, stockBrowserSpecs, } from './playwright.shared.js';
// The inventory specs, except those of playwright.stock.config.ts, in a CI job of their own beside the
// operations specs, under the same 20-minute bound (INTEGRATION).
export default defineConfig({
    ...browserSuiteConfig('browser-inventory'),
    projects: [
        {
            name: 'inventory',
            testIgnore: [composedApplicationSpecs, stockBrowserSpecs],
            testMatch: inventoryBrowserSpecs,
        },
    ],
});
