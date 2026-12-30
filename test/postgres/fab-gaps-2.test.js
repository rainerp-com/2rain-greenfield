"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-320 (estimate 354 s)
/**
 * FAB-GAPS-2 on PostgreSQL.
 *
 * - DIVIDE: an installed release (release verification runs) whose lines
 *   store "Per day" = amount / days (money / number = money) and whose header
 *   shows "Spent share" = total / budget on read (money / money = a number).
 *   Each quotient is rounded once, half away from zero; a zero divisor leaves
 *   the value empty and the write still succeeds.
 * - LINK LATER ON LINES: a published record type with a line table and a
 *   saved line gains an optional link on its lines through Customize; the
 *   line table gets a nullable column, the old line keeps it empty, a new
 *   line picks it.
 *
 * Controls: test/evidence/FAB-GAPS-2.expected-red.json.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const without_capability_moves_js_1 = require("../helpers/without-capability-moves.js");
const without_document_posting_js_1 = require("../helpers/without-document-posting.js");
const without_stated_total_js_1 = require("../helpers/without-stated-total.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const money = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const PER_DAY = (0, line_totals_fixture_js_1.l)('per_day');
const BUDGET = (0, line_totals_fixture_js_1.h)('budget');
const SHARE = (0, line_totals_fixture_js_1.h)('spent_share');
const quotient = (left, right, scale) => ({
    kind: 'arithmetic',
    operator: 'divide',
    left: { kind: 'field', fieldId: left },
    right: { kind: 'field', fieldId: right },
    scale,
    rounding: 'halfAwayFromZero',
});
function divisionAuthored() {
    // The permission bindings rentalApplication reads are the base fixture's.
    (0, line_totals_fixture_js_1.patchedAuthored)();
    const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')))));
    const result = customization.applyCustomizationPatches(base, [
        { ...line_totals_fixture_js_1.contractType, fields: [...line_totals_fixture_js_1.contractType.fields, money('Budget')] },
        { ...line_totals_fixture_js_1.lineTable, fields: [...line_totals_fixture_js_1.lineTable.fields, money('Per day')] },
    ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = result.authored;
    authored.createOnlyFields = [line_totals_fixture_js_1.currencyCreateOnly];
    authored.derivedDecimals = [
        line_totals_fixture_js_1.amountDerivation,
        {
            schemaVersion: 'v6',
            fieldId: PER_DAY,
            entityId: line_totals_fixture_js_1.LINES,
            expression: quotient(line_totals_fixture_js_1.AMOUNT, (0, line_totals_fixture_js_1.l)('days'), 2),
            rounding: 'halfAwayFromZero',
        },
    ];
    authored.rollups = [(0, line_totals_fixture_js_1.totalRollup)(1_000)];
    authored.derivedTotals = [
        {
            schemaVersion: 'v6',
            fieldId: SHARE,
            entityId: line_totals_fixture_js_1.CONTRACT,
            label: 'Spent share',
            expression: quotient(line_totals_fixture_js_1.TOTAL, BUDGET, 4),
            rounding: 'halfAwayFromZero',
            precision: 20,
            scale: 4,
        },
    ];
    return authored;
}
(0, node_test_1.default)('a quotient is stored and read exact, rounded once, and a zero divisor leaves it empty', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('fab-gaps-2-divide', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the dividing release.
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'fab-gaps-2-divide', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(divisionAuthored()),
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const header = async (budget) => {
                const created = await world.invoke('custom_rental_contract_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.h)('name')]: `Job ${budget}`,
                        [(0, line_totals_fixture_js_1.h)('currency')]: 'USD',
                        [BUDGET]: budget,
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return created.readBack.recordId;
            };
            let number = 0;
            const line = async (parent, values) => {
                const result = await world.invoke('custom_rental_contract_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.l)('line_number')]: String(++number),
                        [(0, line_totals_fixture_js_1.l)('item')]: 'Welding',
                        ...Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, line_totals_fixture_js_1.l)(k), v])),
                    },
                    relations: { [line_totals_fixture_js_1.PARENT]: parent },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack.recordId;
            };
            const read = async (local, recordId) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
                const result = await world.runtime.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: `${line_totals_fixture_js_1.NS}:query.${local}_get`,
                    arguments: {
                        recordId,
                        [`${line_totals_fixture_js_1.NS}:parameter.${local}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    },
                });
                strict_1.default.equal(result.records.length, 1, JSON.stringify(result));
                return result.records[0].values;
            });
            const lineValues = async (recordId) => {
                const values = await read('custom_rental_contract_lines', recordId);
                return [canonical(values[line_totals_fixture_js_1.AMOUNT]), canonical(values[PER_DAY])];
            };
            const job = await header('300');
            // 3 x 33.33 x 50% = 49.995 stores 50.00; 50.00 / 3 = 16.666... is
            // 16.67 (a truncating division would store 16.66).
            const halved = await line(job, {
                days: '3',
                daily_rate: '33.33',
                discount: '50',
            });
            strict_1.default.deepEqual(await lineValues(halved), ['50', '16.67']);
            // 7 days at 30.6 = 214.20; / 7 = 30.6.
            const week = await line(job, { days: '7', daily_rate: '30.6' });
            strict_1.default.deepEqual(await lineValues(week), ['214.2', '30.6']);
            // Zero days: amount 0, per day 0 / 0 is EMPTY, and the line saves.
            const idle = await line(job, { days: '0', daily_rate: '10' });
            strict_1.default.deepEqual(await lineValues(idle), ['0', null]);
            // Header on read: 264.20 / 300 = 0.880666... is 0.8807 (a plain
            // number: money / money).
            const totals = await read('custom_rental_contract', job);
            strict_1.default.equal(canonical(totals[line_totals_fixture_js_1.TOTAL]), '264.2');
            strict_1.default.equal(canonical(totals[SHARE]), '0.8807');
            // A zero budget: the share is empty, the total still reads.
            const unbudgeted = await header('0');
            await line(unbudgeted, { days: '2', daily_rate: '5' });
            const empty = await read('custom_rental_contract', unbudgeted);
            strict_1.default.equal(canonical(empty[line_totals_fixture_js_1.TOTAL]), '10');
            strict_1.default.equal(empty[SHARE] ?? null, null);
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
const JOB = `${line_totals_fixture_js_1.NS}:entity.custom_job`;
const JOB_LINES = `${line_totals_fixture_js_1.NS}:entity.custom_job_lines`;
const FOREMAN = `${line_totals_fixture_js_1.NS}:relation.custom_job_lines_foreman`;
(0, node_test_1.default)('an optional link added to a published line table with a saved line is a nullable column the old line keeps empty', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('fab-gaps-2-line-link', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'fab-gaps-2-line-link',
            compiledApplication: customization_fixture_js_1.compiledApplication,
        };
        let runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const service = await (0, composition_root_js_1.openCustomizeService)(options);
        const save = async (change) => {
            const draft = await service.service.draft(change, 'declarativeEditor');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.service.approve(draft.patchId);
            return service.service.activate(draft.patchId);
        };
        const columns = async () => (await pool.query(`SELECT table_schema, table_name, column_name, is_nullable, data_type
                 FROM information_schema.columns
                WHERE table_schema NOT IN ('pg_catalog','information_schema')
                ORDER BY table_schema, table_name, ordinal_position`)).rows;
        try {
            await save({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Job',
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text', required: true }],
                    },
                    {
                        kind: 'addLineTable',
                        entity: JOB,
                        label: 'Phases',
                        fields: [{ label: 'Phase', type: 'text' }],
                    },
                ],
            });
            // The published runtime serves the new type.
            await runtime.close();
            runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
            let world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), options.databaseUrl, options.tenantSlug);
            const job = await world.invoke('custom_job_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [`${line_totals_fixture_js_1.NS}:field.custom_job_name`]: 'Mezzanine' },
            });
            strict_1.default.equal(job.outcome, 'succeeded', JSON.stringify(job));
            let lines = 0;
            const phase = (name, relations) => world.invoke('custom_job_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [`${line_totals_fixture_js_1.NS}:field.custom_job_lines_line_number`]: String(++lines),
                    [`${line_totals_fixture_js_1.NS}:field.custom_job_lines_phase`]: name,
                },
                relations: {
                    [`${line_totals_fixture_js_1.NS}:relation.custom_job_lines_parent`]: job.readBack.recordId,
                    ...relations,
                },
            });
            const old = await phase('Cut', {});
            strict_1.default.equal(old.outcome, 'succeeded', JSON.stringify(old));
            const before = await columns();
            // The owner forgot "Foreman" on the phases: an optional link later.
            await save({
                kind: 'addLink',
                entity: JOB_LINES,
                label: 'Foreman',
                target: JOB,
            });
            const added = (await columns()).filter((column) => !before.some((prior) => prior.table_schema === column.table_schema &&
                prior.table_name === column.table_name &&
                prior.column_name === column.column_name));
            const uuid = added.filter((column) => column.data_type === 'uuid');
            strict_1.default.equal(uuid.length, 1, JSON.stringify(added));
            strict_1.default.equal(uuid[0].is_nullable, 'YES');
            const table = `"${uuid[0].table_schema}"."${uuid[0].table_name}"`;
            const link = async (id) => (await pool.query(`SELECT "${uuid[0].column_name}"::text AS link FROM ${table} WHERE record_id = $1`, [id])).rows.map((row) => row.link);
            strict_1.default.deepEqual(await link(old.readBack.recordId), [null]);
            await runtime.close();
            runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
            world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database), options.databaseUrl, options.tenantSlug);
            const linked = await phase('Weld', {
                [FOREMAN]: job.readBack.recordId,
            });
            strict_1.default.equal(linked.outcome, 'succeeded', JSON.stringify(linked));
            strict_1.default.deepEqual(await link(linked.readBack.recordId), [
                job.readBack.recordId,
            ]);
            strict_1.default.deepEqual(await link(old.readBack.recordId), [null]);
        }
        finally {
            await service.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
