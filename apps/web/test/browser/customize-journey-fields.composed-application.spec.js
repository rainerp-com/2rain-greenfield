import '../../../../test/helpers/use-orders-design.js';
import { performance } from 'node:perf_hooks';
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { startComposedApplication } from '../../../api/src/composition-root.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres, } from '../../../../test/helpers/postgres.js';
// CI-FLAKES-1 (class B): twice in CI (runs 48556665212, 48436211047) a draft
// POST forked its compile sandbox and never answered, and the test ran to its
// 600 s bound with no further sign. A failed or timed-out journey now prints
// what the database and this worker were doing, so the next one names its wait.
// Printed once: inside the journey on a thrown step (before the container is
// removed), or after a test timeout, when the journey is still pending.
let diagnose;
async function reportStall(url) {
    const run = diagnose;
    diagnose = undefined;
    if (!run)
        return;
    const state = await run().catch((error) => String(error));
    console.error('CUSTOMIZE_JOURNEY_STALLED', url, JSON.stringify(state));
}
test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.status !== testInfo.expectedStatus)
        await reportStall(page.url());
    diagnose = undefined;
});
for (const target of ['purchase_order', 'party']) {
    test(`a field added to ${target} can be entered under More details and read on the saved record`, async ({ page, }) => {
        test.setTimeout(600_000);
        await withEphemeralPostgres('customize-' + target.replaceAll('_', '-'), async ({ connection }) => {
            diagnose = async () => {
                const client = new pg.Client({
                    host: connection.host,
                    port: connection.port,
                    user: connection.user,
                    database: 'postgres',
                });
                await client.connect();
                try {
                    const backends = await client.query(`SELECT pid, usename, datname, state, wait_event_type, wait_event,
                      round(extract(epoch FROM now() - state_change)) AS seconds,
                      pg_blocking_pids(pid) AS blocked_by,
                      left(regexp_replace(query, '\\s+', ' ', 'g'), 300) AS query
                 FROM pg_stat_activity
                WHERE backend_type = 'client backend' AND pid <> pg_backend_pid()`);
                    return {
                        backends: backends.rows,
                        workerResources: process.getActiveResourcesInfo(),
                    };
                }
                finally {
                    await client.end();
                }
            };
            const app = await startComposedApplication({
                databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                tenantSlug: 'customize-field',
                port: 0,
                seedProfile: 'distributor',
            });
            try {
                const fields = [
                    { label: 'Person ordering', value: 'Morgan Bell', type: 'text' },
                    ...(target === 'party'
                        ? [{ label: 'Visit count', value: '37', type: 'number' }]
                        : []),
                ];
                const start = performance.now();
                await page.goto(app.baseUrl + '/?customize');
                const form = page.locator('[data-customize-form="addField"]');
                await form
                    .locator('[name="entity"]')
                    .selectOption('northstar.app:entity.' + target);
                if (fields.length > 1)
                    await form
                        .getByText('Add more fields to this record type', { exact: true })
                        .click();
                for (const [i, field] of fields.entries()) {
                    const n = String(i + 1);
                    await form
                        .getByLabel(i === 0 ? 'Field name' : `Field ${n} name`, {
                        exact: true,
                    })
                        .fill(field.label);
                    if (field.type === 'number')
                        await form
                            .getByLabel(`Field ${n} type`, { exact: true })
                            .selectOption({ label: 'Whole number' });
                }
                const entered = performance.now();
                await form
                    .getByRole('button', { name: 'Draft fields' })
                    .click({ timeout: 180_000 });
                const approve = page.getByRole('button', {
                    name: 'Approve',
                    exact: true,
                });
                await expect(approve).toBeVisible({ timeout: 180_000 });
                const drafted = performance.now();
                for (const field of fields)
                    await expect(page.locator('[data-customize-diff] pre')).toContainText(field.label);
                await approve.click({ timeout: 180_000 });
                const activate = page.getByRole('button', { name: 'Activate now' });
                await expect(activate).toBeVisible({ timeout: 180_000 });
                const reviewed = performance.now();
                await activate.click({ timeout: 180_000 });
                await expect(page.locator('[data-customize-result="activated"]')).toBeVisible({ timeout: 180_000 });
                console.log('CUSTOMIZE_FIELD_MS', target, fields.map(({ type }) => type).join('+'), JSON.stringify({
                    openAndEnter: Math.round(entered - start),
                    draft: Math.round(drafted - entered),
                    approve: Math.round(reviewed - drafted),
                    activate: Math.round(performance.now() - reviewed),
                }));
                const surface = (role) => app.baseUrl +
                    '/?surface=' +
                    encodeURIComponent('northstar.app:surface.' + target + '_' + role);
                await page.goto(surface('list'));
                await page.getByRole('link', { name: 'New', exact: true }).click();
                if (target === 'purchase_order') {
                    for (const [label, term, result] of [
                        ['Vendor', 'Cascade', 'Cascade Fastener Works'],
                        ['Line 1 product', 'OFF-100', 'Field notebook'],
                    ]) {
                        const box = page.getByRole('combobox', {
                            name: label,
                            exact: true,
                        });
                        await box.fill(term);
                        await page
                            .getByRole('option')
                            .filter({ hasText: result })
                            .click();
                        await expect(box).toHaveAttribute('data-selected-label', result);
                    }
                    await page.getByLabel('Order date *').fill('2026-11-18');
                    await page.getByLabel('Line 1 quantity', { exact: true }).fill('2');
                    await page
                        .getByLabel('Line 1 unit cost', { exact: true })
                        .fill('12.5');
                }
                else {
                    await page.getByLabel('Number', { exact: true }).fill('C2-PARTY');
                    await page
                        .getByLabel('Name', { exact: true })
                        .fill('CUSTOMIZE-2 Party');
                }
                const details = page.locator('details').filter({
                    has: page.getByLabel('Person ordering', { exact: true }),
                });
                await expect(details.locator('summary')).toContainText('More details');
                await details.locator('summary').click();
                for (const { label, value, type } of fields) {
                    const input = details.getByLabel(label, { exact: true });
                    if (type === 'number')
                        await expect(input).toHaveAttribute('type', 'number');
                    await input.fill(value);
                }
                await page
                    .getByRole('button', {
                    name: target === 'party' ? 'Save' : 'Save draft',
                    exact: true,
                })
                    .click();
                if (target === 'party') {
                    await expect(page.getByRole('status').filter({ hasText: 'Create complete' })).toBeVisible();
                    await page.goto(surface('list') + '&q=C2-PARTY');
                    await page.getByRole('link', { name: /C2-PARTY/u }).click();
                }
                await expect(page).toHaveURL(new RegExp(target + '_detail', 'u'));
                if (target === 'party')
                    await page.reload();
                const panel = page.locator('[data-composition-fields]');
                const more = panel
                    .locator('details')
                    .filter({ has: page.getByText('Morgan Bell', { exact: true }) });
                if (await more.count())
                    await more.locator('summary').click();
                for (const { label, value } of fields) {
                    const pair = panel
                        .locator('dl > div')
                        .filter({ has: page.getByText(label, { exact: true }) });
                    await expect(pair.locator('dt')).toBeVisible();
                    await expect(pair.locator('dd')).toBeVisible();
                    await expect(pair.locator('dd')).toHaveText(value);
                }
                if (target === 'purchase_order') {
                    await page.goto(app.baseUrl + '/?customize');
                    const chooser = page.locator('[data-customize-form="arrangeLayout"]');
                    await chooser
                        .locator('[name="arrange"]')
                        .selectOption('northstar.app:surface.purchase_order_list');
                    await chooser
                        .getByRole('button', { name: 'Choose columns' })
                        .click();
                    const arrangement = page.locator('[data-customize-form="arrangeColumns"]');
                    for (const label of ['Person ordering', 'Notes']) {
                        await arrangement
                            .getByLabel('Hide ' + label, { exact: true })
                            .uncheck();
                    }
                    await arrangement
                        .getByRole('button', { name: 'Draft this arrangement' })
                        .click({ timeout: 180_000 });
                    await page
                        .getByRole('button', { name: 'Approve', exact: true })
                        .click({ timeout: 180_000 });
                    await page
                        .getByRole('button', { name: 'Activate now' })
                        .click({ timeout: 180_000 });
                    await expect(page.locator('[data-customize-result="activated"]')).toBeVisible({ timeout: 180_000 });
                    await page.goto(surface('list'));
                    const grid = page.locator('[data-declared-list="true"]');
                    const personOrdering = grid.getByRole('columnheader', {
                        name: /^Person ordering\b/u,
                    });
                    const notes = grid.getByRole('columnheader', { name: /^Notes\b/u });
                    await expect(personOrdering).toBeVisible();
                    await expect(notes).toBeVisible();
                    await expect(grid.getByRole('cell', { name: 'Morgan Bell', exact: true })).toBeVisible();
                    await page.goto(app.baseUrl + '/?customize');
                    await page
                        .getByRole('button', { name: 'Roll back the latest change' })
                        .click({ timeout: 180_000 });
                    await expect(page.locator('[data-customize-result="rolledBack"]')).toBeVisible({ timeout: 180_000 });
                    await page.goto(surface('list'));
                    await expect(grid.getByRole('columnheader').first()).toBeVisible();
                    await expect(personOrdering).toHaveCount(0);
                    await expect(notes).toHaveCount(0);
                }
            }
            catch (error) {
                await reportStall(page.url());
                throw error;
            }
            finally {
                await app.close();
            }
        }, LINEAGE_INSTALL_VOLUME);
    });
}
