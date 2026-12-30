"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.reportRows = exports.pickListReport = exports.lotsReport = exports.STOCK_LIST = exports.booksReportUrl = exports.sourceReportUrl = exports.cashFlowReport = void 0;
exports.sentForm = sentForm;
exports.sourceReportPatch = sourceReportPatch;
exports.servedWith = servedWith;
/**
 * BOOKS-REPORT-1: a report over what an engine lists, made the way a person
 * makes it: the form is drawn, sent as a browser sends it, and drafted. A
 * ready-made report is opened from its link; nothing is written past the form.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const customize_source_report_js_1 = require("../../apps/web/src/customize-source-report.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const visible_text_js_1 = require("./visible-text.js");
const plain = (text) => text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
const of = (tag, name) => new RegExp(` ${name}="([^"]*)"`, 'u').exec(tag)?.[1];
/** What a browser sends for a form as it was drawn. */
function sentForm(html) {
    const form = {};
    for (const [tag] of html.matchAll(/<input[^>]*>/gu)) {
        const box = of(tag, 'type') === 'checkbox';
        if (!box || tag.includes(' checked'))
            form[of(tag, 'name')] = box ? 'on' : plain(of(tag, 'value') ?? '');
    }
    for (const [all] of html.matchAll(/<select[\s\S]*?<\/select>/gu))
        form[of(all, 'name')] = plain(/<option value="([^"]*)" selected/u.exec(all)?.[1] ??
            /<option value="([^"]*)"/u.exec(all)?.[1] ??
            '');
    return form;
}
/** The change that adds a report beside `list`: from a ready-made one, or from
 * an empty form of `reads`, with what a person fills in. */
function sourceReportPatch(authored, list, start, filled = {}) {
    const targets = (0, index_js_1.sourceReportTargets)(authored);
    const host = targets.hosts.find((one) => one.source.listSurfaceId === list);
    strict_1.default.ok(host, `${list} takes no report`);
    const ready = 'ready' in start
        ? index_js_1.READY_SOURCE_REPORTS.find((one) => one.id === start.ready)
        : undefined;
    const reads = 'reads' in start ? start.reads : ready?.choices.sourceId;
    const source = targets.sources.of(reads ?? '');
    strict_1.default.ok(source, `${String(reads)} is not offered`);
    return (0, customize_source_report_js_1.sourceReportSubmission)(targets, {
        ...sentForm((0, customize_source_report_js_1.sourceReportEditor)(host, source, {
            label: ready?.label ?? '',
            choices: ready?.choices,
        })),
        ...filled,
    });
}
const JOURNALS = 'northstar.app:surface.bookkeeping_draft_list';
/** The ready-made cash flow statement, beside the journal drafts. */
const cashFlowReport = () => sourceReportPatch((0, monthly_books_designs_js_1.baseAuthored)(), JOURNALS, { ready: 'cash_flow' });
exports.cashFlowReport = cashFlowReport;
/** The address of a report beside `list`, for one company and what is asked. */
const sourceReportUrl = (baseUrl, report, list, company, asked = {}) => `${baseUrl}/?${new URLSearchParams({
    surface: String(report.reportId).replace(':report.custom_', ':surface.custom_report_'),
    [`${list.replace(':surface.', ':parameter.')}_legal_entity_scope`]: company,
    ...asked,
}).toString()}`;
exports.sourceReportUrl = sourceReportUrl;
const booksReportUrl = (baseUrl, report, company, asked = {}) => (0, exports.sourceReportUrl)(baseUrl, report, JOURNALS, company, asked);
exports.booksReportUrl = booksReportUrl;
exports.STOCK_LIST = 'northstar.app:surface.item_stock_list';
/** The ready-made "Lots that run out soon", beside the list of stock. */
const lotsReport = () => sourceReportPatch((0, monthly_books_designs_js_1.baseAuthored)(), exports.STOCK_LIST, { ready: 'lots_running_out' });
exports.lotsReport = lotsReport;
/** The ready-made "Pick list", beside the list of stock. */
const pickListReport = () => sourceReportPatch((0, monthly_books_designs_js_1.baseAuthored)(), exports.STOCK_LIST, { ready: 'pick_list' });
exports.pickListReport = pickListReport;
/** The rows of a report's tables as a person reads them, headings left out. */
const reportRows = (html) => [...html.matchAll(/<tr[^>]*data-report-line[^>]*>([\s\S]*?)<\/tr>/gu)].map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, cell]) => (0, visible_text_js_1.withoutTags)(cell).trim()));
exports.reportRows = reportRows;
/** The shipped application with these reports, as one installed release. */
function servedWith(...reports) {
    const authored = (0, monthly_books_designs_js_1.booksAuthored)(reports);
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
}
