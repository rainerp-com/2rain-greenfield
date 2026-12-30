"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STATE = exports.ISSUE = exports.TAKE = exports.SLIP_LINES = exports.SLIP = exports.MANAGER = exports.NS = void 0;
exports.prepareLineStockWorld = prepareLineStockWorld;
/**
 * PARTS-FROM-STOCK slice 1 on PostgreSQL: a fresh tenant, the repair order
 * built through the Customize service a person uses, "Lines take stock" on
 * its lines, and an item stocked at a van. Used by the PostgreSQL test and
 * the screenshot script.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = require("pg");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const closing_on_failure_js_1 = require("./closing-on-failure.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
exports.NS = 'northstar.app:';
exports.MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
exports.SLIP = (0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip');
exports.SLIP_LINES = (0, line_stock_fixture_js_1.ent)('repair_order_lines_stock_slip_lines');
exports.TAKE = 'custom_repair_order_lines_stock_draft_take';
exports.ISSUE = `${exports.NS}operation.custom_repair_order_lines_stock_slip_take`;
exports.STATE = {
    ready: `${exports.NS}state.custom_repair_order_lines_stock_slip_ready`,
    taken: `${exports.NS}state.custom_repair_order_lines_stock_slip_taken`,
    discarded: `${exports.NS}state.custom_repair_order_lines_stock_slip_discarded`,
};
const SLIP_STATE = `${exports.NS}derived_state_field.machine.custom_repair_order_lines_stock_slip`;
/** The caller closes the world it gets. When the set-up itself fails nobody
 *  gets one, so the web server and its database pools are closed here. */
