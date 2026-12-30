"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.corpusTables = corpusTables;
const build_js_1 = require("./build.js");
const EPOCH_1900 = Date.UTC(1899, 11, 30);
function serialToIso(serial) {
    const days = Number.parseInt(serial, 10);
    return new Date(EPOCH_1900 + days * 86_400_000).toISOString().slice(0, 10);
}
function workbookCell(cell) {
    if (cell === null || cell === undefined || cell === '')
        return { kind: 'empty' };
    if (typeof cell === 'string')
        return { kind: 'text', text: cell };
    if ('f' in cell)
        return { kind: 'number', text: cell.v };
    if (cell.fmt === 'date')
        return { kind: 'date', iso: serialToIso(cell.n) };
    return { kind: 'number', text: cell.n };
}
function textCell(text) {
    return text === '' ? { kind: 'empty' } : { kind: 'text', text };
}
/** Every CSV and worksheet table of the corpus with its gold answer. */
function corpusTables() {
    const out = [];
    for (const source of build_js_1.BUSINESSES) {
        const gold = source.gold;
        for (const tableGold of gold.tables) {
            const file = source.files.find((entry) => entry.path === tableGold.file);
            if (file === undefined)
                continue;
            const { spec } = file;
            let table = null;
            if (spec.format === 'csv') {
                table = {
                    sheet: tableGold.file,
                    headerRow: null,
                    rows: spec.rows.map((cells, index) => ({
                        row: index + 1,
                        cells: cells.map(textCell),
                    })),
                };
            }
            else if (spec.format === 'xlsx') {
                const sheet = spec.sheets.find((entry) => entry.name === tableGold.sheet);
                if (sheet === undefined)
                    continue;
                table = {
                    sheet: sheet.name,
                    headerRow: null,
                    rows: sheet.rows.map((cells, index) => ({
                        row: index + 1,
                        cells: cells.map(workbookCell),
                    })),
                };
            }
            if (table !== null)
                out.push({ business: gold.business, gold: tableGold, table });
        }
    }
    return out;
}
