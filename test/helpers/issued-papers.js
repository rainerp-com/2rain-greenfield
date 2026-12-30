"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.papersNotSent = exports.NOTES_WITH_SENDING = exports.NOTE_SENT = exports.PAPERS_LIST = void 0;
exports.issuedPapersApplication = issuedPapersApplication;
/**
 * SOURCES-MORE-1: the design of the open-item fixture with the lists that took
 * the place of the old "Sent" column and its filter: the papers that were
 * issued, and "Sent" as a column a company chose on the list of one type.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_host_fixture_js_1 = require("./line-host-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const source_lists_js_1 = require("./source-lists.js");
const NS = 'northstar.app:';
exports.PAPERS_LIST = `${NS}surface.custom_issued_papers_list`;
exports.NOTE_SENT = (0, index_js_1.paperFigureId)(open_item_fixture_js_1.NOTE);
/** The view of the paper's own list with “Sent” as a chosen column. */
exports.NOTES_WITH_SENDING = `${NS}list_view.custom_custom_fee_note_list_with_sending`;
function issuedPapersApplication(options = {}, 
/** BUTTON-ACTS-2: what the company places on its pages. */
place) {
    const fixture = (0, open_item_fixture_js_1.openItemAuthored)(options);
    const base = fixture.authored;
    const listed = (0, line_host_fixture_js_1.applied)(base, [
        (0, source_lists_js_1.readyList)(index_js_1.PAPERS_SOURCE)(base),
        {
            kind: 'saveListView',
            surface: `${NS}surface.custom_fee_note_list`,
            label: 'With sending',
            columns: [`${NS}list_column.custom_fee_note_list_name`, exports.NOTE_SENT],
            sort: [],
            filters: [],
        },
    ]);
    const authored = { ...listed, package: base.package };
    place?.(authored);
    return (0, open_item_fixture_js_1.applicationFromFixture)({ ...fixture, authored });
}
/** The issued papers of one company that nobody marked as sent, by record. */
const papersNotSent = async (runtime, view, company) => {
    const { rows, total } = await (0, source_lists_js_1.readSourceView)(runtime.queryGateway, view, exports.PAPERS_LIST, 'Issued, not sent', company);
    if (total !== rows.length)
        throw new Error(`${String(total)} counted, ${String(rows.length)} read`);
    return rows.map(({ recordId }) => recordId);
};
exports.papersNotSent = papersNotSent;
