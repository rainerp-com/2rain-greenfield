import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { startFixtureProcess } from './fixture-process.js';
test('a dispatcher follows every typed assignment to one record with scripts off at 390 px', async ({ browser, }) => {
    test.setTimeout(300_000);
    const fixture = await startFixtureProcess({
        command: process.execPath,
        args: [
            '--import',
            'tsx',
            'test/helpers/dispatch-journey.ts',
            '--serve-dispatch',
        ],
        cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
        readyPattern: /DISPATCH_FIXTURE=([^\n]+)\n/u,
        startupMilliseconds: 210000,
        stopMilliseconds: 20000,
    });
    try {
        const data = JSON.parse(fixture.url);
        const url = new URL(data.url);
        const context = await browser.newContext({
            javaScriptEnabled: false,
            viewport: { width: 390, height: 844 },
        });
        try {
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: url.origin },
            ]);
            const page = await context.newPage();
            await page.goto(url.href);
            const calendar = page.locator('[data-surface-archetype="calendar"]');
            await expect(calendar.locator('[data-platform-slot]')).toHaveCount(4);
            const bars = calendar
                .locator('[data-platform-slot="calendar:calendarEntries"] .timeline-row')
                .getByRole('link', { name: 'R-204', exact: true });
            await expect(bars).toHaveCount(5);
            for (const [label, role, start, end] of [
                ['Test unit 1', 'Test unit', '01:30 GMT-4', '01:30 GMT-5'],
                ['Test unit 2', 'Test unit', '03:15 GMT-5', '04:45 GMT-5'],
                ['Service truck 3', 'Service truck', '05:10 GMT-5', '07:20 GMT-5'],
                ['Technician 4', 'Technician', '08:25 GMT-5', '09:55 GMT-5'],
                ['Technician 5', 'Technician', '11:40 GMT-5', '13:05 GMT-5'],
            ]) {
                const row = calendar.locator('.timeline-row').filter({
                    has: page.getByRole('heading', { name: label, exact: true }),
                });
                const assignment = row.locator('li[data-kind="booking"]');
                await expect(assignment).toContainText(' · ' + role + ' · confirmed');
                await expect(assignment).toContainText(start);
                await expect(assignment).toContainText(end);
            }
            for (const link of await bars.all()) {
                await link.focus();
                await page.keyboard.press('Enter');
                await expect(page).toHaveURL((target) => target.searchParams.get('record') === data.ownerId ||
                    target.searchParams.get('recordId') === data.ownerId);
                await page.goBack();
            }
            await page.setViewportSize({ width: 1200, height: 900 });
            await page.locator('a.timeline-assignment svg rect').first().click();
            await expect(page).toHaveURL((target) => target.searchParams.get('record') === data.ownerId ||
                target.searchParams.get('recordId') === data.ownerId);
            await page.goBack();
            await page.setViewportSize({ width: 390, height: 844 });
            await page.locator('.timeline-row h3 a').first().click();
            await expect(page.locator('.timeline-row')).toHaveCount(1);
            await expect(page.getByRole('link', { name: 'All resources' })).toBeVisible();
            await page.getByRole('link', { name: 'Next', exact: true }).click();
            await expect(page.getByText('No displayed assignments')).toBeVisible();
            const ordinary = new URL(url);
            ordinary.searchParams.set('surface', data.ordinary);
            await page.goto(ordinary.href);
            await expect(page
                .locator('.timeline-row')
                .getByRole('link', { name: 'R-204', exact: true })).toHaveCount(1);
        }
        finally {
            await context.close();
        }
    }
    finally {
        await fixture.stop();
    }
});
