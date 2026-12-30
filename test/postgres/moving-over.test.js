"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-877 (estimate 200 s)
/**
 * BOOKS-IN-1, part 2: a shop moves over from other books. Its accounts come in,
 * its open bills, and then the balances of the day before the books start, held
 * against what the bills hold already. The figures are the record's: 1,200.00 and
 * 300.00 of customers, 450.00 to a supplier, bank 5,000.00, equipment 8,000.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const move_in_world_js_1 = require("../helpers/move-in-world.js");
const moving_over_world_js_1 = require("../helpers/moving-over-world.js");
const ACCOUNTS = [
    ['Number', 'Name', 'Kind'],
    ['1000', '1000', 'Cash and bank'],
    ['1010', 'Bank', 'Bank account'],
    ['1500', 'Machines', 'Plant'],
    ['1590', 'Wear of machines', 'Depreciation of fixed assets'],
    ['2100', 'Prepaid by guests', 'Other debts'],
    ['3000', 'Money of the owner', 'Owner'],
    ['3500', 'Earlier years', 'Kept earnings'],
    ['6000', 'Rent', 'Costs'],
    ['9000', 'Never used', 'Costs'],
];
const HEAD = ['Account', 'Name', 'Debit', 'Credit'];
/** The old trial balance of 14 January: 18,200.00 on both sides. */
const OLD = [
    HEAD,
    ['1010', 'Bank', '5,000.00', ''],
    ['1100', 'Customers', '1,500.00', ''],
    ['1500', 'Machines', '8,000.00', ''],
    ['1590', 'Wear', '', '3,000.00'],
    ['2000', 'Suppliers', '', '450.00'],
    ['2100', 'Prepaid by guests', '', '200.00'],
    ['3000', 'Owner', '', '10,000.00'],
    ['4000', 'Sales', '', '4,550.00'],
    ['6000', 'Rent', '3,700.00', ''],
    ['', 'Total', '18,200.00', '18,200.00'],
];
const changed = (code, debit, credit) => OLD.map((row) => (row[0] === code ? [code, row[1], debit, credit] : row));
(0, node_test_1.default)('a shop moves over: accounts, open bills, balances', { timeout: 900_000 }, async (t) => (0, moving_over_world_js_1.withMovingOver)('moving-over', async (w) => {
    await w.party('C-01', 'Aspen');
    await w.party('S-01', 'Cedar Supply');
    await t.test('before the books start the pages say so', async () => {
        const page = await w.start(moving_over_world_js_1.JOURNAL);
        strict_1.default.match(page.text, /books of this company have not started/u);
    });
    await w.books();
    let accounts = '';
    let credit = '';
    await t.test('accounts: a word of the file is asked once', async () => {
        const asked = await w.brought(moving_over_world_js_1.COMPANIES, ACCOUNTS);
        strict_1.default.match(asked.html, /data-import-words/u, asked.text);
        strict_1.default.match(asked.text, /Bank account row 3/u);
        strict_1.default.match(asked.text, /Plant row 4/u);
        strict_1.default.match(asked.text, /Other debts row 6/u);
        strict_1.default.doesNotMatch(asked.html, /name="meanWord-\d+" value="Costs"/u);
        const page = await w.says(moving_over_world_js_1.COMPANIES, asked, (0, moving_over_world_js_1.chooses)(asked.html, {
            'Bank account': 'Cash and bank',
            Plant: 'Fixed assets',
            'Other debts': 'Other current debts',
        }));
        strict_1.default.match(page.text, /New 8 records/u, page.text);
        strict_1.default.match(page.text, /In already, not added again 1 record/u);
        strict_1.default.match(page.text, /By Kind of account/u);
        strict_1.default.match(page.text, /Costs 2/u);
        strict_1.default.match(page.text, /kind of an account is fixed/iu);
        const before = await w.chart();
        strict_1.default.ok(!before.some(({ code }) => code === '1010'));
        const done = await w.begun(moving_over_world_js_1.COMPANIES, page);
        strict_1.default.match(done.text, /Saved: 8\./u, done.text);
        accounts = page.jobId;
        const now = new Map((await w.chart()).map((one) => [one.code, one]));
        strict_1.default.deepEqual(now.get('1500'), {
            code: '1500',
            kind: 'fixed_asset',
            label: 'Machines',
            active: true,
        });
        strict_1.default.equal(now.get('2100').kind, 'other_current_liability');
    });
    await t.test('the same accounts again bring nothing', async () => {
        const page = await w.brought(moving_over_world_js_1.COMPANIES, [
            ACCOUNTS[0],
            ['1500', 'Machines', 'Fixed assets'],
            ['1010', 'House bank', 'Cash and bank'],
            ['6000', 'Rent', 'Sales'],
            ['7000', 'Twice', 'Costs'],
            ['7000', 'Twice', 'Costs'],
        ]);
        strict_1.default.match(page.text, /In already, not added again 1 record/u);
        strict_1.default.match(page.text, /1010 “Bank”, Cash and bank, is here already, and the list says 1010 “House bank”/u);
        strict_1.default.match(page.text, /The kind of an account is fixed/u);
        strict_1.default.match(page.text, /One of the two is too many/u);
    });
    await t.test('without the open bills nothing is booked', async () => {
        const page = await w.brought(moving_over_world_js_1.JOURNAL, OLD);
        strict_1.default.match(page.text, /Nothing to save/u, page.text);
        strict_1.default.match(page.text, /1100 1100 is 1,500\.00 CAD in the list and 0\.00 here: 1,500\.00 CAD of open papers is missing/u);
        strict_1.default.match(page.text, /2000 2000 is 450\.00 credit CAD in the list and 0\.00 here/u);
    });
    await t.test('the open bills', async () => {
        const bills = async (local, rows) => {
            const review = await w.read(local, rows);
            const done = await w.confirm(local, review);
            strict_1.default.match(done.text, /Added/u, done.text);
        };
        await bills(move_in_world_js_1.INVOICE, [
            ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
            ['Aspen', 'INV-71', '2025-11-20', '2025-12-20', '1200.00'],
        ]);
        await bills(move_in_world_js_1.BILL, [
            ['Supplier', 'Number', 'Date', 'Due date', 'Amount left'],
            ['Cedar Supply', 'B-9', '2025-12-20', '2026-01-20', '450.00'],
        ]);
        const page = await w.brought(moving_over_world_js_1.JOURNAL, OLD);
        strict_1.default.match(page.text, /1100 1100 is 1,500\.00 CAD in the list and 1,200\.00 here: 300\.00 CAD of open papers is missing/u, page.text);
        await bills(move_in_world_js_1.INVOICE, [
            ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
            ['Aspen', 'INV-82', '2026-01-10', '', '500'],
        ]);
    });
    await t.test('what a customer paid too much, from a workbook', async () => {
        const start = await w.start(moving_over_world_js_1.PAYMENT);
        strict_1.default.match(start.text, /Unused credit at the start day/u, start.text);
        const page = await w.brought(moving_over_world_js_1.PAYMENT, [
            ['Customer', 'Number', 'Date', 'Amount left'],
            ['Aspen', 'P-5', '2026-01-08', '200.00'],
        ]);
        strict_1.default.match(page.text, /New 1 record/u, page.text);
        strict_1.default.match(page.text, /lowers what is owed there/u);
        strict_1.default.equal((await w.net())['1100'], 170000);
        credit = page.jobId;
        const done = await w.begun(moving_over_world_js_1.PAYMENT, page);
        strict_1.default.match(done.text, /Saved: 1\./u, done.text);
        strict_1.default.equal((await w.net())['1100'], 150000);
        const again = await w.brought(moving_over_world_js_1.PAYMENT, [
            ['Customer', 'Number', 'Date', 'Amount left'],
            ['Aspen', 'P-5', '2026-01-08', '200.00'],
        ]);
        strict_1.default.match(again.text, /Nothing to save|not added again/u, again.text);
    });
    await t.test('a list that does not add up', async () => {
        const page = await w.brought(moving_over_world_js_1.JOURNAL, changed('6000', '3,690.00', '').slice(0, -1));
        strict_1.default.match(page.text, /Debit is 18,190\.00 CAD and credit is 18,200\.00 CAD/u, page.text);
        const total = await w.brought(moving_over_world_js_1.JOURNAL, changed('6000', '3,690.00', ''));
        strict_1.default.match(total.text, /Row 11 is called a total and is not what the rows above it add up to/u, total.text);
    });
    let balances = '';
    const net = {
        '1010': 500000,
        '1100': 150000,
        '1500': 800000,
        '1590': -300000,
        '2000': -45000,
        '2100': -20000,
        '3000': -1000000,
        '4000': -455000,
        '6000': 370000,
    };
    await t.test('the balances, held against the bills', async () => {
        const page = await w.brought(moving_over_world_js_1.JOURNAL, OLD);
        strict_1.default.match(page.text, /New 1 record with 9 lines/u, page.text);
        strict_1.default.match(page.text, /row 11, total row/u);
        strict_1.default.match(page.text, /Debit 18,200\.00 CAD Credit 18,200\.00 CAD/u);
        strict_1.default.match(page.text, /not booked again/u);
        strict_1.default.match(page.text, /1,050\.00 CAD goes to 3900/u);
        strict_1.default.equal((await w.openings()).length, 0);
        const done = await w.begun(moving_over_world_js_1.JOURNAL, page);
        strict_1.default.match(done.text, /Saved: 1\./u, done.text);
        balances = page.jobId;
        // Opening balances came back to nothing: `net` leaves out what is 0.
        strict_1.default.deepEqual(await w.net(), net);
        strict_1.default.deepEqual(await w.openings(), [
            {
                day: move_in_world_js_1.DAY_BEFORE,
                reason: 'opening.balances',
                linked: false,
                lines: 8,
            },
        ]);
    });
    await t.test('a second list is refused, the same one is known', async () => {
        const same = await w.brought(moving_over_world_js_1.JOURNAL, OLD);
        strict_1.default.match(same.text, /In already, not added again 1 record/u);
        const other = await w.brought(moving_over_world_js_1.JOURNAL, changed('6000', '3,600.00', '').map((row) => row[0] === '1010' ? ['1010', 'Bank', '5,100.00', ''] : row));
        strict_1.default.match(other.text, /Another list of the same is in already/u);
        strict_1.default.match((await w.start(moving_over_world_js_1.JOURNAL)).text, /The balances in CAD are in: journal entry \d+\./u);
    });
    await t.test('papers under the balances do not go back', async () => {
        const done = await w.back(moving_over_world_js_1.PAYMENT, credit);
        strict_1.default.match(done.review, /The balances in CAD were held against these: journal entry \d+\. Take the balances back first\./u);
        strict_1.default.match(done.text, /Taken back: 0\. Stay: 1\./u, done.text);
        strict_1.default.match(done.text, /Take the balances back first/u);
        strict_1.default.deepEqual(await w.net(), net);
        // One more by its own page is allowed, and every page tells it.
        const more = await w.read(move_in_world_js_1.INVOICE, [
            ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
            ['Aspen', 'INV-99', '2026-01-11', '', '40'],
        ]);
        await w.confirm(move_in_world_js_1.INVOICE, more);
        for (const list of [moving_over_world_js_1.JOURNAL, move_in_world_js_1.INVOICE, moving_over_world_js_1.PAYMENT])
            strict_1.default.match((await w.start(list)).text, /Opening balances is 40\.00 credit CAD and no longer 0\.00/u, list);
    });
    await t.test('accounts that were used stay, the others go', async () => {
        const done = await w.back(moving_over_world_js_1.COMPANIES, accounts);
        strict_1.default.match(done.review, /An account cannot be deleted/u);
        strict_1.default.match(done.text, /Account 1500 “Machines”, Fixed assets was used/u, done.text);
        const off = (await w.chart()).filter(({ active }) => !active);
        strict_1.default.deepEqual(off.map(({ code }) => code), ['3500', '9000']);
        const again = await w.brought(moving_over_world_js_1.COMPANIES, [
            ACCOUNTS[0],
            ['9000', 'Never used', 'Costs'],
        ]);
        strict_1.default.match(again.text, /switched off: they are switched on again/u);
        strict_1.default.match((await w.begun(moving_over_world_js_1.COMPANIES, again)).text, /Saved: 1\./u);
        strict_1.default.equal((await w.chart()).find(({ code }) => code === '9000').active, true);
    });
    await t.test('taken back, and a corrected list comes in', async () => {
        const done = await w.back(moving_over_world_js_1.JOURNAL, balances);
        strict_1.default.match(done.review, /exact opposite/u);
        strict_1.default.match(done.text, /Taken back: 1\./u, done.text);
        strict_1.default.deepEqual(await w.net(), {
            '1100': 154000,
            '2000': -45000,
            '3900': -109000,
        });
        // Nothing is held against the credit any more: it goes back now.
        const gone = await w.back(moving_over_world_js_1.PAYMENT, credit);
        strict_1.default.match(gone.text, /Taken back: 1\./u, gone.text);
        strict_1.default.deepEqual((await w.openings()).at(-1), {
            day: move_in_world_js_1.DAY_BEFORE,
            reason: 'opening.balancesBack',
            linked: true,
            lines: 8,
        });
        const corrected = new Map([
            ['1010', ['5,100.00', '']],
            ['1100', ['1,740.00', '']],
            ['4000', ['', '4,790.00']],
            ['6000', ['3,600.00', '']],
            ['', ['18,440.00', '18,440.00']],
        ]);
        const again = await w.brought(moving_over_world_js_1.JOURNAL, OLD.map(([code, name, ...amounts]) => [
            code,
            name,
            ...(corrected.get(code) ?? amounts),
        ]));
        strict_1.default.match(again.text, /New 1 record/u, again.text);
        await w.begun(moving_over_world_js_1.JOURNAL, again);
        strict_1.default.deepEqual(await w.net(), {
            ...net,
            '1010': 510000,
            '1100': 174000,
            '4000': -479000,
            '6000': 360000,
        });
        const [{ n }] = (await w.asOwner('SELECT count(*)::integer AS n FROM platform.ledger_entries WHERE company_id=$1 AND reason_code=$2', [agent_world_js_1.COMPANY, 'opening.balances']));
        strict_1.default.equal(n, 2);
    });
}));
