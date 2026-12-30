"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.walkNarrowScreens = walkNarrowScreens;
/**
 * NARROW-SCREENS-1: the pages people use standing up, opened and worked on at
 * a phone's width by tapping what the page shows. `see` is called on each page
 * and at each step of each Task, so what is measured is what a person meets.
 */
const test_1 = require("@playwright/test");
const measure_narrow_js_1 = require("../../apps/web/test/browser/measure-narrow.js");
const narrow_screens_world_js_1 = require("./narrow-screens-world.js");
async function walkNarrowScreens(page, w, walk, see) {
    const repair = w.repairs[walk];
    const visit = w.visits[walk];
    const button = (name, within = page) => within
        .getByRole('button', { name, exact: true })
        .or(within.getByRole('link', { name, exact: true }))
        .filter({ visible: true })
        .first();
    const task = page.locator('[data-composition-task]');
    await page.goto(w.baseUrl);
    await see('today');
    await page.locator('.shell-menu > summary').tap();
    await see('menu');
    await page.goto(w.list('party'));
    await see('list, sideways table');
    await page.goto(w.list('custom_equipment'));
    await see('list, cards');
    await page.locator('.list-filter > summary').tap();
    await see('list, search and filters');
    // Ordering goods, then receiving them where the van or the rack is.
    await page.goto(w.list('purchase_order'));
    await button('New').tap();
    await see('new record with lines');
    const pick = async (name, term, option) => {
        const box = page.getByRole('combobox', { name, exact: true });
        await box.fill(term);
        const choice = page.getByRole('option').filter({ hasText: option }).first();
        await (0, test_1.expect)(choice).toBeVisible();
        if (name === 'Vendor')
            await see('choosing a linked record');
        await choice.tap();
        await (0, test_1.expect)(box).toHaveAttribute('data-selected-label', option);
    };
    await pick('Vendor', narrow_screens_world_js_1.WALK_GOODS.vendor.slice(0, 7), narrow_screens_world_js_1.WALK_GOODS.vendor);
    await pick('Receive into', 'Calgary', narrow_screens_world_js_1.WALK_GOODS.location);
    await pick('Line 1 product', narrow_screens_world_js_1.WALK_GOODS.sku, narrow_screens_world_js_1.WALK_GOODS.item);
    await page.getByLabel('Line 1 quantity', { exact: true }).fill('10');
    await page.getByLabel('Line 1 unit cost', { exact: true }).fill('12.00');
    await see('new record, filled in');
    await button('Save and place').tap();
    await (0, test_1.expect)(page).toHaveURL(/purchase_order_detail/u);
    await see('record with lines');
    await page
        .locator('.composition-progression-next :is(a,button)')
        .first()
        .tap();
    await (0, test_1.expect)(task).toBeVisible();
    await see('receiving stock');
    // The measurement sees inside the open sheet: a figure wider than the
    // sheet, planted and taken away again, is reported.
    (0, test_1.expect)(await plantedInSheet(page)).toContain('planted figure');
    await finish('receiving stock', /^Receive 10$/u);
    // Parts for a job: clock in, take them, clock out.
    await page.goto(w.detail('custom_repair_order', repair));
    await see('job with lines');
    // A button beside a long name keeps its words whole.
    (0, test_1.expect)(await buttonBesideLongName(page)).not.toContain('broken word');
    await run(/^Clock in\b/u, 'clocking in');
    await page.goto(w.detail('custom_repair_order', repair));
    await see('job, clocked in');
    // Clocking out is one tap: the page answers at once.
    await button(/^Clock out\b/u).tap();
    await (0, test_1.expect)(button(/^Clock out\b/u)).toBeHidden();
    await see('clocking out, done');
    await page.goto(w.detail('custom_repair_order', repair));
    await run(/^Take parts from stock$/u, 'preparing parts');
    await page.goto(w.detail('custom_repair_order', repair));
    await button(/Open parts slip/u).tap();
    await see('parts slip');
    await run(/^Take from stock$/u, 'taking stock', async () => {
        // What is frozen into the books is on the screen before Confirm.
        const values = page
            .locator('table.review-pairs td[data-column-label="Frozen value"]')
            .filter({ visible: true });
        await (0, test_1.expect)(values).toHaveCount(2);
        for (const value of await values.all())
            await (0, test_1.expect)(value).toBeInViewport({ ratio: 1 });
        // One warning: a confirmation this server cannot read any more (a restart
        // between the check and Confirm) is said, and Review again goes on.
        await page
            .locator('input[name="confirmationGrant"]')
            .evaluate((input) => {
            input.value = 'no-longer-readable';
        });
        await button(/^Confirm\b/u).tap();
        await (0, test_1.expect)(button('Review again')).toBeVisible();
        await see('taking stock, the check ran out');
        await button('Review again').tap();
        await (0, test_1.expect)(button(/^Confirm\b/u)).toBeVisible();
    });
    // Taking more than there is.
    await page.goto(w.detail('custom_repair_order', w.shortages[walk]));
    await run(/^Take parts from stock$/u, 'preparing too many parts');
    await page.goto(w.detail('custom_repair_order', w.shortages[walk]));
    await button(/Open parts slip/u).tap();
    const takeTooMany = button(/^Take from stock$/u);
    await page.waitForLoadState('networkidle');
    if (!(await takeTooMany.isVisible()))
        await page.getByLabel('More record actions', { exact: true }).tap();
    await takeTooMany.tap();
    await page.waitForLoadState('networkidle');
    await see('too many parts, taking');
    // One refusal, met at Confirm: nothing is taken and the page says why.
    await button(/^Confirm\b/u).tap();
    await (0, test_1.expect)(page.getByText('Not enough stock').first()).toBeVisible();
    await see('too many parts, refused');
    // A unit goes out and comes back.
    await page.goto(w.detail('custom_visit', visit));
    await see('booking');
    await run(/^Hand over Rental unit$/u, 'handing over');
    await page.goto(w.detail('custom_visit', visit));
    await run(/^Return Rental unit$/u, 'returning');
    /** Open a Task by its button, wherever the page keeps it, and finish it. */
    async function run(name, step, check) {
        const opener = button(name);
        if (!(await opener.isVisible()))
            await page.getByLabel('More record actions', { exact: true }).tap();
        await opener.tap();
        await (0, test_1.expect)(button(/^Confirm\b/u)
            .or(button(/^Review\b/u))
            .first()).toBeVisible();
        await see(step);
        await check?.();
        await finish(step);
    }
    async function finish(step, confirm = /^Confirm\b/u) {
        const confirms = button(confirm);
        const review = button(/^Review\b/u);
        // The review is prepared in place, or on its own page after Review.
        let reviewed = false;
        await (0, test_1.expect)(async () => {
            if (await confirms.isVisible())
                return;
            await review.tap({ timeout: 1_000 });
            reviewed = true;
            await (0, test_1.expect)(confirms).toBeVisible();
        }).toPass({ timeout: 20_000 });
        if (reviewed)
            await see(`${step}, confirmation`);
        await confirms.tap();
        await (0, test_1.expect)(confirms).toBeHidden();
        await see(`${step}, done`);
    }
}
/** What the measurement says while a too-wide figure sits in the sheet. */
async function plantedInSheet(page) {
    await page.evaluate(() => {
        const figure = document.createElement('p');
        figure.id = 'planted';
        figure.textContent = 'planted figure';
        figure.style.width = '900px';
        document
            .querySelector('dialog:modal .composition-task-body')
            .append(figure);
    });
    await page.evaluate('globalThis.__name ??= (value) => value');
    const found = await page.evaluate(measure_narrow_js_1.measureNarrow);
    await page.evaluate(() => document.getElementById('planted').remove());
    return found.join('\n');
}
/** The measurement of a button in a tight row, planted and taken away. */
async function buttonBesideLongName(page) {
    await page.evaluate(() => {
        const row = document.createElement('div');
        row.id = 'planted';
        row.style.display = 'flex';
        row.style.width = '200px';
        const name = document.createElement('span');
        name.textContent = 'Repair order parts slip for the frame RP-000001';
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Open parts slip';
        row.append(name, button);
        document.querySelector('main').prepend(row);
    });
    await page.evaluate('globalThis.__name ??= (value) => value');
    const found = await page.evaluate(measure_narrow_js_1.measureNarrow);
    await page.evaluate(() => document.getElementById('planted').remove());
    return found.join('\n');
}
