"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-151 (estimate 2 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('absent predicate semantics diverge from raw SQL and agree when totalized', async () => {
    const lessThanFive = {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v2',
            targetId: 'northstar.probe:field.optional_integer',
        },
        kind: 'fieldComparisonPredicate',
        operator: 'lessThan',
        schemaVersion: 'v2',
        value: { kind: 'integerValue', schemaVersion: 'v2', value: '5' },
    };
    const notLessThanFive = {
        kind: 'notPredicate',
        schemaVersion: 'v2',
        term: lessThanFive,
    };
    const kernel = (0, index_js_1.inspectPredicateForExecution)(notLessThanFive, {
        bindingPosition: 'queryFilter',
        resolveComparison: () => ({ presence: 'absent' }),
    });
    strict_1.default.equal(kernel.outcome, 'evaluated');
    strict_1.default.equal(kernel.outcome === 'evaluated' && kernel.result, true);
    await (0, postgres_js_1.withEphemeralPostgres)('q1-p0-absent-semantics', async ({ pool }) => {
        const truth = await pool.query(`
      SELECT
        NOT (NULL::integer < 5) AS raw_not_less,
        NOT COALESCE(NULL::integer < 5, FALSE) AS total_not_less,
        COALESCE(NULL::integer >= 5, FALSE) AS total_greater_or_equal
    `);
        strict_1.default.deepEqual(truth.rows, [
            {
                raw_not_less: null,
                total_greater_or_equal: false,
                total_not_less: true,
            },
        ]);
        strict_1.default.equal(kernel.outcome === 'evaluated' && kernel.result, true);
        strict_1.default.notEqual(truth.rows[0].raw_not_less, kernel.outcome === 'evaluated' && kernel.result, 'removing absent-value totalization must reproduce the old mismatch');
        strict_1.default.equal(truth.rows[0].total_not_less, kernel.outcome === 'evaluated' && kernel.result);
        strict_1.default.notEqual(truth.rows[0].total_not_less, truth.rows[0].total_greater_or_equal, 'F3 operators cannot be replaced by negation after F1');
        const aggregate = await pool.query(`
      WITH inputs(value) AS (
        VALUES (2::integer), (NULL::integer), (3::integer)
      )
      SELECT
        SUM(value) AS sum_optional,
        COUNT(*) AS rows,
        COUNT(value) AS present_values,
        (SELECT SUM(empty.value) FROM (SELECT NULL::integer AS value WHERE FALSE) AS empty) AS empty_sum
      FROM inputs
    `);
        strict_1.default.deepEqual(aggregate.rows, [
            {
                empty_sum: null,
                present_values: '2',
                rows: '3',
                sum_optional: '5',
            },
        ]);
        console.log(`Q1-P0 absent probe: kernel_not_less=true raw_sql_not_less=NULL total_sql_not_less=${String(truth.rows[0].total_not_less)} total_sql_greater_or_equal=${String(truth.rows[0].total_greater_or_equal)} sum_optional=${aggregate.rows[0].sum_optional} rows=${aggregate.rows[0].rows} present=${aggregate.rows[0].present_values} empty_sum=NULL`);
    });
});
