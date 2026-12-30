"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-64 (estimate 629 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const ENTITY = `${NS}:entity.custom_equipment`;
const field = (local) => `${NS}:field.custom_equipment_${local}`;
async function search(runtime, text) {
    const result = await runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.queryGateway.invoke(view, {
        arguments: {
            includeArchived: false,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                relationLabels: [],
                schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                search: text,
                sort: [],
            },
        },
        queryId: `${NS}:query.custom_equipment_list`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    }));
    return result.records.length;
}
async function create(runtime, values) {
    const result = await runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: { recordId: (0, node_crypto_1.randomUUID)(), values },
        operationId: `${NS}:operation.custom_equipment_create`,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
}
(0, node_test_1.default)('two tenants add different fields to one pooled record type: the key is the union, both find their records, and later activations see no drift (D1, D3)', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('list-search-tenants', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const open = async (tenantSlug) => {
            const options = { databaseUrl, tenantSlug };
            const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
            const opened = await (0, composition_root_js_1.openCustomizeService)(options);
            return {
                runtime: app.runtime,
                service: opened.service,
                close: async () => {
                    await opened.close();
                    await app.close();
                },
            };
        };
        const tenants = [
            await open('search-tenant-a'),
            await open('search-tenant-b'),
        ];
        const [a, b] = tenants;
        const activate = async (tenant, patch) => {
            const drafted = await tenant.service.draft(patch, 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await tenant.service.approve(drafted.patchId);
            await tenant.service.activate(drafted.patchId);
        };
        try {
            for (const tenant of tenants)
                await activate(tenant, {
                    kind: 'addRecordType',
                    label: 'Equipment',
                    companyOwnership: 'tenantShared',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                });
            // Tenant A adds Serial and files a record; then tenant B adds a field
            // labelled "Tax ID", whose id ends in `_id` but names no relation
            // (D3), and its activation rebuilds the shared key (D1).
            await activate(a, {
                kind: 'addField',
                entity: ENTITY,
                field: { label: 'Serial', type: 'text' },
            });
            await create(a.runtime, {
                [field('name')]: 'Pump A',
                [field('serial')]: 'ZQ-4471',
            });
            await activate(b, {
                kind: 'addField',
                entity: ENTITY,
                field: { label: 'Tax ID', type: 'text' },
            });
            await create(b.runtime, {
                [field('name')]: 'Pump B',
                [field('tax_id')]: 'TX 88231',
            });
            // The one key column on the pooled table reads both tenants' fields.
            const table = (0, index_js_1.physicalNameFor)('table', ENTITY);
            const built = await pool.query(`SELECT pg_get_expr(d.adbin, d.adrelid) AS expression
             FROM pg_attribute AS a
             JOIN pg_attrdef AS d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
            WHERE a.attrelid = $1::regclass AND a.attgenerated = 's'
              AND pg_get_expr(d.adbin, d.adrelid) LIKE '%nsm_search_key_v1%'`, [`north_star_module.${table}`]);
            strict_1.default.equal(built.rowCount, 1);
            for (const local of ['name', 'serial', 'tax_id'])
                strict_1.default.ok(built.rows[0].expression.includes((0, index_js_1.physicalNameFor)('column', field(local))), `the key reads ${local}`);
            // Each tenant finds its own record by its own field, in any spelling,
            // and never the other tenant's.
            strict_1.default.equal(await search(a.runtime, 'zq4471'), 1);
            strict_1.default.equal(await search(a.runtime, 'ZQ 4471'), 1);
            strict_1.default.equal(await search(a.runtime, 'tx88231'), 0);
            strict_1.default.equal(await search(b.runtime, 'tx-88231'), 1);
            strict_1.default.equal(await search(b.runtime, 'zq4471'), 0);
            // A later activation touching the table prepares and verifies against
            // the union: no CATALOG_DRIFT, and A's record is still found.
            await activate(a, {
                kind: 'addField',
                entity: ENTITY,
                field: { label: 'Location note', type: 'text' },
            });
            strict_1.default.equal(await search(a.runtime, 'zq4471'), 1);
            strict_1.default.equal(await search(b.runtime, 'tx 88231'), 1);
        }
        finally {
            // An activation's candidate verification can still be writing its
            // probe records; close only once the database is quiet, so no
            // in-flight statement loses its connection to the shutdown.
            const deadline = Date.now() + 120_000;
            let quiet = 0;
            while (Date.now() < deadline && quiet < 8) {
                const busy = await pool.query(`SELECT count(*)::text AS n FROM pg_stat_activity
                WHERE datname = current_database() AND pid <> pg_backend_pid()
                  AND backend_type = 'client backend' AND state <> 'idle'`);
                quiet = busy.rows[0].n === '0' ? quiet + 1 : 0;
                await new Promise((resolve) => setTimeout(resolve, 250));
            }
            for (const tenant of tenants)
                await tenant.close();
        }
    }, 
    // Two tenants' installs and their activations' verification probes
    // outgrow the default 256 MB data volume.
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
