"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ledgerRole = exports.field = exports.permission = exports.PRIYA = exports.NORA = exports.NS = void 0;
exports.withRoleSharedWorld = withRoleSharedWorld;
/**
 * ROLE-SHARED-1: one application with two companies. Nora is the installed
 * owner (the demo's manager). Priya is the demo's second sign-in; she holds one
 * role in ONE company, with the grants the platform's own functions derive from
 * its rights and ticks, and nothing else.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const ledger_refusals_js_1 = require("../../apps/web/src/ledger-refusals.js");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const ledger_capability_executor_js_1 = require("../../packages/postgres-provider/src/ledger-capability-executor.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const page_form_js_1 = require("./page-form.js");
const postgres_js_1 = require("./postgres.js");
const visible_text_js_1 = require("./visible-text.js");
exports.NS = 'northstar.app:';
exports.NORA = { headers: { cookie: 'northstar-demo-actor=manager' } };
exports.PRIYA = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const permission = (name) => `${exports.NS}permission.${name}`;
exports.permission = permission;
const field = (name) => `${exports.NS}field.${name}`;
exports.field = field;
const ledgerRole = (name) => `northstar.ledger:role.${name}`;
exports.ledgerRole = ledgerRole;
const books = {
    posting: true,
    payable: true,
    spreadCosts: 'prepaid_expense',
};
async function open(c, pool, tenantSlug, made) {
    const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
    const app = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
        capabilityOperationExecutorFactories: [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ...open_item_capability_executor_js_1.OPEN_ITEM_CAPABILITY_EXECUTOR_FACTORIES,
            ...ledger_capability_executor_js_1.LEDGER_CAPABILITY_EXECUTOR_FACTORIES,
        ],
        compiledApplication: (0, open_item_fixture_js_1.openItemApplication)({
            ...books,
            ...(made && {
                extraPatches: [
                    ...made.design,
                    ...(made.then?.((0, open_item_fixture_js_1.openItemAuthored)({ ...books, extraPatches: made.design }).authored) ?? []),
                ],
            }),
        }),
        ...(made && { sharedPressList: made.list }),
        databaseUrl,
        tenantSlug,
        migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        // A list over an engine asks the plan of the storage, as a served app has it.
        documents: {},
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
    });
    if (made)
        await pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.role_press_list() RETURNS jsonb
         LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $list$ SELECT '${JSON.stringify(made.list)}'::jsonb $list$`);
    const world = (0, agent_world_js_1.worldOver)(app, String(c.database), databaseUrl, tenantSlug);
    const { rows: tenants } = await pool.query('SELECT p.tenant_id AS t,p.environment_id AS e FROM platform.active_release_pointers p JOIN platform.tenants tn ON tn.id=p.tenant_id WHERE tn.slug=$1', [tenantSlug]);
    const scope = [tenants[0].t, tenants[0].e];
    const principalOf = (who) => app.entry.run(who, (view) => Promise.resolve(view.principalId));
    const priyaId = await principalOf(exports.PRIYA);
    /** Statements as the database itself sees the tenant, and a person. */
    const trusted = async (work, principal) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [...scope, principal ?? '']);
            const value = await work(client);
            await client.query('COMMIT');
            return value;
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    /** The sentence or name of a refusal, or 'done'. */
    const said = (work) => work.then(() => 'done', (error) => (0, plain_refusals_js_1.plainRefusalSentence)(error) ??
        (0, ledger_refusals_js_1.issueAccountGuidance)(error) ??
        error.code ??
        error.message);
    const ok = async (local, input) => {
        const done = await world.invoke(local, input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    let codes = 0;
    const company = async (name) => {
        const id = (0, node_crypto_1.randomUUID)();
        await ok('legal_entity_create', {
            recordId: id,
            relations: {},
            values: {
                [(0, exports.field)('legal_entity_name')]: name,
                [(0, exports.field)('legal_entity_code')]: `CO${String(++codes)}`,
                [(0, exports.field)('legal_entity_is_default')]: false,
                [(0, exports.field)('legal_entity_status')]: `${exports.NS}option.legal_entity_status_active`,
            },
        });
        await trusted(async (client) => {
            await client.query('SELECT north_star_internal.ledger_provision_company($1)', [id]);
            await client.query('SELECT north_star_internal.ledger_set_books_start($1,$2)', [id, '2026-01-01']);
            for (const [code, kind, label] of [
                ['1010', 'cash', 'Bank'],
                ['1400', 'prepaid_expense', 'Prepaid expenses'],
                ['2000', 'payable', 'Payables'],
                ['4000', 'revenue', 'Sales'],
                ['6000', 'expense', 'Expenses'],
                ['6100', 'bank_fees', 'Bank fees'],
            ])
                await client.query('SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),$2,$3,$4,true)', [id, code, (0, exports.ledgerRole)(kind), label]);
        });
        return id;
    };
    /** Priya now holds exactly this role, in exactly this company. */
    const giveRole = async (companyId, rights, choices, 
    /** Beside what she holds in another company. */
    beside = false, 
    /** Its own key, where the design says something of that role. */
    roleKey) => {
        if (!beside)
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=now()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [...scope, priyaId]);
        const roleId = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)`, [...scope, roleId, roleKey ?? `role-${roleId}`]);
        await pool.query(`WITH app AS (SELECT platform.document_app($1,$2,release_id) AS d FROM platform.active_release_pointers
           WHERE (tenant_id,environment_id)=($1,$2)),
         role AS (SELECT jsonb_build_object('applicationPermissions',$4::jsonb,'choices',$5::jsonb) AS r)
       INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,pair->>0,pair->>1 FROM app,role,LATERAL (
         SELECT value AS pair FROM jsonb_array_elements(north_star_internal.staff_selected_grants(d,$4::jsonb,false))
         UNION ALL SELECT value FROM jsonb_array_elements(north_star_internal.staff_choice_grants(d,r))) x`, [
            ...scope,
            roleId,
            JSON.stringify(rights.map(exports.permission)),
            JSON.stringify([...choices].sort()),
        ]);
        await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`, [...scope, priyaId, roleId, companyId]);
        return roleId;
    };
    /** Priya also reads these types, by a right of her own that names no
     * company. It presses nothing. */
    const alsoReads = async (types) => {
        const roleId = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)`, [...scope, roleId, `role-${roleId}`]);
        await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT $1,$2,$3,'${exports.NS}permission.'||t||'_read','${exports.NS}entity.'||t FROM unnest($4::text[]) t`, [...scope, roleId, types]);
        await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
         VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`, [...scope, priyaId, roleId]);
    };
    /** The tick is taken off: its grants, and no other, are gone. */
    const untick = (roleId, mark) => pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE (tenant_id,environment_id,role_id)=($1,$2,$3) AND permission_id=$4 AND revoked_at IS NULL`, [...scope, roleId, `northstar.roles:permission.${mark}`]);
    /** A press, as a page sends it, for the company it names; or with none. */
    const press = (who, local, input, options = {}) => app.entry.run(who, async (view) => {
        const operationId = `${exports.NS}operation.${local}`;
        const { operations } = view.projections.operation.payload;
        const definition = operations.find((one) => one.operationId === operationId);
        strict_1.default.ok(definition, local);
        const done = await app.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: definition.confirmation === 'humanRequired'
                ? app.operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, options.tick
            ? app.operationMediation.issueTickPress(view, options.tick)
            : app.operationMediation.issueInvocation(view, options.channel ?? 'UI', options.company));
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    });
    const read = (who, type, recordId) => app.entry.run(who, (view) => app.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${exports.NS}query.${type}_get`,
        arguments: { recordId },
    }));
    const gateways = {
        queryGateway: app.queryGateway,
        operationGateway: app.operationGateway,
        operationMediation: app.operationMediation,
        taskInputReview: app.taskInputReview,
        recordMerges: app.recordMerges,
    };
    const page = (who, parameters, form) => app.entry.run(who, (view) => {
        const url = '/?' + String(new URLSearchParams(parameters));
        return form
            ? (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, form, gateways)
            : (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, gateways);
    });
    /** A Task of the company's own page, typed, reviewed and confirmed by the
     * forms the page sends; what stood before the yes, and after it. */
    const task = async (who, companyId, name, inputs) => {
        const at = {
            surface: `${exports.NS}surface.legal_entity_detail`,
            record: companyId,
        };
        const action = `${exports.NS}action.bookkeeping_${name}`;
        const opened = await page(who, at);
        const started = await page(who, at, (0, page_form_js_1.formWith)(opened.html, `name="compositionAction" value="${action}"`));
        const typed = (0, page_form_js_1.formWith)(started.html, 'name="taskToken"');
        for (const [key, given] of Object.entries(inputs))
            typed[`${exports.NS}input.bookkeeping_${name}_${key}`] = given;
        const review = await page(who, at, { ...typed, taskStage: 'prepare' });
        if (!review.html.includes('name="preparedId"'))
            return { review: (0, visible_text_js_1.pageText)(review.html), done: '' };
        const done = await page(who, at, {
            ...(0, page_form_js_1.formWith)(review.html, 'name="preparedId"'),
            taskStage: 'confirm',
        });
        return { review: (0, visible_text_js_1.pageText)(review.html), done: (0, visible_text_js_1.pageText)(done.html) };
    };
    return {
        task,
        gateways,
        app,
        pool,
        scope,
        world,
        trusted,
        said,
        ok,
        company,
        giveRole,
        untick,
        alsoReads,
        press,
        read,
        page,
        priyaId,
        noraId: await principalOf(exports.NORA),
    };
}
function withRoleSharedWorld(name, work, made) {
    return (0, postgres_js_1.withEphemeralPostgres)(name, async ({ connection, pool }) => {
        const world = await open(connection, pool, name, made);
        try {
            await work(world);
        }
        finally {
            await world.app.close();
        }
    });
}
