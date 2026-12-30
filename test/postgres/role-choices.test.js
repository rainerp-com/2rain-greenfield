"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-590 (estimate 95 s)
/**
 * ROLE-CHOICES-1: what a tick on a one-company role opens, and what it does
 * not. The ticks are written as the grants 0301 turns them into, on the role a
 * person holds in one company, and asked through the real gateway and pages.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const ns = 'northstar.app';
const CUSTOMER = '71000000-0000-4000-8000-000000000001';
const field = (local) => `${ns}:field.${local}`;
const TYPES = {
    customers: ['party', 'party_address', 'party_role'],
    items: ['item', 'item_alias'],
    locations: ['location'],
};
(0, node_test_1.default)('a tick on a one-company role opens exactly its own list', async (t) => {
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
        const page = async (parameters) => {
            const response = await fetch(`${app.baseUrl}/?${new URLSearchParams(parameters)}`, { headers });
            return { html: await response.text(), status: response.status };
        };
        const invoke = (queryId, args) => app.runtime.entry.run({ headers }, (view) => app.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${ns}:query.${queryId}`,
            arguments: args,
        }));
        const list = (queryId, more = {}) => invoke(queryId, {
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
        const refused = (work, message) => strict_1.default.rejects(work, semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError, message);
        const item = (await list('item_list')).records[0];
        const customer = (await invoke('party_get', { recordId: CUSTOMER }))
            .records[0];
        const summary = String(customer.values[field('party_contact_summary')]);
        const principalId = await app.runtime.entry.run({ headers }, (view) => Promise.resolve(view.principalId));
        // The person now holds every role in one company only.
        const roles = (await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
            WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3
              AND revoked_at IS NULL RETURNING role_id`, [tenantId, environmentId, principalId, scope])).rows.map((row) => row.role_id);
        // The reads of what items cost are taken away: this is not a buyer.
        await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = now()
          WHERE tenant_id = $1 AND environment_id = $2 AND role_id = ANY($3)
            AND permission_id = ANY($4) AND revoked_at IS NULL`, [
            tenantId,
            environmentId,
            roles,
            [
                'item_read',
                'party_read',
                'location_read',
                'party_role_read',
                'party_address_read',
                'item_alias_read',
                'vendor_bill_read',
            ].map((id) => `${ns}:permission.${id}`),
        ]);
        const role = async (key, company) => {
            const { rows } = await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
           VALUES ($1, $2, gen_random_uuid(), $3) RETURNING role_id`, [tenantId, environmentId, key]);
            await pool.query(`INSERT INTO platform.current_policy_memberships
             (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [tenantId, environmentId, principalId, rows[0].role_id, company]);
            return rows[0].role_id;
        };
        const definition = {
            entities: Object.values(TYPES)
                .flat()
                .map((type) => ({ entityId: `${ns}:entity.${type}` })),
        };
        const tick = async (roleId, choice) => {
            for (const [permission, resource] of (0, index_js_1.roleChoiceGrants)(definition, {
                applicationPermissions: [],
                choices: [choice],
            }))
                await pool.query(`INSERT INTO platform.current_policy_permission_grants
               (tenant_id, environment_id, role_id, permission_id, resource_id)
             VALUES ($1, $2, $3, $4, $5)`, [tenantId, environmentId, roleId, permission, resource]);
        };
        const untick = (roleId) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = now()
            WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3 AND revoked_at IS NULL`, [tenantId, environmentId, roleId]);
        await t.test('without a tick every shared list is refused', async () => {
            for (const type of Object.values(TYPES).flat())
                await refused(list(`${type}_list`), type);
        });
        await t.test('each tick opens its own list and no other', async () => {
            for (const choice of ['customers', 'items', 'locations']) {
                const only = await role(`tick-${choice}`, scope);
                await tick(only, choice);
                for (const [of, types] of Object.entries(TYPES))
                    for (const type of types)
                        if (of === choice) {
                            const { records } = await list(`${type}_list`);
                            const shown = (0, index_js_1.sharedRecordFieldIds)(`${ns}:entity.${type}`);
                            for (const record of records)
                                strict_1.default.ok(Object.keys(record.values).every((id) => shown.has(id)), type);
                        }
                        else
                            await refused(list(`${type}_list`), type);
                await untick(only);
                for (const type of TYPES[choice])
                    await refused(list(`${type}_list`));
            }
        });
        const clerk = await role('clerk', scope);
        await tick(clerk, 'customers');
        await tick(clerk, 'items');
        await t.test('a customer is whole; an item has no cost', async () => {
            const one = (await invoke('party_get', { recordId: CUSTOMER }))
                .records[0];
            strict_1.default.deepEqual(one.values, customer.values);
            strict_1.default.ok(!('namesOnly' in one));
            const read = (await invoke('item_get', { recordId: item.recordId }))
                .records[0];
            const costs = ['cad', 'usd', 'eur'].map((currency) => field(`item_standard_cost_${currency}`));
            for (const cost of costs) {
                strict_1.default.ok(!(cost in read.values), cost);
                strict_1.default.ok(read.withheldFieldIds?.includes(cost), cost);
                await strict_1.default.rejects(list('item_list', {
                    sort: [{ fieldId: cost, direction: 'ascending' }],
                }));
                await strict_1.default.rejects(list('item_list', { sumField: cost }));
            }
            strict_1.default.equal(read.values[field('item_price_cad')], item.values[field('item_price_cad')]);
            strict_1.default.equal((await list('party_list', { search: summary })).records.length, 1);
        });
        await t.test('the person who also reads every cost source sees no cost by the tick', async () => {
            await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
              WHERE tenant_id = $1 AND environment_id = $2 AND role_id = ANY($3)
                AND permission_id = ANY($4)`, [
                tenantId,
                environmentId,
                roles,
                ['vendor_bill_read', 'item_read'].map((id) => `${ns}:permission.${id}`),
            ]);
            const read = (await invoke('item_get', { recordId: item.recordId }))
                .records[0];
            strict_1.default.ok(!(field('item_standard_cost_cad') in read.values));
            // Nor by the order of the rows.
            await strict_1.default.rejects(list('item_list', {
                sort: [
                    {
                        fieldId: field('item_standard_cost_cad'),
                        direction: 'ascending',
                    },
                ],
            }));
            await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = now()
              WHERE tenant_id = $1 AND environment_id = $2 AND role_id = ANY($3)
                AND permission_id = ANY($4) AND revoked_at IS NULL`, [
                tenantId,
                environmentId,
                roles,
                ['vendor_bill_read', 'item_read'].map((id) => `${ns}:permission.${id}`),
            ]);
        });
        await t.test('the pages show the record and write nothing', async () => {
            const contacts = await page({ surface: `${ns}:surface.party_list` });
            strict_1.default.equal(contacts.status, 200);
            strict_1.default.ok(contacts.html.includes(summary));
            strict_1.default.doesNotMatch(contacts.html, /data-shared-names-only/u);
            const record = await page({
                surface: `${ns}:surface.party_detail`,
                record: CUSTOMER,
            });
            strict_1.default.equal(record.status, 200);
            const words = (0, visible_text_js_1.pageText)(record.html);
            strict_1.default.ok(record.html.includes(summary), `the record page: ${words.slice(0, 1500)}`);
            const product = await page({
                surface: `${ns}:surface.item_detail`,
                record: item.recordId,
            });
            strict_1.default.equal(product.status, 200);
            strict_1.default.match(product.html, /Standard cost[^<]*/u);
            strict_1.default.doesNotMatch(product.html, /name="[^"]*item_standard_cost/u);
        });
        await t.test('nothing of another company, and no page of one company, opens', async () => {
            await refused(invoke('sales_order_list', {
                includeArchived: false,
                [`${ns}:parameter.sales_order_list_legal_entity_scope`]: other.recordId,
            }));
            await refused(invoke('legal_entity_get', { recordId: other.recordId }));
            await refused(invoke('item_stock_list', {
                includeArchived: false,
                [`${ns}:parameter.item_stock_list_legal_entity_id`]: scope,
            }));
            // The page of a customer shows the record, not what they owe in the
            // companies of the business.
            const owing = (await invoke('party_credit_get', { recordId: CUSTOMER })).records[0];
            strict_1.default.deepEqual(owing.values, customer.values);
            strict_1.default.doesNotMatch(JSON.stringify([owing.values, owing.displayValues ?? {}]), /metric\.customer_/u);
        });
        await t.test('another tenant’s contact is never found', async () => {
            // A copy of the customer and its address in another tenant's rows.
            const foreign = (0, node_crypto_1.randomUUID)();
            const NAME = 'Zyzzyva Foreign Traders';
            const tables = await pool.query(`SELECT e->>'entityId' AS entity, e->>'physicalTableName' AS name, e->'columns' AS columns
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
               JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
               JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash AND blob.artifact_kind = 'projectionChunk'
               CROSS JOIN LATERAL jsonb_array_elements(convert_from(blob.canonical_bytes, 'UTF8')::jsonb->'entities') e
              WHERE (p.tenant_id, p.environment_id) = ($1, $2) AND e->>'entityId' = ANY($3)
                AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [
                tenantId,
                environmentId,
                [`${ns}:entity.party`, `${ns}:entity.party_address`],
            ]);
            strict_1.default.equal(tables.rows.length, 2);
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query("SET LOCAL session_replication_role = 'replica'");
                for (const { entity, name: table, columns } of tables.rows) {
                    const text = columns.find(({ canonicalFieldId }) => /party_name$|address_street$/u.test(canonicalFieldId)).physicalName;
                    const { rows: plain } = await client.query(`SELECT attname AS name FROM pg_attribute
                WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`, [`north_star_module.${pg_1.default.escapeIdentifier(table)}`]);
                    const written = plain.map(({ name }) => pg_1.default.escapeIdentifier(name));
                    const copied = await client.query(`INSERT INTO north_star_module.${pg_1.default.escapeIdentifier(table)} (${written.join(', ')})
                 SELECT ${written.map((name) => `(copy).${name}`).join(', ')}
                   FROM (SELECT jsonb_populate_record(one, jsonb_build_object('tenant_id', $1::uuid, 'record_id', gen_random_uuid()) || jsonb_build_object($2::text, $3::text)) AS copy
                           FROM north_star_module.${pg_1.default.escapeIdentifier(table)} one WHERE tenant_id = $4 LIMIT 1) copies`, [foreign, text, NAME, tenantId]);
                    if (entity.endsWith('.party'))
                        strict_1.default.equal(copied.rowCount, 1);
                }
                await client.query('COMMIT');
            }
            catch (error) {
                await client.query('ROLLBACK');
                throw error;
            }
            finally {
                client.release();
            }
            const other = (await pool.query(`SELECT record_id AS id FROM north_star_module.${pg_1.default.escapeIdentifier(tables.rows.find(({ entity }) => entity.endsWith('.party')).name)} WHERE tenant_id = $1`, [foreign])).rows[0].id;
            const nothing = (answer) => strict_1.default.deepEqual(answer.records, []);
            nothing(await list('party_list', { search: NAME }));
            nothing(await list('party_address_list', { search: NAME }));
            nothing(await invoke('party_search', { text: NAME }));
            nothing(await invoke('party_resolve', { text: NAME }));
            nothing(await invoke('party_get', { recordId: other }));
            const whole = await list('party_list');
            const { rows } = await pool.query(`SELECT count(*)::int AS mine FROM north_star_module.${pg_1.default.escapeIdentifier(tables.rows.find(({ entity }) => entity.endsWith('.party')).name)} WHERE tenant_id = $1 AND archived_at IS NULL`, [tenantId]);
            strict_1.default.equal(whole.listCoverage?.totalCount, rows[0].mine);
            for (const shown of [
                await page({ surface: `${ns}:surface.party_list`, q: NAME }),
                await page({ surface: `${ns}:surface.party_detail`, record: other }),
            ])
                strict_1.default.equal(shown.html.split(NAME).length - 1 <= 1, true);
        });
        await t.test('a tick taken away closes the list at once', async () => {
            await untick(clerk);
            await refused(list('party_list'));
            await refused(list('item_list'));
            const contacts = await page({ surface: `${ns}:surface.party_list` });
            strict_1.default.ok(!contacts.html.includes(summary));
        });
        await t.test('the database and the form work out the same grants', async () => {
            const { rows } = await pool.query(`SELECT platform.document_app($1, $2, release_id) AS app
               FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1, $2)`, [tenantId, environmentId]);
            const { app: live } = rows[0];
            const reads = live.permissions
                .filter((permission) => permission.action === 'read')
                .map((permission) => permission.permissionId);
            for (const choices of [
                ...index_js_1.ROLE_CHOICES.map((choice) => choice === 'addFiles'
                    ? ['addFiles', 'openFiles']
                    : [choice]),
                index_js_1.ROLE_CHOICES,
            ])
                for (const applicationPermissions of [
                    reads,
                    reads.filter((id) => /sales_order_read|item_read/u.test(id)),
                    [],
                ]) {
                    const grants = await pool.query('SELECT north_star_internal.staff_choice_grants($1::jsonb, $2::jsonb) AS grants', [
                        JSON.stringify(live),
                        JSON.stringify({ applicationPermissions, choices }),
                    ]);
                    strict_1.default.deepEqual(grants.rows[0].grants, (0, index_js_1.roleChoiceGrants)(live, { applicationPermissions, choices }), choices.join());
                }
            const all = await pool.query('SELECT north_star_internal.staff_choice_grants($1::jsonb, $2::jsonb) AS grants', [
                JSON.stringify(live),
                JSON.stringify({
                    applicationPermissions: 'all',
                    choices: index_js_1.ROLE_CHOICES,
                }),
            ]);
            strict_1.default.deepEqual(all.rows[0].grants, [], '"all" takes a tick');
        });
        await t.test('who writes a role with ticks holds in one scope all it names and brings', async () => {
            const { rows } = await pool.query(`SELECT platform.document_app($1, $2, release_id) AS app
               FROM platform.active_release_pointers WHERE (tenant_id, environment_id) = ($1, $2)`, [tenantId, environmentId]);
            const live = JSON.stringify(rows[0].app);
            const named = `${ns}:permission.party_read`;
            const held = async (choices) => (await pool.query('SELECT north_star_internal.staff_choices_held($1, $2, $3, $4::jsonb, $5::jsonb) AS held', [
                tenantId,
                environmentId,
                principalId,
                live,
                JSON.stringify({
                    roleKey: 'counter',
                    applicationPermissions: [named],
                    ...(choices && { choices }),
                }),
            ])).rows[0].held;
            const give = (roleId) => pool.query(`INSERT INTO platform.current_policy_permission_grants
                 (tenant_id, environment_id, role_id, permission_id, resource_id)
               VALUES ($1, $2, $3, $4, $5)`, [tenantId, environmentId, roleId, named, `${ns}:entity.party`]);
            strict_1.default.equal(await held(), true, 'a role without ticks is asked');
            strict_1.default.equal(await held(['locations']), false);
            // What it names in one company, what it brings in another.
            const here = await role('author-here', scope);
            const there = await role('author-there', other.recordId);
            await give(here);
            await tick(there, 'locations');
            strict_1.default.equal(await held(['locations']), false, 'two companies add up');
            await tick(here, 'locations');
            strict_1.default.equal(await held(['locations']), true);
            strict_1.default.equal(await held(['items', 'locations']), false);
            const seat = await role('staff-owner', null);
            strict_1.default.ok(seat);
            strict_1.default.equal(await held(index_js_1.ROLE_CHOICES), false, 'a seat without a person');
            await pool.query(`INSERT INTO platform.staff_accounts
               (tenant_id, environment_id, principal_id, user_handle, display_name, recovery_contact, status)
             VALUES ($1, $2, $3, $4, 'Seated owner', 'Attended', 'active')`, [tenantId, environmentId, principalId, (0, node_crypto_1.randomBytes)(32)]);
            strict_1.default.equal(await held(index_js_1.ROLE_CHOICES), true, 'the owner may not tick');
        });
        await t.test('a role with ticks waits for its own yes', async () => {
            const waits = async (more) => (await pool.query('SELECT north_star_internal.staff_part_waits($1, $2, $3::jsonb) AS waits', [
                tenantId,
                environmentId,
                JSON.stringify({
                    kind: 'saveStaffRole',
                    role: {
                        roleKey: 'counter',
                        applicationPermissions: [],
                        ...more,
                    },
                }),
            ])).rows[0].waits;
            strict_1.default.equal(await waits({}), false);
            strict_1.default.equal(await waits({ choices: ['items'] }), true);
        });
    }, 'demo', 0, 3);
});
