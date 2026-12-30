"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-340 (estimate 133 s)
/**
 * SHARED-LISTS-2: a role held in one company opens the lists of its own work,
 * with the names it may not read marked as such, and opens home in its own
 * company. Real grants, real pages; nobody is given a new permission.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const withheld_names_js_1 = require("../../apps/web/src/withheld-names.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const CUSTOMER = '71000000-0000-4000-8000-000000000001';
(0, node_test_1.default)('a one-company role opens its lists without the names it may not read, and home in its own company', async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const { app, pool, scope } = fixture;
        const { tenantId, environmentId } = app.runtime.identity;
        const headers = { cookie: 'northstar-demo-actor=buyer' };
        const other = await fixture.create('legal_entity', {
            code: 'OTHER',
            name: 'Other company',
            status: `${ns}:option.legal_entity_status_active`,
            is_default: false,
        }, {}, false);
        const principalId = await app.runtime.entry.run({ headers }, (view) => view.principalId);
        const page = async (parameters) => {
            const response = await fetch(`${app.baseUrl}/?${new URLSearchParams(parameters)}`, { headers });
            return {
                html: await response.text(),
                status: response.status,
                url: new URL(response.url),
            };
        };
        const orders = (more = {}) => page({
            surface: `${ns}:surface.sales_order_list`,
            [`${ns}:parameter.sales_order_list_legal_entity_scope`]: scope,
            view: 'all',
            ...more,
        });
        const before = await orders();
        strict_1.default.equal(before.status, 200);
        const column = [
            ...before.html.matchAll(/data-sort-column="([^"]*)"[^>]*>Customer /gu),
        ].map((match) => match[1])[0];
        strict_1.default.ok(column, 'the customer column is not sortable: ' +
            before.html.replace(/[\s\S]*<main/u, '').slice(0, 3000));
        const names = [
            ...before.html.matchAll(/data-column-label="Customer"[^>]*>(?:<[^>]+>)*([^<]+)/gu),
        ].map((match) => match[1]);
        strict_1.default.ok(names.length >= 3 && !names.includes(withheld_names_js_1.NAME_NOT_SHOWN));
        // The same person, now holding every role in one company alone.
        const moved = await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
          WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
            AND revoked_at IS NULL`, [tenantId, environmentId, principalId, scope]);
        strict_1.default.ok(moved.rowCount);
        // Denials recorded for the names' own list. (The order list also reads
        // stock figures it can do without, and records those as before.)
        const denials = async () => (await pool.query(`SELECT action_id FROM platform.trust_action_invocations
              WHERE tenant_id = $1 AND environment_id = $2
                AND outcome = 'DENIED' AND action_id = $3`, [tenantId, environmentId, `${ns}:query.party_list`])).rows.length;
        const list = (queryId, company, relationLabels = []) => app.runtime.entry.run({ headers }, (view) => {
            const definition = view.projections.query.payload.queries.find((entry) => entry.queryId === `${ns}:query.${queryId}`);
            return app.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: definition.queryId,
                arguments: {
                    includeArchived: false,
                    ...(definition.legalEntityScope
                        ? { [definition.legalEntityScope.operand.parameterId]: company }
                        : {}),
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 20,
                        relationLabels,
                        schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                    },
                },
            });
        });
        await t.test('the list opens and marks each hidden name', async () => {
            const recorded = await denials();
            const shown = await orders();
            strict_1.default.equal(shown.status, 200);
            strict_1.default.equal(shown.html.match(/data-name-withheld/gu)?.length, 6);
            strict_1.default.match(shown.html, /3 matching records/u);
            strict_1.default.match(shown.html, /data-list-names-withheld/u);
            for (const name of names)
                strict_1.default.ok(!shown.html.includes(name), 'the page shows ' + name);
            strict_1.default.ok(!shown.html.includes(CUSTOMER), 'the page shows the ID');
            strict_1.default.equal(await denials(), recorded, 'opening the list wrote a denial');
            // The names themselves stay refused: nobody was given a read.
            await strict_1.default.rejects(list('party_list', scope), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        });
        await t.test('sorting and searching by a hidden name is refused', async () => {
            for (const asked of [{ sort: column }, { q: names[0] }]) {
                const refused = await orders(asked);
                strict_1.default.match(refused.html, /data-diagnostic-code="QUERY_PERMISSION_DENIED"/u);
                strict_1.default.doesNotMatch(refused.html, /data-record-id=/u);
                strict_1.default.match(refused.html, /Show this list without searching/u);
            }
        });
        await t.test('the export leaves the names out and says so', async () => {
            const file = await orders({ export: 'csv' });
            const [heading, ...rows] = file.html.trim().split('\r\n');
            strict_1.default.match(heading, /Customer(?:, \w+)*: not shown to you"?$/u);
            strict_1.default.equal(rows.length, 3);
            for (const name of [...names, CUSTOMER])
                strict_1.default.ok(!file.html.includes(name), 'the file holds ' + name);
        });
        await t.test('a link to a record of the own company shows its name, in that company only', async () => {
            const label = [
                {
                    relationId: `${ns}:relation.inventory_transaction_line_transaction`,
                    fieldId: `${ns}:field.inventory_transaction_number`,
                    queryId: `${ns}:query.inventory_transaction_list`,
                },
            ];
            const lines = await list('inventory_transaction_line_list', scope, label);
            strict_1.default.equal(lines.outcome, 'exact');
            strict_1.default.ok(lines.records.length > 0);
            for (const line of lines.records)
                strict_1.default.match(String(line.relationLabels?.[label[0].relationId]?.label), /\w/u);
            await strict_1.default.rejects(list('inventory_transaction_line_list', other.recordId, label), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        });
        await t.test('home opens in the own company alone', async () => {
            const revoked = await pool.query(`UPDATE platform.current_policy_permission_grants
              SET revoked_at = transaction_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2 AND revoked_at IS NULL
              AND permission_id = $3`, [
                tenantId,
                environmentId,
                `${ns}:permission.posted_stock_balance_read`,
            ]);
            strict_1.default.ok(revoked.rowCount);
            const home = await page({ surface: `${ns}:surface.inventory_today` });
            strict_1.default.equal(home.status, 200);
            strict_1.default.match(home.html, /data-launcher-tile=/u);
            strict_1.default.ok([...home.url.searchParams.values()].includes(scope), 'home did not open in the own company: ' + home.url.href);
            strict_1.default.ok(!home.html.includes('Other company'), 'home offers a company the person has no role in');
            strict_1.default.ok(!home.html.includes(other.recordId));
            const parameter = [...home.url.searchParams].find(([, value]) => value === scope)[0];
            const foreign = await page({
                surface: `${ns}:surface.inventory_today`,
                [parameter]: other.recordId,
            });
            strict_1.default.equal(foreign.status, 422);
            strict_1.default.match(foreign.html, /data-diagnostic-code="WORKSPACE_COMPANY_UNAVAILABLE"/u);
            // Entering home gave no read: the stock list is still refused.
            await strict_1.default.rejects(list('posted_stock_balance_list', scope), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        });
    }, 'demo', 0, 3);
});
