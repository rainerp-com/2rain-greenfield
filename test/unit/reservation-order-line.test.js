"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUILDER-RESERVE-BIND-1: an owner-built order, compiled through Customize
 * with renamed fields, resolves to its own storage columns for the facts the
 * reserve reader needs. A dispatch order is a test case only. Each negative
 * breaks one released or compiled fact of that same order.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const release_envelope_js_1 = require("../../packages/customization/src/release-envelope.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const reservation_order_line_js_1 = require("../../packages/postgres-provider/src/reservation-order-line.js");
const helpers_js_1 = require("../compiler/helpers.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const LINES = (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_parent');
const ORDER = (0, line_stock_fixture_js_1.ent)('dispatch_order');
const LINE = (0, line_stock_fixture_js_1.ent)('dispatch_order_lines');
// Every role renamed: Product, Requested, Measure, Ship from, Entries.
const chain = [
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Dispatch order',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addLineTable',
                entity: ORDER,
                label: 'Entries',
                fields: [
                    { label: 'Requested', type: 'decimal', scale: 3 },
                    { label: 'Measure', type: 'text' },
                ],
            },
            {
                kind: 'addLink',
                entity: LINE,
                label: 'Product',
                target: `${line_stock_fixture_js_1.NS}:entity.item`,
            },
            {
                kind: 'addLink',
                entity: LINE,
                label: 'Ship from',
                target: `${line_stock_fixture_js_1.NS}:entity.location`,
            },
            {
                kind: 'declareLifecycle',
                entity: ORDER,
                initial: 'Open',
                states: [
                    { label: 'Open' },
                    { label: 'Released', role: 'inProgress' },
                    { label: 'Done', role: 'success' },
                ],
                transitions: [
                    { label: 'Release', from: 'Open', to: 'Released' },
                    { label: 'Finish', from: 'Released', to: 'Done' },
                    { label: 'Reopen', from: 'Released', to: 'Open' },
                ],
            },
        ],
    },
    {
        kind: 'declareLineStock',
        schemaVersion: 'v6',
        recordType: ORDER,
        lines: LINES,
        item: (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product'),
        quantity: (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested'),
        unit: (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_measure'),
        location: { on: 'line', link: (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from') },
        take: { when: 'button' },
        costing: 'quantityOnly',
    },
    {
        kind: 'declareItemFlow',
        schemaVersion: 'v6',
        label: 'Dispatch orders',
        direction: 'demand',
        recordType: ORDER,
        lines: LINES,
        item: (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product'),
        quantity: (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested'),
        settled: { kind: 'lineStock' },
        states: [`${line_stock_fixture_js_1.NS}:state.custom_dispatch_order_released`],
    },
];
let compiled;
function release() {
    compiled ??= (async () => {
        const result = await (0, index_js_2.compileInSandbox)({
            acknowledgement: (0, line_stock_fixture_js_1.acknowledgement)(),
            base: (0, line_stock_fixture_js_1.base)(),
            chain: chain.map(line_stock_fixture_js_1.parse).map((p) => (0, index_js_2.preparePatchForRecording)(p)),
            tip: (0, line_stock_fixture_js_1.serializeRelease)((0, line_stock_fixture_js_1.tip)()),
        });
        strict_1.default.ok(result.status === 'compiled', JSON.stringify(result).slice(0, 1500));
        const last = (0, release_envelope_js_1.parseSerializedRelease)(result.steps.at(-1).release);
        return {
            storage: (0, helpers_js_1.projectionPayload)(last.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget),
            definition: JSON.parse(new TextDecoder().decode(last.normalizedDefinitionBytes)),
        };
    })();
    return compiled;
}
async function copy() {
    const { storage, definition } = await release();
    return {
        storage: structuredClone(storage),
        definition: structuredClone(definition),
    };
}
const relationOf = (s, id) => {
    const found = s.relations.find((r) => r.relationId === id);
    strict_1.default.ok(found, `compiled storage lost ${id}`);
    return found;
};
const entityOf = (s, id) => {
    const found = s.entities.find((e) => e.entityId === id);
    strict_1.default.ok(found, `compiled storage lost ${id}`);
    return found;
};
const columnOf = (s, entityId, fieldId) => {
    const found = entityOf(s, entityId).columns.find((c) => c.canonicalFieldId === fieldId);
    strict_1.default.ok(found, `compiled storage lost ${fieldId}`);
    return found;
};
const takeBinding = (d) => d.operations.find((o) => o.operationId ===
    `${line_stock_fixture_js_1.NS}:operation.custom_dispatch_order_lines_stock_draft_take`).lineStock;
function refusal(s, d, lines = LINES) {
    try {
        (0, reservation_order_line_js_1.resolveReservationOrderLine)(s, d, lines);
    }
    catch (error) {
        strict_1.default.equal(error.code, 'INVENTORY_POSTING_STORAGE_INVALID');
        return error.message;
    }
    return 'resolved';
}
(0, node_test_1.default)('renamed owner order fields resolve to their own compiled columns and links', async () => {
    const { storage, definition } = await release();
    const before = JSON.stringify(storage);
    const resolved = (0, reservation_order_line_js_1.resolveReservationOrderLine)(storage, definition, LINES);
    strict_1.default.equal(resolved.order.entityId, ORDER);
    strict_1.default.equal(resolved.orderLine.entityId, LINE);
    strict_1.default.equal(resolved.item.entityId, `${line_stock_fixture_js_1.NS}:entity.item`);
    strict_1.default.equal(resolved.location.entityId, `${line_stock_fixture_js_1.NS}:entity.location`);
    const link = (local) => relationOf(storage, (0, line_stock_fixture_js_1.rel)(local)).relationColumn.physicalName;
    const column = (local) => columnOf(storage, LINE, (0, line_stock_fixture_js_1.fld)(local)).physicalName;
    strict_1.default.deepEqual(resolved.columns, {
        order: link('dispatch_order_lines_parent'),
        item: link('dispatch_order_lines_product'),
        quantity: column('dispatch_order_lines_requested'),
        unit: column('dispatch_order_lines_measure'),
        location: { on: 'line', column: link('dispatch_order_lines_ship_from') },
        state: columnOf(storage, ORDER, `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_dispatch_order`).physicalName,
    });
    // The names are the compiler's own for those canonical IDs.
    strict_1.default.equal(resolved.columns.quantity, (0, storage_js_1.physicalNameFor)('column', (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested')));
    strict_1.default.equal(resolved.columns.item, (0, storage_js_1.physicalNameFor)('column', (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product') + '/target-record-id'));
    strict_1.default.equal(new Set(Object.values(resolved.columns).flat()).size, 6);
    // Every table is the compiler's own, and the four are distinct.
    for (const entity of [
        resolved.order,
        resolved.orderLine,
        resolved.item,
        resolved.location,
    ])
        strict_1.default.equal(entity.physicalTableName, (0, storage_js_1.physicalNameFor)('table', entity.entityId));
    strict_1.default.equal(resolved.columns.state, (0, storage_js_1.physicalNameFor)('column', `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_dispatch_order`));
    strict_1.default.deepEqual(resolved.openStates, [
        `${line_stock_fixture_js_1.NS}:state.custom_dispatch_order_released`,
    ]);
    strict_1.default.equal(JSON.stringify(storage), before, 'storage was modified');
});
(0, node_test_1.default)('the supplied sales order reservation binding is unchanged and never a fallback', async () => {
    const { storage, definition } = await release();
    const supplied = (0, fulfillment_js_1.fulfillmentBinding)(storage);
    strict_1.default.ok(supplied, 'the supplied fulfillment graph no longer resolves');
    strict_1.default.equal(supplied.orderLine.entityId, `${line_stock_fixture_js_1.NS}:entity.sales_order_line`);
    strict_1.default.equal(supplied.reservation.entityId, `${line_stock_fixture_js_1.NS}:entity.reservation`);
    // The sales order line has no released stock binding: no fallback to it.
    strict_1.default.match(refusal(storage, definition, `${line_stock_fixture_js_1.NS}:relation.sales_order_line_order`), /exactly one released stock binding/u);
});
(0, node_test_1.default)('a caller can only name released lines, never a physical table or column', async () => {
    const { storage, definition } = await release();
    const physical = relationOf(storage, LINES).relationColumn.physicalName;
    for (const forged of [
        physical,
        entityOf(storage, LINE).physicalTableName,
        `${line_stock_fixture_js_1.NS}:relation.${physical}`,
        '',
    ])
        strict_1.default.match(refusal(storage, definition, forged), /released parent relation|exactly one released stock binding/u, `accepted ${forged}`);
});
(0, node_test_1.default)('each conflicting, unscoped or mistyped fact refuses in its own words', async () => {
    const cases = [
        [
            'second binding for the same lines',
            (_s, d) => {
                const ops = d.operations;
                const take = ops.find((o) => Object.hasOwn(o, 'lineStock'));
                ops.push({
                    ...structuredClone(take),
                    operationId: `${line_stock_fixture_js_1.NS}:operation.custom_other_take`,
                });
            },
            /exactly one released stock binding/u,
        ],
        [
            'binding quantity differs from the demand flow',
            (_s, d) => (takeBinding(d).host.quantity = (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_measure')),
            /demand flow disagrees/u,
        ],
        [
            'demand flow on another quantity',
            (_s, d) => {
                const text = JSON.stringify(d.surfaces).replaceAll(`"quantity":"${(0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested')}"`, `"quantity":"${(0, line_stock_fixture_js_1.fld)('dispatch_order_lines_measure')}"`);
                d.surfaces = JSON.parse(text);
            },
            /demand flow disagrees/u,
        ],
        [
            'lines without a company',
            (s) => {
                const line = entityOf(s, LINE);
                delete line.legalEntity;
            },
            /not company scoped/u,
        ],
        [
            'parent key without the company',
            (s) => {
                const fk = relationOf(s, LINES).foreignKey;
                fk.sourceColumns = fk.sourceColumns.filter((c) => c !== 'legal_entity_id');
            },
            /not owned by the order in its company/u,
        ],
        [
            'product link to a Location',
            (s) => (relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).targetEntityId =
                `${line_stock_fixture_js_1.NS}:entity.location`),
            /dispatch_order_lines_product is not a link/u,
        ],
        [
            'forged product column',
            (s) => {
                const r = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product'));
                r.relationColumn.physicalName = 'nsm_c_forged';
                r.foreignKey.sourceColumns = [
                    ...r.foreignKey.sourceColumns.slice(0, -1),
                    'nsm_c_forged',
                ];
            },
            /dispatch_order_lines_product is not a link/u,
        ],
        [
            'quantity stored as text',
            (s) => (columnOf(s, LINE, (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested'))
                .fieldContract.fieldKind = 'textFieldType'),
            /requested is not a exactDecimalFieldType or integerFieldType/u,
        ],
        [
            'quantity column renamed in storage',
            (s) => (columnOf(s, LINE, (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_requested')).physicalName =
                columnOf(s, LINE, (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_measure')).physicalName),
            /requested is not a/u,
        ],
        [
            'unit stored as a number',
            (s) => (columnOf(s, LINE, (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_measure'))
                .fieldContract.fieldKind = 'exactDecimalFieldType'),
            /measure is not a textFieldType or enumFieldType/u,
        ],
        [
            'ship-from link on the order instead of the line',
            (s) => (relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from')).sourceEntityId =
                ORDER),
            /dispatch_order_lines_ship_from is not a link/u,
        ],
        [
            'order without its state column',
            (s) => {
                const order = entityOf(s, ORDER);
                order.columns = order.columns.filter((c) => !c.canonicalFieldId.includes('derived_state_field'));
            },
            /not the order's state column/u,
        ],
        [
            'released issue retired',
            (_s, d) => (d.operations.find((o) => o.operationId ===
                `${line_stock_fixture_js_1.NS}:operation.custom_dispatch_order_lines_stock_slip_take`).lifecycle = 'retired'),
            /settlement disagrees/u,
        ],
        [
            'item table renamed to the location table',
            (s) => (entityOf(s, `${line_stock_fixture_js_1.NS}:entity.item`).physicalTableName = entityOf(s, `${line_stock_fixture_js_1.NS}:entity.location`).physicalTableName),
            /entity\.item is not stored in its own table/u,
        ],
        [
            'location table renamed to an unused name',
            (s) => (entityOf(s, `${line_stock_fixture_js_1.NS}:entity.location`).physicalTableName =
                'nsm_t_elsewhere'),
            /entity\.location is not stored in its own table/u,
        ],
        [
            'lines stored in the order table',
            (s) => (entityOf(s, LINE).physicalTableName = entityOf(s, ORDER).physicalTableName),
            /custom_dispatch_order(?:_lines)? is not stored in its own table/u,
        ],
        [
            'state descriptor pointing at the name column',
            (s) => (columnOf(s, ORDER, `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_dispatch_order`).physicalName = columnOf(s, ORDER, `${line_stock_fixture_js_1.NS}:field.custom_dispatch_order_name`).physicalName),
            /not the order's state column/u,
        ],
        [
            'name column aliasing the state column',
            (s) => (columnOf(s, ORDER, `${line_stock_fixture_js_1.NS}:field.custom_dispatch_order_name`).physicalName = columnOf(s, ORDER, `${line_stock_fixture_js_1.NS}:derived_state_field.machine.custom_dispatch_order`).physicalName),
            /two order roles share a physical column/u,
        ],
        [
            'another line column aliasing the item link',
            (s) => (columnOf(s, LINE, (0, line_stock_fixture_js_1.fld)('dispatch_order_lines_measure')).physicalName =
                relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).relationColumn.physicalName),
            /measure is not a textFieldType/u,
        ],
        [
            'item key without tenant_id on the source',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).foreignKey;
                fk.sourceColumns = fk.sourceColumns.filter((c) => c !== 'tenant_id');
            },
            /dispatch_order_lines_product is not a tenant-scoped reference/u,
        ],
        [
            'item key without environment_id on the source',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).foreignKey;
                fk.sourceColumns = fk.sourceColumns.filter((c) => c !== 'environment_id');
            },
            /dispatch_order_lines_product is not a tenant-scoped reference/u,
        ],
        [
            'item key without tenant_id on the target',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).foreignKey;
                fk.targetColumns = fk.targetColumns.filter((c) => c !== 'tenant_id');
            },
            /dispatch_order_lines_product is not a tenant-scoped reference/u,
        ],
        [
            'item key without environment_id on the target',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).foreignKey;
                fk.targetColumns = fk.targetColumns.filter((c) => c !== 'environment_id');
            },
            /dispatch_order_lines_product is not a tenant-scoped reference/u,
        ],
        [
            'item key without scope on both ends',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).foreignKey;
                fk.sourceColumns = fk.sourceColumns.slice(-1);
                fk.targetColumns = fk.targetColumns.slice(-1);
            },
            /dispatch_order_lines_product is not a tenant-scoped reference/u,
        ],
        [
            'item key renamed',
            (s) => (relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).foreignKey.physicalName = 'nsm_k_elsewhere'),
            /dispatch_order_lines_product is not a link/u,
        ],
        [
            'location key without tenant_id on the source',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from')).foreignKey;
                fk.sourceColumns = fk.sourceColumns.filter((c) => c !== 'tenant_id');
            },
            /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
        ],
        [
            'location key without environment_id on the source',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from')).foreignKey;
                fk.sourceColumns = fk.sourceColumns.filter((c) => c !== 'environment_id');
            },
            /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
        ],
        [
            'location key without tenant_id on the target',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from')).foreignKey;
                fk.targetColumns = fk.targetColumns.filter((c) => c !== 'tenant_id');
            },
            /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
        ],
        [
            'location key without environment_id on the target',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from')).foreignKey;
                fk.targetColumns = fk.targetColumns.filter((c) => c !== 'environment_id');
            },
            /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
        ],
        [
            'location key without scope on both ends',
            (s) => {
                const fk = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from')).foreignKey;
                fk.sourceColumns = fk.sourceColumns.slice(-1);
                fk.targetColumns = fk.targetColumns.slice(-1);
            },
            /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
        ],
        [
            'location key renamed',
            (s) => (relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_ship_from')).foreignKey.physicalName = 'nsm_k_elsewhere'),
            /dispatch_order_lines_ship_from is not a link/u,
        ],
        [
            'line identity renamed to the product link column',
            (s) => (entityOf(s, LINE).recordIdentity.column = relationOf(s, (0, line_stock_fixture_js_1.rel)('dispatch_order_lines_product')).relationColumn.physicalName),
            /dispatch_order_lines is not stored in its own table/u,
        ],
        [
            'location made company scoped',
            (s) => (entityOf(s, `${line_stock_fixture_js_1.NS}:entity.location`).legalEntity = entityOf(s, ORDER).legalEntity),
            /dispatch_order_lines_ship_from is not a tenant-scoped reference/u,
        ],
    ];
    for (const [name, breakIt, expected] of cases) {
        const { storage, definition } = await copy();
        breakIt(storage, definition);
        strict_1.default.match(refusal(storage, definition), expected, name);
    }
});
