import { defineConfig } from '@playwright/test';
import { browserSuiteConfig, composedApplicationSpecs, stockBrowserSpecs, } from './playwright.shared.js';
// RUN-FASTER-1: replenishment, valuation, warehouse mode and item stock, beside
// the other inventory specs rather than after them, under the same bound.
export default defineConfig({
    ...browserSuiteConfig('browser-stock'),
    projects: [
        {
            name: 'stock',
            testIgnore: composedApplicationSpecs,
            testMatch: stockBrowserSpecs,
        },
    ],
});
