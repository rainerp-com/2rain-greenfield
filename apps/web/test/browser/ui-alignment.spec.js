import { measureAlignment } from './measure-alignment.js';
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
/**
 * UI-POLISH-1 (owner, 2026-12-10: "make sure fields are aligned
 * everywhere"): a geometric check of the shared renderers, run on the
 * order-entry fixture's List, record, new-order form and Today, and on the
 * Customize screen, at 1360x860 and 390x844. Every rule is measured from
 * painted boxes, so a stylesheet change that breaks one fails here:
 *
 * - controls sharing a line in a filter row, form or button row have the
 *   same top and bottom (within 1px);
 * - a numeric column's header text and its figures end at the same x;
 * - a status pill sits on its row's centre line;
 * - a field grid's labels start at the same x in each column, and the labels
 *   and values of one grid row share their tops;
 * - every card's content starts the same distance inside its edge;
 * - a title's state is level with the title, and small words (Clear, a unit, a
 *   rule's word) share a line with what they are about;
 * - a field with nothing in it takes no room until all fields are asked for;
 * - the parts of a record's sheet close it at the top and at the bottom.
 */
const VIEWPORTS = [
    { width: 1360, height: 860, name: 'desktop' },
    { width: 390, height: 844, name: 'phone' },
];
test('the shared renderers keep their controls, figures and fields aligned at 1360 and 390', async ({ page, }) => {
    test.setTimeout(300_000);
    page.setDefaultTimeout(30_000);
    await fixture(async (listUrl) => {
        await page.goto(listUrl);
        const base = new URL(page.url());
        const href = async (selector) => new URL((await page.locator(selector).first().getAttribute('href')), base).href;
        const pages = {
            list: page.url(),
            record: await href('main table a.record-link'),
            form: await href('main .surface-heading__actions a.primary-action'),
            today: await href('#shell-work-queues a'),
            customize: new URL('/?customize', base).href,
        };
        const failures = [];
        for (const viewport of VIEWPORTS) {
            await page.setViewportSize(viewport);
            for (const [name, url] of Object.entries(pages)) {
                await page.goto(url);
                await page.evaluate(() => document.fonts.ready.then(() => undefined));
                if (name === 'list' && viewport.name === 'phone') {
                    // The phone folds the List's controls behind one Filter summary,
                    // ahead of the records.
                    const filter = page.locator('details[data-list-filter] > summary');
                    await expect(filter).toBeVisible();
                    const records = page.locator('main tr[data-compact-card]').first();
                    expect((await filter.boundingBox()).y, 'Filter comes before the records').toBeLessThan((await records.boundingBox()).y);
                    await expect(page.locator('.list-controls input[type=search]')).toBeHidden();
                    await filter.click();
                    await expect(page.locator('.list-controls input[type=search]')).toBeVisible();
                }
                if (name === 'record')
                    // Quiet fields are measured too: open each block's disclosure.
                    for (const toggle of await page
                        .locator('details.show-all-fields > summary')
                        .all())
                        await toggle.click();
                const found = await page.evaluate(measureAlignment);
                failures.push(...found.map((failure) => `${viewport.name} ${name}: ${failure}`));
            }
        }
        expect(failures, failures.join('\n')).toEqual([]);
    });
});
async function fixture(run) {
    // A fixture already serving (UI_ALIGNMENT_URL, its ORDER_ENTRY_URL) is
    // measured as it is, for a quick local re-check.
    const served = process.env.UI_ALIGNMENT_URL;
    if (served)
        return run(served);
    const child = spawn(process.execPath, [
        '--import',
        'tsx',
        'test/helpers/order-entry-server.ts',
        '--serve',
        '--distributor',
        '--order-volume=12',
    ], {
        cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
        stdio: ['pipe', 'pipe', 'pipe'],
    });
    let output = '';
    const exited = once(child, 'exit');
    const ready = new Promise((resolve, reject) => {
        child.stdout.on('data', (chunk) => {
            output += chunk.toString();
            const match = /ORDER_ENTRY_URL=(.*)/u.exec(output);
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
test('control: the filter-row check fails when the Apply button is shifted', async ({ page, }) => {
    test.setTimeout(300_000);
    page.setDefaultTimeout(30_000);
    await fixture(async (listUrl) => {
        await page.setViewportSize({ width: 1360, height: 860 });
        await page.goto(listUrl);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        const search = page.locator('.list-controls input[type=search]');
        const apply = page.locator('.list-controls__actions button');
        const exportLink = page.locator('.list-bar .list-export');
        // One row at desktop: search, Apply and Export share a top and bottom.
        const boxes = [
            await search.boundingBox(),
            await apply.boundingBox(),
            await exportLink.boundingBox(),
        ];
        for (const box of boxes)
            expect(box).not.toBeNull();
        expect(new Set(boxes.map((box) => Math.round(box.height))).size).toBe(1);
        expect(await page.evaluate(measureAlignment)).toEqual([]);
        // Expected red: the same measurement names the shifted Apply button.
        // (CSSOM, not a style tag: the page's CSP refuses inline style.)
        await page.evaluate(() => {
            for (const button of document.querySelectorAll('.list-controls__actions button'))
                button.style.transform = 'translateY(5px)';
        });
        const found = await page.evaluate(measureAlignment);
        expect(found.join('\n')).toMatch(/filter row.*Apply/u);
    });
});
test('the sidebar starts with only the current and the top group open and remembers per person', async ({ page, }) => {
    test.setTimeout(300_000);
    page.setDefaultTimeout(30_000);
    await fixture(async (listUrl) => {
        await page.setViewportSize({ width: 1360, height: 860 });
        await page.goto(listUrl);
        const nav = page.locator('nav[data-nav-memory]');
        const principal = await nav.getAttribute('data-principal');
        expect(principal).toBeTruthy();
        const groups = nav.locator('details.navigation-group');
        const total = await groups.count();
        expect(total).toBeGreaterThan(2);
        const state = () => groups.evaluateAll((all) => all.map((group) => [
            group.querySelector('.nav-group-label')?.textContent,
            group.open,
            group.hasAttribute('data-current'),
        ]));
        for (const [index, [, open, current]] of (await state()).entries())
            expect(open, `group ${index}`).toBe(index === 0 || current === true);
        // Open another group; it stays open after a reload, keyed by principal.
        const other = (await state()).findIndex(([, open]) => !open);
        await groups.nth(other).locator(':scope > summary .nav-arrow').click();
        await expect(groups.nth(other)).toHaveJSProperty('open', true);
        await expect
            .poll(() => page.evaluate((key) => localStorage.getItem(key), `northstar-nav:${principal}`))
            .toContain('true');
        await page.reload();
        await expect(groups.nth(other)).toHaveJSProperty('open', true);
    });
});
