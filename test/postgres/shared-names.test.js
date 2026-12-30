"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-314 (estimate 123 s)
/**
 * SHARED-NAMES-1: the mark "sees shared names" on a role held in one company
 * opens the name and what identifies a record every company shares, and no
 * other field, on every read path; without the mark nothing changes. Real
 * grants and real pages; the mark is given and taken as its live grant.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const withheld_names_js_1 = require("../../apps/web/src/withheld-names.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const document_send_operations_js_1 = require("../../packages/runtime/src/document-send-operations.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const CUSTOMER = '71000000-0000-4000-8000-000000000001';
const field = (local) => `${ns}:field.${local}`;
(0, node_test_1.default)('a one-company role that sees shared names sees names, codes and units, and nothing else', async (t) => {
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
            return { html: await response.text(), status: response.status };
        };
        const invoke = (queryId, args, names = true) => app.runtime.entry.run({ headers }, (view) => app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${ns}:query.${queryId}`,
            arguments: args,
        }, names ? { acceptNamesOnly: true } : {}));
        const list = (queryId, more = {}, names = true) => invoke(queryId, {
            includeArchived: false,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 20,
                relationLabels: [],
                schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
                ...more,
            },
        }, names);
        const orders = (more = {}) => page({
            surface: `${ns}:surface.sales_order_list`,
            [`${ns}:parameter.sales_order_list_legal_entity_scope`]: scope,
            view: 'all',
            ...more,
        });
        const whole = await invoke('party_get', { recordId: CUSTOMER }, false);
        const customer = whole.records[0];
        const name = String(customer.values[field('party_name')]);
        const summary = String(customer.values[field('party_contact_summary')]);
        strict_1.default.ok(name.length > 3 && summary.length > 3);
        strict_1.default.ok(!('namesOnly' in customer), 'a whole read is not names only');
        const moved = await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
          WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
            AND revoked_at IS NULL RETURNING role_id`, [tenantId, environmentId, principalId, scope]);
        const roles = moved.rows.map((row) => row.role_id);
        strict_1.default.ok(roles.length);
        const holding = await pool.query(`SELECT DISTINCT role_id FROM platform.current_policy_permission_grants
          WHERE tenant_id = $1 AND environment_id = $2 AND role_id = ANY($3)
            AND permission_id = $4 AND revoked_at IS NULL`, [tenantId, environmentId, roles, `${ns}:permission.party_read`]);
        strict_1.default.ok(holding.rows.length);
        const mark = (ids) => pool.query(`INSERT INTO platform.current_policy_permission_grants
             (tenant_id, environment_id, role_id, permission_id, resource_id)
           SELECT $1, $2, id, $4, $5 FROM unnest($3::uuid[]) id`, [
            tenantId,
            environmentId,
            ids,
            index_js_1.SHARED_NAMES_PERMISSION_ID,
            index_js_1.SHARED_NAMES_RESOURCE_ID,
        ]);
        const unmark = () => pool.query(`UPDATE platform.current_policy_permission_grants
              SET revoked_at = transaction_timestamp()
            WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
              AND revoked_at IS NULL`, [tenantId, environmentId, index_js_1.SHARED_NAMES_PERMISSION_ID]);
        const SHARED = ['item', 'party', 'location'];
        /** BATCH-257: whether "Sent to" is told of a document for a contact. */
        const addressee = () => app.runtime.entry.run({ headers }, (view) => (0, document_send_operations_js_1.mayReadAddressee)(view, app.runtime.queryGateway, { counterpartyEntityId: `${ns}:entity.party` }, [scope]));
        await t.test('without the mark every shared read is refused', async () => {
            for (const type of SHARED) {
                await strict_1.default.rejects(list(`${type}_list`), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
                const refused = await page({
                    surface: `${ns}:surface.${type}_list`,
                });
                strict_1.default.doesNotMatch(refused.html, /data-shared-names-only/u);
                strict_1.default.ok(!refused.html.includes(name));
            }
            const shown = await orders();
            strict_1.default.match(shown.html, /data-name-withheld/u);
            strict_1.default.ok(!shown.html.includes(name));
            strict_1.default.equal(await addressee(), false, 'to whom a document was sent is told to somebody without the customer’s name');
        });
        await t.test('the mark in one role never opens the reads of another role', async () => {
            const lone = (await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, gen_random_uuid(), 'names-alone') RETURNING role_id`, [tenantId, environmentId])).rows[0].role_id;
            await pool.query(`INSERT INTO platform.current_policy_memberships
               (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [tenantId, environmentId, principalId, lone, scope]);
            await mark([lone]);
            for (const type of SHARED)
                await strict_1.default.rejects(list(`${type}_list`), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            // The page decides from grants it read once: the same rule there.
            strict_1.default.ok(!(await orders()).html.includes(name), 'the page opened the reads of another role');
            await unmark();
        });
        await mark(roles);
        await t.test('names, codes and units are answered alone', async () => {
            const expected = {
                item: ['item_base_unit', 'item_name', 'item_sku'],
                location: ['location_code', 'location_name'],
                party: ['party_name', 'party_number'],
            };
            for (const type of SHARED) {
                const answer = await list(`${type}_list`);
                strict_1.default.ok(answer.records.length > 0);
                for (const record of answer.records) {
                    strict_1.default.equal(record.namesOnly, true);
                    for (const values of [record.values, record.displayValues ?? {}])
                        strict_1.default.deepEqual(Object.keys(values).sort(), expected[type].map(field));
                    strict_1.default.deepEqual(Object.keys(record).sort(), [
                        'archived',
                        'displayValues',
                        'entityId',
                        'namesOnly',
                        'recordId',
                        'revision',
                        'values',
                    ].filter((key) => key !== 'displayValues' || record.displayValues));
                }
            }
            const one = await invoke('party_get', { recordId: CUSTOMER });
            strict_1.default.deepEqual(one.records[0].values, {
                [field('party_name')]: name,
                [field('party_number')]: customer.values[field('party_number')],
            });
        });
        await t.test('a direct request for the record stays refused, as does its company', async () => {
            for (const [queryId, args] of [
                ['party_get', { recordId: CUSTOMER }],
                ['party_resolve', { text: name }],
                ['party_search', { text: name }],
            ])
                await strict_1.default.rejects(invoke(queryId, args, false), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            for (const queryId of [
                'party_address_list',
                'party_role_list',
                'price_list_entry_list',
            ])
                await strict_1.default.rejects(list(queryId), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            await strict_1.default.rejects(invoke('legal_entity_get', { recordId: other.recordId }), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            // Another company's own records stay closed.
            await strict_1.default.rejects(invoke('sales_order_list', {
                includeArchived: false,
                [`${ns}:parameter.sales_order_list_legal_entity_scope`]: other.recordId,
            }), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        });
        await t.test('a hidden field is not searched, sorted, narrowed or added up', async () => {
            strict_1.default.equal((await list('party_list', { search: name })).records.length, 1);
            strict_1.default.equal((await list('party_list', { search: summary })).records.length, 0, 'the search looked in a hidden field');
            strict_1.default.equal((await invoke('party_search', { text: summary })).records.length, 0);
            const limit = field('party_credit_limit');
            for (const more of [
                { sort: [{ fieldId: limit, direction: 'ascending' }] },
                {
                    fieldFilters: [
                        { fieldId: field('party_credit_hold'), value: 'true' },
                    ],
                },
            ])
                await strict_1.default.rejects(list('party_list', more));
            await strict_1.default.rejects(list('item_list', { sumField: field('item_price_cad') }), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            await strict_1.default.rejects(invoke('party_get', {
                recordId: CUSTOMER,
                relationTargets: [`${ns}:relation.location_parent`],
            }), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            await strict_1.default.rejects(list('sales_order_list', {
                relationLabels: [
                    {
                        relationId: `${ns}:relation.sales_order_party`,
                        fieldId: limit,
                        queryId: `${ns}:query.party_list`,
                    },
                ],
            }));
        });
        await t.test('the decision stays a refusal, for a read alone, and a workflow needs the mark approved', async () => {
            const runtime = new pg_1.default.Pool({
                ...pool.options,
                max: 2,
                user: 'north_star_runtime',
            });
            try {
                const permissionId = `${ns}:permission.party_read`;
                const bindings = (0, current_policy_js_1.currentPolicyBindingsFromPermissions)([
                    {
                        action: 'read',
                        permissionId,
                        resource: { targetId: `${ns}:entity.party` },
                    },
                ]);
                const decide = (kind, ceiling) => app.runtime.entry.run({ headers }, async (view) => {
                    const { decision, namesOnly } = await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(new current_policy_js_1.PostgresCurrentPolicyGateway(runtime, bindings, [], ceiling), view, permissionId, { kind, arguments: {} });
                    return [decision, namesOnly ?? false];
                });
                const read = 'registeredSemanticQueryPolicyInput';
                strict_1.default.deepEqual(await decide(read), ['DENY', true]);
                for (const kind of [
                    'semanticOperationEligibilityPolicyInput',
                    'registeredSemanticOperationPolicyInput',
                    'registeredSemanticDependentReadPolicyInput',
                    'registeredSemanticListFiguresPolicyInput',
                ])
                    strict_1.default.deepEqual(await decide(kind), ['DENY', false], kind);
                strict_1.default.deepEqual(await decide(read, ({ permissionId: asked }) => asked !== index_js_1.SHARED_NAMES_PERMISSION_ID), ['DENY', false], 'a ceiling that lacks the mark was given the names');
                for (const operation of ['party_update', 'item_create'])
                    strict_1.default.equal(await app.runtime.entry.run({ headers }, (view) => app.runtime.operationGateway.previewEligibility(view, [`${ns}:operation.${operation}`], null)), 'ineligible', operation);
            }
            finally {
                await runtime.end();
            }
        });
        await t.test('lists and pages show names and hide the rest', async () => {
            const shown = await orders();
            strict_1.default.equal(shown.status, 200);
            strict_1.default.ok(shown.html.includes(name), 'the order list hides the name');
            strict_1.default.equal(await addressee(), true);
            const file = await orders({ export: 'csv' });
            strict_1.default.ok(file.html.includes(name));
            const contacts = await page({ surface: `${ns}:surface.party_list` });
            const record = await page({
                surface: `${ns}:surface.party_detail`,
                record: CUSTOMER,
            });
            // A product's page asks for a company for its stock; its names do not.
            const answered = await list('item_list');
            const item = answered.records[0];
            const product = await page({
                surface: `${ns}:surface.item_detail`,
                record: item.recordId,
            });
            strict_1.default.equal(product.status, 200);
            strict_1.default.match(product.html, /data-shared-names-only/u);
            strict_1.default.ok(product.html.includes(String(item.values[field('item_sku')])));
            for (const [at, opened] of [
                ['list', contacts],
                ['record', record],
            ]) {
                strict_1.default.equal(opened.status, 200, at);
                strict_1.default.match(opened.html, /data-shared-names-only/u, at);
                strict_1.default.ok(opened.html.includes(name), at);
                strict_1.default.ok(opened.html.includes(withheld_names_js_1.NAME_NOT_SHOWN), at);
                strict_1.default.ok(!opened.html.includes(summary), at);
                strict_1.default.doesNotMatch(opened.html, /net_30|Net 30/u, at);
            }
        });
        await t.test('taking the mark away closes the names at once', async () => {
            await unmark();
            await strict_1.default.rejects(list('party_list'), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            strict_1.default.ok(!(await orders()).html.includes(name));
        });
    }, 'demo', 0, 3);
});
