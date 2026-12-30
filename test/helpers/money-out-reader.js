"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.moneyOutAsked = void 0;
/** The reading half of `money-out-engine.ts`: one statement, no rights asked. */
const meter_readings_js_1 = require("../../packages/postgres-provider/src/meter-readings.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const money_out_engine_js_1 = require("./money-out-engine.js");
/** How often the reader was asked, for the test that counts. */
exports.moneyOutAsked = { source: 0, shown: 0 };
(0, engine_source_reads_js_1.registerEngineSourceReader)({
    provider: money_out_engine_js_1.MONEY_OUT_PROVIDER,
    figure: ({ storage, companies }, figureId) => {
        const [{ company, day }] = companies;
        const at = (0, meter_readings_js_1.dueStorage)(storage, money_out_engine_js_1.OUT_TYPES.bills);
        const fields = money_out_engine_js_1.OUT_FIELDS.bills;
        return Promise.resolve(figureId === money_out_engine_js_1.BILL_LATE
            ? {
                kind: 'statement',
                text: `SELECT r.${at.id} AS row_id, ($2::date - r.${at.column(fields.due)}::date) AS late
                     FROM ${at.table} r WHERE ${at.live('r')} AND r.${at.column(fields.due)} IS NOT NULL`,
                values: [company, day],
                columns: { late: money_out_engine_js_1.BILL_LATE },
            }
            : {
                kind: 'statement',
                text: `SELECT r.${at.id} AS row_id, (r.${at.column(fields.left)}::numeric * 2)::text AS twice, 'CAD' AS currency
                     FROM ${at.table} r WHERE ${at.live('r')}`,
                values: [company],
                columns: { twice: money_out_engine_js_1.BILL_TWICE, currency: money_out_engine_js_1.BILL_TWICE_IN },
            });
    },
    shownFigure: (_at, _figureId, records) => Promise.resolve(new Map(records.map(({ recordId }) => [
        recordId,
        { [money_out_engine_js_1.BILL_SAID]: `Bill ${recordId}` },
    ]))),
    source: async ({ storage, companies, hidden }, _sourceId, partIds, only) => {
        exports.moneyOutAsked.source += 1;
        const [{ company, day }] = companies;
        const values = [company, day];
        const ids = only?.by?.values.map((one) => one.split(' ')[1]);
        if (ids)
            values.push(ids);
        const parts = ['bills', 'hires'].filter((part) => partIds.includes(money_out_engine_js_1.OUT_PARTS[part]));
        const text = parts
            .map((part) => {
            const at = (0, meter_readings_js_1.dueStorage)(storage, money_out_engine_js_1.OUT_TYPES[part]);
            const fields = money_out_engine_js_1.OUT_FIELDS[part];
            const due = `r.${at.column(fields.due)}::date`;
            return `SELECT r.${at.id}::text AS row_id, '${money_out_engine_js_1.OUT_TYPES[part]} ' || r.${at.id}::text AS record,
            ${hidden.has(fields.name) ? 'NULL::text' : `r.${at.column(fields.name)}::text`} AS name,
            '${money_out_engine_js_1.OUT_PARTS[part]}'::text AS kind, ${due} AS due, ($2::date - ${due}) AS late,
            r.${at.column(fields.left)}::text AS amount,
            ${'currency' in fields ? `r.${at.column(fields.currency)}::text` : `'CAD'::text`} AS currency,
            ${part === 'bills'} AS asked
       FROM ${at.table} r WHERE ${at.live('r')}${ids ? ` AND r.${at.id} = ANY($3::uuid[])` : ''}`;
        })
            .join('\nUNION ALL\n');
        return {
            kind: 'statement',
            text,
            values,
            columns: {
                record: money_out_engine_js_1.OUT.record,
                name: money_out_engine_js_1.OUT.name,
                kind: money_out_engine_js_1.OUT.kind,
                due: money_out_engine_js_1.OUT.due,
                late: money_out_engine_js_1.OUT.late,
                amount: money_out_engine_js_1.OUT.left,
                currency: money_out_engine_js_1.OUT.currency,
                asked: money_out_engine_js_1.OUT.asked,
            },
        };
    },
    shown: async (_at, _sourceId, rows) => {
        exports.moneyOutAsked.shown += 1;
        return new Map(rows.map(({ rowId, values }) => [
            rowId,
            {
                [money_out_engine_js_1.OUT.said]: `${values[money_out_engine_js_1.OUT.name] ?? 'It'} is shown`,
                // Not a column of one page: it must not replace what was read.
                [money_out_engine_js_1.OUT.due]: '1999-01-01',
            },
        ]));
    },
});
