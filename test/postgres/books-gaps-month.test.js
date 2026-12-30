"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-803 (estimate 170 s)
/**
 * BOOKS-GAPS-1, point 4 on PostgreSQL: what still stands open before a month is
 * closed, put on the page of the company in Customize from sources anybody can
 * place: a draft bill and a journal nobody posted, two bank lines without a match,
 * 175.00 owed in the books against 150.00 on the papers, and 300.00 of stock in
 * the books against nothing on the shelves. Nobody typed a page for it, and a
 * right that is missing is said.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const standing_open_sources_js_1 = require("../../packages/canonical-model/src/standing-open-sources.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const known_for_page_js_1 = require("../../packages/customization/src/known-for-page.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const ledger_file_world_js_1 = require("../helpers/ledger-file-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const PAGE = `${monthly_books_world_js_1.NS}:surface.legal_entity_detail`;
const entry = (source, columns) => ({
    source,
    show: 'table',
    columns: columns.map((columnId) => ({ columnId })),
});
/** One part of the company page, as the form in Customize sends it. */
function monthEnd(chain) {
    const authored = (0, monthly_books_world_js_1.booksAuthored)(chain);
    const known = (0, known_for_page_js_1.knownForPages)(authored)(authored.surfaces.find(({ surfaceId }) => surfaceId === PAGE));
    const compared = (of) => [
        of.what,
        of.own,
        of.books,
        of.difference,
        of.cure,
    ];
    return (0, index_js_1.layoutCommand)({ ...(0, fill_form_fixture_js_1.layoutOf)(authored, PAGE, 'detail'), known }, {
        action: 'addPart',
        part: {
            label: 'Before the harbour closes its month',
            entries: [
                entry(standing_open_sources_js_1.UNPOSTED_SOURCE, [
                    standing_open_sources_js_1.UNPOSTED.record,
                    standing_open_sources_js_1.UNPOSTED.kind,
                    standing_open_sources_js_1.UNPOSTED.day,
                ]),
                entry(standing_open_sources_js_1.BANK_LEFT_SOURCE, [
                    standing_open_sources_js_1.BANK_LEFT.account,
                    standing_open_sources_js_1.BANK_LEFT.where,
                    standing_open_sources_js_1.BANK_LEFT.day,
                    standing_open_sources_js_1.BANK_LEFT.amount,
                ]),
                entry(standing_open_sources_js_1.OWED_BESIDE_SOURCE, compared(standing_open_sources_js_1.OWED_BESIDE)),
                entry(standing_open_sources_js_1.STOCK_BESIDE_SOURCE, compared(standing_open_sources_js_1.STOCK_BESIDE)),
            ],
        },
    });
}
(0, node_test_1.default)('what stands open before a month is closed, from sources a company places itself', { timeout: 600_000 }, async (t) => {
    const chain = [(0, monthly_books_world_js_1.supplierTypes)()];
    // Each of the four as a list too, as Customize offers it.
    for (const source of [
        standing_open_sources_js_1.BANK_LEFT_SOURCE,
        standing_open_sources_js_1.UNPOSTED_SOURCE,
        standing_open_sources_js_1.OWED_BESIDE_SOURCE,
        standing_open_sources_js_1.STOCK_BESIDE_SOURCE,
    ])
        chain.push((0, source_lists_js_1.readyList)(source)((0, monthly_books_world_js_1.booksAuthored)(chain)));
    await (0, monthly_books_world_js_1.withMonthlyBooks)('books-gaps-month', [...chain, monthEnd(chain)], async (w) => {
        const g = (0, books_gaps_world_js_1.booksGaps)(w);
        const f = await (0, ledger_file_world_js_1.ledgerFileWorld)(w);
        const [day, last] = [(0, monthly_books_world_js_1.firstOf)(-1), (0, monthly_books_world_js_1.firstOf)(0)];
        const supplier = await w.supplier('Rope maker');
        await w.bill(supplier, 'Rope', '150', day);
        // Owed in the books, and no paper says it.
        await w.asOwner("SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'CAD',$4,$5,NULL)", [
            w.releaseId,
            agent_world_js_1.COMPANY,
            JSON.stringify({ civil: day }),
            JSON.stringify([
                {
                    accountId: w.accounts.get(`${agent_world_js_1.COMPANY} 6000`),
                    roleId: 'northstar.ledger:role.expense',
                    side: 'D',
                    amount: 2500,
                },
                {
                    accountId: w.accounts.get(`${agent_world_js_1.COMPANY} 2000`),
                    roleId: 'northstar.ledger:role.payable',
                    side: 'C',
                    amount: 2500,
                },
            ]),
            {
                reasonCode: 'openItem.issue',
                sourceTypeId: monthly_books_world_js_1.BILL_TYPE,
                recordId: (0, node_crypto_1.randomUUID)(),
                sourceHeaderRevision: 1,
                sourceLineSetVersion: 1,
                ruleId: 'test.rule',
                ruleVersion: 1,
            },
        ]);
        const stock = (0, node_crypto_1.randomUUID)();
        await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
            agent_world_js_1.COMPANY,
            stock,
            '1400',
            'northstar.ledger:role.inventory_asset',
            'Stock',
        ]);
        w.accounts.set(`${agent_world_js_1.COMPANY} 1400`, stock);
        const arrived = (0, node_crypto_1.randomUUID)();
        await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
            agent_world_js_1.COMPANY,
            arrived,
            '2100',
            'northstar.ledger:role.accrued_liability',
            'Arrived, not billed',
        ]);
        await f.write(agent_world_js_1.COMPANY, day, [
            ['1400', 'D', 30_000],
            ['3000', 'C', 30_000],
        ]);
        // From now on that account is stock's own, as setting stock up makes it.
        await w.pool.query('INSERT INTO platform.ledger_origin_accounts(tenant_id,environment_id,company_id,account_id) VALUES ($1,$2,$3,$4),($1,$2,$3,$5)', [w.tenantId, w.environmentId, agent_world_js_1.COMPANY, stock, arrived]);
        await w.pool.query('INSERT INTO platform.stock_accounting_companies(tenant_id,environment_id,company_id,asset_account,clearing_account,release_id) VALUES ($1,$2,$3,$4,$5,$6)', [w.tenantId, w.environmentId, agent_world_js_1.COMPANY, stock, arrived, w.releaseId]);
        await f.write(agent_world_js_1.COMPANY, day, [
            ['1010', 'D', 100_000],
            ['3000', 'C', 100_000],
        ]);
        const draft = await w.journal(day, 'Harbour dues', [
            ['6000', 'D', '20'],
            ['1000', 'C', '20'],
        ]);
        const paper = (0, node_crypto_1.randomUUID)();
        const own = (local) => `${monthly_books_world_js_1.NS}:field.custom_office_bill_${local}`;
        await g.done('custom_office_bill_create', {
            recordId: paper,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [own('name')]: 'Paint',
                [own('currency')]: 'CAD',
                [own('document_date')]: day,
            },
            relations: {
                [`${monthly_books_world_js_1.NS}:relation.custom_office_bill_supplier`]: supplier,
            },
        });
        await g.done('bookkeeping_bank_statement', {
            recordId: agent_world_js_1.COMPANY,
            expectedRevision: 1,
            arguments: {
                bankAccountId: '1010',
                currency: 'CAD',
                periodStart: day,
                periodEnd: new Date(Date.parse(last) - 86_400_000)
                    .toISOString()
                    .slice(0, 10),
                openingBalance: '0',
                closingBalance: '-7.50',
                statementCsv: `Date,Amount,Description\n${day},-7.50,Monthly fee\n`,
            },
        });
        const page = async (company = agent_world_js_1.COMPANY, actor = 'manager') => {
            const { status, html, text } = await w.visit(`${w.app.baseUrl}/?${new URLSearchParams({ surface: PAGE, record: company }).toString()}`, undefined, actor);
            strict_1.default.equal(status, 200, text.slice(0, 300));
            const at = html.indexOf('Before the harbour closes its month');
            const part = at < 0 ? '' : html.slice(at);
            return {
                rows: (0, books_gaps_world_js_1.cellsOf)(part).map((cells) => cells.join(' | ')),
                html,
                part,
            };
        };
        const listed = (actor) => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => (0, source_lists_js_1.readSourceView)(w.app.runtime.queryGateway, view, `${monthly_books_world_js_1.NS}:surface.custom_not_matched_with_the_bank_list`, 'All', agent_world_js_1.COMPANY));
        await t.test('each with its difference, each leading to where it is cured', async () => {
            const { rows, part } = await page();
            const has = (...words) => strict_1.default.ok(rows.some((row) => words.every((word) => row.includes(word))), `${words.join(', ')} is not in: ${rows.slice(0, 20).join('\n')}`);
            has('Harbour dues');
            has('Paint', 'Office bill');
            strict_1.default.ok(!rows.some((row) => row.includes('Rope |')), 'an issued bill is a draft');
            strict_1.default.match(part, new RegExp(`record=${draft}`, 'u'));
            strict_1.default.match(part, new RegExp(`record=${paper}`, 'u'));
            has('1010 Bank', 'On the statement', 'CAD -7.50');
            has('1010 Bank', 'In the books', 'CAD 1,000.00');
            has('What suppliers are owed', 'CAD 150.00', 'CAD 175.00', 'CAD -25.00', 'Open accounts of suppliers');
            has('Stock', 'CAD 0.00', 'CAD 300.00', 'CAD -300.00');
        });
        await t.test('it goes once it is cured', async () => {
            await g.done('bookkeeping_draft_ready', {
                recordId: draft,
                expectedRevision: 1,
            });
            strict_1.default.ok((await page()).rows.some((row) => row.includes('Harbour dues')), 'a ready journal is not in the books yet');
            await g.done('bookkeeping_draft_post', {
                recordId: draft,
                expectedRevision: 2,
            });
            strict_1.default.ok(!(await page()).rows.some((row) => row.includes('Harbour dues')));
            // The fee of the bank is booked, and matched on the page of the company.
            await g.posted(day, 'Bank fee', [
                ['6000', 'D', '7.5'],
                ['1010', 'C', '7.5'],
            ]);
            const fee = (await g.entries()).at(-1);
            strict_1.default.match(fee, /1010C750/u);
            const about = async () => (await page()).rows.filter((row) => row.startsWith('1010 Bank') && row.includes('7.50'));
            strict_1.default.equal((await about()).length, 2, 'both sides wait for a match');
            await g.done('bookkeeping_bank_match', {
                recordId: agent_world_js_1.COMPANY,
                expectedRevision: 1,
                arguments: {
                    bankAccountId: '1010',
                    pairs: `1=${fee.split(' ')[0]}:2`,
                    unmatch: '',
                },
            });
            strict_1.default.deepEqual(await about(), [], 'a matched line still waits');
        });
        await t.test('the same source is an ordinary list of its own', async () => {
            const read = await listed('manager');
            strict_1.default.deepEqual(read.rows
                .map(({ text }) => [
                text[standing_open_sources_js_1.BANK_LEFT.account],
                text[standing_open_sources_js_1.BANK_LEFT.amount],
            ])
                .sort(), [
                ['1000 Till', '-20.00 CAD'],
                ['1010 Bank', '1,000.00 CAD'],
            ].sort());
        });
        await t.test('without one list, each in turn: never another figure', async () => {
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: w.pool,
                gateway: w.app.runtime.queryGateway,
                run: (work) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => work(view)),
                company: agent_world_js_1.COMPANY,
            });
            strict_1.default.deepEqual([...asked].sort(), [
                'northstar.bank:source.not_matched',
                'northstar.owed:source.beside_the_books',
                'northstar.stockworth:source.beside_the_books',
                'northstar.unposted:source.papers',
            ]);
        });
        await t.test('another company, and who holds a part of the rights', async () => {
            const other = await f.company('SHED', 'Tool Shed');
            const theirs = await page(other);
            strict_1.default.ok(!/Harbour dues|Paint|150\.00|Monthly fee|1,000\.00/u.test(theirs.part), 'another company’s figures are on this page');
            await g.holds('buyer', null);
            const { rows } = await page(agent_world_js_1.COMPANY, 'buyer');
            strict_1.default.ok(rows.some((row) => row.includes('CAD -25.00')), rows.join('\n'));
            await g.holds('buyer', null, [
                `${monthly_books_world_js_1.NS}:permission.bookkeeping_report_read`,
                `${monthly_books_world_js_1.NS}:permission.bookkeeping_bank_reconcile`,
            ]);
            const { part } = await page(agent_world_js_1.COMPANY, 'buyer');
            strict_1.default.doesNotMatch(part, /-25\.00|-7\.50|300\.00/u);
            strict_1.default.match(part, /Not shown to you/u, 'a missing right is told as nothing');
            strict_1.default.match(part, /Paint/u);
            // The list of the bank follows the bank's own right to the end, and
            // the tick of who prepares the month: rows, or words, never an error.
            const RECONCILE = 'northstar.ledger:permission.bank_reconcile';
            await g.holds('buyer', agent_world_js_1.COMPANY, [RECONCILE]);
            await strict_1.default.rejects(listed('buyer'), { name: 'SemanticQueryPolicyDeniedError' }, 'a missing right of the bank is an error of the server');
            await g.holds('buyer', null, [RECONCILE]);
            const without = await page(agent_world_js_1.COMPANY, 'buyer');
            strict_1.default.match(without.part, /Not shown to you/u);
            strict_1.default.doesNotMatch(without.part, /1,000\.00/u);
            await g.holds('buyer', agent_world_js_1.COMPANY, [RECONCILE], ['prepares_month']);
            strict_1.default.deepEqual((await listed('buyer')).rows.map(({ text }) => text), (await listed('manager')).rows.map(({ text }) => text));
            // Every right, but in the other company alone.
            await g.holds('buyer', other);
            await strict_1.default.rejects(listed('buyer'), (error) => {
                strict_1.default.match(`${String(error.name)} ${String(error.message)} ${String(error.code)}`, /denied|not allow|refused|unavailable/iu);
                return true;
            });
        });
    });
});
