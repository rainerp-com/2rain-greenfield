"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.wronglyTold = wronglyTold;
exports.everyColumnToldTruly = everyColumnToldTruly;
/**
 * BATCH-283-NOTES 54: one general test instead of one hole at a time. For every
 * source of the catalogue and every column of it, a person who may read
 * everything runs a report; then each right to a list is taken away in turn and
 * the same report runs again. Either the figures are the same, or the column
 * reads "Not shown to you" with its figures whole, or the report is refused in
 * words, or it says that a part is missing. Never another figure without a word.
 * It knows no engine: a new source is in it by itself.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const pg_1 = __importDefault(require("pg"));
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const record_sources_js_1 = require("../../packages/canonical-model/src/record-sources.js");
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const charge_so_far_js_1 = require("../../packages/postgres-provider/src/charge-so-far.js");
const source_report_run_js_1 = require("../../packages/postgres-provider/src/source-report-run.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const NOT_SHOWN = 'Not shown to you';
const AT_ONCE = 6;
const figuresOf = ({ columns }) => [
    source_report_js_1.ROWS_COLUMN,
    ...columns
        .filter((c) => c.adds)
        .slice(0, 5)
        .map((c) => c.columnId),
];
const byOne = (source, { columnId }) => ({
    sourceId: source.sourceId,
    // CASH-BASIS-1: what a source asks of every report, answered one way.
    ...(source.chooses && {
        chosen: source.chooses.map(({ choiceId, options }) => ({
            choiceId,
            optionId: options[0].optionId,
        })),
    }),
    rows: { kind: 'by', columns: [{ columnId }] },
    figures: figuresOf(source).map((id) => ({
        columnId: id,
        label: id,
        show: 'net',
    })),
    total: 'Total',
    csv: false,
});
/** A cell in one word; `null`: it is kept from the person, and says so. */
const cellsOf = (row) => row.cells
    .flat()
    .map((cell) => cell.hidden
    ? null
    : JSON.stringify([
        cell.unknown,
        cell.amounts
            .map(({ value, per }) => `${value} ${String(per)}`)
            .toSorted(),
    ]));
const total = (rows) => rows.find(({ kind }) => kind === 'total');
/** Null, or what is told wrongly once a right is gone. */
function wronglyTold(whole, now, kept) {
    if ('refused' in now || 'refused' in whole)
        return null;
    if (now.said.includes(engine_sources_js_1.NOT_ALL_COUNTED))
        return null;
    const same = (a, b) => {
        const [was, is] = [a, b].map((row) => (row ? cellsOf(row) : []));
        return (was.length === is.length &&
            is.every((cell, i) => cell === null || cell === was[i]));
    };
    if (!same(total(whole.rows), total(now.rows)))
        return 'the whole is another figure';
    const groups = now.rows.filter(({ kind }) => kind !== 'total');
    if (kept)
        return groups.every((row) => row.keys[0] === NOT_SHOWN)
            ? null
            : 'a column that is kept is told';
    const before = whole.rows.filter(({ kind }) => kind !== 'total');
    if (groups.length !== before.length)
        return 'other rows than before';
    for (const row of groups) {
        const was = before.find(({ keys }) => keys[0] === row.keys[0]);
        if (!was)
            return `a row “${String(row.keys[0])}” that was not there`;
        if (!same(was, row))
            return `“${String(row.keys[0])}” is another figure`;
    }
    return null;
}
async function everyColumnToldTruly({ runtime, pool, authored, company, }) {
    const definition = (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
    const sources = (0, engine_sources_js_1.engineSourceIndex)(definition);
    const { tenantId } = runtime.identity;
    // The reports read as the application does, never as the owner of the tables.
    const { host, port, database } = pool.options;
    const read = new pg_1.default.Pool({
        ...(host && { host }),
        ...(port && { port }),
        ...(database && { database }),
        user: 'north_star_runtime',
        max: AT_ONCE,
    });
    try {
        return await everyColumn();
    }
    finally {
        await read.end();
    }
    async function everyColumn() {
        const told = (source, column) => runtime.entry.run(MANAGER, async (view) => {
            const queries = runtime.queryGateway;
            const ask = queries.askRests(view, company);
            const kept = column.rests ? !(await ask(column.rests)) : false;
            const answer = await (0, source_report_run_js_1.runSourceReport)({
                pool: read,
                view,
                company,
                storage: () => (0, charge_so_far_js_1.storageOf)(read, view),
                ask,
                queries,
                remaining: () => 60_000,
                groups: 100_000,
            }, { choices: byOne(source, column), source }, source.speaksOf === 'now'
                ? {}
                : { from: '2000-01-01', through: '2100-01-01' });
            return {
                kept,
                told: (answer.kind === 'source'
                    ? { rows: answer.parts.flatMap((p) => p.rows), said: answer.said }
                    : { refused: answer.kind }),
            };
        });
        // What a person who may read everything is told.
        const wholes = [];
        for (const { sourceId } of sources.names) {
            const source = sources.of(sourceId);
            if (!source)
                continue;
            // A list of the company is read by one reader for all: of the fields it
            // reaches by one way of links, one stands for the others.
            const ways = new Set();
            const asked = source.columns.filter((c) => {
                if ((0, source_report_js_1.isFigureColumn)(c))
                    return false;
                if (!sources.ofCompany(sourceId))
                    return true;
                const way = (0, record_sources_js_1.recordColumnPath)(c.columnId).via.join(' ');
                return !ways.has(way) && Boolean(ways.add(way));
            });
            for (const column of asked) {
                const first = await told(source, column).catch((error) => {
                    throw new Error(`${sourceId} by ${column.columnId}: ${String(error)}`);
                });
                strict_1.default.equal(first.kept, false, `${column.columnId} is kept from a manager`);
                if (!('refused' in first.told) && first.told.rows.length)
                    wholes.push({ source, column, told: first.told });
            }
        }
        const lists = new Set((definition.queries ?? [])
            .filter((q) => ['list', 'get'].includes(String(q.queryType)))
            .map((q) => String(q.permission?.targetId)));
        const epoch = () => pool.query('UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE tenant_id=$1', [tenantId]);
        const wrong = [];
        let taken = 0;
        for (const permission of lists) {
            const { rows } = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
        WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL RETURNING revoked_at::text AS at`, [tenantId, permission]);
            if (!rows.length)
                continue;
            await epoch();
            taken += 1;
            const left = [...wholes];
            await Promise.all(Array.from({ length: AT_ONCE }, async () => {
                for (;;) {
                    const one = left.pop();
                    if (!one)
                        return;
                    const { source, column, told: whole } = one;
                    const now = await told(source, column);
                    const found = wronglyTold(whole, now.told, now.kept);
                    if (found)
                        wrong.push(`${source.sourceId} by ${column.columnId} without ${permission}: ${found}`);
                }
            }));
            await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
        WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at::text=ANY($3)`, [tenantId, permission, rows.map(({ at }) => at)]);
            await epoch();
        }
        return {
            wrong: wrong.toSorted(),
            taken,
            /** The columns that had rows, by source. */
            seen: new Map(wholes.map(({ source }) => [
                source.sourceId,
                wholes
                    .filter((one) => one.source === source)
                    .map(({ column }) => column.columnId),
            ])),
        };
    }
}
