"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-180 (estimate 14 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const q1_predicate_corpus_js_1 = require("../helpers/q1-predicate-corpus.js");
const postgres_js_1 = require("../helpers/postgres.js");
const perturbEmptyIdentity = process.env.Q1P3A_PERTURB_EMPTY_IDENTITY === '1';
const perturbArchivedVisibility = process.env.Q1P3A_PERTURB_ARCHIVED_VISIBILITY === '1';
const perturbAbsentAdmission = process.env.Q1P3A_PERTURB_ABSENT_ADMISSION === '1';
(0, node_test_1.default)('query aggregate ruling agrees with PostgreSQL for required values, empty input, absence, and archive visibility', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('q1-p3a-aggregate-semantics', async ({ pool }) => {
        let irExecutions = 0;
        let postgresExecutions = 0;
        for (const candidate of q1_predicate_corpus_js_1.Q1_AGGREGATE_PARITY_CASES) {
            const ir = evaluateCandidate(candidate);
            irExecutions += 1;
            strict_1.default.equal(ir.outcome, 'evaluated', candidate.caseId);
            const sql = await pool.query(`SELECT
           SUM(value)::text AS raw,
           COALESCE(SUM(value), 0::numeric)::text AS total
         FROM unnest($1::text[]) AS input(raw)
         CROSS JOIN LATERAL (
           SELECT input.raw::numeric(${String(candidate.field.precision)}, ${String(candidate.field.scale)}) AS value
         ) AS typed`, [candidate.elements]);
            postgresExecutions += 1;
            strict_1.default.equal(sql.rowCount, 1);
            const postgresValue = perturbEmptyIdentity
                ? sql.rows[0].raw
                : sql.rows[0].total;
            strict_1.default.equal(postgresValue === null ? null : canonicalDecimal(postgresValue), ir.outcome === 'evaluated' ? ir.result.value : null, candidate.caseId);
            strict_1.default.equal(ir.outcome === 'evaluated' && ir.result.value, candidate.expected);
        }
        await pool.query(`
      CREATE TABLE aggregate_scope_probe (
        tenant_id text NOT NULL,
        environment_id text NOT NULL,
        lifecycle text NOT NULL,
        policy_visible boolean NOT NULL,
        value numeric(20, 6) NOT NULL
      )
    `);
        await pool.query(`INSERT INTO aggregate_scope_probe
         (tenant_id, environment_id, lifecycle, policy_visible, value)
       VALUES
         ('tenant-a', 'env-a', 'active',   TRUE,    1.25),
         ('tenant-a', 'env-a', 'active',   TRUE,   -0.25),
         ('tenant-a', 'env-a', 'archived', TRUE,  100.00),
         ('tenant-a', 'env-a', 'active',   FALSE,  10.00),
         ('tenant-b', 'env-a', 'active',   TRUE, 1000.00),
         ('tenant-a', 'env-b', 'active',   TRUE, 2000.00)`);
        const archivePredicate = perturbArchivedVisibility
            ? "lifecycle IN ('active', 'archived')"
            : "lifecycle = 'active'";
        const visible = await pool.query(`
      SELECT COALESCE(SUM(value), 0::numeric)::text AS total
        FROM aggregate_scope_probe
       WHERE tenant_id = 'tenant-a'
         AND environment_id = 'env-a'
         AND ${archivePredicate}
         AND policy_visible = TRUE
    `);
        postgresExecutions += 1;
        const visibleIr = (0, index_js_1.evaluateQueryAggregateSemantics)({
            elements: [
                { presence: 'present', value: '1.25' },
                { presence: 'present', value: '-0.25' },
            ],
            field: {
                fieldId: 'northstar.q1:field.aggregate_quantity',
                kind: 'quantityFieldType',
                baseUnitId: 'northstar.inventory:unit.each',
                precision: 20,
                presence: 'required',
                scale: 6,
            },
            operator: 'sum',
            profileVersion: index_js_1.QUERY_AGGREGATE_PROFILE_VERSION,
        });
        irExecutions += 1;
        strict_1.default.equal(visibleIr.outcome, 'evaluated');
        strict_1.default.equal(canonicalDecimal(visible.rows[0].total), visibleIr.outcome === 'evaluated' && visibleIr.result.value);
        const opposite = await pool.query(`
      SELECT COALESCE(SUM(value), 0::numeric)::text AS total
        FROM aggregate_scope_probe
       WHERE tenant_id = 'tenant-a'
         AND environment_id = 'env-a'
         AND lifecycle IN ('active', 'archived')
         AND policy_visible = TRUE
    `);
        postgresExecutions += 1;
        strict_1.default.equal(canonicalDecimal(opposite.rows[0].total), '101');
        strict_1.default.notEqual(canonicalDecimal(opposite.rows[0].total), visibleIr.outcome === 'evaluated' && visibleIr.result.value, 'including archived rows must observably change the ruled total');
        const optionalSql = await pool.query(`
      WITH inputs(value) AS (VALUES (2::numeric), (NULL::numeric), (3::numeric))
      SELECT SUM(value)::text AS total,
             COUNT(*)::text AS rows,
             COUNT(value)::text AS present
        FROM inputs
    `);
        postgresExecutions += 1;
        strict_1.default.deepEqual(optionalSql.rows, [
            { present: '2', rows: '3', total: '5' },
        ]);
        const optionalIr = (0, index_js_1.evaluateQueryAggregateSemantics)({
            elements: [
                { presence: 'present', value: '2' },
                { presence: 'absent' },
                { presence: 'present', value: '3' },
            ],
            field: {
                fieldId: 'northstar.q1:field.aggregate_exact_decimal',
                kind: 'exactDecimalFieldType',
                precision: 20,
                presence: 'optional',
                scale: 0,
            },
            operator: 'sum',
            profileVersion: index_js_1.QUERY_AGGREGATE_PROFILE_VERSION,
        });
        irExecutions += 1;
        if (perturbAbsentAdmission) {
            strict_1.default.equal(optionalIr.outcome, 'evaluated');
        }
        else {
            strict_1.default.deepEqual(optionalIr, {
                kind: 'queryAggregateKernelReceipt',
                outcome: 'rejected',
                reason: 'optional-aggregand',
                schemaVersion: 'northstar.query-aggregate-kernel-receipt/v1',
            });
        }
        strict_1.default.equal(irExecutions, q1_predicate_corpus_js_1.Q1_AGGREGATE_PARITY_CASES.length + 2);
        strict_1.default.equal(postgresExecutions, q1_predicate_corpus_js_1.Q1_AGGREGATE_PARITY_CASES.length + 3);
        console.log(`Q1-P3a aggregate probe cases=${String(q1_predicate_corpus_js_1.Q1_AGGREGATE_PARITY_CASES.length)} ir=${String(irExecutions)} postgres=${String(postgresExecutions)} empty_raw=NULL empty_total=0 visible_total=1 archived_included_total=101 optional_sql_sum=5 optional_rows=3 optional_present=2 optional_ir=${optionalIr.outcome === 'rejected' ? optionalIr.reason : optionalIr.result.value}`);
    });
});
function evaluateCandidate(candidate) {
    return (0, index_js_1.evaluateQueryAggregateSemantics)({
        elements: candidate.elements.map((value) => ({
            presence: 'present',
            value,
        })),
        field: candidate.field.kind === 'quantityFieldType'
            ? {
                ...candidate.field,
                baseUnitId: 'northstar.inventory:unit.each',
                presence: 'required',
            }
            : { ...candidate.field, presence: 'required' },
        operator: 'sum',
        profileVersion: index_js_1.QUERY_AGGREGATE_PROFILE_VERSION,
    });
}
function canonicalDecimal(value) {
    if (!value.includes('.'))
        return value === '-0' ? '0' : value;
    const trimmed = value.replace(/0+$/u, '').replace(/\.$/u, '');
    return trimmed === '-0' ? '0' : trimmed;
}
