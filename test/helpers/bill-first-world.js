"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.instantOf = exports.dayOf = exports.ago = exports.DAY = void 0;
exports.withBillFirst = withBillFirst;
/**
 * BILL-FIRST-1 on PostgreSQL: the made-up types of `bill-first-design`, one
 * company that keeps its stock in the books, each press through the gateways
 * the pages use.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const actual_receipt_books_js_1 = require("./actual-receipt-books.js");
const bill_first_design_js_1 = require("./bill-first-design.js");
const postgres_js_1 = require("./postgres.js");
const supplier_credit_world_js_1 = require("./supplier-credit-world.js");
Object.defineProperty(exports, "dayOf", { enumerable: true, get: function () { return supplier_credit_world_js_1.dayOf; } });
Object.defineProperty(exports, "instantOf", { enumerable: true, get: function () { return supplier_credit_world_js_1.instantOf; } });
exports.DAY = 86_400_000;
const ago = (days) => new Date(Date.now() - days * exports.DAY);
exports.ago = ago;
async function withBillFirst(slug, design, run) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            compiledApplication: (0, bill_first_design_js_1.application)(design).compiled,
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
            const world = await (0, supplier_credit_world_js_1.prepare)(runtime, pool, databaseUrl, String(connection.database), slug, false);
            const books = await (0, actual_receipt_books_js_1.actualReceiptBooks)(pool, world.scope);
            await world.account('2000', 'payable');
            await run(await onTop(world, books));
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function onTop(w, books) {
    const supplierId = await w.supplier('ACME');
    const operation = {
        receive: (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.R.arrival}_action_receive_stock`),
        issue: (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.R.bill}_action_issue`),
    };
    /** A paper with one line of 10 at 12.00, unless it says another. */
    const paper = async (itemId, { quantity = '10', price = '12', amount = '120', dated = (0, supplier_credit_world_js_1.dayOf)((0, exports.ago)(1)), came = (0, supplier_credit_world_js_1.dayOf)((0, exports.ago)(5)), of = supplierId, number = `P-${(0, node_crypto_1.randomUUID)()}`, ...more } = {}, links = {}) => {
        const record = await w.create(bill_first_design_js_1.R.paper, { name: 'Paper', currency: 'CAD', number, dated, came_on: came }, { location: w.location, supplier: of, ...links });
        await w.create(`${bill_first_design_js_1.R.paper}_lines`, {
            line_number: '1',
            description: 'Reeds',
            quantity,
            unit: 'EA',
            unit_price: price,
            amount,
            ...more,
        }, { parent: record, product: itemId, place: w.location });
        return record;
    };
    /** The IDs of every record of one type. */
    const all = async (type) => (await w.pool.query(`SELECT record_id::text AS id FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', (0, bill_first_design_js_1.id)('entity', type))} ORDER BY 1`)).rows.map((row) => row.id);
    /** Presses a button that makes a record; its ID. */
    const make = async (type, record, made) => {
        const before = await all(made);
        const done = await w.world.invoke(`${type}_${made.replace(/^custom_/u, '')}_generate`, { recordId: record, expectedRevision: await w.revision(type, record) });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const news = (await all(made)).filter((one) => !before.includes(one));
        strict_1.default.equal(news.length, 1, 'one is made');
        return news[0];
    };
    const edit = async (type, record, values) => {
        const done = await w.world.invoke(`${type}_update`, {
            recordId: record,
            expectedRevision: await w.revision(type, record),
            patch: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                (0, bill_first_design_js_1.id)('field', `${type}_${k}`),
                v,
            ])),
        });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    /** Every journal entry, oldest first: its day and what it moved, in cents. */
    const journal = async () => (await w.pool.query(`SELECT e.accounting_date::text AS day,
                string_agg(split_part(a.kind_role_id,'role.',2)||' '||CASE l.side WHEN 'D' THEN '' ELSE '-' END||l.amount::text,', ' ORDER BY l.side DESC,a.kind_role_id) AS legs
           FROM platform.ledger_entries e
           JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id)
           JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
          WHERE (e.tenant_id,e.environment_id,e.company_id)=($1,$2,$3)
          GROUP BY e.entry_id,e.accounting_date,e.entry_number ORDER BY e.entry_number`, w.keys)).rows.map(({ day, legs }) => `${day}: ${legs}`);
    /** What the presses on a record posted, as "How to undo it" reads it. */
    const undoOf = (type, record) => w.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => w.runtime.operationGateway.readStepPostings(view, (0, bill_first_design_js_1.id)('entity', type), record));
    return {
        ...w,
        undoOf,
        books,
        supplierId,
        operation,
        paper,
        all,
        make,
        edit,
        journal,
        company: agent_world_js_1.COMPANY,
        key: () => (0, node_crypto_1.randomUUID)(),
    };
}
