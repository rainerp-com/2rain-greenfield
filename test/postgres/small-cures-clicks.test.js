"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-655 (estimate 240 s)
/**
 * SMALL-CURES-1, clicked in the real sign-in, on record types that no code
 * names: which line a choice means and which of two that read alike; the yes
 * to a journal shows its accounts and amounts; closing again with the day left
 * empty says so; a role is offered only what it may do; and no page of the
 * company shows a person a code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const small_cures_walk_js_1 = require("../helpers/small-cures-walk.js");
const small_cures_design_js_1 = require("../helpers/small-cures-design.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const companyPage = async ({ o }) => {
    await o.sidebar('Companies');
    await o.open('DEFAULT');
};
(0, node_test_1.default)('a made-up company reads in words', { timeout: 1_200_000 }, (t) => (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
    const { o, page } = shop;
    const company = await (0, three_in_one_js_1.setUpCompany)(shop, []);
    await (0, three_in_one_js_1.newItem)(o, { sku: 'COP', name: 'Copper kettle' });
    await (0, three_in_one_js_1.newItem)(o, { sku: 'IRON', name: 'Iron kettle' });
    await (0, three_in_one_js_1.newParty)(o, 'S-1', 'Ridge Steel');
    shop.mark('company');
    const rounds = [];
    await t.test('two alike, and the lines of one', async () => {
        for (const day of ['2026-01-05', '2026-01-06']) {
            await (0, three_in_one_js_1.ownList)(o, 'Kettle rounds');
            await o.press('New');
            await o.fill('Name', 'Morning');
            await o.choose('Location', 'North', 'North depot');
            await o.fill('Round day', day);
            for (const [at, [words, item]] of [
                ['Left hob', 'Copper kettle'],
                ['Right hob', 'Copper kettle'],
                ['Iron kettle', 'Iron kettle'],
            ].entries()) {
                const line = `Line ${String(at + 1)} `;
                if (at)
                    await o.press('Add line');
                await o.fill(line + 'description', words);
                await o.fill(line + 'litres', '2');
                await o.choose(line + 'kettle', item.split(' ')[0], item);
            }
            await o.press('Save draft');
            rounds.push(o.address());
        }
        await (0, three_in_one_js_1.ownList)(o, 'Kettle checks');
        await o.press('New');
        await o.fill('Name', 'Check of the hobs');
        await o.choose('Location', 'North', 'North depot');
        const offered = async (label) => {
            await page
                .getByRole('combobox', { name: label, exact: true })
                .click();
            const options = page.getByRole('option');
            await options.first().waitFor();
            const words = (await options.allInnerTexts()).map((one) => one.replace(/\s+/gu, ' ').trim());
            await page.keyboard.press('Escape');
            return words;
        };
        strict_1.default.deepEqual((await offered('Round')).toSorted(), ['Morning · 2026-01-05', 'Morning · 2026-01-06'], 'two rounds of one name read alike');
        const lines = await offered('Line 1 seen on');
        strict_1.default.equal(lines.length, 6);
        strict_1.default.equal(new Set(lines).size, 6, 'two lines read alike');
        for (const name of [
            'Line 1 · Copper kettle · Left hob',
            'Line 2 · Copper kettle · Right hob',
            'Line 3 · Iron kettle',
        ])
            strict_1.default.equal(lines.filter((one) => one.startsWith(name)).length, 2, `${name} is not among ${lines.join(', ')}`);
        await o.home();
    });
    shop.mark('choices');
    await t.test('the yes to a journal shows what it books', async () => {
        await o.sidebar('Books');
        await o.press('New');
        await o.fill('Currency (CAD, USD, EUR)', 'CAD');
        await o.fill('Date', (0, owner_clicks_journey_js_1.companyToday)());
        await o.fill('Memo', 'The owner puts money in');
        for (const [at, [code, side]] of [
            ['1010', 'Debit'],
            ['3000', 'Credit'],
        ].entries()) {
            const line = `Line ${String(at + 1)} `;
            if (at)
                await o.press('Add line');
            await o.fill(line + 'account code', code);
            await o.fill(line + 'side', side);
            await o.fill(line + 'amount', '60000');
        }
        await o.press('Save draft');
        await o.press('Mark ready');
        await o.press('Post');
        const { rows, columns } = await o.preview();
        strict_1.default.equal(rows.length, 2);
        for (const side of ['Debit', 'Credit'])
            strict_1.default.ok(columns.some((column) => column.startsWith(side)), columns.join(' | '));
        for (const [at, words] of [
            ['1010', /60,?000/u],
            ['3000', /60,?000/u],
        ].entries())
            for (const word of words)
                strict_1.default.ok(rows[at].some((cell) => typeof word === 'string'
                    ? cell.includes(word)
                    : word.test(cell)), `${String(word)} is not in ${rows[at].join(' | ')}`);
        strict_1.default.doesNotMatch(await o.text(), /northstar|capability/iu);
        await o.press('Confirm Post');
        strict_1.default.match(await o.text(), /Post complete\./u);
    });
    await t.test('a line says its account, and its kind follows', async () => {
        const bill = async (name, given) => {
            await (0, three_in_one_js_1.ownList)(o, 'Kettle mending');
            await o.press('New');
            await o.fill('Name', name);
            await o.fill('Currency', 'CAD');
            await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
            await o.choose('Supplier', 'Ridge', 'Ridge Steel');
            await o.fill('Line 1 item', 'New handle');
            await o.fill('Line 1 amount', '40');
            if (given.kind)
                await o.fill('Line 1 posting role', given.kind);
            if (given.account)
                await o.fill('Line 1 account number', given.account);
            await o.press('Save draft');
            return o.address();
        };
        await bill('Handle', { account: '1500 Equipment (Fixed asset)' });
        const { rows } = await (0, three_in_one_js_1.issue)(o);
        strict_1.default.deepEqual(rows.map((row) => [row[0], row.at(-2), row.at(-1)]), [
            ['1500 Equipment', '40.00', ''],
            ['2000 Accounts payable', '', '40.00'],
        ]);
        // Neither: the review says which line and what to choose.
        const neither = await bill('Lid', {});
        strict_1.default.match(await o.pressRefused('Issue'), /Line 1 does not say what it is booked as\. Choose “Expense” or “Fixed asset” in “Posting role” on that line, or its account in “Account number”/u);
        await o.visit(neither);
        await o.press('Edit');
        await o.fill('Line 1 posting role', 'Fixed asset');
        await o.press('Save draft');
        await (0, three_in_one_js_1.issue)(o);
        await o.visit(neither);
        strict_1.default.match(await o.text(), /New handle.* Fixed asset/u);
    });
    await t.test('the fill of a work order names the records', async () => {
        await o.sidebar('Parts');
        await o.press('New');
        await o.fill('Name', 'Kettle and lid');
        await o.fill('Makes', '1');
        await o.choose('Makes item', 'Cop', 'Copper kettle');
        await o.fill('Line 1 description', 'Iron');
        await o.fill('Line 1 qty', '4');
        await o.choose('Line 1 item', 'Iron', 'Iron kettle');
        await o.press('Save draft');
        await o.sidebar('Work orders');
        await o.press('New');
        await o.fill('Name', 'Two kettles');
        await o.fill('How many', '2');
        await o.choose('Location', 'North', 'North depot');
        await o.choose('Makes', 'Cop', 'Copper kettle');
        await o.choose('List', 'Kettle', 'Kettle and lid');
        await o.removeOnlyLine();
        await o.press('Save draft');
        // BUTTON-ACTS-2: a button of the record; its one link is filled in.
        await o.press('Fill lines');
        await o.press('Review');
        const review = await o.text();
        strict_1.default.match(review, /Iron kettle/u);
        strict_1.default.doesNotMatch(review, small_cures_walk_js_1.CODE);
        await o.press('Fill lines');
        strict_1.default.match(await o.text(), /1 line was added\./u);
    });
    shop.mark('bill and fill');
    await t.test('closed again with the day left empty', async () => {
        const through = 'Close books through (YYYY-MM-DD)';
        await companyPage(shop);
        const first = { [through]: '2025-11-30' };
        await (0, owner_clicks_journey_js_1.companyTask)(o, 'Close books through', first, first);
        await companyPage(shop);
        await o.press('Close books through');
        await o.fill(through, '2025-12-31');
        await o.press('Review Close books through');
        await o.press('Confirm Close books through');
        strict_1.default.match(await o.text(), /“Books closed through now” was left empty, but the books are closed through 2025-11-30\. Write 2025-11-30 there, then do it again\. Nothing was changed\./u);
        // An account by its name now: one that is not there, one of another
        // name, and a new one whose number is taken.
        for (const [code, name, said] of [
            ['9876', 'Old tin', /This company has no account 9876\. Nothing/u],
            ['1010', 'Bonk', /is not what account 1010 has now/u],
            ['1010', '', /This company has an account 1010 already\./u],
        ]) {
            await o.home();
            await companyPage(shop);
            await o.press('Put account');
            for (const [label, value] of Object.entries({
                'Account code': code,
                'Kind (a core role name, such as cash)': 'cash',
                Name: 'Tin',
                'Active (yes or no)': 'yes',
                'Current name (empty for a new code)': name,
                'Currently active (yes or no; empty for a new code)': name && 'yes',
            }))
                await o.fill(label, value);
            await o.press('Review Put account');
            await o.press('Confirm Put account');
            strict_1.default.match(await o.text(), said);
        }
        await o.home();
    });
    shop.mark('books');
    await t.test('a role is offered what it may do', async () => {
        const nell = await (0, three_in_one_js_1.invitePerson)(shop, {
            name: 'Nell Ash',
            role: small_cures_design_js_1.KETTLE_HAND.name,
            company,
        });
        await o.sidebar('Stock by item');
        const stock = o.address();
        await nell.home();
        strict_1.default.ok(await nell.hasSidebarEntry('Items'));
        strict_1.default.ok(!(await nell.hasSidebarEntry('Stock by item')), 'a list stands in the menu and is refused');
        // Its address is refused as before: only the offer went.
        await nell.visit(stock);
        strict_1.default.match(await nell.text(), /Access denied/u);
        await nell.home();
        await nell.visit(rounds[0]);
        strict_1.default.ok(await nell.offers('Edit'), 'her own work was taken away');
        for (const refused of ['Walk', 'Archive', 'Merge duplicate'])
            strict_1.default.ok(!(await nell.offers(refused)), `${refused} is offered to a role without the right`);
        // The owner is offered both as before.
        await o.visit(rounds[0]);
        strict_1.default.ok(await o.offers('Archive'));
        await (0, three_in_one_js_1.move)(o, 'Walk');
        // A line of it is stopped by the stage of the round, not by its own.
        await page.locator('a[href*="rounds_lines_detail"]').first().click();
        await o.press('Archive');
        strict_1.default.match(await o.pressRefused('Confirm Archive'), /“Archive” cannot be done while the record this belongs to, Morning, is “Walked”\. Nothing was changed\./u);
    });
    shop.mark('role');
    await t.test('no page shows a code', async () => {
        const { pages, codes } = await (0, small_cures_walk_js_1.codesOnPages)(shop);
        t.diagnostic(`${String(pages)} pages read`);
        strict_1.default.ok(pages > 60, `only ${String(pages)} pages were read`);
        strict_1.default.deepEqual(codes, []);
    });
}, { worker: true, initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)((0, small_cures_design_js_1.KETTLE_STEPS)()) }));
