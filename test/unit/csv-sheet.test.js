"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LEDGER-FILE-1: how a cell of a file is written. Everything is invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const report_csv_cell_js_1 = require("../../packages/runtime/src/report-csv-cell.js");
(0, node_test_1.default)('a cell never starts a formula, and a negative amount stays a number', () => {
    for (const text of ['=A1', '+1x', '-x', '@x', '\tx', '-', '-1.', '-1+2'])
        strict_1.default.equal((0, list_declaration_js_1.csvCell)(text), `'${text}`, `${JSON.stringify(text)} could become a formula`);
    // `csvCell` alone takes every cell for text; `csvSheet` knows a figure.
    strict_1.default.equal((0, list_declaration_js_1.csvCell)('-5.00'), "'-5.00");
    strict_1.default.equal((0, list_declaration_js_1.csvSheet)([
        ['-5.00', '0.00', '12', '=1+1', '-1+2', '2026-01-31', 'a, "b"'],
        ['+7.00', '-5.00\n', '1,234.50'],
    ]), `-5.00,0.00,12,'=1+1,'-1+2,2026-01-31,"a, ""b"""\r\n'+7.00,"'-5.00\n","1,234.50"\r\n`);
});
(0, node_test_1.default)('EXCEL-IN-1: a row that is given back runs nothing, and is read again as it was', () => {
    for (const text of [
        '=HYPERLINK("http://example.test/?"&A2,"open")',
        '+1 555 0100',
        '@home',
        '-1+2',
        ' =A1',
        '\t=A1',
        "'=A1",
        "''+1",
    ]) {
        const line = (0, report_csv_cell_js_1.givenBackLine)([text]);
        strict_1.default.ok(line.startsWith(`"'`), `${JSON.stringify(text)} could run`);
        const cell = line.slice(1, -1).replaceAll('""', '"');
        strict_1.default.equal((0, report_csv_cell_js_1.givenBackCell)(cell), text);
    }
    for (const text of ['-5.25', '-1,234.50', '7', '', "o'clock", "'quoted'"]) {
        strict_1.default.equal((0, report_csv_cell_js_1.givenBackLine)([text]), `"${text}"`);
        strict_1.default.equal((0, report_csv_cell_js_1.givenBackCell)(text), text);
    }
});
(0, node_test_1.default)('the whole ledger is offered nowhere until the shared act carries it', () => {
    for (const root of ['pilot-composition-root.ts', 'composition-root.ts'])
        strict_1.default.doesNotMatch((0, node_fs_1.readFileSync)(`apps/api/src/${root}`, 'utf8'), /ledgerFiles/u);
});
