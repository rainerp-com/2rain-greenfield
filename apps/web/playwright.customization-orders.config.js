import { defineConfig } from '@playwright/test';
import { browserSuiteConfig, customizationOrdersSpecs, } from './playwright.shared.js';
// The Customize journeys boot and activate releases in isolated PostgreSQL
// fixtures. Run them beside the other composed journeys within the same bound.
export default defineConfig({
    ...browserSuiteConfig('browser-customization-orders'),
    projects: [
        {
            name: 'customization-orders',
            testMatch: customizationOrdersSpecs,
        },
    ],
});
