import { defineConfig } from '@playwright/test';
import { browserSuiteConfig, operationsBrowserSpecs, surfacesBrowserSpecs, } from './playwright.shared.js';
// The Sales and platform specs: every spec the operations and surfaces
// configs do not run.
export default defineConfig({
    ...browserSuiteConfig('browser'),
    projects: [
        {
            name: 'browser',
            testIgnore: [operationsBrowserSpecs, surfacesBrowserSpecs],
        },
    ],
});
