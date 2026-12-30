"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.dayOf = exports.instantOf = exports.T = void 0;
exports.withSupplierCredit = withSupplierCredit;
exports.prepare = prepare;
/**
 * SUPPLIER-CREDIT-1 on PostgreSQL without a browser: the finished design
 * (`supplier-credit-design`), one company whose books keep stock, and each step
 * through the same gateways the pages use: created, moved, reviewed, confirmed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_charge_sources_js_1 = require("../../packages/postgres-provider/src/staff-charge-sources.js");
const supplier_credits_waiting_js_1 = require("../../packages/postgres-provider/src/supplier-credits-waiting.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const actual_receipt_books_js_1 = require("./actual-receipt-books.js");
const postgres_js_1 = require("./postgres.js");
const stock_tracking_owner_js_1 = require("./stock-tracking-owner.js");
const supplier_credit_design_js_1 = require("./supplier-credit-design.js");
const NS = 'northstar.app:';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
exports.T = {
    order: 'custom_purchase_orders',
    receipt: 'custom_goods_receipts',
    bill: 'custom_supplier_bills',
    payment: 'custom_supplier_payments',
    sent: 'custom_sent_back_to_supplier',
    again: 'custom_taken_in_again',
    credit: 'custom_supplier_credit',
    plain: 'custom_agreed_credit',
    sale: 'custom_sales_orders',
};
const instantOf = (value) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    // The scope's company keeps its calendar in this zone.
    civil: new Date(new Date(value.toLocaleString('en-US', {
        timeZone: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
    }) + ' UTC').valueOf() + value.getMilliseconds())
        .toISOString()
        .slice(0, -1),
});
exports.instantOf = instantOf;
const dayOf = (value = new Date()) => new Intl.DateTimeFormat('en-CA', {
    timeZone: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone,
}).format(value);
exports.dayOf = dayOf;
async function withSupplierCredit(slug, run, books = true, 
/** SALES-TAX-T7A: the same design with more changes on top of it. */
{ compiled } = (0, supplier_credit_design_js_1.supplierCreditApplication)()) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication: compiled,
            databaseUrl,
            tenantSlug: slug,
            migrationsDirectory: (0, node_path_1.resolve)('db/migrations'),
            localDemoIdentity: true,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        });
        try {
            await run(await prepare(runtime, pool, databaseUrl, String(connection.database), slug, books));
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function prepare(runtime, pool, databaseUrl, database, slug, books, 
/** The application brought the seed's own records already. */
seeded = false, 
/** COST-HOME-1: the place the business has already. */
at) {
    const world = (0, agent_world_js_1.worldOver)(runtime, database, databaseUrl, slug);
    const scope = (await pool.query('SELECT tenant_id AS t,environment_id AS e FROM platform.active_release_pointers LIMIT 1')).rows[0];
    const keys = [scope.t, scope.e, agent_world_js_1.COMPANY];
    /** A statement as the database's own functions run it, rolled back or kept. */
    const scoped = async (sql, values = [], keep = false) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", keys.slice(0, 2));
            const { rows } = await db.query(sql, values);
            await db.query(keep ? 'COMMIT' : 'ROLLBACK');
            return rows;
        }
        catch (error) {
            await db.query('ROLLBACK');
            throw error;
        }
        finally {
            db.release();
        }
    };
    const seed = (0, seed_js_1.composedApplicationSeed)('distributor');
    const master = async (kind, values = {}) => {
        const record = seed.find((r) => r.operationId === `${NS}operation.${kind}_create`);
        const recordId = Object.keys(values).length
            ? (0, node_crypto_1.randomUUID)()
            : record.recordId;
        const made = await world.invoke(kind + '_create', {
            recordId,
            values: { ...record.values, ...values },
            relations: {},
        });
        strict_1.default.equal(made.outcome, 'succeeded', kind);
        return recordId;
    };
    const location = at
        ? at
        : seeded
            ? seed.find((r) => r.operationId === `${NS}operation.location_create`)
                .recordId
            : await master('location');
    /** LOT-SERIAL-2: `by` follows it by lot ('batch') or serial number. */
    const item = (sku, by) => master('item', {
        [`${NS}field.item_sku`]: sku,
        [`${NS}field.item_name`]: sku,
        [`${NS}field.item_base_unit`]: 'EA',
        ...(by && {
            [`${NS}field.item_tracking`]: `${NS}option.item_tracking_${by}`,
        }),
    });
    const followNumbers = async () => {
        const at = { tenantId: scope.t, environmentId: scope.e };
        await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, at, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, at, 'staff-owner'), agent_world_js_1.COMPANY);
    };
    const supplier = (name) => master('party', {
        [`${NS}field.party_number`]: name,
        [`${NS}field.party_name`]: name,
    });
    const setup = books ? await (0, actual_receipt_books_js_1.actualReceiptBooks)(pool, scope) : undefined;
    const account = async (code, role) => {
        const id = (0, node_crypto_1.randomUUID)();
        await scoped('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)', [agent_world_js_1.COMPANY, id, code, 'northstar.ledger:role.' + role], true);
        return id;
    };
    const operation = {
        receive: `${NS}operation.${exports.T.receipt}_action_receive_stock`,
        sendBack: `${NS}operation.${exports.T.sent}_action_move_goods`,
        takeBack: `${NS}operation.${exports.T.again}_action_move_goods`,
        issueBill: `${NS}operation.${exports.T.bill}_action_issue`,
        issueCredit: `${NS}operation.${exports.T.credit}_action_issue`,
        issuePlain: `${NS}operation.${exports.T.plain}_action_issue`,
        takeOut: `${NS}operation.${exports.T.sale}_lines_stock_slip_take`,
        putBack: `${NS}operation.${exports.T.sale}_lines_stock_return_put_back`,
    };
    if (setup) {
        await account('2000', 'payable');
        for (const op of ['receive', 'sendBack', 'takeBack'])
            await setup.enable(operation[op]);
    }
    const succeeded = (result, what) => {
        strict_1.default.equal(result.outcome, 'succeeded', what + JSON.stringify(result));
        return result;
    };
    const create = async (type, values, links, recordId = (0, node_crypto_1.randomUUID)()) => {
        succeeded(await world.invoke(type + '_create', {
            recordId,
            legalEntityId: agent_world_js_1.COMPANY,
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                `${NS}field.${type}_${k}`,
                v,
            ])),
            relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
                `${NS}relation.${type}_${k}`,
                v,
            ])),
        }), type);
        return recordId;
    };
    const revision = async (type, id) => Number((await pool.query(`SELECT revision::text AS r FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', `${NS}entity.${type}`)} WHERE record_id=$1`, [id])).rows[0].r);
    const move = async (type, id, action) => succeeded(await world.invoke(`${type}_action_${action}`, {
        recordId: id,
        expectedRevision: await revision(type, id),
    }), action);
    const review = (record, op) => runtime.entry.run(manager, (view) => runtime.operationGateway.prepareIssueConfirmation(view, op, record, agent_world_js_1.COMPANY));
    /** BILL-FIRST-1: the review of an action, with what its list does. */
    const look = (record, op) => runtime.entry.run(manager, (view) => runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), op, record, agent_world_js_1.COMPANY));
    /** The yes to it; the same key is the same press. */
    const say = (looked, op, key = (0, node_crypto_1.randomUUID)()) => runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: op,
        input: looked.input ?? null,
        confirmationGrant: looked.grant ?? null,
        idempotencyKey: key,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    const post = (reviewed, op, key = (0, node_crypto_1.randomUUID)()) => runtime.entry.run(manager, (view) => runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: op,
        input: reviewed.review.input,
        confirmationGrant: reviewed.grant,
        idempotencyKey: key,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    const confirm = async (record, op) => {
        const reviewed = await review(record, op);
        succeeded(await post(reviewed, op), op);
        return reviewed.review;
    };
    /** A bill or a credit withdrawn, confirmed as its page confirms it. */
    const voidIt = async (type, id) => succeeded(await world.invoke(type + '_action_void', {
        recordId: id,
        expectedRevision: await revision(type, id),
        arguments: {},
    }), 'void');
    /** Ordered and arrived: one line, or several of one item. */
    const buy = async (supplierId, itemId, lines, at = new Date(Date.now() - 86_400_000)) => {
        const order = await create(exports.T.order, { name: 'Order', currency: 'CAD' }, { location, supplier: supplierId });
        const orderLines = [];
        for (const [i, line] of lines.entries())
            orderLines.push(await create(exports.T.order + '_lines', {
                line_number: String(i + 1),
                description: 'Goods',
                ordered: line.quantity,
                unit: 'EA',
                unit_price: line.cost,
                amount: '0',
            }, { parent: order, product: line.item ?? itemId }));
        await move(exports.T.order, order, 'open');
        const receipt = await create(exports.T.receipt, { name: 'Delivery', currency: 'CAD', received_at: (0, exports.instantOf)(at) }, { location, purchase_order: order });
        const received = [];
        for (const [i, line] of lines.entries())
            received.push(await create(exports.T.receipt + '_lines', {
                line_number: String(i + 1),
                description: 'Goods',
                received: line.quantity,
                unit: 'EA',
                unit_cost: line.cost,
                ...(line.number && { lot_or_serial: line.number }),
            }, {
                parent: receipt,
                product: line.item ?? itemId,
                stock_location: line.place ?? location,
                origin: orderLines[i],
            }, line.id));
        await move(exports.T.receipt, receipt, 'mark_ready');
        await confirm(receipt, operation.receive);
        return { order, orderLines, receipt, lines: received, supplierId, itemId };
    };
    const draftBill = async (bought, lines, header = {}) => {
        const bill = await create(exports.T.bill, { name: 'Bill', currency: 'CAD', document_date: (0, exports.dayOf)(), ...header }, { supplier: bought.supplierId });
        for (const [i, line] of lines.entries())
            await create(exports.T.bill + '_lines', {
                line_number: String(i + 1),
                billed: line.quantity,
                unit: 'EA',
                price: line.price,
                amount: line.amount,
                ...(line.code && { tax_code: line.code }),
                ...(line.account && { account_number: line.account }),
            }, {
                parent: bill,
                request: bought.orderLines[line.of ?? i],
                delivery: bought.lines[line.of ?? i],
                product: line.item ?? bought.itemId,
            });
        return bill;
    };
    /** A ready return of lines of one arrival. */
    const draftReturn = async (bought, lines, at = new Date()) => {
        const id = await create(exports.T.sent, { name: 'Return', sent_back_at: (0, exports.instantOf)(at) }, { arrival: bought.receipt });
        const own = [];
        for (const [i, { line = 0, quantity, orderLine }] of lines.entries())
            own.push(await create(exports.T.sent + '_lines', {
                line_number: String(i + 1),
                description: 'Goods',
                quantity,
                unit: 'EA',
            }, {
                parent: id,
                arrival_line: bought.lines[line],
                order_line: orderLine ?? bought.orderLines[line],
            }));
        await move(exports.T.sent, id, 'mark_ready');
        return { id, lines: own };
    };
    const draftAgain = async (sent, bought, quantity) => {
        const id = await create(exports.T.again, { name: 'Again', taken_in_at: (0, exports.instantOf)(new Date()) }, { return: sent.id });
        await create(exports.T.again + '_lines', { line_number: '1', description: 'Goods', quantity, unit: 'EA' }, {
            parent: id,
            return_line: sent.lines[0],
            order_line: bought.orderLines[0],
        });
        await move(exports.T.again, id, 'mark_ready');
        return id;
    };
    const draftCredit = async (supplierId, sent, lines, day = (0, exports.dayOf)(), currency = 'CAD') => {
        const id = await create(exports.T.credit, { name: 'Credit', currency, document_date: day }, { supplier: supplierId, goods_sent_back: sent.id });
        for (const [i, line] of lines.entries())
            await create(exports.T.credit + '_lines', {
                line_number: String(i + 1),
                quantity: line.quantity,
                amount: line.amount,
            }, { parent: id, line_sent_back: line.line });
        return id;
    };
    /** An ordinary typed credit: an amount against Expense, no goods. */
    const plainCredit = async (supplierId, amount) => {
        const id = await create(exports.T.plain, { name: 'Agreed', currency: 'CAD', document_date: (0, exports.dayOf)() }, { supplier: supplierId });
        await create(exports.T.plain + '_lines', { line_number: '1', item: 'Goods used', amount }, { parent: id });
        return id;
    };
    /** Sold and taken from stock, at the average stock holds. */
    const takeOut = async (itemId, quantity) => {
        const order = await create(exports.T.sale, { name: 'Sale', currency: 'CAD' }, { location, customer: await supplier('C-' + (0, node_crypto_1.randomUUID)().slice(0, 8)) });
        await create(exports.T.sale + '_lines', {
            line_number: '1',
            description: 'Goods',
            ordered: quantity,
            unit_price: '1',
            amount: quantity,
        }, { parent: order, product: itemId });
        await move(exports.T.sale, order, 'open');
        await takeOf(order);
        return order;
    };
    /** What the order still owes, taken; refused when it owes nothing. */
    const takeOf = async (order) => {
        const drafted = succeeded(await world.invoke(exports.T.sale + '_lines_stock_draft_take', {
            recordId: order,
        }), 'take');
        const slip = drafted.readBack.recordId;
        await confirm(slip, operation.takeOut);
        slips.set(order, slip);
        return slip;
    };
    /** The one confirmed slip of a sales order. */
    const slips = new Map();
    const slipOf = (order) => slips.get(order);
    /** A customer's whole slip comes back. */
    const putBack = async (slip) => {
        const drafted = succeeded(await world.invoke(exports.T.sale + '_lines_stock_draft_put_back', {
            recordId: slip,
        }), 'put back');
        return confirm(drafted.readBack.recordId, operation.putBack);
    };
    /** "Returned, credit expected" as a record's page reads it. */
    const waiting = (entity, recordId) => runtime.entry.run(manager, async (view) => runtime.creditsWaiting(view, agent_world_js_1.COMPANY, {
        entityId: `${NS}entity.${entity}`,
        recordId,
    }));
    /** What a bill's page leaves out of an arrival line as "sent back". */
    const offTheBill = async (line) => {
        const login = new URL(databaseUrl);
        login.username = 'north_star_runtime';
        const own = new pg_1.default.Pool({ connectionString: login.href, max: 1 });
        const read = runtime.entry.run(manager, (view) => {
            const arrival = {
                entityId: `${NS}entity.${exports.T.receipt}_lines`,
                recordId: line,
            };
            return (0, staff_charge_sources_js_1.goodsSentBack)(runtime.queryGateway, view, agent_world_js_1.COMPANY, arrival, 'EA', () => (0, supplier_credits_waiting_js_1.billedReturns)(own, view, agent_world_js_1.COMPANY, arrival));
        });
        return read.finally(() => own.end());
    };
    /** Every account's balance in cents, debit above zero, zero left out. */
    const balances = async () => Object.fromEntries((await pool.query(`SELECT split_part(a.kind_role_id,'role.',2) AS role,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING(tenant_id,environment_id,company_id,account_id)
            WHERE (l.tenant_id,l.environment_id,l.company_id)=($1,$2,$3) GROUP BY 1
            HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0 ORDER BY 1`, keys)).rows.map((r) => [r.role, r.net]));
    /** Stock value and the clearing account explained, to the cent. */
    const agree = async (why) => {
        strict_1.default.deepEqual(await scoped('SELECT difference,first_movement FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]), [{ difference: '0', first_movement: null }], why + ': stock and books disagree');
        const [row] = await scoped('SELECT * FROM north_star_internal.bill_clearing_reconcile($1)', [
            agent_world_js_1.COMPANY,
        ]);
        strict_1.default.ok(row, why);
        strict_1.default.deepEqual([row.difference, row.unmatched_count], ['0', '0'], why + ': received-not-billed does not reconcile ' + JSON.stringify(row));
        return row.credit_expected_minor;
    };
    return {
        pool,
        databaseUrl,
        keys,
        scope,
        runtime,
        world,
        manager,
        scoped,
        location,
        account,
        item,
        supplier,
        operation,
        create,
        move,
        review,
        post,
        look,
        say,
        confirm,
        voidIt,
        revision,
        buy,
        draftBill,
        draftReturn,
        draftAgain,
        draftCredit,
        plainCredit,
        takeOut,
        takeOf,
        slipOf,
        putBack,
        followNumbers,
        waiting,
        offTheBill,
        balances,
        agree,
        setup,
    };
}
