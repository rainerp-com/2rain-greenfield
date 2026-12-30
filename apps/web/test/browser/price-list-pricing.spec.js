import { completeTask } from './complete-task.js';
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
const ns = 'northstar.app';
// SALES-EXTRAS price lists through the declared Catalog page and the order
// editor. The fixture seeds WHOLESALE (CAD, priority 10) for Alpine Office
// Supply -- Field notebook from 1 at 11.00 and from 10 at 9.50 -- and a
// lower-priority RETAIL list (12.00) it never reaches; the notebook lists at
// 12.50 CAD.
test('a sales line is priced from its customer’s price list, by quantity break, and a typed price stays manual', async ({ page, }, testInfo) => {
    test.setTimeout(420_000);
    page.setDefaultTimeout(30_000);
    await fixture(async (url, seed) => {
        const list = await seed();
        const dialog = page.getByRole('dialog');
        const dataset = (name) => page.locator(`[data-composition-dataset$="dataset.${name}"]`);
        const finish = async (label) => {
            await completeTask(dialog, label);
            await expect(page.getByRole('status').first()).toContainText(`${label}: done`);
        };
        // The price list page: its prices and its customers; a third break.
        const listPage = new URL(url);
        listPage.search = '';
        listPage.searchParams.set('surface', `${ns}:surface.price_list_detail`);
        listPage.searchParams.set('record', list.recordId);
        await page.goto(listPage.toString());
        await expect(page.locator('.composition-header h1')).toHaveText(list.code);
        await expect(dataset('price_list_prices').locator('tbody tr')).toHaveCount(2);
        await expect(dataset('price_list_customers')).toContainText('Alpine Office Supply');
        await page.getByRole('button', { name: 'Add price', exact: true }).click();
        await dialog.getByLabel('Item').selectOption({ label: 'Field notebook' });
        await dialog.getByLabel('From quantity').fill('50');
        await dialog.getByLabel('Unit price').fill('8.75');
        await finish('Add price');
        await page.goto(listPage.toString());
        await expect(dataset('price_list_prices').locator('tbody tr')).toHaveCount(3);
        await capture(page, testInfo, 'price-list');
        // A new order for the customer: the 1+ break of its highest-priority list.
        await page.goto(url);
        await page.getByRole('link', { name: 'New', exact: true }).click();
        await pick(page, 'Customer', 'Alpine', 'Alpine Office Supply');
        await page.getByLabel('Order date *').fill('2026-10-05');
        await page.getByLabel('Line 1 quantity', { exact: true }).fill('1');
        await pick(page, 'Line 1 product', 'OFF-100', 'Field notebook');
        const unitPrice = page.getByLabel('Line 1 unit price', { exact: true });
        const listPrice = page.getByLabel('Line 1 list price', { exact: true });
        const priceList = page.getByLabel('Line 1 price list', { exact: true });
        await expect(unitPrice).toHaveValue('11');
        await expect(listPrice).toHaveText('11');
        await expect(priceList).toHaveText(list.code);
        // 12 crosses the 10 break: the price follows while it is not typed.
        await page.getByLabel('Line 1 quantity', { exact: true }).fill('12');
        await page.getByLabel('Line 1 quantity', { exact: true }).press('Enter');
        await expect(unitPrice).toHaveValue('9.5');
        await expect(listPrice).toHaveText('9.5');
        await capture(page, testInfo, 'price-list-editor');
        await page.getByRole('button', { name: 'Save draft', exact: true }).click();
        await expect(page).toHaveURL(/sales_order_detail/u);
        const line = dataset('order_lines').locator('tbody tr').first();
        await expect(line.locator('td[data-column-label="Amount"]')).toHaveText('114.00');
        await expect(line).toContainText('Price list');
        await expect(line).toContainText(list.code);
        // A typed price stays when the quantity crosses the next break, and
        // reads as manual; the list price shows the break it would take.
        await page.getByRole('link', { name: 'Edit', exact: true }).click();
        await page.getByLabel('Line 1 unit price', { exact: true }).fill('9');
        await page.getByLabel('Line 1 quantity', { exact: true }).fill('60');
        await page.getByLabel('Line 1 quantity', { exact: true }).press('Enter');
        await expect(unitPrice).toHaveValue('9');
        await expect(listPrice).toHaveText('8.75');
        await page.getByRole('button', { name: 'Save draft', exact: true }).click();
        await expect(page).toHaveURL(/sales_order_detail/u);
        await expect(line.locator('td[data-column-label="Amount"]')).toHaveText('540.00');
        await expect(line).toContainText('Manual price');
        // The owner uses the very same dated list on a new document. Keep
        // the original fixture and catalog so the two paths have one oracle.
        await page.goto(new URL('/?customize', url).href);
        const create = page.locator('[data-customize-form="addRecordType"]');
        await create.locator('[name="label"]').fill('Site visit');
        await create
            .locator('[name="companyOwnership"]')
            .selectOption('entityOwned');
        await create.getByText('Line table', { exact: true }).click();
        await create.locator('[name="lines_label"]').fill('Jobs');
        const quantityLabel = create.getByLabel('Price lines from the catalog');
        await quantityLabel.fill('Hours');
        for (const width of [390, 1280]) {
            await page.setViewportSize({ width, height: 844 });
            await expect(quantityLabel).toBeVisible();
            await expect(quantityLabel).toHaveValue('Hours');
            expect(await quantityLabel.evaluate((el) => {
                const bounds = el.getBoundingClientRect();
                return bounds.left >= 0 && bounds.right <= window.innerWidth;
            })).toBe(true);
        }
        const waitForCustomizeStep = async (target) => {
            const refusal = page.locator('[data-customize-refusal]');
            await expect(target.or(refusal)).toBeVisible({ timeout: 180_000 });
            if (await refusal.count()) {
                throw new Error(`Customize refused: ${await refusal.textContent()}`);
            }
        };
        await create
            .getByRole('button', { name: 'Draft this record type' })
            .click({ timeout: 180_000 });
        const diff = page.locator('[data-customize-diff] pre');
        await waitForCustomizeStep(diff);
        await expect(diff).toContainText('This change grants no permission to override a price');
        await page
            .getByRole('button', { name: 'Approve', exact: true })
            .click({ timeout: 180_000 });
        const activate = page.getByRole('button', {
            name: 'Activate now',
            exact: true,
        });
        await waitForCustomizeStep(activate);
        await activate.click({ timeout: 180_000 });
        const open = page.getByRole('link', {
            name: 'Open Site visit',
            exact: true,
        });
        await waitForCustomizeStep(open);
        await open.click({ timeout: 180_000 });
        await page.getByRole('link', { name: 'New', exact: true }).click();
        await page
            .locator('[name$=":field.custom_site_visit_name"]')
            .fill('Repair');
        await pick(page, 'Customer', 'Alpine', 'Alpine Office Supply');
        await page
            .locator('[name$=":field.custom_site_visit_pricing_date"]')
            .fill('2026-10-05');
        await page.getByLabel('Line 1 hours', { exact: true }).fill('55');
        await pick(page, 'Line 1 item', 'Field notebook', 'Field notebook');
        await expect(page.getByLabel('Line 1 unit price', { exact: true })).toHaveText('8.75');
        await expect(page.getByLabel('Line 1 schedule', { exact: true })).toHaveText(list.code);
        // With all pricing inputs unchanged these edits must replace the
        // read-only outputs in place. A whole-page refresh can hide stale data.
        let documents = 0;
        let fragments = 0;
        page.on('request', (request) => {
            if (request.isNavigationRequest())
                documents++;
            if (request.headers()['x-rain-fragment'] === '1')
                fragments++;
        });
        const price = page.getByLabel('Line 1 unit price', { exact: true });
        const schedule = page.getByLabel('Line 1 schedule', { exact: true });
        await field(page, 'Line 1 item').locator('[data-reference-clear]').click();
        await expect(price).toHaveText('\u2014');
        await expect(schedule).toHaveText('\u2014');
        await pick(page, 'Line 1 item', 'OFF-100', 'Field notebook');
        await expect(price).toHaveText('8.75');
        await expect(schedule).toHaveText(list.code);
        expect(fragments).toBeGreaterThanOrEqual(2);
        expect(documents, 'clearing and reselecting reloaded the form').toBe(0);
        await capture(page, testInfo, 'custom-priced-lines');
        await page.getByRole('button', { name: 'Save draft', exact: true }).click();
        await expect(page).toHaveURL(/custom_site_visit_detail/u);
        const job = dataset('custom_site_visit_lines').locator('tbody tr').first();
        await expect(job).toContainText('Field notebook');
        await expect(job).toContainText('8.75');
        await expect(job).toContainText(list.code);
    });
});
function combo(page, name) {
    return page.getByRole('combobox', { name, exact: true });
}
function field(page, name) {
    return page
        .locator('[data-reference-field]')
        .filter({ has: combo(page, name) });
}
async function pick(page, name, term, option) {
    await combo(page, name).fill(term);
    const enhanced = (await page.locator('body[data-reference-enhanced]').count()) > 0;
    if (!enhanced)
        await field(page, name)
            .getByRole('button', { name: 'Search', exact: true })
            .click();
    await field(page, name)
        .getByRole('option')
        .filter({ has: page.locator('strong') })
        .filter({ hasText: option })
        .first()
        .click();
    await expect(combo(page, name)).toHaveAttribute('data-selected-label', option);
}
async function capture(page, testInfo, name) {
    for (const [size, width, height] of [
        ['desktop', 1280, 800],
        ['mobile', 390, 844],
    ]) {
        await page.setViewportSize({ width, height });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} fits ${size} without horizontal scroll`).toBe(true);
        await page.screenshot({
            path: testInfo.outputPath(`${name}-${size}.png`),
            fullPage: true,
        });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
}
/**
 * The order-entry fixture, served with `--verify` so the price lists are
 * seeded through their own governed operations once the application is up.
 */
async function fixture(run) {
    const child = spawn(process.execPath, [
        '--import',
        'tsx',
        'test/helpers/order-entry-server.ts',
        '--serve',
        '--verify',
        // The owner publishes a successor release in this same database.
        '--lineage-install',
    ], {
        cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    let output = '';
    let pending = '';
    let seeded = null;
    const exited = once(child, 'exit');
    const ready = new Promise((resolve, reject) => {
        child.stdout.on('data', (chunk) => {
            output += chunk.toString();
            const match = /ORDER_ENTRY_URL=(.*)/.exec(output);
            if (match)
                resolve(match[1]);
            pending += chunk.toString();
            const lines = pending.split('\n');
            pending = lines.pop();
            for (const line of lines)
                if (line.startsWith('ORDER_ENTRY_MEASURED=')) {
                    seeded?.(JSON.parse(line.slice('ORDER_ENTRY_MEASURED='.length)));
                    seeded = null;
                }
        });
        child.stderr.on('data', (chunk) => {
            output += chunk.toString();
        });
        child.once('exit', () => reject(new Error(output)));
    });
    const seed = () => new Promise((resolve, reject) => {
        seeded = resolve;
        child.once('exit', () => reject(new Error(output)));
        child.stdin.write(`${JSON.stringify({ phase: 'price_lists' })}\n`);
    });
    try {
        await run(await ready, seed);
    }
    catch (error) {
        console.error(output);
        throw error;
    }
    finally {
        child.stdin.end();
        child.kill('SIGTERM');
        const [code] = await exited;
        expect(code, output).toBe(0);
    }
}
