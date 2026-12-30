import { defineConfig } from '@playwright/test';
import { browserSuiteConfig, customizationFieldsSpecs, } from './playwright.shared.js';
// The Customize journeys boot and activate releases in isolated PostgreSQL
// fixtures. Run them beside the other composed journeys within the same bound.
export default defineConfig({
    ...browserSuiteConfig('browser-customization-fields'),
    projects: [
        {
            name: 'customization-fields',
            testMatch: customizationFieldsSpecs,
        },
    ],
});
