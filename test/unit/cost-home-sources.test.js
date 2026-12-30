"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * COST-HOME-1: what a release says brings goods in at a cost. The built-in
 * receipts, bills and orders where they are there, all of them, exactly as
 * before; otherwise every record type an owner built that does.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const item_costs_js_1 = require("../../packages/canonical-model/src/item-costs.js");
const document_stock_dependencies_js_1 = require("../../packages/compiler/src/document-stock-dependencies.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const line_stock_js_1 = require("../../packages/customization/src/apply/line-stock.js");
const cost_source_words_js_1 = require("../../packages/customization/src/cost-source-words.js");
const line_stock_js_2 = require("../../packages/customization/src/line-stock.js");
const helpers_js_1 = require("../compiler/helpers.js");
const cost_home_designs_js_1 = require("../helpers/cost-home-designs.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const model = (authored) => (0, three_in_one_setup_js_1.normalized)(authored);
const BUILT_IN = [
    'inventory_movement',
    'goods_receipt',
    'goods_receipt_line',
    'vendor_bill',
    'vendor_bill_line',
    'purchase_order',
    'purchase_order_line',
].map(part_for_record_designs_js_1.entity);
const OWN = [part_for_record_designs_js_1.ARRIVAL, `${part_for_record_designs_js_1.ARRIVAL}_lines`, cost_home_designs_js_1.DELIVERY, `${cost_home_designs_js_1.DELIVERY}_lines`].map(part_for_record_designs_js_1.entity);
const without = (0, cost_home_designs_js_1.withPurchases)((0, part_for_record_designs_js_1.withoutOrderingFor)(false, (0, cost_home_designs_js_1.withoutOrders)()));
const both = (0, part_for_record_designs_js_1.changed)(without, (0, cost_home_designs_js_1.deliveriesChange)(without));
/** The reads the released cost queries name, by query. */
function named(authored) {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored)));
    const { queries } = (0, helpers_js_1.projectionPayload)(application.compiled, index_js_1.PROJECTION_FAMILY_IDS.queryCatalog);
    return ['get', 'list'].map((kind) => {
        const query = queries.find((q) => q.queryId === `${part_for_record_designs_js_1.ns}query.inventory_value_${kind}`);
        return query.readModel.queries;
    });
}
(0, node_test_1.default)('COST-HOME-1: with the built-in records in the release nothing else is asked', () => {
    const authored = (0, part_for_record_designs_js_1.withoutOrderingFor)();
    strict_1.default.equal((0, document_stock_dependencies_js_1.ownCostSources)(model(authored)), null);
    strict_1.default.deepEqual((0, document_stock_dependencies_js_1.costReads)(model(authored)).map((r) => r.entityId), BUILT_IN);
    strict_1.default.doesNotMatch(JSON.stringify((0, document_stock_dependencies_js_1.documentStockDependencies)(model(authored))), /costSource/u);
    const model7 = shipped.queries.find((q) => q.queryId === `${part_for_record_designs_js_1.ns}query.inventory_value_get`).readModel;
    for (const queries of named(authored)) {
        strict_1.default.deepEqual(queries, model7.queries);
        strict_1.default.deepEqual((0, item_costs_js_1.ownCostReads)(queries), {});
    }
});
(0, node_test_1.default)('COST-HOME-1: without them every costed action and the cost query ask for all that brings goods in', () => {
    strict_1.default.deepEqual((0, document_stock_dependencies_js_1.costReads)(model(both)).map((r) => [r.entityId, r.costSource ?? false]), [[BUILT_IN[0], false], ...OWN.map((id) => [id, true])]);
    const { operations } = (0, document_stock_dependencies_js_1.documentStockDependencies)(model(both));
    const costed = operations.filter((o) => o.block.costing !== 'quantityOnly');
    strict_1.default.ok(costed.length >= 4);
    for (const operation of costed) {
        const asked = operation.reads.map((r) => r.entityId);
        strict_1.default.equal(new Set(asked).size, asked.length, 'a read is asked twice');
        for (const id of OWN)
            strict_1.default.ok(asked.includes(id), `${operation.operationId} does not ask for ${id}`);
        strict_1.default.ok(operation.reads.every((r) => r.queryId && r.permissionId));
    }
    for (const queries of named(both))
        strict_1.default.deepEqual(Object.keys((0, item_costs_js_1.ownCostReads)(queries)).sort(), [...OWN].sort());
});
(0, node_test_1.default)('COST-HOME-1: a release with a part of the built-in records is refused, never read as one with none', () => {
    // Bills that are gone, receipts that stay.
    const half = structuredClone(shipped);
    for (const row of half.entities)
        if (String(row.entityId).endsWith(':entity.vendor_bill_line'))
            row.lifecycle = 'retired';
    for (const row of half.queries)
        if (String(row.queryId).endsWith(':query.vendor_bill_line_list'))
            row.lifecycle = 'retired';
    const reads = (0, document_stock_dependencies_js_1.costReads)({
        ...model(shipped),
        entities: model(shipped).entities.filter((e) => !e.entityId.endsWith(':entity.vendor_bill_line')),
        queries: model(shipped).queries.filter((q) => !q.queryId.endsWith(':query.vendor_bill_line_list')),
    });
    strict_1.default.deepEqual(reads.map((r) => r.entityId), BUILT_IN, 'the missing part is not asked for');
    strict_1.default.equal(reads.find((r) => r.entityId === (0, part_for_record_designs_js_1.entity)('vendor_bill_line')).queryId, null);
    strict_1.default.equal((0, line_stock_js_2.hasStockCostInputs)(half), false);
});
const costedJobs = (application) => (0, index_js_2.draftLinkedDocument)(application, (0, part_for_record_designs_js_1.entity)('location'), 'Visits', 'exactDecimal', {
    linesLabel: 'Parts',
    valueLabel: 'Needed',
    headerReference: { label: 'Customer', target: (0, part_for_record_designs_js_1.entity)('party') },
    reference: { label: 'Product', target: (0, part_for_record_designs_js_1.entity)('item') },
    stock: 'demandAndTakeWithCost',
    recordCost: true,
});
(0, node_test_1.default)('COST-HOME-1: with nothing that brings goods in at a cost, nothing takes them at one', () => {
    const empty = (0, cost_home_designs_js_1.withPurchases)((0, cost_home_designs_js_1.withoutOrders)());
    strict_1.default.deepEqual((0, document_stock_dependencies_js_1.ownCostSources)(model(empty)), []);
    // The first arrival at cost is offered; a take is not, and says why.
    strict_1.default.equal((0, line_stock_js_2.hasStockCostInputs)(empty), true);
    strict_1.default.equal((0, line_stock_js_2.takesAtCost)(empty), false);
    strict_1.default.ok((0, cost_home_designs_js_1.deliveriesChange)(empty));
    const taken = costedJobs((0, part_for_record_designs_js_1.changed)(empty, (0, cost_home_designs_js_1.deliveriesChange)(empty)));
    strict_1.default.ok(taken);
    const refused = (0, index_js_2.applyCustomizationPatches)(empty, [
        (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(taken)),
    ]);
    strict_1.default.ok(refused.status === 'refused', 'goods are taken at a cost that nothing brought in');
    strict_1.default.equal(refused.message, line_stock_js_1.LINE_STOCK_SENTENCES.costSource);
    // And the cost query names a read nobody can hold.
    for (const queries of named(empty))
        strict_1.default.deepEqual(Object.keys(queries).sort(), [
            'inventory_movement',
            'noCostSource',
        ]);
});
(0, node_test_1.default)('COST-HOME-1: the approver reads which roles a new arrival at cost takes something from', () => {
    const { operations } = (0, document_stock_dependencies_js_1.documentStockDependencies)(model(without));
    const receive = operations.find((o) => o.block.effect === 'receive');
    const issue = operations.find((o) => o.block.effect === 'issue');
    const right = (operationId) => model(without).operations.find((o) => o.operationId === operationId)
        .permission.targetId;
    const reads = (o) => o.reads.map((r) => r.permissionId);
    const role = (label, may, choices) => ({
        label,
        applicationPermissions: may,
        ...(choices && { choices }),
    });
    const own = new Set((0, document_stock_dependencies_js_1.ownCostSources)(model(without)).map((r) => r.permissionId));
    const staffRoles = [
        role('Everything', 'all'),
        role('Receiver', [right(receive.operationId), ...reads(receive)]),
        role('Fitter', [right(issue.operationId), ...reads(issue).filter((id) => !own.has(id))], ['takeStock']),
        role('Greeter', [reads(issue)[0]]),
    ];
    const [from, to] = [without, both].map((authored) => ({
        ...model(authored),
        staffRoles,
    }));
    const said = (0, cost_source_words_js_1.costSourceSentences)(from, to);
    strict_1.default.equal(said.length, 2, said.join('\n'));
    strict_1.default.match(said[0], /^Access change: “Deliveries” and “.*” will also bring goods in at a cost\./u);
    strict_1.default.match(said[1], /^The role “Receiver” can then no longer press “.*” and see what goods cost, until it may read “Deliveries” and “.*”\.$/u, 'the approver does not read which role loses the press');
    // Nothing is said of a design that keeps the built-in records.
    const kept = (0, part_for_record_designs_js_1.withoutOrderingFor)();
    strict_1.default.deepEqual((0, cost_source_words_js_1.costSourceSentences)(model(shipped), model(kept)), []);
});
