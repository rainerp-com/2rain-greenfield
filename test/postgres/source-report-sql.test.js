"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-242 (estimate 15 s)
/**
 * BOOKS-REPORT-1: a report is added up twice in this program: by the database
 * for a source that answers with a statement, and over rows for one that
 * answers with rows. Three hundred made-up reports over made-up rows hold the
 * two against each other: same lines, same sums to the last digit, same
 * entries that nobody could sort.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const condition_js_1 = require("../../packages/canonical-model/src/condition.js");
const source_condition_js_1 = require("../../packages/canonical-model/src/source-condition.js");
const source_report_read_js_1 = require("../../packages/canonical-model/src/source-report-read.js");
const source_report_sql_js_1 = require("../../packages/postgres-provider/src/source-report-sql.js");
const source_report_rows_js_1 = require("../helpers/source-report-rows.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'invented.yard:column.';
const names = ['bundle', 'day', 'kind', 'place', 'unit', 'back', 'amount'];
const source = {
    sourceId: 'invented.yard:source.moves',
    label: 'Moves',
    row: 'one move',
    columns: [
        { columnId: `${NS}bundle`, label: 'Slip', value: { kind: 'text' } },
        {
            columnId: `${NS}day`,
            label: 'Day',
            value: { kind: 'date' },
            empty: true,
        },
        {
            columnId: `${NS}kind`,
            label: 'Kind',
            value: { kind: 'text' },
            empty: true,
        },
        {
            columnId: `${NS}place`,
            label: 'Place',
            value: { kind: 'text' },
            empty: true,
        },
        {
            columnId: `${NS}unit`,
            label: 'Unit',
            value: { kind: 'text' },
            empty: true,
        },
        { columnId: `${NS}back`, label: 'Taken back', value: { kind: 'yesNo' } },
        {
            columnId: `${NS}amount`,
            label: 'Amount',
            value: { kind: 'quantity', unit: { columnId: `${NS}unit` } },
            adds: true,
            empty: true,
        },
    ],
    parts: [
        {
            partId: 'invented.yard:part.all',
            label: 'All',
            rests: { queryIds: ['invented.yard:query.all'], fieldIds: [] },
        },
    ],
    speaksOf: 'now',
    companies: 'one',
    together: { columnId: `${NS}bundle` },
    takesBack: { columnId: `${NS}back` },
    order: [],
    limits: { rows: 1000 },
};
const TODAY = '2027-06-15';
const NOW = {
    company: '00000000-0000-4000-8000-000000000001',
    day: TODAY,
    zone: 'UTC',
    boundary: '00:00',
};
/** The same numbers in every run: a failure names its case. */
function dice(seed) {
    let at = seed;
    const next = () => {
        at = (at * 48_271) % 2_147_483_647;
        return at / 2_147_483_647;
    };
    const below = (n) => Math.floor(next() * n);
    const one = (of) => of[below(of.length)];
    return { below, one, chance: (of) => next() < of };
}
const KINDS = ['sand', 'Stone', 'ash', 'clay', null];
const PLACES = ['North', 'South', null];
const DAYS = [
    '2027-05-31',
    '2027-06-01',
    TODAY,
    '2027-06-29',
    '2027-07-01',
    null,
];
const AMOUNTS = ['1', '2.50', '-1', '-2.5', '0', '0.001', '-7', '10', null];
const rowsOf = (d) => Array.from({ length: d.below(24) }, () => {
    const slip = String(1 + d.below(12));
    return {
        [`${NS}bundle`]: d.chance(0.1) ? `x${slip}` : slip,
        [`${NS}day`]: d.one(DAYS),
        [`${NS}kind`]: d.one(KINDS),
        [`${NS}place`]: d.one(PLACES),
        [`${NS}unit`]: d.one(['t', 'm3', 't', 't']),
        [`${NS}back`]: d.one(['no', 'no', 'yes']),
        // Mostly whole slips that come to nothing, as entries do.
        [`${NS}amount`]: d.chance(0.05) ? null : d.one(AMOUNTS),
    };
});
/** Slips whose rows balance, so that something can be sorted at all. */
const balanced = (d) => Array.from({ length: d.below(8) }, (_, n) => {
    const parts = Array.from({ length: 1 + d.below(3) }, () => d.one([1, 2, 3, -1, -4]));
    const day = d.one(DAYS);
    const back = d.one(['no', 'yes']);
    const move = (kind, amount) => ({
        [`${NS}bundle`]: String(100 + n),
        [`${NS}day`]: day,
        [`${NS}kind`]: kind,
        [`${NS}place`]: d.one(PLACES),
        [`${NS}unit`]: 't',
        [`${NS}back`]: back,
        [`${NS}amount`]: `${String(amount)}.00`,
    });
    return [
        ...parts.map((part) => move(d.one(KINDS), part)),
        move('sand', -parts.reduce((a, b) => a + b, 0)),
    ];
}).flat();
const schemaVersion = 'v6';
const one = (d) => {
    const valueOf = (name) => ({
        kind: 'engine',
        schemaVersion,
        valueId: `${NS}${name}`,
    });
    const compare = (name, operator, right) => ({
        kind: 'comparison',
        schemaVersion,
        operator,
        left: valueOf(name),
        right,
    });
    const word = d.one(['kind', 'place']);
    const filled = {
        kind: 'required',
        schemaVersion,
        operand: valueOf(d.one([word, 'day', 'amount'])),
    };
    const several = (0, source_condition_js_1.isOneOf)(`${NS}${word}`, d.one([['sand'], ['Stone', 'North'], ['ash', 'clay', 'South']]));
    const without = (term) => term.kind === 'comparison' ? { ...term, operator: 'notEqual' } : term;
    const none = several.kind === 'any'
        ? { kind: 'all', schemaVersion, terms: several.terms.map(without) }
        : without(several);
    const by = d.one([
        'lessThan',
        'lessThanOrEqual',
        'equal',
        'notEqual',
        'greaterThan',
        'greaterThanOrEqual',
    ]);
    return d.one([
        several,
        several,
        several,
        none,
        filled,
        { kind: 'not', schemaVersion, term: filled },
        compare('day', by, {
            kind: 'today',
            schemaVersion,
            of: d.one(['day', 'week', 'month']),
            add: d.one([-14, -1, 0, 0, 1, 16]),
        }),
        compare('day', by, {
            kind: 'literal',
            schemaVersion,
            scalar: { kind: 'date', value: '2027-06-01' },
        }),
        compare('amount', by, {
            kind: 'literal',
            schemaVersion,
            scalar: {
                kind: 'decimal',
                value: d.one(['0', '2.5', '-1']),
                precision: 38,
                scale: 18,
                currency: null,
                unit: null,
            },
        }),
        compare('back', d.one(['equal', 'notEqual']), {
            kind: 'literal',
            schemaVersion,
            scalar: { kind: 'boolean', value: d.chance(0.5) },
        }),
    ]);
};
const condition = (d) => {
    const terms = [one(d), ...(d.chance(0.5) ? [one(d)] : [])];
    const [first, second] = terms;
    return (0, condition_js_1.bindCondition)(second && JSON.stringify(first) !== JSON.stringify(second)
        ? { kind: d.one(['all', 'any']), schemaVersion, terms }
        : first, (0, source_condition_js_1.sourceValues)(source));
};
const some = (count, one) => Array.from({ length: count }, one);
void (0, node_test_1.default)('the database and the reader of rows add up the same', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('source-report-sql', async ({ pool }) => {
        const client = await pool.connect();
        let sorted = 0;
        let unsorted = 0;
        try {
            for (let seed = 1; seed <= 300; seed += 1) {
                const d = dice(seed * 7919);
                const rows = [...rowsOf(d), ...balanced(d)];
                const lined = d.chance(0.7);
                const lines = 1 + d.below(3);
                const choices = source_report_js_1.SourceReportChoicesSchema.parse({
                    sourceId: source.sourceId,
                    keep: condition(d),
                    rows: lined
                        ? {
                            kind: 'lines',
                            against: d.chance(0.6),
                            lines: some(lines, () => condition(d)).map((when, i) => ({
                                kind: 'sorted',
                                lineId: `l${String(i)}`,
                                label: `Line ${String(i)}`,
                                when,
                            })),
                            rest: 'Rest',
                            ...(d.chance(0.5) && { restBy: `${NS}place` }),
                            onlyFilled: d.chance(0.5),
                        }
                        : {
                            kind: 'by',
                            columns: [{ columnId: `${NS}kind` }, { columnId: `${NS}day` }],
                        },
                    figures: [
                        { columnId: `${NS}amount`, label: 'All', show: 'net' },
                        { columnId: `${NS}amount`, label: 'In', show: 'in' },
                        { columnId: `${NS}amount`, label: 'Out', show: 'out' },
                        ...(lined
                            ? []
                            : [{ columnId: source_report_js_1.ROWS_COLUMN, label: 'Rows', show: 'net' }]),
                    ],
                    ...(d.chance(0.4) && { day: `${NS}day` }),
                    total: 'Total',
                    csv: false,
                });
                strict_1.default.equal((0, source_report_js_1.sourceReportProblem)(choices, () => source), null);
                const relation = {
                    kind: 'statement',
                    text: `SELECT row_number() OVER () AS row_id,x.* FROM jsonb_to_recordset($1::jsonb) AS x(${names
                        .map((name) => `${name} ${name === 'day' ? 'date' : name === 'amount' ? 'numeric' : 'text'}`)
                        .join(',')})`,
                    values: [
                        JSON.stringify(rows.map((row) => Object.fromEntries(names.map((n) => [n, row[`${NS}${n}`]])))),
                    ],
                    columns: Object.fromEntries(names.map((n) => [n, `${NS}${n}`])),
                };
                const on = {
                    source,
                    choices,
                    today: TODAY,
                    now: NOW,
                    ...(choices.day && {
                        day: choices.day,
                        period: { from: '2027-06-01', through: '2027-06-30' },
                    }),
                };
                const byRows = (0, source_report_rows_js_1.sortSourceRows)({ ...on, rows });
                const byStatement = await (0, source_report_sql_js_1.sortSourceStatement)(client, {
                    ...on,
                    relation,
                    kept: new Set(),
                    hidden: new Set(),
                    most: 1000,
                });
                strict_1.default.ok(byStatement);
                const composed = (one) => (0, source_report_read_js_1.composeSourceReport)({ source, choices, readings: [{ sorted: one }] });
                strict_1.default.deepEqual(composed(byStatement), composed(byRows), `case ${String(seed)}: the two add up differently`);
                strict_1.default.deepEqual(byStatement.bundleCount.toSorted(byUnit), byRows.bundleCount.toSorted(byUnit));
                sorted += byRows.lines.filter((one) => one.line !== null).length;
                unsorted += byRows.bundles.length;
                const level = {
                    ...on,
                    choices: {
                        ...choices,
                        balance: {
                            opening: 'A',
                            movement: 'B',
                            closing: 'C',
                            by: [`${NS}place`],
                        },
                    },
                };
                const known = rows.filter((row) => row[`${NS}amount`] !== null);
                const levels = await (0, source_report_sql_js_1.sortLevelStatement)(client, {
                    ...level,
                    relation: {
                        ...relation,
                        text: `SELECT * FROM (${relation.text}) k WHERE amount IS NOT NULL`,
                    },
                    kept: new Set(),
                    hidden: new Set(),
                    most: 1000,
                });
                const said = (all) => (all ?? [])
                    .map(({ per, keys, net }) => JSON.stringify([per, keys, Number(net)]))
                    .sort();
                strict_1.default.deepEqual(said(levels), said((0, source_report_rows_js_1.sortSourceLevels)({ ...level, rows: known })));
            }
        }
        finally {
            client.release();
        }
        // The cases reach both: what can be sorted and what nobody can.
        strict_1.default.ok(sorted > 100, String(sorted));
        strict_1.default.ok(unsorted > 100, String(unsorted));
    });
});
const byUnit = (a, b) => ((a.per ?? '') < (b.per ?? '') ? -1 : 1);
void (0, node_test_1.default)('a name with a quote in it is a value, never a part of the statement', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('source-report-quote', async ({ pool }) => {
        const client = await pool.connect();
        try {
            const odd = `a'); DROP TABLE x; --`;
            const choices = source_report_js_1.SourceReportChoicesSchema.parse({
                sourceId: source.sourceId,
                keep: { where: (0, source_condition_js_1.isOneOf)(`${NS}kind`, [odd]) },
                rows: { kind: 'by', columns: [{ columnId: `${NS}kind` }] },
                figures: [{ columnId: source_report_js_1.ROWS_COLUMN, label: 'Rows', show: 'net' }],
                csv: false,
            });
            const found = await (0, source_report_sql_js_1.sortSourceStatement)(client, {
                source,
                choices,
                now: NOW,
                relation: {
                    kind: 'statement',
                    text: `SELECT 1 AS row_id,$1::text AS kind,'no'::text AS back`,
                    values: [odd],
                    columns: { kind: `${NS}kind`, back: `${NS}back` },
                },
                kept: new Set(),
                hidden: new Set(),
                most: 10,
            });
            strict_1.default.deepEqual(found?.groups.map(({ keys, net }) => [keys, net]), [[[odd], '1']]);
        }
        finally {
            client.release();
        }
    });
});
