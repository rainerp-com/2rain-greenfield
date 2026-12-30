"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JOURNAL = void 0;
exports.pageFrom = pageFrom;
exports.entriesPage = entriesPage;
/**
 * BOOKS-IN-1: the page that takes a list of entries, as the Customize form offers
 * it. No database is needed, so a unit test may use it too.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const declare_file_import_js_1 = require("../../packages/customization/src/change-kinds/declare-file-import.js");
const as_drafted_js_1 = require("./as-drafted.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
exports.JOURNAL = 'bookkeeping_draft';
/** The page an offer starts with, as the form of Customize sends it back. */
function pageFrom(offer, more = {}, 
/** Columns after those it starts with. */
beside = []) {
    const { starts, entityId, step, columns } = offer;
    strict_1.default.ok(starts, `${entityId} starts with no page`);
    const label = (id) => columns.find((c) => c.column === id);
    return {
        kind: 'declareFileImport',
        entity: entityId,
        take: true,
        ...(step && {
            step: step.operationId,
            ...(step.kind && { stepKind: step.kind }),
        }),
        title: starts.title,
        buttonText: starts.button,
        columns: [...starts.columns.map(({ column }) => column), ...beside],
        names: starts
            .columns.flatMap(({ column, label: own }) => own ? [`${label(column).label} = ${own}`] : [])
            .join('\n'),
        ...(starts.columns.some(({ month }) => month) && {
            months: starts.columns.flatMap(({ column, month }) => month ? [column] : []),
        }),
        same: starts.same.columns,
        ifSame: starts.same.then,
        ...(starts.lines && { lineType: starts.lines.entityId }),
        ...(starts.sides && {
            sideAmount: starts.sides.amount,
            side: starts.sides.side,
        }),
        ...(starts.fixed && {
            every: starts.fixed
                .map(({ column, value }) => `${label(column).label} = ${label(column).options.find(({ optionId }) => optionId === value).label}`)
                .join('\n'),
        }),
        ...more,
    };
}
function entriesPage(chain = [], more = {}, beside = []) {
    const authored = (0, monthly_books_designs_js_1.booksAuthored)(chain);
    const offer = (0, declare_file_import_js_1.fileImportOffers)(authored).find((one) => one.entityId === monthly_books_designs_js_1.DRAFT && one.step && !one.page);
    strict_1.default.ok(offer, 'journals take no list');
    return (0, as_drafted_js_1.asDrafted)(authored, pageFrom(offer, more, beside));
}
