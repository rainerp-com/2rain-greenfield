"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const list_file_js_1 = require("../../packages/canonical-model/src/list-file.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const link_start_js_1 = require("../../packages/canonical-model/src/link-start.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const source_list_js_1 = require("../../packages/canonical-model/src/source-list.js");
const bank_file_designs_js_1 = require("../helpers/bank-file-designs.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
// BILL-CONTROL-1, point 4: a saved view of any list is a file.
const design = (0, monthly_books_designs_js_1.booksAuthored)((0, bank_file_designs_js_1.bankControl)());
const list = design.surfaces.find((s) => s.surfaceId === bank_file_designs_js_1.PAYMENTS)
    .list;
(0, node_test_1.default)('a day is written as chosen; an amount, a moment and a text stay as they are', () => {
    strict_1.default.deepEqual(list_file_js_1.LIST_FILE_DATES.map((form) => (0, list_file_js_1.fileDay)('2026-03-09', form)), [
        '2026-03-09',
        '20260309',
        '09.03.2026',
        '09/03/2026',
        '09-03-2026',
        '09032026',
        '03/09/2026',
    ]);
    for (const same of ['12.50', '2026-03-09T10:00:00Z', 'x 2026-03-09', ''])
        strict_1.default.equal((0, list_file_js_1.fileDay)(same, 'DD/MM/YYYY'), same);
});
(0, node_test_1.default)('another program reads the file as it is: no mark before it, numbers and days bare; only a text that could start a formula keeps its quote', () => {
    const f = (local) => `${monthly_books_designs_js_1.NS}:field.custom_office_payment_${local}`;
    const records = [
        {
            recordId: 'x',
            values: {
                [bank_file_designs_js_1.PAY_TO]: '=1+1',
                [f('amount')]: '12.50',
                [f('currency')]: 'CAD',
                [f('document_date')]: '2026-03-09',
                [f('name')]: 'Run, one',
            },
        },
    ];
    strict_1.default.equal((0, list_declaration_js_1.declaredListCsv)(list, records, (_r, _f, value) => String(value), bank_file_designs_js_1.FILE_VIEW), 'Pay to account,Amount,Currency,Document date,Name\r\n' +
        `'=1+1,12.50,CAD,09.03.2026,"Run, one"\r\n`);
    const less = [
        { recordId: 'y', values: { [bank_file_designs_js_1.PAY_TO]: '-12.5', [f('name')]: '+46 1' } },
    ];
    strict_1.default.match((0, list_declaration_js_1.declaredListCsv)(list, less, (_r, _f, value) => String(value), bank_file_designs_js_1.FILE_VIEW), /\r\n-12\.5,,,,'\+46 1\r\n$/u);
    strict_1.default.deepEqual(['=1', '+46 1', '-x', '@a', '-12.5', '12', 'a'].filter(list_declaration_js_1.startsFormula), ['=1', '+46 1', '-x', '@a']);
    // Every other view, and a list without one, is as it was.
    strict_1.default.match((0, list_declaration_js_1.declaredListCsv)(list, less, (_r, _f, value) => String(value), null), /^\uFEFF/u);
    strict_1.default.match((0, list_declaration_js_1.declaredListCsv)(list, records, (_r, _f, value) => String(value), null), /2026-03-09/u);
    strict_1.default.ok((0, list_file_js_1.writesFile)(list, bank_file_designs_js_1.FILE_VIEW));
    strict_1.default.ok(!(0, list_file_js_1.writesFile)(list, `${monthly_books_designs_js_1.NS}:list_view.custom_office_payment_list_all`));
});
(0, node_test_1.default)('a file over the rows of a company’s own query has the columns of its view and no other', () => {
    const f = (local) => `${monthly_books_designs_js_1.NS}:field.custom_office_payment_${local}`;
    const records = [
        { recordId: 'x', values: { [bank_file_designs_js_1.PAY_TO]: '7', [f('name')]: 'Run' } },
    ];
    const file = (viewId, more = {}) => (0, list_declaration_js_1.declaredListCsv)(list, records, (_r, _f, value) => String(value), viewId, new Set(), new Set(), more);
    const workedOut = {
        by: 'Payments to make',
        asAt: '2026-06-30T10:42:00.000Z',
    };
    // The page says beside the download whose program gave the rows.
    strict_1.default.equal(file(bank_file_designs_js_1.FILE_VIEW, { workedOut }), file(bank_file_designs_js_1.FILE_VIEW));
    strict_1.default.match(file(null, { workedOut }), /Worked out by/u);
});
(0, node_test_1.default)('a column a person hides on the page still stands in the file, so its gaps and quotes are still said', () => {
    const f = (local) => `${monthly_books_designs_js_1.NS}:field.custom_office_payment_${local}`;
    const page = (values, hide = true) => {
        const state = (0, list_declaration_js_1.readDeclaredListState)(list, new URL(`http://x/?view=${encodeURIComponent(bank_file_designs_js_1.FILE_VIEW)}`));
        const shown = (0, list_declaration_js_1.orderedColumns)(list, bank_file_designs_js_1.FILE_VIEW).flatMap((column) => column.field === bank_file_designs_js_1.PAY_TO ? [] : [column.columnId]);
        return (0, component_registry_js_1.renderDeclaredList)({
            base: new URLSearchParams(),
            coverage: {
                schemaVersion: 'v1',
                totalCount: 1,
                returnedCount: 1,
                effectivePageSize: 25,
                pageOffset: 0,
            },
            detailHref: () => null,
            exportLimit: null,
            list,
            now: new Date('2026-06-30T12:00:00Z'),
            present: (_r, _f, value) => String(value),
            progressWithheld: null,
            supplyWithheld: null,
            recordLabel: 'Payment',
            records: [{ recordId: 'x', values: { [f('name')]: 'Run', ...values } }],
            rowActionHref: () => null,
            selectionCell: null,
            state: { ...state, ...(hide && { shown }) },
        });
    };
    for (const hide of [false, true]) {
        strict_1.default.match(page({}, hide), /data-file-gaps>[^<]*Pay to account/u);
        strict_1.default.match(page({ [bank_file_designs_js_1.PAY_TO]: '=1' }, hide), /data-file-quotes>[^<]*Pay to account/u);
        strict_1.default.doesNotMatch(page({ [bank_file_designs_js_1.PAY_TO]: '7' }, hide), /data-file-gaps>[^<]*Pay to account/u);
    }
});
(0, node_test_1.default)('an address keeps a list to a hundred records at most, and to nothing that is no record', () => {
    const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const at = (query) => (0, list_declaration_js_1.readDeclaredListState)(list, new URL(`http://x/?${query}`));
    strict_1.default.deepEqual(at(`only=${id(1)},${id(2)},${id(1)},nonsense`).only, [
        id(1),
        id(2),
    ]);
    // Kept to nothing that is there: nothing, and never the whole list.
    for (const none of ['only=nonsense', 'only=', 'onlyTicked=yes'])
        strict_1.default.deepEqual(at(none).only, [list_declaration_js_1.NO_RECORD], none);
    strict_1.default.equal(at('view=all').only, undefined);
    strict_1.default.equal(at(`only=${Array.from({ length: 150 }, (_, n) => id(n)).join(',')}`).only
        ?.length, 100);
    const ticked = at(`onlyTicked=yes&recordId=${id(3)}&tick_${id(4)}=2`);
    strict_1.default.deepEqual(ticked.only, [id(3), id(4)]);
    strict_1.default.equal((0, list_declaration_js_1.declaredListParameters)(ticked, new URLSearchParams()).get('only'), `${id(3)},${id(4)}`);
    strict_1.default.equal((0, list_declaration_js_1.declaredListParameters)(ticked, new URLSearchParams(), {
        only: undefined,
    }).get('only'), null);
});
(0, node_test_1.default)('a form of a day nobody offers is no choice, and an older runtime refuses such a view', () => {
    strict_1.default.throws(() => (0, monthly_books_designs_js_1.booksAuthored)([...(0, bank_file_designs_js_1.bankControl)().slice(0, -5), (0, bank_file_designs_js_1.bankFile)('D.M.YY')]));
    strict_1.default.ok((0, list_file_js_1.surfacesWriteFiles)(design.surfaces));
    strict_1.default.ok(!(0, list_file_js_1.surfacesWriteFiles)((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()]).surfaces));
    strict_1.default.ok(list_file_js_1.LIST_FILE_SURFACE_READER > source_list_js_1.SOURCE_LIST_SURFACE_READER);
    strict_1.default.ok(Object.values(reader_rungs_js_1.SURFACE_READER_RUNGS).includes(list_file_js_1.LIST_FILE_SURFACE_READER));
    // The same of a bill that waits for a yes, or a line that is compared.
    strict_1.default.ok((0, move_approval_js_1.declaresApprovedIssue)(design));
    strict_1.default.ok(!(0, move_approval_js_1.declaresApprovedIssue)((0, monthly_books_designs_js_1.booksAuthored)([(0, monthly_books_designs_js_1.supplierTypes)()])));
    strict_1.default.ok(Object.values(reader_rungs_js_1.OPERATION_READER_RUNGS).includes(move_approval_js_1.APPROVED_ISSUE_OPERATION_READER));
});
(0, node_test_1.default)('only a line of text a company added to a payment starts by itself, no amount and no bill', () => {
    const model = (0, index_js_1.normalizeApplicationPackage)(design);
    const payment = `${monthly_books_designs_js_1.NS}:entity.custom_office_payment`;
    const f = (local) => `${monthly_books_designs_js_1.NS}:field.custom_office_payment_${local}`;
    strict_1.default.ok((0, link_start_js_1.textOfPayment)(model, payment, bank_file_designs_js_1.PAY_TO));
    for (const no of ['amount', 'number', 'name', 'currency'])
        strict_1.default.equal((0, link_start_js_1.textOfPayment)(model, payment, f(no)), no === 'name', no);
    strict_1.default.ok(!(0, link_start_js_1.textOfPayment)(model, `${monthly_books_designs_js_1.NS}:entity.custom_office_bill`, `${monthly_books_designs_js_1.NS}:field.custom_office_bill_name`));
});
(0, node_test_1.default)('a view that keeps rows out keeps out none of what one press made', () => {
    const narrow = {
        ...list,
        views: list.views.map((view) => view.viewId === bank_file_designs_js_1.FILE_VIEW
            ? {
                ...view,
                open: true,
                filters: [{ field: `${monthly_books_designs_js_1.NS}:field.x`, value: 'open' }],
                conditions: { kind: 'none' },
            }
            : view),
    };
    const only = ['00000000-0000-4000-8000-000000000001'];
    const all = (0, list_declaration_js_1.viewOf)(narrow, { only }, bank_file_designs_js_1.FILE_VIEW);
    strict_1.default.deepEqual(all.filters, []);
    strict_1.default.ok(!('open' in all) && !('conditions' in all));
    strict_1.default.deepEqual(all.file, (0, list_declaration_js_1.viewOf)(narrow, {}, bank_file_designs_js_1.FILE_VIEW).file);
    strict_1.default.equal((0, list_declaration_js_1.viewOf)(narrow, {}, bank_file_designs_js_1.FILE_VIEW).filters.length, 1);
});
