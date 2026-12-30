"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-880 (estimate 240 s)
/**
 * BOOKS-IN-1, part 2: the old books of the year in which these start, month by
 * month. Twelve months whose trial balance at each month end is the one of the
 * list, and not a cent of it on any day since the start. The figures are made up
 * here and worked out here, and the books are asked for them by plain sums.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const move_in_world_js_1 = require("../helpers/move-in-world.js");
const moving_over_world_js_1 = require("../helpers/moving-over-world.js");
/** The books start on the first of this month; the old year is the twelve before. */
const today = new Date();
const monthAt = (by) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + by, 1))
    .toISOString()
    .slice(0, 10);
const START = monthAt(0);
const endOf = (first) => {
    const day = new Date(`${first}T00:00:00Z`);
    return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0))
        .toISOString()
        .slice(0, 10);
};
const MONTHS = Array.from({ length: 12 }, (_, at) => monthAt(at - 12));
const BEFORE = {
    '1010': 400000,
    '1100': 100000,
    '1500': 800000,
    '2000': -60000,
    '2300': -20000,
    '3000': -980000,
    '3500': -240000,
};
/** What each month moved: sales on account, money that came, rent, a bill. */
const moved = (month) => ({
    '1010': 90000 + month * 1000 - 30000,
    '1100': 10000,
    '2000': -5000,
    '4000': -(100000 + month * 1000),
    '6000': 35000,
});
const plus = (a, b) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])]
    .sort()
    .map((code) => [code, (a[code] ?? 0) + (b[code] ?? 0)])
    .filter(([, value]) => value !== 0));
