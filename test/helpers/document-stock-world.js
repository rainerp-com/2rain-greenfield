"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withStockDocuments = withStockDocuments;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const document_stock_fixture_js_1 = require("./document-stock-fixture.js");
const postgres_js_1 = require("./postgres.js");
async function withStockDocuments(withReturn, run, valued = false, 
/** 'returns' enrols too, and the release also books goods sent back. */
rails = false, effect = 'issue', 
/** TASKS-SURVIVE-2: the runtime's confirmation grant setting. */
confirmationGrantRows, 
/** STOCK-BOOKS-CARRY-2: the priced receipt declares a second price. */
prices, design) {
    const f = (0, document_stock_fixture_js_1.stockIssueApplication)(withReturn, valued, rails === 'returns' || rails === 'purchases' ? rails : !!rails, effect, prices, design), slug = effect === 'receive'
        ? 'document-stock-receive'
        : withReturn
            ? 'document-stock-return'
            : 'document-stock';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication: f.application,
            databaseUrl,
            tenantSlug: slug,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            localDemoIdentity: true,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            ...(confirmationGrantRows ? { confirmationGrantRows } : {}),
        });
        try {
            await run(await prepareStockDocuments(f, runtime, pool, databaseUrl, String(connection.database), slug, effect === 'issue' && (!rails || rails === 'unmanaged')));
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function prepareStockDocuments(f, runtime, pool, databaseUrl, database, slug, seedOpening) {
    const world = (0, agent_world_js_1.worldOver)(runtime, database, databaseUrl, slug);
    const ns = 'northstar.app:';
    const field = (name) => ns + 'field.' + name;
    const manager = {
        headers: { cookie: 'northstar-demo-actor=manager' },
    };
    const seed = (0, seed_js_1.composedApplicationSeed)('distributor');
    const master = async (kind) => {
        const record = seed.find((r) => r.operationId === ns + 'operation.' + kind + '_create');
        const res = await world.invoke(kind + '_create', {
            recordId: record.recordId,
            values: record.values,
            relations: {},
        });
        strict_1.default.equal(res.outcome, 'succeeded');
        return record.recordId;
    };
    const item = await master('item'), location = await master('location');
    const stock = (0, node_crypto_1.randomUUID)(), effective = new Date().toISOString();
    if (f.block.effect === 'issue') {
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: effective,
            recorded_at: effective,
            reason_code: 'SETUP',
            reason_narrative: 'Opening balance for the issue',
            source_id: stock,
            source_type: 'inventoryTransaction',
            state: ns + 'option.inventory_transaction_state_draft',
            type: ns + 'option.inventory_transaction_type_adjustment',
        }, {}, stock);
        await world.create('inventory_transaction_line', {
            item_id: item,
            to_location_id: location,
            line_number: '1',
            quantity: '12',
            unit_id: 'EA',
        }, { transaction: stock });
    }
    const scope = (await pool.query('SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1')).rows[0];
    const createHeader = async (company = agent_world_js_1.COMPANY, at = new Date().toISOString(), id = (0, node_crypto_1.randomUUID)()) => {
        const res = await world.invoke(f.name + '_create', {
            recordId: id,
            legalEntityId: company,
            relations: {},
            values: {
                [field(f.name + '_kind')]: ns + 'option.' + f.name + '_kind_manual',
                [field(f.name + '_currency')]: 'CAD',
                [field(f.name + '_date')]: effective.slice(0, 10),
                [f.block.roles.effectiveAt]: at,
            },
        });
        strict_1.default.equal(res.outcome, 'succeeded');
        return id;
    };
    const createReturn = async (original, instant = new Date().toISOString(), 
    /** RETURN-PART-1: the original line and quantity of each return line. */
    lines = []) => {
        const returned = f.fullReturn;
        const recordId = (0, node_crypto_1.randomUUID)();
        const created = await world.invoke(returned.name + '_create', {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            relations: {
                [returned.block.roles.originalIssue ??
                    returned.block.roles.originalReceipt]: original,
            },
            values: {
                [field(returned.name + '_kind')]: ns + 'option.' + returned.name + '_kind_manual',
                [field(returned.name + '_currency')]: 'CAD',
                [field(returned.name + '_date')]: effective.slice(0, 10),
                [returned.block.roles.effectiveAt]: instant,
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        for (const [index, { line, quantity }] of lines.entries())
            strict_1.default.equal((await world.invoke(returned.name + '_line_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field(returned.name + '_line_number')]: String(index + 1),
                    [field(returned.name + '_line_side')]: ns + 'option.' + returned.name + '_line_side_debit',
                    // Required by the cloned line type; the return reads no unit.
                    [f.block.roles.unit.replaceAll(f.name, returned.name)]: 'EA',
                    [returned.block.lines.quantity]: quantity,
                },
                relations: {
                    [returned.block.lines.relation]: recordId,
                    [returned.block.lines.originalLine]: line,
                },
            })).outcome, 'succeeded');
        strict_1.default.equal((await world.invoke(returned.name + '_ready', {
            recordId,
            expectedRevision: 1,
        })).outcome, 'succeeded');
        return recordId;
    };
    const cost = await createHeader();
    const draft = async (qty, second, selfCost = false, itemId = item, costRecord = cost, 
    /** LOT-SERIAL-2: the lot or serial of the first line and of the second. */
    numbers = [], 
    /** FREIGHT-COST-1: the moment the goods left, when not now. */
    at, 
    /** BULK-1: its id, where the order of the ids matters. */
    ownId) => {
        const id = await createHeader(agent_world_js_1.COMPANY, at, ownId), line = (0, node_crypto_1.randomUUID)();
        const rows = [
            { id: line, quantity: qty, cost: selfCost ? id : costRecord },
            ...(second ? [{ id: (0, node_crypto_1.randomUUID)(), ...second }] : []),
        ];
        for (const [index, row] of rows.entries()) {
            const r = await world.invoke(f.name + '_line_create', {
                recordId: row.id,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field(f.name + '_line_number')]: String(index + 1),
                    [field(f.name + '_line_side')]: ns + 'option.' + f.name + '_line_side_debit',
                    [f.block.roles.quantity]: row.quantity,
                    [f.block.roles.unit]: 'EA',
                    ...(numbers[index] !== undefined && {
                        [f.block.roles.trackingNumber]: numbers[index],
                    }),
                },
                relations: {
                    [f.block.lines.relation]: id,
                    [f.block.roles.item]: itemId,
                    [f.block.roles.location]: location,
                    [f.block.roles.costObject]: row.cost,
                },
            });
            strict_1.default.equal(r.outcome, 'succeeded');
        }
        strict_1.default.equal((await world.invoke(f.name + '_ready', {
            recordId: id,
            expectedRevision: 1,
        })).outcome, 'succeeded');
        return { id, line, rows };
    };
    const review = (record, operationId = f.operation.operationId, company = agent_world_js_1.COMPANY) => runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, record, company));
    const post = (reviewed, key = (0, node_crypto_1.randomUUID)(), grant = reviewed.grant, operationId = f.operation.operationId) => runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.review.input,
        confirmationGrant: grant,
        idempotencyKey: key,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    if (seedOpening) {
        const op = ns + 'operation.inventory_transaction_post';
        const needsReview = await runtime.entry.run(manager, async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, op));
        const reviewed = needsReview ? await review(stock, op) : null;
        const result = reviewed
            ? await post(reviewed, (0, node_crypto_1.randomUUID)(), reviewed.grant, op)
            : await world.invoke('inventory_transaction_post', {
                recordId: stock,
                expectedRevision: 1,
            });
        strict_1.default.equal(result.outcome, 'succeeded');
    }
    const table = (entity) => 'north_star_module.' +
        (0, pg_1.escapeIdentifier)(f.storage.entities.find((e) => e.entityId === entity).physicalTableName);
    const lineTable = table(f.block.header.entity + '_line');
    const link = (id) => (0, pg_1.escapeIdentifier)(f.storage.relations.find((r) => r.relationId === id).relationColumn
        .physicalName);
    return {
        f,
        runtime,
        world,
        manager,
        field,
        ns,
        scope,
        pool,
        item,
        location,
        effective,
        createHeader,
        createReturn,
        master,
        cost,
        draft,
        review,
        post,
        table,
        lineTable,
        link,
        databaseUrl,
        slug,
    };
}
