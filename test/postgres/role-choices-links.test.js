"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-266 (estimate 386 s)
/**
 * ROLE-CHOICES-1: a link the company added to a shared list says anything it
 * likes ("Do not supply"), so a tick shows it no more than a field the company
 * added: not on the page, in the list, by a sort or a filter, nor from the
 * other end. The person may read the linked type everywhere.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const customer_link_fixture_js_1 = require("../helpers/customer-link-fixture.js");
const NS = 'northstar.app:';
const RISK = 'custom_risk_class';
const SECRET = 'Do not supply';
const linkOf = (type) => `${NS}relation.custom_${type}_supply_rule`;
(0, node_test_1.default)('a link the company added to a shared list is not shown by a tick', { timeout: 1_700_000 }, async (t) => {
    await (0, customer_link_fixture_js_1.withCustomerLink)('role-choices-links', async (f) => {
        const { pool } = f;
        const { tenantId, environmentId } = f.staff;
        // The contacts take a link once they have an own field.
        await f.live({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Risk class',
                    companyOwnership: 'tenantShared',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addField',
                    entity: `${NS}entity.party`,
                    field: { label: 'IBAN', type: 'text' },
                },
            ],
        });
        await f.live({
            kind: 'changeSet',
            patches: ['party', 'item'].map((type) => ({
                kind: 'addLink',
                entity: `${NS}entity.${type}`,
                target: `${NS}entity.${RISK}`,
                label: 'Supply rule',
                required: false,
            })),
        });
        const made = async (type, values, relations = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const done = await f.world.invoke(`${type}_create`, {
                recordId,
                values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                    `${NS}field.${type}_${name}`,
                    value,
                ])),
                relations,
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
        };
        const risk = await made(RISK, { name: SECRET });
        const records = {
            party: await made('party', {
                name: 'Zinnia Trading',
                number: 'C-771',
                contact_summary: 'By phone',
            }, { [linkOf('party')]: risk }),
            item: await made('item', {
                name: 'Zinnia gasket',
                sku: 'ZG-1',
                base_unit: 'EA',
                inventory_policy: `${NS}option.item_inventory_policy_stocked`,
            }, { [linkOf('item')]: risk }),
        };
        const headers = { cookie: 'northstar-demo-actor=buyer' };
        const as = (work) => f.app.runtime.entry.run({ headers }, work);
        const person = await as((view) => Promise.resolve(view.principalId));
        const { app: live } = (await pool.query('SELECT platform.document_app($1,$2) AS app', [tenantId, environmentId])).rows[0];
        const permissions = live.permissions;
        const hold = async (reads, choices, at) => {
            const role = (0, node_crypto_1.randomUUID)();
            await pool.query('INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1, $2, $3, $4)', [tenantId, environmentId, role, `links-${role}`]);
            const named = reads.map((type) => `${NS}permission.${type}_read`);
            for (const [permission, resource] of [
                ...[
                    ['semantic-query-boundary', 'gateway.semantic-query'],
                    ['semantic-operation-boundary', 'gateway.semantic-operation'],
                    ['legal-entity-read-scope', 'scope.legal-entity'],
                ].map(([name, resource]) => [
                    `northstar.runtime:permission.${name}`,
                    `northstar.runtime:${resource}`,
                ]),
                ...permissions
                    .filter((one) => named.includes(one.permissionId))
                    .map((one) => [one.permissionId, one.resource.targetId]),
                ...(0, index_js_1.roleChoiceGrants)(live, { applicationPermissions: named, choices }),
            ])
                await pool.query('INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1, $2, $3, $4, $5)', [tenantId, environmentId, role, permission, resource]);
            await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [tenantId, environmentId, person, role, at]);
        };
        const invoke = (query, args) => as((view) => f.app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${NS}query.${query}`,
            arguments: args,
        }));
        const list = (type, more = {}) => invoke(`${type}_list`, {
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
        });
        const label = (type) => ({
            relationLabels: [
                {
                    relationId: linkOf(type),
                    queryId: `${NS}query.${RISK}_list`,
                    fieldId: `${NS}field.${RISK}_name`,
                },
            ],
        });
        const refused = (work, message) => strict_1.default.rejects(work, semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError, message);
        const page = async (parameters) => {
            const response = await fetch(`${f.app.baseUrl}/?${new URLSearchParams(parameters)}`, { headers });
            return { html: await response.text(), status: response.status };
        };
        // Who may read the lists themselves sees the link: it is there to see.
        const [first] = (await list('party', { ...label('party'), search: 'Zinnia' })).records;
        strict_1.default.equal(first.relationLabels[linkOf('party')].label, SECRET);
        await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = now()
          WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [tenantId, environmentId, person]);
        await hold(['sales_order'], ['customers', 'items'], customer_link_fixture_js_1.company);
        await hold([RISK], [], null);
        strict_1.default.equal((await list(RISK)).records.length, 1);
        for (const type of ['party', 'item']) {
            const link = linkOf(type);
            await t.test(`${type}: not in the list, by a sort or a filter`, async () => {
                strict_1.default.equal((await list(type, { search: 'Zinnia' })).records.length, 1);
                await refused(list(type, label(type)), 'the column');
                await refused(list(type, {
                    ...label(type),
                    sort: [{ fieldId: link, direction: 'ascending' }],
                }), 'the order');
                await refused(list(type, { parentScope: { relationId: link, recordId: risk } }), 'the records of one class');
                await refused(list(RISK, {
                    relatedFilter: {
                        queryId: `${NS}query.${type}_list`,
                        relationId: link,
                        fieldFilters: [
                            {
                                fieldId: `${NS}field.${type}_name`,
                                value: type === 'party' ? 'Zinnia Trading' : 'Zinnia gasket',
                            },
                        ],
                    },
                }), 'the class, asked from the other end');
            });
            await t.test(`${type}: not on the record`, async () => {
                const { records: read } = await invoke(`${type}_get`, {
                    recordId: records[type],
                    relationTargets: [link],
                });
                strict_1.default.equal(read.length, 1);
                strict_1.default.ok(!JSON.stringify(read).includes(risk));
                strict_1.default.ok(!JSON.stringify(read).includes(link));
            });
            await t.test(`${type}: the pages work and leave it out`, async () => {
                for (const parameters of [
                    { surface: `${NS}surface.${type}_list`, q: 'Zinnia' },
                    {
                        surface: `${NS}surface.${type}_detail`,
                        record: records[type],
                    },
                ]) {
                    const shown = await page(parameters);
                    strict_1.default.equal(shown.status, 200, shown.html.slice(0, 1500));
                    strict_1.default.match(shown.html, /Zinnia (?:Trading|gasket)/u);
                    strict_1.default.ok(!shown.html.includes(SECRET), 'the class is on the page');
                    strict_1.default.ok(!shown.html.includes(risk), 'its ID is on the page');
                }
            });
        }
    });
});
