"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.partForRecordWorld = partForRecordWorld;
exports.partForRecordService = partForRecordService;
exports.partForRecordStepsOf = partForRecordStepsOf;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const helpers_js_1 = require("../compiler/helpers.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const closing_on_failure_js_1 = require("./closing-on-failure.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/** PART-FOR-JOB-1: a runtime over those designs, with a person's steps. */
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
const STOCK = (0, index_js_2.deriveLineStockIds)((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB + '_lines'));
/** A runtime over `authored` with small steps a person would press. */
async function partForRecordWorld(authored, tenantSlug, connection, pool) {
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
    const storage = (0, helpers_js_1.projectionPayload)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget);
    const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
        compiledApplication,
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug,
        migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
    });
    return partForRecordSteps(runtime, storage, connection, pool);
}
/** The same steps in a business on `authored` whose owner publishes a change
 * through Customize, so that it can be rolled back and made again. */
async function partForRecordService(authored, 
/** Put live in the open business first; undefined: it is in the design. */
change, tenantSlug, connection, pool) {
    const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
    const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl,
        tenantSlug,
        port: 0,
        compiledApplication,
    });
    return (0, closing_on_failure_js_1.closingOnFailure)(() => app.close(), async () => {
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl,
            tenantSlug,
            compiledApplication,
        });
        return (0, closing_on_failure_js_1.closingOnFailure)(() => opened.close(), async () => {
            const { service } = opened;
            const publish = async (change) => {
                const drafted = await service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                const live = await service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
                return drafted;
            };
            if (change !== undefined)
                await publish(change);
            const { rows } = await pool.query(`SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
               FROM platform.active_release_pointers WHERE tenant_id = $1`, [app.runtime.identity.tenantId]);
            const steps = await partForRecordSteps(app.runtime, rows[0].plan, connection, pool);
            return {
                ...steps,
                service,
                publish,
                origin: app.baseUrl,
                close: async () => {
                    await opened.close();
                    await app.close();
                },
            };
        });
    });
}
/** The same steps on a runtime that serves a release already. */
async function partForRecordStepsOf(runtime, connection, pool) {
    const { rows } = await pool.query(`SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
       FROM platform.active_release_pointers WHERE tenant_id = $1`, [runtime.identity.tenantId]);
    return partForRecordSteps(runtime, rows[0].plan, connection, pool);
}
async function partForRecordSteps(runtime, storage, connection, pool) {
    const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
    const scope = await runtime.entry.run(manager, async (v) => [
        v.tenantId,
        v.environmentId,
        agent_world_js_1.COMPANY,
    ]);
    for (const sql of [
        "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
        'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
    ])
        await pool.query(sql, scope);
    const succeeded = (r) => {
        strict_1.default.equal(r.outcome, 'succeeded', JSON.stringify(r));
        return r.readBack;
    };
    const made = async (local, values) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        succeeded(await world.invoke(local + '_create', {
            recordId,
            relations: {},
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, part_for_record_designs_js_1.field)(`${local}_${k}`), v])),
        }));
        return recordId;
    };
    const move = async (type, recordId, local) => succeeded(await world.invoke(`${type}_action_${local}`, {
        recordId,
        expectedRevision: (await world.read(type, recordId)).revision,
    }));
    /** Review one stock action and confirm it, as the page does. */
    const post = async (operationId, id) => {
        const reviewed = await runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, id, agent_world_js_1.COMPANY));
        return runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
    };
    const posted = async (operationId, id) => {
        const result = await post(operationId, id);
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
    };
    const table = (entityId) => {
        const found = storage.entities.find((e) => e.entityId === entityId);
        return {
            name: `north_star_module.${found.physicalTableName}`,
            column: (fieldId) => found.columns.find((c) => c.canonicalFieldId === fieldId).physicalName,
            link: (relationId) => storage.relations.find((r) => r.relationId === relationId)
                .relationColumn.physicalName,
        };
    };
    const place = (code) => made('location', { code, name: code, type: part_for_record_designs_js_1.ns + 'option.warehouse' });
    const item = (sku, more = {}) => made('item', { sku, name: `Sample ${sku}`, base_unit: 'EA', ...more });
    const supplier = await made('party', {
        number: 'S-10',
        name: 'Supplier A',
        contact_summary: 'Agreed terms',
    });
    const customer = await made('party', {
        number: 'C-10',
        name: 'Customer A',
        contact_summary: 'Agreed terms',
    });
    const main = await place('MAIN');
    /** A job with its lines (item, needed), opened unless `draft`. */
    const job = async (name, parts, draft = false, description = 'Part', 
    /** DROP-SHIP-1: a price for each unit, where the design bills its lines. */
    price) => {
        const { recordId } = await world.create(part_for_record_designs_js_1.JOB, { name, ...(price && { currency: 'CAD' }) }, { customer, location: main });
        const lines = [];
        for (const [k, [productId, needed]] of parts.entries())
            lines.push((await world.create(`${part_for_record_designs_js_1.JOB}_lines`, {
                line_number: String(k + 1),
                description,
                needed,
                ...(price && {
                    price,
                    charge: String(Number(price) * Number(needed)),
                }),
            }, { parent: recordId, product: productId })).recordId);
        if (!draft)
            await move(part_for_record_designs_js_1.JOB, recordId, 'open');
        return { recordId, lines };
    };
    /** An order with its lines, each for a job's line or for the shelf. */
    const order = async (name, entries, draft = false, at = main) => {
        const { recordId } = await world.create(part_for_record_designs_js_1.ORDER, { name, currency: 'CAD' }, { supplier, location: at });
        const lines = [];
        for (const [k, entry] of entries.entries())
            lines.push((await world.create(`${part_for_record_designs_js_1.ORDER}_lines`, {
                line_number: String(k + 1),
                description: 'Entry',
                requested: entry.quantity,
                unit: 'EA',
                unit_rate: entry.rate ?? '1',
                amount: String(Number(entry.quantity) * Number(entry.rate ?? 1)),
            }, {
                parent: recordId,
                product: entry.item,
                ...(entry.for && { for_jobs: entry.for }),
            })).recordId);
        if (!draft)
            await move(part_for_record_designs_js_1.ORDER, recordId, 'open');
        return { recordId, lines };
    };
    /** A saved order line for `line`, or the refusal it met. */
    const orderLine = (parent, number, productId, quantity, line) => world.create(`${part_for_record_designs_js_1.ORDER}_lines`, {
        line_number: String(number),
        description: 'Entry',
        requested: quantity,
        unit: 'EA',
        unit_rate: '1',
        amount: quantity,
    }, { parent, product: productId, for_jobs: line });
    /** An arrival made ready, not yet received. */
    const arrival = async (name, source, entries, 
    // Yesterday noon of the company's own day.
    received = {
        schemaVersion: 'northstar.date-time-value/v1',
        civil: `${(0, part_for_record_designs_js_1.companyDay)(-1)}T12:00`,
    }) => {
        const { recordId } = await world.create(part_for_record_designs_js_1.ARRIVAL, {
            name,
            currency: 'CAD',
            received_at: received,
        }, { source, location: main });
        for (const [k, entry] of entries.entries())
            await world.create(`${part_for_record_designs_js_1.ARRIVAL}_lines`, {
                line_number: String(k + 1),
                description: 'Entry',
                arrived: entry.quantity,
                unit: 'EA',
                unit_cost: entry.cost,
            }, {
                parent: recordId,
                product: entry.item,
                origin: entry.origin,
                stock_location: entry.at ?? main,
            });
        await move(part_for_record_designs_js_1.ARRIVAL, recordId, 'mark_ready');
        return recordId;
    };
    /** Lines of one arrival, or of one return, in the order they were made. */
    const linesOf = async (type, parent) => (await pool.query(`SELECT record_id::text AS id FROM ${table((0, part_for_record_designs_js_1.entity)(`${type}_lines`)).name}
          WHERE ${table((0, part_for_record_designs_js_1.entity)(`${type}_lines`)).link(`${part_for_record_designs_js_1.ns}relation.${type}_lines_parent`)} = $1
          ORDER BY ${table((0, part_for_record_designs_js_1.entity)(`${type}_lines`)).column((0, part_for_record_designs_js_1.field)(`${type}_lines_line_number`))}`, [parent])).rows.map(({ id }) => id);
    const now = (ago = 60_000) => ({
        schemaVersion: 'northstar.date-time-value/v1',
        // A minute ago by the company's own clock.
        civil: new Date(new Date(new Date(Date.now() - ago).toLocaleString('en-US', {
            timeZone: 'America/Edmonton',
        }) + ' UTC').valueOf())
            .toISOString()
            .slice(0, 16),
    });
    /** A ready return of quantities of an arrival's lines to the supplier. */
    const sendBack = async (arrived, orderLines, quantities, at = now()) => {
        const received = await linesOf(part_for_record_designs_js_1.ARRIVAL, arrived);
        const { recordId } = await world.create(part_for_record_designs_js_1.SENT, { name: 'Return', sent_back_at: at }, { arrival: arrived });
        for (const [k, quantity] of quantities.entries())
            if (quantity !== null)
                await world.create(`${part_for_record_designs_js_1.SENT}_lines`, {
                    line_number: String(k + 1),
                    description: 'Entry',
                    quantity,
                    unit: 'EA',
                }, {
                    parent: recordId,
                    arrival_line: received[k],
                    order_line: orderLines[k],
                });
        await move(part_for_record_designs_js_1.SENT, recordId, 'mark_ready');
        return recordId;
    };
    const RECEIVE = `${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.ARRIVAL}_action_receive_stock`;
    /** Every live hold: whose line, how much, where. */
    const holds = async () => {
        const r = table((0, part_for_record_designs_js_1.entity)('reservation'));
        const c = (name) => r.column((0, part_for_record_designs_js_1.field)(`reservation_${name}`));
        const { rows } = await pool.query(`SELECT ${c('held_for_line')} AS line, ${c('held_for_record')} AS record,
              trim_scale(${c('quantity')})::text AS quantity,
              ${c('location_id')} AS location
         FROM ${r.name} WHERE ${c('state')} = $1 AND archived_at IS NULL
         ORDER BY 1, 3`, [`${part_for_record_designs_js_1.ns}option.reservation_state_active`]);
        return rows;
    };
    const heldFor = async (line) => (await holds())
        .filter((h) => h.line === line)
        .reduce((sum, h) => sum + Number(h.quantity), 0);
    const press = (operationId, input) => world.invoke(operationId.slice((part_for_record_designs_js_1.ns + 'operation.').length), input);
    /** Take prepares a slip of what is owed; returns its ID or the refusal. */
    const takeSlip = async (recordId) => succeeded(await press(STOCK.takeOperationId, { recordId })).recordId;
    return {
        runtime,
        storage,
        world,
        scope,
        manager,
        main,
        supplier,
        customer,
        place,
        item,
        made,
        move,
        post,
        posted,
        table,
        job,
        order,
        orderLine,
        arrival,
        /** One line's holds let go as on the reservation's own page. */
        letGo: async (line) => {
            const found = await pool.query(`SELECT record_id::text AS id FROM ${table((0, part_for_record_designs_js_1.entity)('reservation')).name}
          WHERE ${table((0, part_for_record_designs_js_1.entity)('reservation')).column((0, part_for_record_designs_js_1.field)('reservation_held_for_line'))} = $1
            AND ${table((0, part_for_record_designs_js_1.entity)('reservation')).column((0, part_for_record_designs_js_1.field)('reservation_state'))} = $2`, [line, `${part_for_record_designs_js_1.ns}option.reservation_state_active`]);
            for (const { id } of found.rows)
                succeeded(await world.invoke('reservation_release', {
                    recordId: id,
                    expectedRevision: (await world.read('reservation', id)).revision,
                }));
            return found.rows.length;
        },
        linesOf,
        now,
        sendBack,
        confirmSent: (id) => posted(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.SENT}_action_move_goods`, id),
        trySent: (id) => post(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.SENT}_action_move_goods`, id),
        confirmAgain: (id) => posted(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.AGAIN}_action_move_goods`, id),
        receive: (id) => posted(RECEIVE, id),
        tryReceive: (id) => post(RECEIVE, id),
        holds,
        heldFor,
        press,
        succeeded,
        takeSlip,
        confirmTake: (slip) => posted(STOCK.issueOperationId, slip),
        tryTake: (slip) => post(STOCK.issueOperationId, slip),
        setNeeded: async (line, needed) => succeeded(await world.invoke(`${part_for_record_designs_js_1.JOB}_lines_update`, {
            recordId: line,
            expectedRevision: (await world.read(`${part_for_record_designs_js_1.JOB}_lines`, line)).revision,
            patch: { [(0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.JOB}_lines_needed`)]: needed },
        })),
    };
}
