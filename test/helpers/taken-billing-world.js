"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withTakenBilling = withTakenBilling;
/**
 * BILL-TAKEN-1: a company with stock, a customer, two items and books, and the
 * commands of an order that is billed for what its slips took: each through
 * the operations a person's pages use. `taken-billing-fixture.ts` designs it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const line_position_js_1 = require("../../apps/web/src/line-position.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const postgres_js_1 = require("./postgres.js");
const taken_billing_fixture_js_1 = require("./taken-billing-fixture.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STOCK = (0, index_js_2.deriveLineStockIds)(`${taken_billing_fixture_js_1.NS}entity.${taken_billing_fixture_js_1.ORDER}_lines`);
const local = (operationId) => operationId.slice(`${taken_billing_fixture_js_1.NS}operation.`.length);
const role = (name) => `northstar.ledger:role.${name}`;
/** Installs `authored` and arranges the company; everything closes after `run`. */
async function withTakenBilling(name, authored, run) {
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
    await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ pool, connection }) => {
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: name,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            queryPolicyNarrowing: 'none',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        // The page reads what bills claim as the application's own login.
        const reader = new pg_1.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 1,
        });
        try {
            await run(await arranged(runtime, pool, reader, String(connection.database), authored));
        }
        finally {
            await reader.end();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function arranged(runtime, pool, 
/** The page reads as the application's own login. */
reader, database, authored) {
    const world = (0, agent_world_js_1.worldOver)(runtime, database);
    const scope = await runtime.entry.run(MANAGER, async (v) => [
        v.tenantId,
        v.environmentId,
        agent_world_js_1.COMPANY,
    ]);
    await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
    await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
    for (const [code, kind] of [
        ['1100', 'receivable'],
        ['4000', 'revenue'],
    ])
        await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, role(kind)]);
    const invoke = async (operation, input) => {
        const r = await world.invoke(operation, input);
        strict_1.default.equal(r.outcome, 'succeeded', operation + JSON.stringify(r));
        return r;
    };
    const master = async (kind, values, relations = true) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke(`${kind}_create`, {
            recordId,
            ...(relations && { relations: {} }),
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [`${taken_billing_fixture_js_1.NS}field.${kind}_${k}`, v])),
        });
        return recordId;
    };
    const location = await master('location', {
        code: 'MAIN',
        name: 'Main',
        type: `${taken_billing_fixture_js_1.NS}option.warehouse`,
    });
    const customer = await master('party', { number: 'C-01', name: 'Account A', contact_summary: 'Terms' }, false);
    const product = await master('item', {
        sku: 'UNIT-1',
        name: 'Sample',
        base_unit: 'EA',
    });
    const work = await master('item', {
        sku: 'WORK-1',
        name: 'Service',
        base_unit: 'EA',
        inventory_policy: `${taken_billing_fixture_js_1.NS}option.item_inventory_policy_non_stocked`,
    });
    const table = (entity) => `north_star_module.${(0, storage_js_1.physicalNameFor)('table', `${taken_billing_fixture_js_1.NS}entity.${entity}`)}`;
    const col = (field) => (0, storage_js_1.physicalNameFor)('column', `${taken_billing_fixture_js_1.NS}field.${field}`);
    const link = (relation) => (0, storage_js_1.physicalNameFor)('column', `${taken_billing_fixture_js_1.NS}relation.${relation}/target-record-id`);
    const revision = async (entity, id) => (await pool.query(`SELECT revision::int FROM ${table(entity)} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], id])).rows[0].revision;
    const confirm = async (operationId, id) => {
        const reviewed = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY));
        const result = await runtime.entry.run(MANAGER, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    /** So many of an item come into stock at the place every order takes from. */
    const stockUp = async (item, quantity) => {
        const opening = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'SETUP',
            reason_narrative: 'Opening balance',
            source_id: opening,
            source_type: 'inventoryTransaction',
            state: `${taken_billing_fixture_js_1.NS}option.inventory_transaction_state_draft`,
            type: `${taken_billing_fixture_js_1.NS}option.inventory_transaction_type_adjustment`,
        }, {}, opening);
        await world.create('inventory_transaction_line', {
            item_id: item,
            to_location_id: location,
            line_number: '1',
            quantity,
            unit_id: 'EA',
        }, { transaction: opening });
        const post = `${taken_billing_fixture_js_1.NS}operation.inventory_transaction_post`;
        if (await runtime.entry.run(MANAGER, async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, post)))
            await confirm(post, opening);
        else
            await invoke('inventory_transaction_post', {
                recordId: opening,
                expectedRevision: 1,
            });
    };
    await stockUp(product, '1000');
    const order = async (name, lines, buyer = customer, kind = taken_billing_fixture_js_1.ORDER, currency = 'CAD', 
    /** What else is written while it is a draft. */
    asDraft) => {
        const { recordId } = await world.create(kind, { name, currency }, { customer: buyer, location });
        const ids = [];
        for (const [k, line] of lines.entries())
            ids.push((await world.create(`${kind}_lines`, {
                line_number: String(k + 1),
                description: line.name ?? (k ? `Kit ${String(k + 1)}` : 'Seal kit'),
                requested: line.quantity,
                quote: line.price,
                ...(line.total !== undefined && { charge: line.total }),
                ...(line.percent !== undefined && {
                    percent_off: line.percent,
                }),
                ...(line.agreed !== undefined && {
                    agreed_total: line.agreed,
                }),
                batch_size: line.perSlip,
            }, { parent: recordId, product: line.item ?? product })).recordId);
        await asDraft?.(recordId);
        await invoke(`${kind}_action_open`, {
            recordId,
            expectedRevision: 1,
        });
        return { id: recordId, lines: ids };
    };
    /** Take what the order's limit lets out, and confirm the slip. */
    const ship = async (recordId, kind = taken_billing_fixture_js_1.ORDER) => {
        const stock = (0, index_js_2.deriveLineStockIds)(`${taken_billing_fixture_js_1.NS}entity.${kind}_lines`);
        const slips = stock.slipEntityId.split(':entity.')[1];
        await invoke(local(stock.takeOperationId), { recordId });
        const slip = (await pool.query(`SELECT record_id::text AS id FROM ${table(slips)}
          WHERE tenant_id=$1 AND ${link(`${slips}_${kind.replace('custom_', '')}`)}=$2
          ORDER BY ${col(`${slips}_taken_at`)} DESC LIMIT 1`, [scope[0], recordId])).rows[0].id;
        await confirm(stock.issueOperationId, slip);
        return slip;
    };
    const putBack = async (slip) => {
        const made = await invoke(local(STOCK.putBackOperationId), {
            recordId: slip,
        });
        await confirm(STOCK.returnOperationId, made.readBack.recordId);
    };
    /**
     * `quantity` of a slip's only line back, by a return with a line of its own
     * (`withPartReturns`): made by hand and readied as the draft step will.
     */
    const partBack = async (order, slip, quantity) => {
        const operations = authored.operations;
        const { state, roles, lines } = operations.find((o) => o.operationId === STOCK.returnOperationId).documentPosting;
        const { host } = operations.find((o) => o.operationId === STOCK.takeOperationId).lineStock.return;
        const entity = (id) => id.split(':entity.')[1];
        const back = entity(STOCK.returnEntityId);
        const slipLines = entity(STOCK.slipLineEntityId);
        const { rows } = await pool.query(`SELECT record_id::text AS id FROM ${table(slipLines)} WHERE tenant_id=$1 AND ${link(`${slipLines}_parent`)}=$2`, [scope[0], slip]);
        const recordId = (0, node_crypto_1.randomUUID)();
        await invoke(`${back}_create`, {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [`${taken_billing_fixture_js_1.NS}field.${back}_name`]: 'Return',
                [roles.effectiveAt]: new Date().toISOString(),
            },
            relations: { [roles.originalIssue]: slip, [host]: order },
        });
        await invoke(`${entity(lines.entity)}_create`, {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [`${taken_billing_fixture_js_1.NS}field.${entity(lines.entity)}_line_number`]: '1',
                [lines.quantity]: quantity,
            },
            relations: {
                [lines.relation]: recordId,
                [lines.originalLine]: rows[0].id,
            },
        });
        await pool.query(`UPDATE ${table(back)} SET ${(0, storage_js_1.physicalNameFor)('column', state.field)}=$3 WHERE tenant_id=$1 AND record_id=$2`, [scope[0], recordId, state.from]);
        await confirm(STOCK.returnOperationId, recordId);
    };
    const press = async (recordId, kind = taken_billing_fixture_js_1.ORDER) => (await invoke(`${kind}_customer_bill_generate`, {
        recordId,
        expectedRevision: await revision(kind, recordId),
    })).capabilityResult;
    const positions = (0, line_stock_position_read_js_1.lineStockPositionRead)(runtime.queryGateway, reader);
    /** The record page's own button: what is read before and after it. */
    const pressPage = async (recordId, kind = taken_billing_fixture_js_1.ORDER) => {
        const billing = `${taken_billing_fixture_js_1.NS}operation.${kind}_customer_bill_generate`;
        let token = '';
        const post = (submission) => runtime.entry.run(MANAGER, async (view) => {
            const surface = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces.find((s) => s.surfaceRole === 'record' &&
                s.composition?.actions.some((a) => a.steps.some((x) => x.operation.targetId === billing)));
            const action = surface.composition.actions.find((a) => a.steps.some((x) => x.operation.targetId === billing));
            const { html } = await (0, surface_composition_js_1.submitCompositionAction)(view, surface, `/?surface=${encodeURIComponent(surface.surfaceId)}&record=${recordId}&${encodeURIComponent(`${taken_billing_fixture_js_1.NS}parameter.${kind}_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`, {
                compositionAction: action.actionId,
                ...(token && { taskToken: token }),
                ...submission,
            }, {
                queryGateway: runtime.queryGateway,
                operationGateway: runtime.operationGateway,
                operationMediation: runtime.operationMediation,
                lineStockPosition: positions,
            }, (html, _data, statusCode) => ({ html, statusCode }));
            token = /name="taskToken" value="([^"]+)"/u.exec(html)?.[1] ?? token;
            return html;
        });
        await post({});
        const review = await post({ taskStage: 'prepare' });
        const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review)?.[1];
        strict_1.default.ok(preparedId, review.slice(-1500));
        return {
            review,
            result: () => post({ taskStage: 'confirm', preparedId }),
        };
    };
    /** What the record page says under its table of owed stock. */
    const pageNotes = async (recordId, kind = taken_billing_fixture_js_1.ORDER) => {
        const [table] = await runtime.entry.run(MANAGER, (view) => positions(view, agent_world_js_1.COMPANY, {
            entityId: `${taken_billing_fixture_js_1.NS}entity.${kind}`,
            recordId,
        }));
        return (0, line_position_js_1.linePositionWords)(table)?.notes ?? [];
    };
    // The Builder's order closes its lines once it is Open; an owner's own
    // lifecycle may not. The stored edit is made here directly.
    const editLine = (lineId, patch) => pool.query(`UPDATE ${table(`${taken_billing_fixture_js_1.ORDER}_lines`)} SET revision=revision+1, ${Object.keys(patch)
        .map((k, n) => `${col(`${taken_billing_fixture_js_1.ORDER}_lines_${k}`)}=$${String(n + 3)}`)
        .join(', ')} WHERE tenant_id=$1 AND record_id=$2`, [scope[0], lineId, ...Object.values(patch)]);
    const refusal = async (run) => {
        try {
            await run;
        }
        catch (error) {
            return error.message;
        }
        return 'accepted';
    };
    const billLines = async (bill) => (await pool.query(`SELECT record_id::text AS id, revision::int, ${col(`${taken_billing_fixture_js_1.BILL}_lines_item`)} AS item,
                ${col(`${taken_billing_fixture_js_1.BILL}_lines_amount`)}::text AS amount
           FROM ${table(`${taken_billing_fixture_js_1.BILL}_lines`)}
          WHERE tenant_id=$1 AND ${link(`${taken_billing_fixture_js_1.BILL}_lines_parent`)}=$2 AND archived_at IS NULL
          ORDER BY 3`, [scope[0], bill])).rows;
    const shown = async (bill) => (await billLines(bill)).map((l) => [l.item, l.amount]);
    const today = (await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone])).rows[0].day;
    const issue = async (bill, total) => {
        await invoke(`${taken_billing_fixture_js_1.BILL}_update`, {
            recordId: bill,
            expectedRevision: await revision(taken_billing_fixture_js_1.BILL, bill),
            patch: { [`${taken_billing_fixture_js_1.NS}field.${taken_billing_fixture_js_1.BILL}_document_date`]: today },
        });
        const operation = `${taken_billing_fixture_js_1.BILL}_action_issue`;
        await invoke(operation, {
            recordId: bill,
            expectedRevision: await revision(taken_billing_fixture_js_1.BILL, bill),
            arguments: {
                total,
                postingDigest: (await (0, billing_drafts_world_js_1.previewPosting)(pool, world, operation, bill))
                    .postingDigest,
                lineSetDigest: (0, index_js_1.openItemLineSetDigest)((await billLines(bill)).map((l) => ({
                    recordId: l.id,
                    revision: l.revision,
                }))),
            },
        });
    };
    const revenue = async () => (await pool.query(`SELECT coalesce(sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END),0)::text AS net
           FROM platform.ledger_lines l WHERE l.tenant_id=$1 AND l.role_id=$2`, [scope[0], role('revenue')])).rows[0].net;
    const ten = {
        quantity: '10',
        price: '5',
        total: '50',
        perSlip: '7',
    };
    return {
        runtime,
        pool,
        /** The application's own login, one connection. */
        reader,
        world,
        scope,
        invoke,
        master,
        stockUp,
        location,
        customer,
        product,
        work,
        table,
        col,
        link,
        revision,
        confirm,
        order,
        ship,
        putBack,
        partBack,
        press,
        positions,
        pressPage,
        pageNotes,
        editLine,
        refusal,
        billLines,
        shown,
        today,
        issue,
        revenue,
        ten,
    };
}
