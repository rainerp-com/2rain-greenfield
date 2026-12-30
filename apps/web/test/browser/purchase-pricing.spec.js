import { completeTask, returnToRecord, reviewTask } from './complete-task.js';
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
// PURCHASING-PARITY slice 1: ruling B extended to purchase orders, through the
// declared editor and the commercial read model. The fixture's Alpine Office
// Supply is also a supplier; it defaults to CAD, Net 30 and GST-AB (5%).
test('a purchase order takes its supplier defaults, is discounted and taxed per line, with charges, and totals read half up', async ({ page, }, testInfo) => {
    test.setTimeout(300_000);
    page.setDefaultTimeout(30_000);
    await fixture(async (url) => {
        await page.goto(url);
        await openPurchaseOrders(page);
        const companyDay = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Edmonton',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
        });
        const beforeOpen = companyDay.format(new Date());
        await page.getByRole('link', { name: 'New', exact: true }).click();
        // Delivery starts from the order's initial company day and is displayed at midnight UTC.
        const orderDay = await page.getByLabel('Order date *').inputValue();
        expect([beforeOpen, companyDay.format(new Date())]).toContain(orderDay);
        const delivery = new Date(orderDay + 'T00:00:00Z');
        delivery.setUTCDate(delivery.getUTCDate() + 14);
        const expected = delivery.toISOString().slice(0, 16);
        await expect(page.getByLabel('Expected date (UTC)')).toHaveValue(expected);
        await page.getByLabel('Order date *').fill('2026-09-28');
        // Choosing the supplier sets its currency, terms and tax code; each
        // charge's tax code follows the order's, with its rate frozen.
        await pick(page, 'Vendor', 'Alpine', 'Alpine Office Supply');
        // Terms and tax codes wait under More details (LOOK-1 round 2).
        await openMoreDetails(page);
        await expect(page.getByLabel('Currency *')).toHaveValue('CAD');
        await expect(page.getByLabel('Payment terms')).toHaveValue('northstar.app:option.purchase_order_payment_terms_net_30');
        await expect(combo(page, 'Tax code')).toHaveAttribute('data-selected-label', 'GST-AB');
        await expect(combo(page, 'Freight tax code')).toHaveAttribute('data-selected-label', 'GST-AB');
        await expect(page.getByLabel('Freight tax rate %', { exact: true })).toHaveText('5');
        // A line's tax code starts from the order's, with its rate frozen.
        await pick(page, 'Line 1 product', 'OFF-100', 'Field notebook');
        await openLineMore(page, 1);
        await expect(combo(page, 'Line 1 tax code')).toHaveAttribute('data-selected-label', 'GST-AB');
        await expect(page.getByLabel('Line 1 tax rate %', { exact: true })).toHaveText('5');
        await page.getByLabel('Line 1 quantity', { exact: true }).fill('3');
        await page.getByLabel('Line 1 unit cost', { exact: true }).fill('12.5');
        await page.getByLabel('Line 1 discount %', { exact: true }).fill('10');
        await openMoreDetails(page);
        await page.getByLabel('Freight', { exact: true }).fill('25');
        await capture(page, testInfo, 'purchase-pricing-editor');
        // The line's More remains open; neither save action can sit beneath it.
        await page
            .getByRole('button', { name: 'Save and place', exact: true })
            .click({ trial: true });
        await page.getByRole('button', { name: 'Save draft', exact: true }).click();
        await expect(page).toHaveURL(/purchase_order_detail/u);
        const orderUrl = page.url();
        // 3 × 12.50 less 10% = 33.75; 5% = 1.6875 → 1.69; freight 25 + 1.25.
        // One lines table (LOOK-1 round 2): the line's cost and amount are its
        // own columns; its tax is one of the line's supporting details.
        const line = page
            .locator('[data-composition-dataset$="dataset.purchasing_lines"] tbody tr')
            .first();
        await expect(line.locator('td[data-column-label="Amount"]')).toHaveText('33.75');
        await expect(line.locator('td[data-column-label="Unit cost"]')).toHaveText('12.50');
        await expect(line).toContainText('Tax 1.69');
        const fact = (label) => page
            .locator('.composition-header-facts div')
            .filter({ has: page.locator('dt', { hasText: label }) })
            .locator('dd');
        await expect(fact('Total')).toHaveText('61.69');
        await expect(fact('Payment terms')).toHaveText('Net 30');
        const detail = (label) => page
            // The totals block holds subtotal, charges, tax and total (LOOK-1).
            .locator('[data-composition-fields] div, .composition-totals div')
            .filter({
            has: page.locator('dt', { hasText: new RegExp(`^${label}$`, 'u') }),
        })
            .locator('dd');
        await expect(detail('Subtotal')).toHaveText('33.75');
        await expect(detail('Charges')).toHaveText('25.00');
        await expect(detail('Tax')).toHaveText('2.94');
        await capture(page, testInfo, 'purchase-pricing-workspace');
        // The printed order carries the priced lines and the totals.
        await page.goto(orderUrl);
        // Print is in the Record actions menu (LOOK-1 round 2).
        await page.locator('.composition-record-actions > summary').click();
        await page.getByRole('link', { name: 'Print purchase order' }).click();
        const totals = page.locator('.print-totals');
        for (const [label, value] of [
            ['Subtotal', '33.75'],
            ['Freight', '25.00'],
            ['Tax', '2.94'],
            ['Total', '61.69'],
        ])
            await expect(totals
                .locator('div')
                .filter({
                has: page.locator('dt', { hasText: new RegExp(`^${label}$`, 'u') }),
            })
                .locator('dd')).toHaveText(value);
        await capture(page, testInfo, 'purchase-pricing-print');
    });
});
// PURCHASING-PARITY slice 2: each order line states what has arrived and what
// is still open; a line's open remainder is closed with a reason; an order with
// receipts is never cancelled, and one with none still is.
test('a partly received order shows what is still open, closes its remainder with a reason, and is never cancelled', async ({ page, }, testInfo) => {
    test.setTimeout(300_000);
    page.setDefaultTimeout(30_000);
    await fixture(async (url) => {
        const newOrder = async () => {
            await page.goto(url);
            await openPurchaseOrders(page);
            await page.getByRole('link', { name: 'New', exact: true }).click();
            await page.getByLabel('Order date *').fill('2026-09-28');
            await pick(page, 'Vendor', 'Alpine', 'Alpine Office Supply');
            await pick(page, 'Line 1 product', 'OFF-100', 'Field notebook');
            await page.getByLabel('Line 1 quantity', { exact: true }).fill('5');
            await page
                .getByRole('button', { name: 'Save draft', exact: true })
                .click();
            await expect(page).toHaveURL(/purchase_order_detail/u);
            const orderUrl = page.url();
            await page
                .getByRole('button', { name: /^(?:Next action: )?Place order$/u })
                .click();
            await reviewTask(page.locator('[data-composition-task]'), 'Review Place order');
            await page
                .getByRole('dialog')
                .getByRole('button', { name: 'Confirm Place order', exact: true })
                .click();
            await expect(page.locator('[data-task-result]')).toContainText('Place order: done');
            await page.goto(orderUrl);
            return page.url();
        };
        const row = () => page
            .locator('[data-composition-dataset$="dataset.purchasing_lines"] tbody tr')
            .filter({ hasText: 'Field notebook' });
        const cell = (label) => row().locator(`td[data-column-label="${label}"]`);
        const runTask = async (label, fill) => {
            await row().getByRole('link', { name: 'Select', exact: true }).click();
            await page.getByRole('button', { name: label, exact: true }).click();
            await fill();
            await completeTask(page.getByRole('dialog'), label);
            await expect(page.locator('[data-task-result]')).toContainText(`${label}: done`);
            await returnToRecord(page);
        };
        const orderUrl = await newOrder();
        await expect(cell('Ordered')).toHaveText(/^5(?:\.0+)?$/u);
        await expect(cell('Received')).toHaveText('0');
        await expect(cell('Open')).toHaveText('5');
        // Two of five arrive.
        await runTask('Receive this line without cost', async () => {
            await page.getByLabel('Quantity to receive', { exact: true }).fill('2');
            await page
                .getByRole('combobox', { name: 'Receiving location', exact: true })
                .selectOption({ label: 'Calgary warehouse' });
        });
        await expect(cell('Received')).toHaveText('2');
        await expect(cell('Open')).toHaveText('3');
        await capture(page, testInfo, 'purchase-partly-received');
        // Received goods are never cancelled away; the order stays released.
        await command(page, 'Cancel');
        await expect(page.locator('[data-diagnostic-code]')).toContainText('RECEIPT_QUANTITY_OUT_OF_BOUNDS');
        await page.goto(orderUrl);
        // The badge names the stepper's current step (LOOK-1 round 3).
        await expect(page.locator('.composition-business-status')).toHaveText('Receiving');
        // The three still open are closed with a reason; ordered becomes received.
        await runTask('Close open remainder', async () => {
            await page
                .getByLabel('Reason', { exact: true })
                .fill('Supplier discontinued the rest');
        });
        await expect(cell('Ordered')).toHaveText(/^2(?:\.0+)?$/u);
        await expect(cell('Open')).toHaveText('0');
        // Back on the order the line is still the selection; nothing is left to
        // arrive, so neither a receipt nor another close is offered on it.
        await expect(row().getByRole('link', { name: 'Selected', exact: true })).toHaveAttribute('aria-current', 'true');
        for (const label of [
            'Close open remainder',
            'Receive this line',
            'Receive this line without cost',
        ])
            await expect(page.getByRole('button', { name: label, exact: true })).toHaveCount(0);
        await capture(page, testInfo, 'purchase-remainder-closed');
        // Nothing is open, so the order closes.
        await page.goto(orderUrl);
        await command(page, 'Close');
        await expect(page.getByRole('status')).toContainText('Close complete');
        // Closed with what arrived still to bill: the stepper's current step,
        // which the badge names (LOOK-1 round 3), is Billing.
        await expect(page.locator('.composition-business-status')).toHaveText('Billing');
        // An order with nothing received still cancels.
        await newOrder();
        await command(page, 'Cancel');
        await expect(page.getByRole('status')).toContainText('Cancel complete');
        await expect(page.locator('.composition-business-status')).toHaveText('Cancelled');
    });
});
/** A record command; those that end or reverse an order ask to be confirmed. */
async function command(page, label, confirmed = true) {
    const button = page
        .getByRole('button', { name: label, exact: true })
        .or(page.getByRole('button', { name: `Next action: ${label}`, exact: true }));
    const secondary = page.locator('.composition-record-actions:not([open]) > summary');
    if (!(await button.isVisible()) && (await secondary.count()))
        await secondary.click();
    await button.click();
    if (confirmed)
        await page
            .getByRole('button', { name: `Confirm ${label}`, exact: true })
            .click();
}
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
async function fixture(run) {
    const child = spawn(process.execPath, [
        '--import',
        'tsx',
        'test/helpers/order-entry-server.ts',
        '--serve',
        '--distributor',
    ], {
        cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    let output = '';
    const exited = once(child, 'exit');
    const ready = new Promise((resolve, reject) => {
        child.stdout.on('data', (chunk) => {
            output += chunk.toString();
            const match = /ORDER_ENTRY_URL=(.*)/.exec(output);
            if (match)
                resolve(match[1]);
        });
        child.stderr.on('data', (chunk) => {
            output += chunk.toString();
        });
        child.once('exit', () => reject(new Error(output)));
    });
    try {
        await run(await ready);
    }
    finally {
        child.stdin.end();
        child.kill('SIGTERM');
        const [code] = await exited;
        expect(code, output).toBe(0);
    }
}
/**
 * Purchasing is a group of its orders and its Expected receipts
 * (PURCHASING-PARITY), as Sales is of its orders and invoices: open it, then
 * its orders.
 */
async function openPurchaseOrders(page) {
    const navigation = page.getByRole('navigation', {
        name: 'Release navigation',
    });
    const orders = navigation.getByRole('link', {
        name: 'Purchase orders',
        exact: true,
    });
    // A group already opened on this document stays open; clicking it again
    // would close it.
    if (!(await orders.isVisible()))
        await navigation.getByText('Purchasing', { exact: true }).click();
    await orders.click();
}
/** Opens the form's "More details" when it is closed (LOOK-1 round 2). */
async function openMoreDetails(target) {
    const more = target.locator('details.draft-more');
    if ((await more.count()) && (await more.getAttribute('open')) === null)
        await more.locator('summary').click();
}
/** Opens a line's More (LOOK-1 round 3): its discount and tax. */
async function openLineMore(target, line) {
    const more = target.locator(`details.draft-line-more:has(> summary[aria-label="More for line ${String(line)}"])`);
    if ((await more.getAttribute('open')) === null)
        await more.locator(':scope > summary').click();
}
