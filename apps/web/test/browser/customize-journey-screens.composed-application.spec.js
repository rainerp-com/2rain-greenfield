import { performance } from 'node:perf_hooks';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { require as loadFixture } from 'tsx/cjs/api';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE, openCustomizeService, startComposedApplication, } from '../../../api/src/composition-root.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres, } from '../../../../test/helpers/postgres.js';
import { equipmentList } from './customize-journey-shared.js';
/** Waits for what Customize should show next; if it refuses, says its words. */
async function shows(expected) {
    const refusal = expected.page().locator('[data-customize-refusal]');
    await expect(expected.or(refusal).first()).toBeVisible({ timeout: 180_000 });
    if (!(await expected.count()))
        throw new Error(`Customize refused (${String(await refusal.first().getAttribute('data-customize-refusal'))}): ${await refusal.first().innerText()}`);
}
test('a person adds a count to Today, opens its list and rolls it back', async ({ page, }) => {
    test.setTimeout(600_000);
    await withEphemeralPostgres('customize-metric-browser', async ({ connection }) => {
        const app = await startComposedApplication({
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-metric-browser',
            seedProfile: 'distributor',
            port: 0,
        });
        try {
            await page.goto(`${app.baseUrl}/?customize`);
            const picker = page.locator('[data-customize-form="addMetricCard"]');
            await picker
                .getByLabel('List')
                .selectOption('northstar.app:surface.location_list');
            await picker.getByRole('button', { name: 'Set up metric' }).click();
            await page.getByLabel('Card name').fill('Location count');
            await page.getByRole('button', { name: 'Draft metric' }).click();
            await expect(page.locator('[data-customize-diff]')).toContainText('counts records in Locations');
            await page
                .getByRole('button', { name: 'Approve', exact: true })
                .click({ timeout: 180_000 });
            await shows(page.getByRole('button', { name: 'Activate now' }));
            await page.getByRole('button', { name: 'Activate now' }).click();
            await shows(page.locator('[data-customize-result="activated"]'));
            await page.goto(app.baseUrl);
            const metric = page.getByRole('link', { name: /^Location count/u });
            const count = await metric
                .locator('.launcher-tile__count')
                .textContent();
            expect(Number(count)).toBeGreaterThan(0);
            await metric.click();
            await expect(page.locator('[data-list-total]')).toHaveAttribute('data-list-total', count);
            await page.goto(`${app.baseUrl}/?customize`);
            await page
                .getByRole('button', { name: 'Roll back the latest change' })
                .click();
            await shows(page.locator('[data-customize-result="rolledBack"]'));
            await page.goto(app.baseUrl);
            await expect(metric).toHaveCount(0);
        }
        finally {
            await app.close();
        }
    }, LINEAGE_INSTALL_VOLUME);
});
/**
 * The non-developer path (CUSTOMIZE slices 3 and 5): on the Customize screen a
 * person describes Equipment, reads the plain diff, approves and activates it,
 * opens the new list with no restart, and rolls it back. The elapsed time from
 * opening the screen to the live list is printed for the week-6 record and
 * must stay under ten minutes.
 */
/**
 * The non-developer path (CUSTOMIZE slices 3 and 5): on the Customize screen a
 * person describes Equipment, reads the plain diff, approves and activates it,
 * opens the new list with no restart, and rolls it back. The elapsed time from
 * opening the screen to the live list is printed for the week-6 record and
 * must stay under ten minutes.
 */