async function prepareLineStockWorld(connection, pool, slug, options = {}) {
    const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    if (options.documents)
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl,
        tenantSlug: slug,
        port: options.port ?? 0,
        ...(options.documents && { documentDemoScanner: true }),
    });
    return (0, closing_on_failure_js_1.closingOnFailure)(() => app.close(), async () => {
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl,
            tenantSlug: slug,
        });
        return (0, closing_on_failure_js_1.closingOnFailure)(() => opened.close(), () => furnishLineStockWorld({ app, opened, databaseUrl }, connection, pool, slug, options));
    });
}
async function furnishLineStockWorld({ app, opened, databaseUrl, }, connection, pool, slug, options) {
    const ship = async (change) => {
        const drafted = await opened.service.draft(change, 'visualBuilder');
        strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        await opened.service.approve(drafted.patchId);
        const activated = await opened.service.activate(drafted.patchId);
        strict_1.default.equal(activated.status, 'activated', JSON.stringify(activated));
        return drafted;
    };
    await ship((0, line_stock_fixture_js_1.hostChange)());
    for (const change of options.before ?? [])
        await ship(change);
    // BOM-5 reads the repair order without taking stock on it.
    if (options.lineStock ?? true)
        await ship((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, {
            ...(options.hold ? { hold: options.hold } : {}),
            ...options.member,
        }));
    const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database), databaseUrl, slug);
    const succeeded = (result) => {
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return result.readBack;
    };
    // The item and the van, from the demo seed, and a second, non-stocked item.
    const seed = (0, seed_js_1.composedApplicationSeed)('distributor');
    // The seed is already in the tenant (startComposedApplication seeds it).
    const seeded = (kind) => seed.find((r) => r.operationId === `${exports.NS}operation.${kind}_create`);
    const master = async (kind, values = {}) => {
        const record = seeded(kind);
        if (Object.keys(values).length === 0)
            return record.recordId;
        const recordId = (0, node_crypto_1.randomUUID)();
        succeeded(await world.invoke(`${kind}_create`, {
            recordId,
            values: {
                ...record.values,
                ...values,
            },
            relations: {},
        }));
        return recordId;
    };
    const item = await master('item');
    const labour = await master('item', {
        [`${exports.NS}field.item_sku`]: 'LABOUR-1',
        [`${exports.NS}field.item_name`]: 'Labour',
        [`${exports.NS}field.item_inventory_policy`]: `${exports.NS}option.item_inventory_policy_non_stocked`,
    });
    const van = await master('location');
    const itemValues = (await world.read('item', item)).values;
    const sku = String(itemValues[`${exports.NS}field.item_sku`]);
    const baseUnit = String(itemValues[`${exports.NS}field.item_base_unit`]);
    // Opening stock: 10 at the van.
    const opening = (0, node_crypto_1.randomUUID)();
    const effective = new Date().toISOString();
    await world.create('inventory_transaction', {
        actor_id: 'fixture',
        effective_at: effective,
        recorded_at: effective,
        reason_code: 'SETUP',
        reason_narrative: 'Opening balance',
        source_id: opening,
        source_type: 'inventoryTransaction',
        state: `${exports.NS}option.inventory_transaction_state_draft`,
        type: `${exports.NS}option.inventory_transaction_type_adjustment`,
    }, {}, opening);
    await world.create('inventory_transaction_line', {
        item_id: item,
        to_location_id: van,
        line_number: '1',
        quantity: '10',
        unit_id: baseUnit,
    }, { transaction: opening });
    const review = (record, operationId = exports.ISSUE, company = agent_world_js_1.COMPANY) => app.runtime.entry.run(exports.MANAGER, (view) => app.runtime.operationGateway.prepareIssueConfirmation(view, operationId, record, company));
    const post = (reviewed, operationId = exports.ISSUE) => app.runtime.entry.run(exports.MANAGER, (view) => app.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.review.input,
        confirmationGrant: reviewed.grant,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
    }, app.runtime.operationMediation.issueInvocation(view, 'UI')));
    {
        const op = `${exports.NS}operation.inventory_transaction_post`;
        const needsReview = await app.runtime.entry.run(exports.MANAGER, async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, op));
        const result = needsReview
            ? await post(await review(opening, op), op)
            : await world.invoke('inventory_transaction_post', {
                recordId: opening,
                expectedRevision: 1,
            });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    }
    /**
     * CUSTOM-RESERVATION-SOURCE-1: a new stocked item with `qty` on hand at
     * the van, posted as the opening balance was, so each scenario owns its
     * stock.
     */
    const stockItem = async (label, qty) => {
        const itemId = await master('item', {
            [`${exports.NS}field.item_sku`]: label,
            [`${exports.NS}field.item_name`]: label,
        });
        const transaction = (0, node_crypto_1.randomUUID)();
        const at = new Date().toISOString();
        await world.create('inventory_transaction', {
            actor_id: 'fixture',
            effective_at: at,
            recorded_at: at,
            reason_code: 'SETUP',
            reason_narrative: `Opening balance ${label}`,
            source_id: transaction,
            source_type: 'inventoryTransaction',
            state: `${exports.NS}option.inventory_transaction_state_draft`,
            type: `${exports.NS}option.inventory_transaction_type_adjustment`,
        }, {}, transaction);
        await world.create('inventory_transaction_line', {
            item_id: itemId,
            to_location_id: van,
            line_number: '1',
            quantity: qty,
            unit_id: baseUnit,
        }, { transaction });
        const op = `${exports.NS}operation.inventory_transaction_post`;
        const needsReview = await app.runtime.entry.run(exports.MANAGER, async (view) => (0, semantic_operation_gateway_js_1.requiresIssueReview)(view, op));
        const result = needsReview
            ? await post(await review(transaction, op), op)
            : await world.invoke('inventory_transaction_post', {
                recordId: transaction,
                expectedRevision: 1,
            });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return itemId;
    };
    /** A repair order taking from the van, with its lines. */
    const order = async (name, lines) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        succeeded(await world.invoke('custom_repair_order_create', {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: { [(0, line_stock_fixture_js_1.fld)('repair_order_name')]: name },
            relations: { [(0, line_stock_fixture_js_1.rel)('repair_order_take_from')]: van },
        }));
        const lineIds = [];
        for (const [index, line] of lines.entries()) {
            const lineId = (0, node_crypto_1.randomUUID)();
            lineIds.push(lineId);
            succeeded(await world.invoke('custom_repair_order_lines_create', {
                recordId: lineId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_stock_fixture_js_1.fld)('repair_order_lines_line_number')]: String(index + 1),
                    [(0, line_stock_fixture_js_1.fld)('repair_order_lines_description')]: line.description,
                    [(0, line_stock_fixture_js_1.fld)('repair_order_lines_qty')]: line.qty,
                    ...(line.price
                        ? { [(0, line_stock_fixture_js_1.fld)('repair_order_lines_price')]: line.price }
                        : {}),
                },
                relations: {
                    [(0, line_stock_fixture_js_1.rel)('repair_order_lines_parent')]: recordId,
                    ...(line.item
                        ? { [(0, line_stock_fixture_js_1.rel)('repair_order_lines_item')]: line.item }
                        : {}),
                },
            }));
        }
        return { recordId, lineIds };
    };
    const take = (recordId, input = { recordId }) => world.invoke(exports.TAKE, input);
    // The active release's storage plan: physical names for raw reads.
    const readPlan = async () => (await pool.query(`SELECT convert_from(blob.canonical_bytes, 'UTF8')::jsonb AS plan
         FROM platform.active_release_pointers p
         JOIN platform.tenant_release_projection_links projection USING (tenant_id, environment_id, release_id)
         JOIN platform.tenant_release_chunk_links chunk USING (tenant_id, environment_id, release_id, projection_instance_id)
         JOIN platform.release_artifact_blobs blob ON blob.content_hash = chunk.chunk_hash
          AND blob.artifact_kind = 'projectionChunk'
        WHERE p.tenant_id = $1
          AND projection.projection_family_id = 'northstar.compiler:projection-family.storage-target'`, [app.runtime.identity.tenantId])).rows[0].plan;
    let plan = await readPlan();
    /** Read the plan again after a later change is activated. */
    const reloadPlan = async () => {
        plan = await readPlan();
    };
    const table = (entityId) => `north_star_module.${(0, pg_1.escapeIdentifier)(plan.entities.find((e) => e.entityId === entityId).physicalTableName)}`;
    const column = (entityId, fieldId) => (0, pg_1.escapeIdentifier)(plan.entities
        .find((e) => e.entityId === entityId)
        .columns.find((c) => c.canonicalFieldId === fieldId).physicalName);
    const relation = (relationId) => (0, pg_1.escapeIdentifier)(plan.relations.find((r) => r.relationId === relationId).relationColumn
        .physicalName);
    /** The slips of one record, from storage, oldest first. */
    const slips = async (recordId) => (await pool.query(`SELECT record_id::text AS id,
                ${column(exports.SLIP, (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_name'))} AS name,
                ${column(exports.SLIP, SLIP_STATE)} AS state,
                ${column(exports.SLIP, (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_taken_at'))} AS at
           FROM ${table(exports.SLIP)}
          WHERE ${relation((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_repair_order'))} = $1
          ORDER BY 2`, [recordId])).rows;
    /** The lines of one slip, from storage. */
    const slipLines = async (slipId) => (await pool.query(`SELECT trim_scale(${column(exports.SLIP_LINES, (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_lines_quantity'))})::text AS quantity,
                ${column(exports.SLIP_LINES, (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_lines_unit'))} AS unit,
                ${relation((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_repair_order_line'))}::text AS host_line,
                ${relation((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_item'))}::text AS item
           FROM ${table(exports.SLIP_LINES)}
          WHERE ${relation((0, line_stock_fixture_js_1.rel)('repair_order_lines_stock_slip_lines_parent'))} = $1
          ORDER BY 1`, [slipId])).rows;
    /** Make a waiting slip look prepared on an earlier day (no clock is moved). */
    const ageSlip = (slipId, days) => pool.query(`UPDATE ${table(exports.SLIP)}
          SET ${column(exports.SLIP, (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_taken_at'))} =
              ${column(exports.SLIP, (0, line_stock_fixture_js_1.fld)('repair_order_lines_stock_slip_taken_at'))} - make_interval(days => $2)
        WHERE record_id = $1`, [slipId, days]);
    const onHand = async (itemId = item) => {
        const rows = await world.list(`${exports.NS}query.posted_stock_balance_list`);
        return rows
            .filter((row) => row.values[`${exports.NS}field.posted_stock_balance_item_id`] === itemId &&
            row.values[`${exports.NS}field.posted_stock_balance_location_id`] === van)
            .reduce((sum, row) => sum +
            Number(row.values[`${exports.NS}field.posted_stock_balance_posted_quantity`]), 0);
    };
    const query = (queryId, args) => app.runtime.entry.run(exports.MANAGER, (view) => app.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: args,
    }));
    return {
        app,
        opened,
        ship,
        world,
        pool,
        succeeded,
        item,
        labour,
        van,
        sku,
        baseUnit,
        order,
        reloadPlan,
        stockItem,
        take,
        slips,
        review,
        post,
        onHand,
        slipLines,
        ageSlip,
        table,
        column,
        relation,
        query,
        async close() {
            await opened.close();
            await app.close();
        },
    };
}