const STOOD = MONTHS.reduce((all, _, at) => [...all, plus(all.at(-1) ?? BEFORE, moved(at))], []);
const written = (cents) => (Math.abs(cents) / 100).toFixed(2).replace(/\B(?=(?:\d{3})+\.)/gu, ',');
const rowsOf = (month, books) => Object.entries(books).map(([code, cents]) => [
    month.slice(0, 7),
    code,
    cents > 0 ? written(cents) : '',
    cents < 0 ? written(cents) : '',
]);
const HEAD = ['Month', 'Account', 'Debit', 'Credit'];
const STOOD_LIST = [
    HEAD,
    ...MONTHS.flatMap((month, at) => rowsOf(month, STOOD[at])),
];
const MOVED_LIST = [
    HEAD,
    ...rowsOf(monthAt(-13), BEFORE),
    ...MONTHS.flatMap((month, at) => rowsOf(month, moved(at))),
];
(0, node_test_1.default)('twelve months of old books', { timeout: 900_000 }, async (t) => (0, moving_over_world_js_1.withMovingOver)('moving-over-months', async (w) => {
    await w.party('C-01', 'Aspen');
    await w.party('S-01', 'Cedar Supply');
    await w.books(agent_world_js_1.COMPANY, START);
    // The year of the calendar, as an owner sets it, is the twelve months.
    await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.business_calendar_versions SET fiscal_year_start_month=$1', [Number(MONTHS[0].slice(5, 7))]);
    for (const [code, kind, label] of [
        ['1010', 'cash', 'Bank'],
        ['1500', 'fixed_asset', 'Machines'],
        ['2100', 'other_current_liability', 'Prepaid by guests'],
        ['2300', 'customer_deposits', 'Deposits'],
        ['3000', 'owner_equity', 'Owner'],
        ['3500', 'retained_earnings', 'Earlier years'],
        ['6000', 'expense', 'Rent'],
    ])
        await w.put(code, kind, label);
    /** Where all accounts stand at the end of a day, by plain sums. */
    const at = async (day, from = '0001-01-01') => Object.fromEntries((await w.asOwner(`SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::float8 AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
                WHERE l.company_id=$1 AND x.accounting_date BETWEEN $3 AND $2 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0 ORDER BY 1`, [agent_world_js_1.COMPANY, day, from])).map(({ code, net }) => [code, net]));
    const C = endOf(MONTHS[11]);
    /** The same sums as the ledger keeps them for its reports. */
    const kept = async () => w.asOwner(`SELECT to_char(b.accounting_month,'YYYY-MM') AS month,a.account_code AS code,(sum(b.debit_total)-sum(b.credit_total))::float8 AS net
             FROM platform.ledger_balances b JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE b.company_id=$1 GROUP BY 1,2 HAVING sum(b.debit_total)<>sum(b.credit_total) ORDER BY 1,2`, [agent_world_js_1.COMPANY]);
    let balances = '';
    await t.test('first the balances', async () => {
        strict_1.default.match((await w.start(moving_over_world_js_1.OLD_BOOKS)).text, /are not in yet\. Bring them in first/u);
        const papers = async (local, rows) => {
            const read = await w.read(local, rows);
            strict_1.default.match((await w.confirm(local, read)).text, /Added/u);
        };
        const last = STOOD.at(-1);
        await papers(move_in_world_js_1.INVOICE, [
            ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
            ['Aspen', 'INV-7', MONTHS[10], '', String(last['1100'] / 100)],
        ]);
        await papers(move_in_world_js_1.BILL, [
            ['Supplier', 'Number', 'Date', 'Due date', 'Amount left'],
            ['Cedar Supply', 'B-7', MONTHS[10], '', String(-last['2000'] / 100)],
        ]);
        const asked = await w.brought(moving_over_world_js_1.JOURNAL, [
            HEAD.slice(1),
            ...rowsOf(MONTHS[11], last).map((row) => row.slice(1)),
        ]);
        const page = await w.says(moving_over_world_js_1.JOURNAL, asked, (0, moving_over_world_js_1.chooses)(asked.html, { '2300': '2100' }));
        balances = page.jobId;
        strict_1.default.match((await w.begun(moving_over_world_js_1.JOURNAL, page)).text, /Saved: 1\./u);
    });
    const since = await at(START);
    const before = await kept();
    const { 2300: deposits, ...others } = STOOD.at(-1);
    strict_1.default.deepEqual(since, { ...others, '2100': deposits });
    const bring = async (rows, way) => {
        const asked = await w.brought(moving_over_world_js_1.OLD_BOOKS, rows, { way });
        // An old account that only payments write here goes to another one.
        return /data-import-words/u.test(asked.html)
            ? w.says(moving_over_world_js_1.OLD_BOOKS, asked, {
                ...(0, moving_over_world_js_1.chooses)(asked.html, { '2300': '2100' }),
                way,
            })
            : asked;
    };
    /** Every month as the list has it, and no day since. */
    const agrees = async () => {
        for (const [month, first] of MONTHS.entries()) {
            const { 2300: held = 0, ...rest } = STOOD[month];
            if (month < 11)
                strict_1.default.deepEqual(await at(endOf(first)), { ...rest, '2100': held }, first);
        }
        strict_1.default.deepEqual(await at(C), since);
        strict_1.default.deepEqual(await at('2999-12-31'), since);
    };
    await t.test('nobody guesses what the list is', async () => {
        const page = await w.brought(moving_over_world_js_1.OLD_BOOKS, STOOD_LIST);
        strict_1.default.match(page.html, /data-import-ways/u);
        strict_1.default.match(page.text, /Say first: what the list has for each month/u);
        const wrong = await bring(STOOD_LIST, 'moved');
        strict_1.default.match(wrong.text, /Nothing to save/u, wrong.text);
        strict_1.default.match(wrong.text, /says something else than the balances/u);
    });
    let list = '';
    await t.test('where accounts stood: every month, and no day since', async () => {
        const page = await bring(STOOD_LIST, 'stood');
        strict_1.default.match(page.text, /New 11 records/u, page.text);
        strict_1.default.match(page.text, /is not booked\. On .* it says the same/u);
        strict_1.default.deepEqual(await at(C), since, 'looking wrote something');
        list = page.jobId;
        const done = await w.begun(moving_over_world_js_1.OLD_BOOKS, page);
        strict_1.default.match(done.text, /Saved: 11\. Not saved: 0\./u, done.text);
        await agrees();
        // The last month is what it moved: the balances less all before it.
        strict_1.default.deepEqual((await at(C, MONTHS[11]))['6000'], 35000, 'the result of the last month');
        strict_1.default.match((await w.start(moving_over_world_js_1.OLD_BOOKS)).text, /In already in CAD: /u);
    });
    await t.test('once: the same list again, and the balances under it', async () => {
        const again = await bring(STOOD_LIST, 'stood');
        strict_1.default.match(again.text, /In already, not added again 11 records/u, again.text);
        // Nothing is taken from under them.
        const held = await w.back(moving_over_world_js_1.JOURNAL, balances);
        strict_1.default.match(held.text, /Old books stand on these balances: .* Take the old books by month back first/u, held.text);
        strict_1.default.deepEqual(await at(C), since);
    });
    await t.test('taken back, and what moved says the same', async () => {
        const done = await w.back(moving_over_world_js_1.OLD_BOOKS, list);
        strict_1.default.match(done.review, /two entries are posted that are the exact opposite/u);
        strict_1.default.match(done.text, /Taken back: 11\. Stay: 0\./u, done.text);
        strict_1.default.deepEqual(await at(endOf(MONTHS[10])), {});
        strict_1.default.deepEqual(await at(C), since);
        // What the ledger keeps for its reports is as it was, too.
        strict_1.default.deepEqual(await kept(), before);
        const page = await bring(MOVED_LIST, 'moved');
        strict_1.default.match(page.text, /New 11 records/u, page.text);
        strict_1.default.match(page.text, /are where each account stood before/u);
        list = page.jobId;
        strict_1.default.match((await w.begun(moving_over_world_js_1.OLD_BOOKS, page)).text, /Saved: 11\. Not saved: 0\./u);
        await agrees();
    });
    await t.test('a month that is refused keeps those after it out', async () => {
        await w.back(moving_over_world_js_1.OLD_BOOKS, list);
        const page = await bring(STOOD_LIST, 'stood');
        strict_1.default.match(page.text, /New 11 records/u, page.text);
        const close = (day) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [agent_world_js_1.COMPANY, day]);
        // The first month is closed between the look and the yes.
        await close(endOf(MONTHS[0]));
        const done = await w.begun(moving_over_world_js_1.OLD_BOOKS, page);
        strict_1.default.match(done.text, /Saved: 0\. Not saved: 11\./u, done.text);
        strict_1.default.match(done.text, /a month before it did not come in/u);
        strict_1.default.deepEqual(await at(endOf(MONTHS[10])), {});
        await close(null);
        const again = await bring(STOOD_LIST, 'stood');
        strict_1.default.match((await w.begun(moving_over_world_js_1.OLD_BOOKS, again)).text, /Saved: 11\. Not saved: 0\./u);
        await agrees();
    });
    await t.test('an entry of a month never stands alone', async () => {
        const [{ month }] = (await w.asOwner("SELECT entry_id AS month FROM platform.ledger_entries WHERE company_id=$1 AND reason_code='opening.history' ORDER BY entry_number LIMIT 1", [agent_world_js_1.COMPANY]));
        await strict_1.default.rejects(w.asOwner(`WITH x AS (INSERT INTO platform.ledger_entries SELECT (jsonb_populate_record(x,jsonb_build_object('entry_id',gen_random_uuid(),'entry_number',900001,'operation_receipt_id',gen_random_uuid(),'record_id',gen_random_uuid()))).* FROM platform.ledger_entries x WHERE x.entry_id=$1 RETURNING *)
             INSERT INTO platform.ledger_lines SELECT (jsonb_populate_record(l,jsonb_build_object('entry_id',x.entry_id))).* FROM platform.ledger_lines l,x WHERE l.entry_id=$1`, [month]), /historyUnpaired/u);
    });
    void ledger_closed_through_fixture_js_1.setClosedThroughAsOwner;
}));
