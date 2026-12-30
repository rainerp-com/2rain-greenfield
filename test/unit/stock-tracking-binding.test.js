"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LOT-SERIAL-1 (ADR-0016 v2). Two pure rules of the tracking member:
 *
 *  - the canonical form of a tracking number (orchestrator ruling b), the one
 *    form stock identity and uniqueness compare;
 *  - a release declares the tracking member on item, movement and stock line
 *    together or not at all: the posting kernel refuses a partial declaration
 *    when it binds the storage target, so no posting can write a tracked
 *    movement the item or the document cannot see.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const contracts_js_1 = require("../../packages/domain/src/inventory/contracts.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const inventory_posting_service_js_1 = require("../../packages/postgres-provider/src/inventory-posting-service.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const helpers_js_1 = require("../compiler/helpers.js");
const entered_units_fixture_js_1 = require("../helpers/entered-units-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
(0, node_test_1.default)('LOT-SERIAL-1: one canonical form per tracking number', () => {
    for (const spelling of [
        'S-001',
        's-001',
        'S-0\u200B01',
        '\uFEFF S-001 ',
        'ｓ－００１',
        'S-001\u0007',
        // Variation selectors are invisible: one number, not two stocks.
        'S-001\uFE0F',
        'S\uFE00-001',
        'S-001\u{E0100}',
    ])
        strict_1.default.equal((0, contracts_js_1.canonicalStockTrackingNumber)(spelling), 'S-001', spelling);
    strict_1.default.equal((0, contracts_js_1.canonicalStockTrackingNumber)('Lot \u00A0 17'), 'LOT 17');
    for (const invisible of ['', '   ', '\u200B\u200D', '\u2060\uFEFF'])
        strict_1.default.equal((0, contracts_js_1.canonicalStockTrackingNumber)(invisible), '');
    // A character this Unicode version does not know refuses the whole number:
    // dropping it would make the key depend on the version that read it.
    for (const unassigned of ['S-001\u0378', 'S\u{E0080}1', 'S-1\uFFFF'])
        strict_1.default.equal((0, contracts_js_1.canonicalStockTrackingNumber)(unassigned), '', unassigned);
});
(0, node_test_1.default)('LOT-SERIAL-2: the canonical form is pinned, character by character', () => {
    // The key is permanent. A Node or Unicode upgrade that changes any of these
    // would split one stock into two: stop and convert, never re-pin.
    const vector = [
        ['abc-123', 'ABC-123'],
        ['straße 9', 'STRASSE 9'],
        ['ﬁn-²', 'FIN-2'],
        ['e\u0301-7', '\u00C9-7'],
        ['ΐ5', '\u03AA\u03015'],
        ['ıstanbul', 'ISTANBUL'],
        ['ＬＯＴ　１７', 'LOT 17'],
        ['Ⅷ/ⅷ', 'VIII/VIII'],
        ['批次-７', '批次-7'],
        ['ك\u0640ت', 'ك\u0640ت'],
        ['№ 5', 'NO 5'],
        ['a\u00ADb', 'AB'],
    ];
    strict_1.default.deepEqual(vector.map(([typed]) => (0, contracts_js_1.canonicalStockTrackingNumber)(typed)), vector.map(([, key]) => key));
    // Reading a key again never changes it.
    for (const [, key] of vector)
        strict_1.default.equal((0, contracts_js_1.canonicalStockTrackingNumber)(key), key);
});
/** The target with one tracking column taken out of one entity. */
function withoutColumn(target, entityLocal, fieldLocal) {
    return {
        ...target,
        entities: target.entities.map((entity) => entity.entityId.endsWith(`:entity.${entityLocal}`)
            ? {
                ...entity,
                columns: entity.columns.filter((column) => !column.canonicalFieldId.endsWith(`:field.${fieldLocal}`)),
            }
            : entity),
    };
}
function bind(storageTarget) {
    const registration = {
        capabilityId: contracts_js_1.INVENTORY_CONTRACT_V1.capabilityId,
        capabilityVersion: 'binding-probe',
        dependencySetRoot: 'binding-probe',
        releaseContentHash: 'binding-probe',
        releaseId: 'binding-probe',
        storageTarget,
        storageTargetContentHash: 'binding-probe',
    };
    try {
        new inventory_posting_service_js_1.PostgresInventoryPostingService(null, registration, {
            currentInstant: () => new Date().toISOString(),
        });
        return null;
    }
    catch (error) {
        return error;
    }
}
const partial = (error) => error instanceof inventory_posting_error_js_1.InventoryPostingError &&
    error.code === 'INVENTORY_POSTING_STORAGE_INVALID' &&
    error.message.includes('tracking number on only some');
(0, node_test_1.default)('LOT-SERIAL-1: a partial tracking declaration is refused when the kernel binds storage', async () => {
    const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
    // The governed head declares all three: binding raises no tracking refusal.
    strict_1.default.equal(partial(bind(target)), false);
    for (const [entity, field] of [
        [
            'inventory_transaction_line',
            'inventory_transaction_line_tracking_number',
        ],
        ['inventory_movement', 'inventory_movement_tracking_number'],
        ['item', 'item_tracking'],
    ]) {
        const error = bind(withoutColumn(target, entity, field));
        strict_1.default.ok(partial(error), `partial tracking declaration (no ${field}) was not refused as storage invalid; got ${String(error)}`);
    }
});
(0, node_test_1.default)('LOT-SERIAL-2 history: a unit conversion that names the item fixes nothing; a line that receives stock does', () => {
    const { authored, bindings } = (0, entered_units_fixture_js_1.enteredUnitsApplication)();
    const compiled = (0, line_totals_fixture_js_1.compileRental)(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const storage = (0, helpers_js_1.projectionPayload)(compiled, 'northstar.compiler:projection-family.storage-target');
    const [tracking] = (0, inventory_write_invariants_js_1.itemTrackingStorage)(storage);
    strict_1.default.ok(tracking?.usedSql);
    const table = (local) => {
        const entity = storage.entities.find(({ entityId }) => entityId.endsWith(`:entity.${local}`));
        strict_1.default.ok(entity, local);
        // It links the item, so only the rule decides whether it counts.
        strict_1.default.ok(storage.relations.some((relation) => relation.sourceEntityId === entity.entityId &&
            relation.targetEntityId === tracking.item.entityId), local);
        return `"${entity.physicalTableName}"`;
    };
    strict_1.default.ok(tracking.usedSql.includes(table('custom_arrivals_lines')));
    strict_1.default.ok(!tracking.usedSql.includes(table('custom_unit_conversion')));
});
