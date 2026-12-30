import { defineConfig } from '@playwright/test';
import { browserSuiteConfig, surfacesBrowserSpecs, } from './playwright.shared.js';
// The slowest Sales and platform specs, in a CI job of their own beside the
// default browser job, under the same 20-minute bound (CI-BROWSER-SPLIT).
export default defineConfig({
    ...browserSuiteConfig('browser-surfaces'),
    projects: [
        {
            name: 'surfaces',
            testMatch: surfacesBrowserSpecs,
        },
    ],
});