test('a person adds a record type on the Customize screen, uses it live, and rolls it back', async ({ page, }) => {
    test.setTimeout(900_000);
    await withEphemeralPostgres('customize-browser', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const application = await startComposedApplication({
            databaseUrl,
            port: 0,
            tenantSlug: 'customize-browser',
        });
        try {
            const started = performance.now();
            await page.goto(`${application.baseUrl}/?customize`);
            await expect(page.locator('[data-customize-live]')).toContainText('The standard application');
            const form = page.locator('form[data-customize-form="addRecordType"]');
            await form.locator('input[name="label"]').fill('Equipment');
            await form.locator('input[name="field_2_label"]').fill('Serial number');
            await form.locator('input[name="field_3_label"]').fill('Purchase date');
            await form.locator('select[name="field_3_type"]').selectOption('date');
            await form.locator('input[name="field_4_label"]').fill('Status');
            await form
                .locator('select[name="field_4_type"]')
                .selectOption('choice');
            await form
                .locator('input[name="field_4_options"]')
                .fill('In service, Under repair, Retired');
            await form
                .getByRole('button', { name: 'Draft this record type' })
                .click();
            await shows(page.locator('[data-customize-result="drafted"]'));
            await expect(page.locator('[data-customize-diff] pre')).toContainText('New record type "Equipment" with 4 fields');
            await expect(page.locator('[data-customize-diff] pre')).toContainText('Status (one of "In service", "Under repair", "Retired")');
            await page.getByRole('button', { name: 'Approve' }).click();
            await shows(page.getByRole('button', { name: 'Activate now' }));
            await page.getByRole('button', { name: 'Activate now' }).click();
            await shows(page.locator('[data-customize-result="activated"]'));
            await page.getByRole('link', { name: 'Open Equipment' }).click();
            await expect(page).toHaveURL(new RegExp(encodeURIComponent(equipmentList)));
            await expect(page.locator('main')).toContainText('Equipment');
            await expect(page.locator('body')).not.toContainText('UNKNOWN_SURFACE');
            const liveMilliseconds = Math.round(performance.now() - started);
            console.log(`CUSTOMIZE_REHEARSAL_LIVE_MS ${String(liveMilliseconds)}`);
            expect(liveMilliseconds).toBeLessThan(600_000);
            await page.goto(`${application.baseUrl}/?customize`);
            await expect(page.locator('[data-customize-live]')).toContainText('New record type "Equipment"');
            await page
                .getByRole('button', { name: 'Roll back the latest change' })
                .click();
            await shows(page.locator('[data-customize-result="rolledBack"]'));
            const hidden = await page.goto(`${application.baseUrl}/?surface=${encodeURIComponent(equipmentList)}`);
            expect(hidden?.status()).toBe(404);
            console.log(`CUSTOMIZE_REHEARSAL_TOTAL_MS ${String(Math.round(performance.now() - started))}`);
        }
        finally {
            await application.close();
        }
    }, LINEAGE_INSTALL_VOLUME);
});
test('a person groups Inspection outcomes, renames and retires the report, and restores it by rollback', async ({ page, }) => {
    test.setTimeout(900_000);
    const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
    // Publish through the real verifier. Historical first-party releases are exercised separately.
    const { singleTransitionApplication } = loadFixture('./test/helpers/application-before-stock-count-workflow.ts', resolve('package.json'));
    const authored = JSON.parse(readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'));
    const compiledApplication = singleTransitionApplication(authored).release;
    await withEphemeralPostgres('report-inspection-browser', async ({ connection, pool }) => {
        const options = {
            tenantSlug: 'inspection-reports',
            compiledApplication,
            databaseUrl: `postgresql://postgres@127.0.0.1:${connection.port}/postgres`,
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
            const type = await opened.service.draft({
                kind: 'addRecordType',
                label: 'Inspection',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Outcome', type: 'choice', options: ['Pass', 'Fail'] },
                ],
            }, 'visualBuilder');
            if (type.status !== 'drafted')
                throw Error(JSON.stringify(type));
            await opened.service.approve(type.patchId);
            await opened.service.activate(type.patchId);
            const listId = 'northstar.app:surface.custom_inspection_list';
            const target = (await opened.service.targets()).reports.find((t) => t.source.listSurfaceId === listId);
            const outcome = target.fields.find((f) => f.label === 'Outcome');
            for (const [i, value] of ['Pass', 'Fail', 'Pass'].entries())
                await app.runtime.entry.run({}, async (view) => {
                    const created = await app.runtime.operationGateway.invoke(view, {
                        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: 'northstar.app:operation.custom_inspection_create',
                        idempotencyKey: randomUUID(),
                        confirmationGrant: null,
                        input: {
                            recordId: randomUUID(),
                            legalEntityId: COMPANY,
                            values: {
                                'northstar.app:field.custom_inspection_name': 'Inspection ' + i,
                                [outcome.operand.fieldId]: outcome.options.find((o) => o.label === value).id,
                            },
                        },
                    }, app.runtime.operationMediation.issueInvocation(view, 'UI'));
                    expect(created.outcome).toBe('succeeded');
                });
            const publish = async (beforeActivation) => {
                await page
                    .getByRole('button', { name: 'Approve', exact: true })
                    .click({ noWaitAfter: true });
                await shows(page.getByRole('heading', { name: 'Approved', exact: true }));
                if (beforeActivation) {
                    const form = page.locator('form').filter({
                        has: page.getByRole('button', { name: 'Activate now' }),
                    });
                    await beforeActivation(await form.locator('input[name="patchId"]').inputValue());
                }
                await page
                    .getByRole('button', { name: 'Activate now' })
                    .click({ noWaitAfter: true });
                await shows(page.locator('[data-customize-result="activated"]'));
            };
            const editor = new URL('/?customize', app.baseUrl);
            editor.searchParams.set('report', listId);
            const list = new URL('/', app.baseUrl);
            list.searchParams.set('surface', listId);
            list.searchParams.set('northstar.app:parameter.custom_inspection_list_legal_entity_scope', COMPANY);
            await page.goto(editor.href);
            await page.getByLabel('Report name').fill('Inspections by outcome');
            await page
                .getByRole('combobox', { name: 'Group 1', exact: true })
                .selectOption({ label: 'Outcome' }, { timeout: 15_000 });
            await page
                .getByRole('button', { name: 'Draft report', exact: true })
                .click();
            await publish();
            await page.goto(list.href);
            await page
                .getByRole('link', { name: 'Inspections by outcome', exact: true })
                .click();
            const reportUrl = page.url();
            const table = page.getByRole('table', {
                name: 'Inspections by outcome',
            });
            await expect(table.getByRole('row', { name: 'Pass 2', exact: true })).toBeVisible();
            await expect(table.getByRole('row', { name: 'Fail 1', exact: true })).toBeVisible();
            await expect(table.locator('tfoot')).toContainText('3');
            await page.setViewportSize({ width: 390, height: 844 });
            const mobileRow = page
                .locator('.grouped-report-table tbody tr')
                .filter({
                has: page.getByText('Pass', { exact: true }),
            });
            await expect(mobileRow).toBeVisible();
            await expect(mobileRow.locator('td')).toHaveText(['Pass', '2']);
            await page.goto(editor.href);
            await page
                .getByRole('link', { name: 'Inspections by outcome' })
                .click();
            await page.getByLabel('Report name').fill('Inspection totals');
            await page
                .getByRole('button', { name: 'Draft report', exact: true })
                .click();
            await publish(async (patchId) => {
                const index = 'nsm_i_57kahsinwt3fo73cpq5mduuaqnwmyh6a7jjowaafqx5jvwtbwnsa';
                const { rows } = await pool.query('SELECT pg_get_indexdef($1::regclass) AS ddl', ['north_star_module.' + index]);
                const prior = (await opened.service.status()).activeReleaseId;
                await pool.query('DROP INDEX north_star_module.' + index);
                try {
                    await expect(opened.service.activate(patchId)).rejects.toMatchObject({
                        code: 'REPORT_INDEX_UNAVAILABLE',
                        message: expect.stringMatching(/Inspection totals.*tenant_id, environment_id, legal_entity_id, record_id/u),
                    });
                    expect((await opened.service.status()).activeReleaseId).toBe(prior);
                }
                finally {
                    await pool.query(rows[0].ddl);
                }
            });
            await page.goto(reportUrl);
            await expect(page.getByRole('heading', { name: 'Inspection totals' })).toBeVisible();
            await page.goto(editor.href);
            await page.getByRole('link', { name: 'Inspection totals' }).click();
            await page.getByRole('button', { name: 'Draft retirement' }).click();
            await publish();
            const retired = (await opened.service.status()).activeChain.at(-1);
            await page.goto(reportUrl);
            await expect(page.getByRole('heading', { name: 'View not available' })).toBeVisible();
            await page.goto(list.href);
            await expect(page.getByRole('link', { name: 'Inspection totals' })).toHaveCount(0);
            await page.goto(app.baseUrl + '/?customize');
            await page
                .getByRole('button', { name: 'Roll back the latest change' })
                .click();
            await shows(page.locator('[data-customize-result="rolledBack"]'));
            await page.goto(reportUrl);
            await expect(page
                .getByRole('table', { name: 'Inspection totals' })
                .locator('tfoot')).toContainText('3');
            await expect(opened.service.activate(retired.patchId)).rejects.toMatchObject({ code: 'CUSTOMIZE_NOT_APPROVED' });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, LINEAGE_INSTALL_VOLUME);
});
