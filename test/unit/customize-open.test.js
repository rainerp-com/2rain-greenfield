"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const staff_field_preview_js_1 = require("../../packages/postgres-provider/src/staff-field-preview.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
/** The shipped application with record types an owner built on Locations. */
function company(labels) {
    let authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    for (const label of labels) {
        const drafted = (0, index_js_2.parseCustomizationPatch)((0, index_js_2.draftLinkedDocument)(authored, entity('location'), label, 'exactDecimal', {
            headerReference: { target: entity('party'), label: 'Customer' },
            reference: { target: entity('item'), label: 'Product' },
            linesLabel: 'Entries',
            valueLabel: 'Requested',
        }));
        strict_1.default.equal(drafted.status, 'parsed');
        if (drafted.status !== 'parsed')
            break;
        const applied = (0, index_js_2.applyCustomizationPatches)(authored, [drafted.patch], undefined, true);
        strict_1.default.equal(applied.status, 'applied');
        if (applied.status !== 'applied')
            break;
        authored = applied.authored;
    }
    return (0, index_js_1.normalizeApplicationPackage)(authored);
}
/** The Builder and record page over a location's one get query. */
function locationPair(definition) {
    const entityId = entity('location');
    for (const query of definition.queries) {
        if (query.queryType !== 'get' || query.sourceEntity.targetId !== entityId)
            continue;
        const over = definition.surfaces.filter((s) => s.dataSource.targetId === query.queryId);
        const builder = over.find((s) => s.archetype === 'builder');
        const record = over.find((s) => s.surfaceRole === 'record');
        if (builder && record)
            return {
                builderSurfaceId: builder.surfaceId,
                recordSurfaceId: record.surfaceId,
                queryId: query.queryId,
                entityId,
            };
    }
    throw new Error('No Builder page over locations');
}
/** The owner's types and line tables: id, name and what a line belongs to. */
const OWNED = [
    [entity('custom_arrival'), 'Arrival', undefined],
    [entity('custom_arrival_lines'), 'Entries', entity('custom_arrival')],
    [entity('custom_order_lines'), 'Entries', entity('custom_order')],
    [entity('custom_order'), 'Order', undefined],
];
const blank = company([]);
const built = company(['Order', 'Arrival']);
const other = company(['Visit']);
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: the Builder checks its record type without working out every change', () => {
    // The four lists the check needs; reading any other one fails.
    const needed = new Set(['entities', 'relations', 'surfaces', 'queries']);
    const narrow = new Proxy(built, {
        get(target, key) {
            strict_1.default.ok(needed.has(String(key)), 'the check of one record type read ' + String(key));
            return Reflect.get(target, key);
        },
    });
    const pair = locationPair(built);
    strict_1.default.equal((0, staff_field_preview_js_1.pairedBuilderEntity)(narrow, pair)?.label, 'Location');
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: the types a person may change are the owner-built ones and five built-in ones', () => {
    const builtIn = [
        'Item',
        'Location',
        'Party',
        'Purchase order',
        'Sales order',
    ];
    const types = (definition) => (0, index_js_2.customizableRecordTypes)(definition);
    strict_1.default.deepEqual(types(blank).map((t) => t.label), builtIn);
    const owned = types(built).filter((t) => t.tenantAuthored);
    strict_1.default.deepEqual(owned.map(({ entityId, label, parent }) => [
        entityId,
        label,
        parent?.entityId,
    ]), OWNED);
    strict_1.default.equal(types(built).length, builtIn.length + owned.length);
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: a built-in type nobody may change is refused by the Builder', () => {
    const pair = locationPair(built);
    const closed = entity('goods_receipt');
    strict_1.default.ok(built.entities.some((e) => e.entityId === closed));
    // The same two pages, over a type that is not open to changes.
    const over = {
        ...built,
        queries: built.queries.map((q) => q.queryId === pair.queryId
            ? { ...q, sourceEntity: { ...q.sourceEntity, targetId: closed } }
            : q),
    };
    strict_1.default.equal((0, staff_field_preview_js_1.pairedBuilderEntity)(over, { ...pair, entityId: closed }), null, 'the Builder opened on a type nobody may change');
    // A type the page does not show is refused too.
    strict_1.default.equal((0, staff_field_preview_js_1.pairedBuilderEntity)(built, { ...pair, entityId: entity('party') }), null);
});
/** Everything the page works out from a definition, from this projection. */
function offeredFrom(authored) {
    const references = (0, index_js_2.staffLineReferenceTargets)(authored);
    return {
        references,
        settlements: (0, index_js_2.staffSettlementTargets)(authored, references),
        refunds: (0, index_js_2.refundReferenceTargets)(authored),
        held: (0, index_js_2.heldReferenceTargets)(authored),
        additions: references.map(({ target }) => (0, index_js_2.recordAdditionOffers)(authored, target)),
        rules: (0, index_js_2.priceRuleTargets)(authored, new Set(references.map(({ target }) => target))),
    };
}
const stored = (definition) => Buffer.from((0, index_js_1.canonicalize)(definition));
const offered = (bytes) => offeredFrom((0, index_js_2.releaseAuthored)((0, index_js_1.parseNormalizedApplicationPackageJson)(bytes)));
const typesIn = (bytes) => offered(bytes)
    .references.map(({ label }) => label)
    .filter((label) => ['Order', 'Arrival', 'Visit'].includes(label));
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: what is kept is what would be worked out again, for three companies', () => {
    for (const definition of [blank, built, other]) {
        const parsed = (0, index_js_1.parseNormalizedApplicationPackageJson)(stored(definition));
        const fresh = offeredFrom(structuredClone((0, index_js_1.canonicalAuthoredProjection)(parsed)));
        const first = offeredFrom((0, index_js_2.releaseAuthored)(parsed));
        strict_1.default.equal(JSON.stringify(first), JSON.stringify(fresh));
        const before = index_js_1.COMPILE_WORK.normalizations + index_js_1.COMPILE_WORK.normalizedParses;
        const again = offeredFrom((0, index_js_2.releaseAuthored)(parsed));
        strict_1.default.equal(JSON.stringify(again), JSON.stringify(fresh));
        strict_1.default.equal(index_js_1.COMPILE_WORK.normalizations + index_js_1.COMPILE_WORK.normalizedParses, before, 'a second opening worked the definition out again');
        strict_1.default.equal(again.additions[0], first.additions[0]);
        strict_1.default.ok(Object.isFrozen((0, index_js_2.releaseAuthored)(parsed).entities));
    }
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: a go-live is seen at once', () => {
    strict_1.default.deepEqual(typesIn(stored(blank)), []);
    strict_1.default.deepEqual(typesIn(stored(built)), ['Arrival', 'Order'], 'the page offers what was live before the go-live');
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: a rollback is seen at once', () => {
    strict_1.default.deepEqual(typesIn(stored(built)), ['Arrival', 'Order']);
    strict_1.default.deepEqual(typesIn(stored(blank)), [], 'the page offers what the rollback took away');
    strict_1.default.deepEqual(typesIn(stored(built)), ['Arrival', 'Order']);
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: a second company never sees the first one’s offers', () => {
    // The definition every form's choices are read from, kept as a whole.
    const owned = (bytes) => (0, index_js_2.catalogDefinition)((0, index_js_2.releaseAuthored)((0, index_js_1.parseNormalizedApplicationPackageJson)(bytes)))
        .entities.map(({ label }) => label)
        .filter((label) => ['Order', 'Arrival', 'Visit'].includes(label))
        .sort();
    strict_1.default.deepEqual(owned(stored(built)), ['Arrival', 'Order']);
    strict_1.default.deepEqual(owned(stored(other)), ['Visit'], 'one company was offered another company’s record types');
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: a definition still being changed is never kept', () => {
    const draft = structuredClone((0, index_js_1.canonicalAuthoredProjection)(built));
    const order = () => (0, index_js_2.recordAdditionOffers)(draft, entity('custom_order'))?.label;
    strict_1.default.equal(order(), 'Order');
    draft.entities.find((e) => e.entityId === entity('custom_order')).label =
        'Renamed';
    strict_1.default.equal(order(), 'Renamed');
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: what is kept goes when its release leaves the parse', () => {
    const bytes = stored(built);
    const first = (0, index_js_2.releaseAuthored)((0, index_js_1.parseNormalizedApplicationPackageJson)(bytes));
    strict_1.default.equal((0, index_js_2.releaseAuthored)((0, index_js_1.parseNormalizedApplicationPackageJson)(bytes)), first);
    // Eight other releases of the same company, each under its own version.
    for (let i = 0; i < 8; i += 1)
        (0, index_js_1.parseNormalizedApplicationPackageJson)(stored((0, index_js_1.normalizeApplicationPackage)({
            ...(0, index_js_1.canonicalAuthoredProjection)(blank),
            package: {
                ...(0, index_js_1.canonicalAuthoredProjection)(blank).package,
                version: '9.0.' + String(i),
            },
        })));
    strict_1.default.notEqual((0, index_js_2.releaseAuthored)((0, index_js_1.parseNormalizedApplicationPackageJson)(bytes)), first);
});
(0, node_test_1.default)('CUSTOMIZE-OPEN-1: the stock choices of one type are the ones among every type’s', () => {
    const authored = (0, index_js_2.releaseAuthored)(built);
    const all = (0, index_js_2.lineStockTargets)(authored);
    strict_1.default.ok(all.length > 0, 'no owner-built lines can take stock here');
    for (const { entityId } of built.entities)
        strict_1.default.deepEqual((0, index_js_2.lineStockTargets)(authored, entityId), all.filter((target) => target.recordType === entityId));
});
(0, node_test_1.default)('BATCH-257: the box "Part of a slip can come back" is kept with its definition: gone after the go-live, still there for a second company', () => {
    const kept = (chain) => {
        const applied = (0, line_stock_fixture_js_1.applyChain)(chain);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return stored((0, index_js_1.normalizeApplicationPackage)(applied.authored));
    };
    const chain = [(0, line_stock_fixture_js_1.hostChange)(), (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' })];
    const whole = kept(chain);
    const parts = kept([
        ...chain,
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts' }, { partReturns: true }),
    ]);
    const order = entity('custom_repair_order');
    const page = (bytes) => (0, index_js_2.releaseAuthored)((0, index_js_1.parseNormalizedApplicationPackageJson)(bytes));
    const box = (bytes) => (0, index_js_2.recordAdditionOffers)(page(bytes), order)?.partReturns?.state;
    strict_1.default.equal(box(whole), 'offered');
    strict_1.default.equal(box(whole), 'offered');
    strict_1.default.equal(box(parts), 'present');
    strict_1.default.equal(box(whole), 'offered');
    // The one-type path, for a type whose lines already take stock.
    for (const bytes of [whole, parts]) {
        const all = (0, index_js_2.lineStockTargets)(page(bytes));
        strict_1.default.equal(all.some(({ adds }) => adds === 'partReturns'), bytes === whole);
        strict_1.default.deepEqual((0, index_js_2.lineStockTargets)(page(bytes), order), all.filter((target) => target.recordType === order));
    }
});
