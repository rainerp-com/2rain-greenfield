"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-821 (estimate 120 s)
/**
 * IMPORT-BOOKS-1 on PostgreSQL, over the page's own forms: the moorings of a
 * harbour, a record type no code knows. Rows are pasted, one column for each
 * month; the total of the old list is typed; June again replaces June.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const mooring_rows_js_1 = require("../helpers/mooring-rows.js");
const MONTHS = Array.from({ length: 12 }, (_, at) => `2027-${String(at + 1).padStart(2, '0')}`);
const YEAR = [
    ['Place', ...MONTHS],
    ['A-1', ...MONTHS.map(() => '2,000.00')],
]
    .map((cells) => cells.join('\t'))
    .join('\n');
const total = `total:${(0, mooring_rows_js_1.field)('fee')}`;
(0, node_test_1.default)('rows pasted, typed and compared with their total, on a type nobody knows', async () => {
    await (0, file_import_world_js_1.withShop)(async (w) => {
        const { paste, keep, rows, sum } = (0, mooring_rows_js_1.rowsOf)(w);
        const list = await w.get(w.listPath(mooring_rows_js_1.LIST));
        strict_1.default.match(list.html, />Paste the moorings</u);
        const page = await w.get(w.importPath(mooring_rows_js_1.LIST));
        strict_1.default.equal(page.status, 200, (0, file_import_world_js_1.said)(page.html));
        strict_1.default.match((0, file_import_world_js_1.said)(page.html), /These columns, in this order: Place, Month, Fee/u);
        // The figures of the brief: twelve times 2,000.00 are 24,000.00.
        const wrong = await paste(YEAR, { [total]: '25,000.00' });
        strict_1.default.match((0, file_import_world_js_1.said)(wrong.html), /The rows add up to 24,000\.00 CAD, and the total you typed is 25,000\.00 CAD: 1,000\.00 CAD is missing\. Nothing is saved/u);
        strict_1.default.equal((0, file_import_world_js_1.hidden)(wrong.html, 'confirmToken'), undefined);
        const year = await paste(YEAR, { [total]: '24,000.00' });
        strict_1.default.match((0, file_import_world_js_1.said)(year.html), /Keep these moorings: 12 rows/u, (0, file_import_world_js_1.said)(year.html));
        strict_1.default.match((0, file_import_world_js_1.said)(year.html), /A-1 2027-06 2,000\.00/u);
        strict_1.default.equal(await sum(), 0, 'a check saved rows');
        const kept = await keep(year.html);
        strict_1.default.match((0, file_import_world_js_1.said)(kept.html), /Added 12 records/u, (0, file_import_world_js_1.said)(kept.html));
        strict_1.default.equal(await sum(), 24_000);
        // The same list again, also under another heading and without one.
        for (const again of [
            YEAR,
            YEAR.replaceAll('A-1', ' a-1 '),
            MONTHS.map((month) => `A-1\t${month}\t2000`).join('\n'),
        ]) {
            const seen = (0, file_import_world_js_1.said)((await paste(again)).html);
            strict_1.default.match(seen, /Nothing to add/u, seen);
            strict_1.default.match(seen, /not added again 12/u, seen);
        }
        // June again at 2,100.00: both amounts are read, then 24,100.00.
        const june = await paste('A-1\tJune 2027\t2,100.00', {
            style: 'dot',
            [total]: '2100',
        });
        strict_1.default.match((0, file_import_world_js_1.said)(june.html), /Fee 2,000\.00 Fee 2,100\.00/u, (0, file_import_world_js_1.said)(june.html));
        strict_1.default.equal(await sum(), 24_000);
        const changed = await keep(june.html);
        strict_1.default.match((0, file_import_world_js_1.said)(changed.html), /Changed 1 record/u, (0, file_import_world_js_1.said)(changed.html));
        strict_1.default.equal(await sum(), 24_100);
        strict_1.default.equal((await rows()).length, 12);
        // Sent once more: nothing changes, and nothing is added.
        const twice = await keep(june.html);
        strict_1.default.equal(twice.status, 409, (0, file_import_world_js_1.said)(twice.html));
        strict_1.default.equal(await sum(), 24_100);
        // What can be read two ways is asked or refused by its row.
        const asked = await paste('B-1\t2027-01\t1,200');
        strict_1.default.match(asked.html, /data-import-style|both|two ways|comma or the point/u, (0, file_import_world_js_1.said)(asked.html));
        strict_1.default.equal((0, file_import_world_js_1.hidden)(asked.html, 'confirmToken'), undefined);
        const month = (0, file_import_world_js_1.said)((await paste('B-1\tJan-27\t5.00')).html);
        strict_1.default.match(month, /can be read two ways/u, month);
        const both = (0, file_import_world_js_1.said)((await paste('B-1\t2027-01\t5.00\nB-1\tJanuary 2027\t6.00')).html);
        strict_1.default.match(both, /The same Place and Month as row 2/u, both);
        const four = (0, file_import_world_js_1.said)((await paste('B-1\t2027-01\t5.00\t7')).html);
        strict_1.default.match(four, /Pasted line 1 has 4 columns, not 3/u, four);
        strict_1.default.equal(await sum(), 24_100);
        // Taken back: what it made goes, what it changed is named and stays.
        const importId = /name="importId" value="([^"]+)"/u.exec(changed.html)?.[1];
        strict_1.default.ok(importId, (0, file_import_world_js_1.said)(changed.html));
        const back = (0, file_import_world_js_1.said)((await w.post(mooring_rows_js_1.LIST, { importAction: 'takeBack', importId })).html);
        strict_1.default.match(back, /Before that stood on it: Fee: 2,000\.00/u, back);
        strict_1.default.equal(await sum(), 24_100);
    }, (0, mooring_rows_js_1.harbour)());
});
