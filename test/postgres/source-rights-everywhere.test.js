"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-699 (estimate 600 s)
/**
 * BOOKS-REPORT-1, BATCH-283-NOTES 54: over every source there is and every
 * column of it, one right after the other is taken away, in a company with
 * supplier bills, payments and jobs in its books, and in a shop with lots.
 * Nobody reads another figure without a word. Before the cure a line on "Customer or
 * supplier" counted 0.00 for who may not read the bills.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const books_sources_js_1 = require("../../packages/canonical-model/src/books-sources.js");
const stock_sources_js_1 = require("../../packages/canonical-model/src/stock-sources.js");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const source_list_js_1 = require("../../packages/canonical-model/src/source-list.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const own_stock_world_js_1 = require("../helpers/own-stock-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const source_rights_js_1 = require("../helpers/source-rights.js");
const JOB = `${monthly_books_world_js_1.NS}:entity.custom_project`;
const JOBS = [
    {
        kind: 'addRecordType',
        label: 'Project',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'declareJournalCostObject',
        entityId: JOB,
        scope: 'line',
        relationId: `${monthly_books_world_js_1.NS}:relation.custom_journal_project`,
        operationId: `${monthly_books_world_js_1.NS}:operation.bookkeeping_draft_post`,
    },
];
(0, node_test_1.default)('no right that goes changes a figure of the books without a word', { timeout: 1_200_000 }, async () => {
    // An item's cost is told where something brings goods in at one.
    const chain = [(0, monthly_books_world_js_1.supplierTypes)(), ...JOBS, ...(0, part_for_record_designs_js_1.supplyChanges)((0, monthly_books_world_js_1.baseAuthored)())];
    await (0, monthly_books_world_js_1.withMonthlyBooks)('source-rights', chain, async (w) => {
        const supplier = await w.supplier('Supplier A');
        const paint = await w.bill(supplier, 'Paint', '150');
        // CASH-BASIS-1: half of it is paid, so that there is something to follow.
        const payment = (0, node_crypto_1.randomUUID)();
        const own = (local) => `${monthly_books_world_js_1.NS}:field.custom_office_payment_${local}`;
        const pays = await w.world.invoke('custom_office_payment_create', {
            recordId: payment,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [own('name')]: 'Half',
                [own('currency')]: 'CAD',
                [own('document_date')]: new Date().toISOString().slice(0, 10),
                [own('amount')]: '75',
            },
            relations: {
                [`${monthly_books_world_js_1.NS}:relation.custom_office_payment_supplier`]: supplier,
            },
        });
        strict_1.default.equal(pays.outcome, 'succeeded', JSON.stringify(pays));
        await w.issue('custom_office_payment', payment, w.accounts.get(`${agent_world_js_1.COMPANY} 1010`));
        const used = await w.world.invoke('custom_office_allocation_create', {
            recordId: payment,
            expectedRevision: 2,
            arguments: {
                lines: [{ applicationId: (0, node_crypto_1.randomUUID)(), target: paint, amount: '75' }],
            },
        });
        strict_1.default.equal(used.outcome, 'succeeded', JSON.stringify(used));
        const job = (0, node_crypto_1.randomUUID)();
        const made = await w.world.invoke('custom_project_create', {
            recordId: job,
            legalEntityId: agent_world_js_1.COMPANY,
            relations: {},
            values: { [`${monthly_books_world_js_1.NS}:field.custom_project_name`]: 'Tower 12' },
        });
        strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
        const line = (code, side, amount, of) => ({
            accountId: w.accounts.get(`${agent_world_js_1.COMPANY} ${code}`),
            side,
            amount,
            ...(of && {
                costObject: {
                    dimensionId: 'costObject',
                    entityId: JOB,
                    recordId: of,
                },
            }),
        });
        // The books ask who posts before they take a job.
        const principal = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve(view.principalId));
        await w.asOwner(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)
           FROM set_config('north_star.principal_id',$6,true)`, [
            w.releaseId,
            agent_world_js_1.COMPANY,
            JSON.stringify({ civil: (0, monthly_books_world_js_1.firstOf)(-1) }),
            JSON.stringify([
                line('6000', 'D', 80_00, job),
                line('6100', 'D', 5_00),
                line('1010', 'C', 85_00),
            ]),
            { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
            principal,
        ]);
        const { wrong, taken, seen } = await (0, source_rights_js_1.everyColumnToldTruly)({
            runtime: w.app.runtime,
            pool: w.pool,
            authored: (0, monthly_books_world_js_1.booksAuthored)(chain),
            company: agent_world_js_1.COMPANY,
        });
        strict_1.default.deepEqual(wrong, [], 'a figure changed without a word');
        const lines = seen.get('northstar.ledger:source.posted_lines') ?? [];
        for (const column of ['party', 'job', 'from'])
            strict_1.default.ok(lines.includes(books_sources_js_1.BOOKS_COLUMNS[column]), column);
        // CASH-BASIS-1: both sources by when it was paid, with every name in them.
        const whenPaid = seen.get('northstar.ledger:source.when_paid') ?? [];
        for (const column of [
            'party',
            'job',
            'from',
            'paper',
            'paidBy',
            'paidByType',
        ])
            strict_1.default.ok(whenPaid.includes(books_sources_js_1.BOOKS_COLUMNS[column]), column);
        const why = seen.get('northstar.ledger:source.why_when_paid') ?? [];
        for (const column of ['party', 'from', 'paper'])
            strict_1.default.ok(why.includes(books_sources_js_1.BOOKS_COLUMNS[column]), column);
        strict_1.default.ok(taken > 20, String(taken));
    });
});
/** A list over what the stock engine knows now, with every column it offers. */
const listOver = (sourceId, label) => {
    const source = (0, engine_sources_js_1.engineCatalogue)((0, monthly_books_world_js_1.baseAuthored)()).sources.get(sourceId);
    return {
        kind: 'saveListView',
        surface: sourceId,
        listLabel: label,
        label: 'All',
        columns: (0, source_list_js_1.offeredSourceColumns)(source).map(({ columnId }) => columnId),
        sort: [],
        filters: [],
    };
};
const STOCK_LISTS = [
    listOver('northstar.stock:source.lots_now', 'Lots there now'),
    listOver('northstar.stock:source.free_now', 'Free at each place'),
];
(0, node_test_1.default)('no right that goes changes a figure of stock without a word', { timeout: 1_200_000 }, async () => {
    const design = (0, own_stock_world_js_1.ownStockDesign)(STOCK_LISTS);
    await (0, own_stock_world_js_1.withOwnStock)('stock-rights', design, async (w) => {
        const filter = await w.item('FILTER', {
            tracking: `${monthly_books_world_js_1.NS}:option.item_tracking_batch`,
        });
        await w.arrives(filter, [['F-1', '12', '4.9']]);
        const { wrong, taken, seen } = await (0, source_rights_js_1.everyColumnToldTruly)({
            runtime: w.runtime,
            pool: w.pool,
            authored: design,
            company: agent_world_js_1.COMPANY,
        });
        strict_1.default.deepEqual(wrong, [], 'a figure changed without a word');
        const lots = seen.get('northstar.stock:source.lots_now') ?? [];
        strict_1.default.ok(lots.includes(stock_sources_js_1.STOCK_COLUMNS.number));
        strict_1.default.ok(taken > 20, String(taken));
        // The same of a list, which reads one row for each lot or place.
        const { asked } = await (0, one_list_away_js_1.oneListAway)({
            admin: w.pool,
            gateway: w.runtime.queryGateway,
            run: (work) => w.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => work(view)),
            company: agent_world_js_1.COMPANY,
        });
        strict_1.default.deepEqual([...asked].sort(), STOCK_LISTS.map(({ surface }) => surface).sort());
    });
});
