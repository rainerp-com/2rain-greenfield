"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-602 (estimate 110 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const result_marks_world_js_1 = require("../helpers/result-marks-world.js");
const own_result_world_js_1 = require("../helpers/own-result-world.js");
const result_report_world_js_1 = require("../helpers/result-report-world.js");
// ONE-SHOP-ROLE-1: Ben has one tick on his role and nothing else. The shop that
// names him is his; every paper is issued as a person does it.
const YEAR = { from: result_report_world_js_1.PERIOD.from, through: result_report_world_js_1.PERIOD.asOf };
(0, node_test_1.default)('a role reads the result of its own shop and can work out nothing else', { timeout: 1_200_000 }, async (t) => {
    await (0, result_marks_world_js_1.withResultMarks)('own-result', 'lines', async (w) => {
        const r = await (0, result_report_world_js_1.reportOf)(w);
        const o = await (0, own_result_world_js_1.ownResults)(w);
        const company = async () => {
            const owner = await w.company();
            const id = {};
            for (const [code, kind] of [
                ['1000', 'cash'],
                ['5000', 'cost_of_sales'],
                ['6000', 'expense'],
                ['6500', 'bank_fees'],
            ])
                id[code] = await r.accountOf(owner, code, kind);
            return { owner, id };
        };
        const invoice = async (owner, total, shop, ...lines) => {
            const paper = await w.document('fee_note', owner, '2025-01-10', lines.map(([amount, line]) => ({
                amount,
                ...(line && { links: { [result_marks_world_js_1.LINE_SHOP]: line } }),
            })), undefined, undefined, shop ? { [result_marks_world_js_1.BILL_SHOP]: shop } : {});
            await paper.issue(total);
            return paper;
        };
        /** A cost by hand, each part for a shop. */
        const cost = async (owner, total, parts, account = '6000') => (await w.journal(owner, [
            ...parts.map(([amount, shop]) => [
                account,
                'debit',
                amount,
                shop ? { [result_marks_world_js_1.JOURNAL_LINE_SHOP]: shop } : {},
            ]),
            ['1000', 'credit', total],
        ])).post();
        const main = await company();
        const { owner } = main;
        const North = await w.shop(owner, 'North');
        const South = await w.shop(owner, 'South');
        await invoice(owner, '4000', North, ['4000']);
        await invoice(owner, '1777', undefined, ['1000', North], ['777', South]);
        await invoice(owner, '51', undefined, ['51']);
        await cost(owner, '2000', [['2000', North]]);
        await cost(owner, '1633', [
            ['1200', North],
            ['433', South],
        ]);
        await r.book(owner, 'bank.fee', main.id['6500'], main.id['1000'], 1_213);
        /** Everything that is not Ben's, as he could meet it: names and sums. */
        const nothingElse = (html) => {
            for (const foreign of [
                'South',
                South,
                '777',
                '433',
                '51.00',
                '12.13',
                '1,777',
                '5,828',
                '3,645',
                'Not marked',
                'Whole company',
                '6500',
                '1000 ',
            ])
                strict_1.default.ok(!(0, own_result_world_js_1.words)(html).includes(foreign), `the page tells ${foreign}`);
            strict_1.default.ok(!html.includes(South), 'the page names another shop');
        };
        await t.test('without the tick there is no page, no word in the menu and no answer', async () => {
            await o.named(North);
            const page = await o.page();
            strict_1.default.equal(page.statusCode, 404, 'the page opens without the tick');
            strict_1.default.ok(!page.html.includes('North'));
            const manager = await o.page({}, 'manager');
            strict_1.default.equal(manager.statusCode, 404, 'who reads all the books has no shop of their own');
        });
        const takeOff = await o.give(owner);
        await t.test('North: 5,000.00 income, 3,200.00 cost, 1,800.00, and no other column', async () => {
            const mine = await o.page();
            strict_1.default.equal(mine.statusCode, 200, (0, own_result_world_js_1.words)(mine.html));
            nothingElse(mine.html);
            const { html } = await o.page({
                ...YEAR,
                company: owner,
                kind: 'shop',
            });
            const said = (0, own_result_world_js_1.words)(html);
            strict_1.default.match(said, /^My result: North \|/u);
            strict_1.default.match(said, /Account name \| North \| Income/u);
            strict_1.default.match(said, /Total income \| 5,000\.00 \|/u, 'another income');
            strict_1.default.match(said, /Total costs \| 3,200\.00 \|/u);
            strict_1.default.match(said, /Result \| 1,800\.00 \|/u, 'another result');
            strict_1.default.match(html, /href="\/\?myResult="?[^>]*>My result</u);
            // The same over the wire, with the menu that leads to it.
            const server = (0, app_server_js_1.createSurfaceRuntimeServer)(w.app.entry, w.app, [
                { key: 'buyer', label: 'Ben' },
                { key: 'manager', label: 'Ana' },
            ]);
            await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
            try {
                const { port } = server.address();
                const get = (actor) => fetch(`http://127.0.0.1:${String(port)}/?myResult`, {
                    headers: { cookie: `northstar-demo-actor=${actor}` },
                });
                const ben = await get('buyer');
                strict_1.default.equal(ben.status, 200);
                const sent = await ben.text();
                strict_1.default.match((0, own_result_world_js_1.words)(sent), /My result: North/u);
                nothingElse(sent);
                strict_1.default.equal((await get('manager')).status, 404);
            }
            finally {
                server.closeAllConnections();
                await new Promise((closed) => server.close(closed));
            }
            nothingElse(html);
        });
        await t.test('the year that is over, asked in January by its last day alone (NEW-YEAR-1)', async () => {
            const at = { company: owner, kind: 'shop' };
            const boxes = (html) => ['from', 'through'].map((name) => new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1]);
            const over = await o.page({
                ...at,
                from: '2027-01-01',
                through: YEAR.through,
            });
            strict_1.default.equal(over.statusCode, 200, 'the page is gone');
            strict_1.default.deepEqual(boxes(over.html), [YEAR.from, YEAR.through]);
            strict_1.default.match((0, own_result_world_js_1.words)(over.html), /“From” was 2027-01-01, which is after 2025-12-31\. It was moved to 2025-01-01, the first day of that book year\./u);
            strict_1.default.match((0, own_result_world_js_1.words)(over.html), /Result \| 1,800\.00 \|/u);
            nothingElse(over.html);
            const none = await o.page({
                ...at,
                from: '2025-02-30',
                through: YEAR.through,
            });
            strict_1.default.equal(none.statusCode, 200);
            strict_1.default.deepEqual(boxes(none.html), ['2025-02-30', YEAR.through]);
            strict_1.default.match((0, own_result_world_js_1.words)(none.html), /Give a day that exists/u);
            const never = await o.page({ ...at, through: '0001-01-01' });
            strict_1.default.match((0, own_result_world_js_1.words)(never.html), /There is no report for this day\. Choose another one\./u);
            for (const refused of [none, never]) {
                nothingElse(refused.html);
                strict_1.default.doesNotMatch(refused.html, /1,800\.00/u);
            }
            // Who has no such page has none for any day.
            strict_1.default.equal((await o.page({ ...at, from: '2027-01-01', through: YEAR.through }, 'manager')).statusCode, 404);
        });
        await t.test('an amount opens its own entries; one shared with another shop says so and no more', async () => {
            const { html } = await o.page({
                ...YEAR,
                company: owner,
                kind: 'shop',
            });
            const links = [
                ...html.matchAll(/href="([^"]*account=[^"]*)"/gu),
            ].map(([, href]) => Object.fromEntries(new URL(href.replaceAll('&amp;', '&'), 'http://app')
                .searchParams));
            strict_1.default.equal(links.length, 2, 'not each amount opens');
            const [income, costs] = await Promise.all(links.map(async (at) => (await o.page(at)).html));
            for (const [page, amounts] of [
                [income, ['4,000.00', '1,000.00']],
                [costs, ['2,000.00', '1,200.00']],
            ]) {
                const rows = [
                    ...page.matchAll(/<tr><td>2025[\s\S]*?<\/tr>/gu),
                ].map(([row]) => (0, own_result_world_js_1.words)(`<section class="panel open-accounts">${row}</section>`));
                strict_1.default.equal(rows.length, 2, 'the entries are not those of North');
                for (const amount of amounts) {
                    const row = rows.find((one) => one.includes(amount));
                    strict_1.default.ok(row, `${amount} is missing: ${rows.join(' ')}`);
                    strict_1.default.equal(row.includes('Also names another one'), amount === '1,000.00' || amount === '1,200.00', 'a shared entry does not say so');
                }
                nothingElse(page);
            }
        });
        await t.test('no other question of the application answers: books, lists, search, reports, cards, the assistant', async () => {
            // All of these ask the one gateway; the right brings none of them.
            const open = await o.run(async (view) => {
                const { queries } = view.projections.query.payload;
                const found = [];
                for (const { queryId, lifecycle } of queries) {
                    if (lifecycle !== 'active')
                        continue;
                    for (const at of [owner, null])
                        if ((await w.app.queryGateway
                            .previewEligibility(view, queryId, at)
                            .catch(() => 'refused')) === 'eligible')
                            found.push(queryId);
                }
                return found;
            });
            strict_1.default.deepEqual(open, [], 'the tick opens a question of its own');
            for (const ask of [result_report_world_js_1.PERIOD, { ...result_report_world_js_1.PERIOD, by: 'shop' }])
                await strict_1.default.rejects(r.report(owner, ask, 'buyer'), /denied|not authorized|policy/iu);
        });
        /** The database's own answers to Ben, past every page. */
        const direct = async (sql, ...values) => {
            const [row] = await w.trusted([
                [
                    "SELECT set_config('north_star.principal_id',$1,true)",
                    [o.principal],
                ],
                [
                    `SELECT (SELECT ${sql}) AS answer FROM (SELECT p.release_id AS r,p.fence AS f,'northstar.current-policy/'||coalesce(
                  (SELECT policy_version::text FROM platform.current_policy_epochs e WHERE (e.tenant_id,e.environment_id)=(p.tenant_id,p.environment_id)),'0') AS v
                 FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())) at`,
                    values,
                ],
            ]);
            return row.answer;
        };
        const OWN = "platform.ledger_own_result_page($1,r,f,v,'shop','2025-12-31','2025-01-01')";
        await t.test('the database itself answers with this shop and refuses every report of the whole', async () => {
            const mine = (await direct(OWN, owner));
            strict_1.default.deepEqual([mine.name, mine.rows.map(({ amount }) => amount)], ['North', ['500000', '320000']], 'the database answers with more than North');
            strict_1.default.ok(!JSON.stringify(mine).includes(North), 'a record is told');
            strict_1.default.equal(await direct('platform.ledger_report_access($1,r,f,v)', owner), false);
            for (const sql of [
                "platform.ledger_result_page($1,r,f,v,'shop','2025-12-31','2025-01-01',NULL)",
                "platform.ledger_statement_page($1,r,f,v,'balance','2025-12-31',NULL,NULL,NULL)",
                "platform.ledger_statement_page($1,r,f,v,'income','2025-12-31','2025-01-01',NULL,NULL)",
                '(SELECT d.today FROM north_star_internal.ledger_source_days($1,r,f,v) d)',
                // BUDGET-GROUPS-1, asked beside a statement of the whole.
                'platform.ledger_account_kinds($1,r,f,v)',
            ])
                strict_1.default.equal(await direct(sql, owner), null, sql);
        });
        await t.test('moved to South he reads South from then on, also by an old address; two or none show nothing', async () => {
            await o.named(North, null);
            await o.named(South);
            const at = { ...YEAR, company: owner, kind: 'shop' };
            const south = await o.page(at);
            await o.named(North);
            const both = (0, own_result_world_js_1.words)((await o.page(at)).html);
            await o.named(South, null);
            await o.named(North, null);
            const none = (0, own_result_world_js_1.words)((await o.page(at)).html);
            await o.named(North);
            strict_1.default.match((0, own_result_world_js_1.words)(south.html), /My result: South [\s\S]*Total income \| 777\.00[\s\S]*Total costs \| 433\.00[\s\S]*Result \| 344\.00/u, 'he still reads the shop he left');
            strict_1.default.ok(!south.html.includes('North'));
            strict_1.default.doesNotMatch(both, /\d\.\d\d|North|South/u, 'two shops are added or one is chosen');
            strict_1.default.match(both, /More than one shop names you/u);
            strict_1.default.match(none, /No shop in use names you/u);
        });
        await t.test('another company: its shop is not his, and a right in one is none in the other', async () => {
            const other = await company();
            const Far = await w.shop(other.owner, 'Far');
            await invoice(other.owner, '999', Far, ['999']);
            await o.named(Far);
            const at = { ...YEAR, company: other.owner, kind: 'shop' };
            const [closed, answer, here] = [
                await o.page(at),
                await direct(OWN, other.owner),
                (0, own_result_world_js_1.words)((await o.page({ ...at, company: owner })).html),
            ];
            const back = await o.give(other.owner);
            const list = (0, own_result_world_js_1.words)((await o.page()).html);
            const far = (0, own_result_world_js_1.words)((await o.page(at)).html);
            await back();
            await o.named(Far, null);
            strict_1.default.equal(answer, null, 'a right in one company opens another');
            strict_1.default.equal(closed.statusCode, 404);
            // The shop of another company that names him is no second one here.
            strict_1.default.match(here, /My result: North /u, 'a shop of another company counts here');
            strict_1.default.match(list, /Far/u);
            strict_1.default.match(list, /North/u);
            strict_1.default.match(far, /My result: Far [\s\S]*Total income \| 999\.00/u);
        });
        await t.test('the wages of a month in one journal are one sum: 4,500.00, and no person’s pay', async () => {
            const pay = await company();
            const East = await w.shop(pay.owner, 'East');
            const West = await w.shop(pay.owner, 'West');
            await cost(pay.owner, '6400', [
                ['2400', East],
                ['2100', East],
                ['1900', West],
            ]);
            await cost(pay.owner, '80', [['80', East]]);
            await o.named(East);
            const back = await o.give(pay.owner);
            const at = {
                ...YEAR,
                company: pay.owner,
                kind: 'shop',
                account: pay.id['6000'],
                currency: 'CAD',
            };
            const { html } = await o.page(at);
            const entries = JSON.stringify(await direct(`platform.ledger_own_result_entries($1,r,f,v,'shop','2025-12-31','2025-01-01','CAD','${pay.id['6000']}',NULL,NULL,50)`, pay.owner));
            await back();
            await o.named(East, null);
            strict_1.default.doesNotMatch((0, own_result_world_js_1.words)(html) + entries, /2,?400|2,?100|1,?900|6,?400/u, 'the page tells what one person is paid');
            strict_1.default.match((0, own_result_world_js_1.words)(html), /CAD 4,580\.00/u);
            strict_1.default.match((0, own_result_world_js_1.words)(html), /\| 4,500\.00 \| Also names another/u);
            strict_1.default.equal(html.match(/<tr><td>2025/gu)?.length, 2);
        });
        await t.test('a shop renamed keeps its amounts under its new name; one out of use shows nothing', async () => {
            const at = { ...YEAR, company: owner, kind: 'shop' };
            const rename = (from, to) => w.pool.query(`UPDATE ${w.table} SET "${o.nameColumn}"=$2 WHERE "${o.nameColumn}"=$1`, [from, to]);
            await rename('North', 'Harbour');
            const renamed = (0, own_result_world_js_1.words)((await o.page(at)).html);
            await rename('Harbour', 'North');
            await w.setShopArchived(North, true);
            const closed = (0, own_result_world_js_1.words)((await o.page(at)).html);
            await w.setShopArchived(North, false);
            strict_1.default.match(renamed, /My result: Harbour [\s\S]*Result \| 1,800\.00/u);
            strict_1.default.match(closed, /No shop in use names you/u);
            strict_1.default.doesNotMatch(closed, /\d\.\d\d|North/u);
        });
        await t.test('who may change the list, and so name themselves, is shown none as their own', async () => {
            // To change one, and to make a new one only.
            for (const right of ['update', 'create']) {
                const back = await o.give(owner, ['ownResult'], [`northstar.app:permission.custom_shop_${right}`]);
                const said = (0, own_result_world_js_1.words)((await o.page({ ...YEAR, company: owner, kind: 'shop' })).html);
                await back();
                strict_1.default.doesNotMatch(said, /\d\.\d\d|North/u, 'he could name himself on every shop');
                strict_1.default.match(said, /You may change that list yourself/u);
            }
        });
        await t.test('what items cost stays hidden from who may not read it, with every sum that would tell it', async () => {
            await cost(owner, '640', [['640', North]], '5000');
            const at = { ...YEAR, company: owner, kind: 'shop' };
            const page = await o.page(at);
            const said = (0, own_result_world_js_1.words)(page.html);
            strict_1.default.match(said, /Total income \| 5,000\.00/u, 'it is not the result of North');
            strict_1.default.match(said, /6000 \| [^|]* \| 3,200\.00/u);
            strict_1.default.match(said, /Total costs \| not shown for your role/u, 'the total tells the cost');
            strict_1.default.match(said, /Result \| not shown for your role/u, 'the result tells the cost');
            strict_1.default.doesNotMatch(said, /640|3,840|1,160/u, 'the cost is told');
            const opened = (0, own_result_world_js_1.words)((await o.page({
                ...at,
                account: main.id['5000'],
                currency: 'CAD',
            })).html);
            strict_1.default.doesNotMatch(opened, /640/u, 'the entries tell the cost');
            strict_1.default.match(opened, /your role may not read it/u);
            // The same shop, for somebody who may read what items cost.
            const reads = await o.run((view) => view.projections.query.payload.queries.map(({ permissionId }) => permissionId));
            const back = await o.give(owner, ['ownResult'], [...new Set(reads)].filter((id) => id.endsWith('_read')));
            const whole = (0, own_result_world_js_1.words)((await o.page(at)).html);
            strict_1.default.match(whole, /Total costs \| 3,840\.00/u);
            strict_1.default.match(whole, /Result \| 1,160\.00/u);
            await back();
        });
        await t.test('the tick taken off: the next press finds nothing, on an open page too', async () => {
            await takeOff();
            for (const at of [
                {},
                { ...YEAR, company: owner, kind: 'shop' },
                {
                    ...YEAR,
                    company: owner,
                    kind: 'shop',
                    account: main.id['6000'],
                    currency: 'CAD',
                },
            ])
                strict_1.default.equal((await o.page(at)).statusCode, 404, 'it still opens');
            strict_1.default.equal(await direct(OWN, owner), null, 'a tick taken off still answers');
        });
        await t.test('where people sign in it waits for its own name, also when the boxes and the kind are open', async () => {
            // As if each were open one day: today the kind may not be at all.
            const open = (...names) => w.trusted([
                ["SET LOCAL session_replication_role='replica'", []],
                [
                    `INSERT INTO north_star_internal.staff_change_admissions(tenant_id,environment_id,change_kind,opened,opened_by,ruling)
                     SELECT $1,$2,n,true,session_user,'test ruling: the owner on this one' FROM unnest($3::text[]) n`,
                    [...w.scope, names],
                ],
            ]);
            const waits = async (change) => (await w.trusted([
                [
                    'SELECT north_star_internal.staff_part_waits($1,$2,$3::jsonb) AS waits',
                    [...w.scope, JSON.stringify(change)],
                ],
            ]))[0].waits;
            const role = (...choices) => ({
                kind: 'saveStaffRole',
                role: { choices },
            });
            const link = {
                kind: 'declareResultMark',
                person: 'northstar.app:relation.custom_shop_manager',
            };
            const all = [
                role('items', 'ownResult'),
                link,
                { kind: 'changeSet', patches: [link] },
            ];
            await open('roleChoices', 'declareResultMark');
            strict_1.default.equal(await waits(role('items')), false);
            for (const change of all)
                strict_1.default.equal(await waits(change), true, 'it opens with the yes to something else');
            await open('ownResult');
            for (const change of all)
                strict_1.default.equal(await waits(change), false);
        });
    }, false, undefined, own_result_world_js_1.withManagers);
});
