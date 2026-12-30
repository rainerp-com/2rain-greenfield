"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-576 (estimate 200 s)
/**
 * ROLE-CHOICES-1: "Reads figures in reports" on a role held in one company. A
 * report over invoices by customer, asked through the real gateway: with the
 * tick and the reads it is answered, for its own company only; without the
 * tick, without the read of the invoices or without the customers' tick it is
 * withheld or its customers are, and no tick exports it.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('a tick reads the figures of a report only over what the same role may read', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('role-figures', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://postgres@127.0.0.1:${connection.port}/postgres`,
            tenantSlug: 'role-figures',
            compiledApplication: (0, application_before_stock_count_workflow_js_1.singleTransitionApplication)(customization_fixture_js_1.firstPartyAuthored).release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const target = (await opened.service.targets()).reports.find((one) => one.source.entityId.endsWith(':entity.customer_invoice'));
            const id = (suffix) => target.fields.find((one) => one.operand.fieldId.endsWith(`_${suffix}`)).operand.fieldId;
            const report = (0, report_revision_js_1.draftReport)(target, 'Balance by customer', index_js_1.ReportChoicesSchema.parse({
                dimensions: [
                    { kind: 'direct', fieldId: id('customer_party_id') },
                ],
                filters: [],
                measures: [
                    {
                        kind: 'inline',
                        operator: { kind: 'sum', fieldId: id('balance') },
                        measureId: `${NS}measure.custom_balance`,
                        label: 'Balance',
                    },
                ],
                outputs: [{ kind: 'table' }, { kind: 'csv' }],
            }));
            const draft = await opened.service.draft(report, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            const { tenantId, environmentId, principalId } = app.runtime.identity;
            const { app: live } = (await pool.query(`SELECT platform.document_app($1, $2, release_id) AS app
                 FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1, $2)`, [tenantId, environmentId])).rows[0];
            const boundary = [
                ['semantic-query-boundary', 'gateway.semantic-query'],
                ['semantic-operation-boundary', 'gateway.semantic-operation'],
                ['legal-entity-read-scope', 'scope.legal-entity'],
            ].map(([permission, resource]) => [
                `northstar.runtime:permission.${permission}`,
                `northstar.runtime:${resource}`,
            ]);
            const hold = async (reads, choices) => {
                await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = now()
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [tenantId, environmentId, principalId]);
                const role = (0, node_crypto_1.randomUUID)();
                await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [tenantId, environmentId, role, `figures-${role}`]);
                const permissions = reads.map((type) => `${NS}permission.${type}_read`);
                for (const [permission, resource] of [
                    ...boundary,
                    ...reads.map((type, index) => [
                        permissions[index],
                        `${NS}entity.${type}`,
                    ]),
                    ...(0, index_js_1.roleChoiceGrants)(live, {
                        applicationPermissions: permissions,
                        choices,
                    }),
                ])
                    await pool.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)', [tenantId, environmentId, role, permission, resource]);
                await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
               VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [tenantId, environmentId, principalId, role, agent_world_js_1.COMPANY]);
            };
            const run = (more = {}) => app.runtime.entry.run({}, (view) => app.runtime.queryGateway.invokeGrouped(view, {
                queryId: (0, declared_report_js_1.reportQueryId)(report.reportId),
                company: agent_world_js_1.COMPANY,
                parameters: {},
                pageSize: 5,
                ...more,
            }));
            const withheld = { kind: 'unavailable' };
            await t.test('without the tick it is withheld', async () => {
                await hold(['customer_invoice'], []);
                strict_1.default.deepEqual(await run(), withheld);
            });
            await t.test('with it, over what the role reads', async () => {
                await hold(['customer_invoice'], ['customers', 'reportFigures']);
                const page = await run();
                strict_1.default.equal(page.kind, 'page', JSON.stringify(page));
                strict_1.default.ok(page.kind === 'page');
                // Never as a file, and never for another company.
                strict_1.default.deepEqual(await run({ export: { resultDigest: page.resultDigest } }), withheld);
                strict_1.default.deepEqual(await run({ company: (0, node_crypto_1.randomUUID)() }), withheld);
            });
            await t.test('not over invoices the role may not read', async () => {
                await hold(['sales_order'], ['customers', 'reportFigures']);
                strict_1.default.deepEqual(await run(), withheld);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
