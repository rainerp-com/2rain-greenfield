"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-157 (estimate 9 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const report_index_build_js_1 = require("../../packages/postgres-provider/src/report-index-build.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const helpers_js_1 = require("../compiler/helpers.js");
const grouped_report_js_1 = require("../../packages/postgres-provider/src/grouped-report.js");
const declared_report_js_1 = require("../../packages/runtime/src/declared-report.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('the PostgreSQL Invoice candidate probe uses the named date index and stops at cap plus one before any residual, even with hidden facts', async () => {
    const normalize = (value) => {
        const parsed = (0, index_js_1.parseAuthoredApplicationPackageJson)(JSON.stringify(value));
        strict_1.default.ok(parsed.languageVersion === 'v6');
        return (0, index_js_1.normalizeApplicationPackage)(parsed);
    };
    const base = normalize(customization_fixture_js_1.firstPartyAuthored);
    const target = (0, report_revision_js_1.reportTargets)(base).find((t) => t.source.entityId.endsWith('entity.customer_invoice'));
    const field = (local) => target.fields.find((f) => f.operand.fieldId.endsWith('_' + local)).operand
        .fieldId;
    const customer = field('customer_party_id'), date = field('invoice_date'), balance = field('balance');
    const patch = (0, report_revision_js_1.draftReport)(target, 'Customer balances', index_js_1.ReportChoicesSchema.parse({
        dimensions: [{ kind: 'direct', fieldId: customer }],
        filters: [
            { kind: 'dateRange', fieldId: date },
            { kind: 'equals', fieldId: customer },
        ],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_balance',
                operator: { kind: 'sum', fieldId: balance },
                label: 'Balance',
            },
        ],
        outputs: [{ kind: 'table' }, { kind: 'csv' }],
    }));
    const candidate = await (0, index_js_2.compileInSandbox)({
        base: customization_fixture_js_1.firstPartyAuthored,
        tip: (0, index_js_2.serializeRelease)((0, composed_application_runtime_js_1.parseCompiledApplication)(customization_fixture_js_1.compiledApplication).application),
        chain: [patch],
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(customization_fixture_js_1.authoredPath, 'northstar.app:package.application'),
    });
    strict_1.default.ok(candidate.status === 'compiled', JSON.stringify(candidate.status === 'compiled' ? [] : candidate));
    const compiled = (0, index_js_2.parseSerializedRelease)(candidate.steps[0].release).compiled;
    const storage = (0, helpers_js_1.projectionPayload)(compiled, index_js_3.PROJECTION_FAMILY_IDS.storageTarget);
    const entity = storage.entities.find((e) => e.entityId === target.source.entityId);
    const [report] = (0, helpers_js_1.projectionPayload)(compiled, index_js_3.PROJECTION_FAMILY_IDS.queryCatalog).groupedReports;
    strict_1.default.ok(report);
    const { table, index, keys } = report.accessPath;
    const col = (local) => report.columns.find((c) => c.fieldId === field(local)).columnName;
    const relation = 'north_star_module.' + table;
    const horizon = {
        zone: 'America/Edmonton',
        boundary: '00:00:00',
        businessDate: '2026-11-01',
        readInstant: '2026-11-01T12:00:00Z',
    };
    const tenantId = (0, node_crypto_1.randomUUID)(), environmentId = (0, node_crypto_1.randomUUID)(), company = (0, node_crypto_1.randomUUID)();
    const view = { tenantId, environmentId }, scope = { legalEntityIds: [company] };
    const input = {
        queryId: report.queryId,
        parameters: { [date]: { from: '2026-11-01', until: '2026-11-02' } },
        company,
        pageSize: 1,
    };
    await (0, postgres_js_1.withEphemeralPostgres)('report-bounds', async ({ pool }) => {
        const client = await pool.connect();
        try {
            await client.query('CREATE SCHEMA north_star_module');
            await client.query(`CREATE TABLE ${relation}(tenant_id uuid,environment_id uuid,legal_entity_id uuid,record_id uuid,archived_at timestamptz,${col('customer_party_id')} text,${col('invoice_date')} timestamptz,${col('balance')} numeric(38,18),${col('currency')} varchar(3),visible boolean)`);
            await client.query(`CREATE INDEX ${index} ON ${relation} (${keys.join(',')})`);
            // Other companies make the named company/date range selective at launch volume.
            await client.query(`INSERT INTO ${relation} SELECT $1,$2,gen_random_uuid(),gen_random_uuid(),NULL,'A','2026-11-01',999,'CAD',true FROM generate_series(1,15000)`, [tenantId, environmentId]);
            const insert = async (t, group, amount, currency, visible = true) => client.query(`INSERT INTO ${relation} VALUES($1,$2,$3,gen_random_uuid(),NULL,$4,'2026-11-01',$5,$6,$7)`, [t, environmentId, company, group, amount, currency, visible]);
            await insert((0, node_crypto_1.randomUUID)(), 'A', '1000', 'CAD');
            await insert(tenantId, 'A', '12', 'CAD');
            await insert(tenantId, 'B', '3', null);
            await insert(tenantId, 'B', null, null, false);
            await client.query('ANALYZE ' + relation);
            await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
            let observedPlan;
            // EXPLAIN the exact parameterized provider probe on the same connection and snapshot.
            const observed = new Proxy(client, {
                get(target, prop) {
                    if (prop !== 'query')
                        return Reflect.get(target, prop);
                    return async (sql, args) => {
                        if (sql.startsWith('SELECT count(*)::int AS n FROM'))
                            observedPlan = (await client.query('EXPLAIN (ANALYZE,FORMAT JSON) ' + sql, args)).rows[0]['QUERY PLAN'];
                        return client.query(sql, args);
                    };
                },
            });
            const run = (facts, groups, showHidden, parameters = input.parameters) => (0, grouped_report_js_1.readGroupedSnapshot)(observed, entity, {
                view,
                scope,
                input: { ...input, parameters },
                report,
                remaining: () => 5000,
            }, horizon, (_, predicates) => {
                if (!showHidden)
                    predicates.push('visible');
            }, { ...declared_report_js_1.REPORT_READER_POLICY, facts, groups });
            const exact = await run(3, 2, false);
            strict_1.default.ok(!('kind' in exact), JSON.stringify(exact));
            strict_1.default.equal(exact.facts, 2);
            strict_1.default.deepEqual(exact.totals.map((t) => [
                t.partition,
                t.cells[0].value,
                t.cells[0].recordsWithoutMeasure,
            ]), [
                [{ kind: 'currency', code: 'CAD' }, '12.000000000000000000', 0],
                [{ kind: 'noCurrency' }, '3.000000000000000000', 0],
            ]);
            strict_1.default.ok(JSON.stringify(observedPlan).includes(index), 'provider did not scan ' + index);
            strict_1.default.deepEqual(await run(3, 1, false), { kind: 'narrow' });
            const all = await run(3, 2, true);
            strict_1.default.ok(!('kind' in all));
            strict_1.default.equal(all.totals[1]?.cells[0]?.recordsWithoutMeasure, 1);
            await insert(tenantId, 'C', null, null, false);
            await insert(tenantId, 'D', null, null, false);
            strict_1.default.deepEqual(await run(3, 2, false, { [customer]: 'nonexistent' }), {
                kind: 'narrow',
            });
            strict_1.default.deepEqual(await run(3, 2, true), { kind: 'narrow' });
            const plan = JSON.stringify(observedPlan);
            strict_1.default.match(plan, /"Node Type":"Limit"[^}]*"Actual Rows":4/u, 'provider scanned past the fourth scoped candidate');
            const transition = (0, helpers_js_1.projectionPayload)(compiled, index_js_3.PROJECTION_FAMILY_IDS.storageTransition);
            await client.query('UPDATE pg_catalog.pg_index SET indisvalid=false WHERE indexrelid=$1::regclass', ['north_star_module.' + index]);
            strict_1.default.deepEqual(await run(3, 2, true), { kind: 'unavailable' });
            const invalid = await (0, report_index_build_js_1.previewReportIndexes)(client, [report], transition.elements);
            strict_1.default.ok(invalid?.includes('already in use') &&
                invalid.includes(keys.join(', ')), invalid ?? 'invalid path was accepted');
            await client.query('DROP INDEX north_star_module.' + index);
            const missing = await (0, report_index_build_js_1.previewReportIndexes)(client, [report], []);
            strict_1.default.ok(missing?.includes(keys.join(', ')), 'a missing, unplanned index must be refused by key');
            strict_1.default.deepEqual(await run(3, 2, true), { kind: 'unavailable' });
            // An INCLUDE column can be returned from the index but cannot order the candidate range.
            await client.query(`CREATE INDEX ${index} ON ${relation} (${keys.slice(0, -1).join(',')}) INCLUDE (${keys.at(-1)})`);
            strict_1.default.deepEqual(await run(3, 2, true), { kind: 'unavailable' });
            await client.query('ROLLBACK');
            // Exercise the provider's use of the released collation on both sides of equality
            // and on the group key. The module storage suite owns the versioned Unicode fold ABI.
            await client.query('CREATE FUNCTION north_star_module.nsm_unicode_case_fold_v1(text) RETURNS text LANGUAGE SQL IMMUTABLE STRICT AS $$ SELECT lower($1) $$');
            await insert(tenantId, 'a', '2', 'CAD');
            const folded = {
                ...report,
                columns: report.columns.map((c) => c.fieldId === customer
                    ? { ...c, collation: 'unicodeCaseInsensitive' }
                    : c),
            };
            const combined = await (0, grouped_report_js_1.readGroupedSnapshot)(client, entity, {
                view,
                scope,
                input: {
                    ...input,
                    parameters: { ...input.parameters, [customer]: 'a' },
                },
                report: folded,
                remaining: () => 5000,
            }, horizon, (_, predicates) => predicates.push('visible'), declared_report_js_1.REPORT_READER_POLICY);
            strict_1.default.ok(!('kind' in combined));
            strict_1.default.deepEqual(combined.groups.map((r) => [r.keys, r.cells[0]?.value]), [[['a'], '14.000000000000000000']]);
            await client.query("SET TIME ZONE 'America/Edmonton'");
            const civil = await (0, grouped_report_js_1.readGroupedSnapshot)(client, entity, {
                view,
                scope,
                input,
                report: {
                    ...report,
                    revision: {
                        ...report.revision,
                        body: {
                            ...report.revision.body,
                            dimensions: [{ kind: 'direct', fieldId: date }],
                        },
                    },
                },
                remaining: () => 5000,
            }, horizon, (_, predicates) => predicates.push('visible'));
            strict_1.default.ok(!('kind' in civil) && civil.groups.length > 0);
            for (const row of civil.groups)
                strict_1.default.deepEqual(row.keys, ['2026-11-01']);
        }
        finally {
            client.release();
        }
    });
});
