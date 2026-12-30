"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-702 (estimate 230 s)
/**
 * BATCH-277: PRICE-LIST-ANY-1 and LINK-START-1 on one record. The price list
 * decides the price and the item fills in the words; another item changes both,
 * and what a person typed stays. An order whose customer started from its place
 * takes that customer's prices, and follows when the place is changed.
 *
 * Orders and what is asked for are a test case only (rule 17). Exact amounts throughout.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const starting_values_world_js_1 = require("../helpers/starting-values-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const N = 'northstar.app:';
const PLACES = 'custom_places';
/** One thing asked for, on a record of its own: only such a record's item may
 * be changed later. */
const ASKED = 'custom_asked';
/** No change kind writes these actions yet: a link of a saved record. */
const SETS = [
    [ASKED, 'item'],
    [ASKED, 'place'],
    [line_prices_fixture_js_1.ORDERS, 'place'],
    [line_prices_fixture_js_1.REPAIRS, 'place'],
];
const SHARED = [
    'party',
    'item',
    'price_list',
    'price_list_entry',
    'price_list_assignment',
];
const link = (from, to, label) => ({
    kind: 'addLink',
    entity: (0, line_prices_fixture_js_1.entity)(from),
    target: (0, line_prices_fixture_js_1.entity)(to),
    label,
    required: false,
});
/** The owner's own check: no part dearer than its highest price. */
const [PRICE, HIGHEST] = ['price', 'highest_price'].map((name) => ({
    schemaVersion: 'v6',
    kind: 'field',
    fieldId: (0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.PARTS}_${name}`),
    select: 'value',
}));
const noLineAbove = {
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: 'v6',
        ruleId: `${N}rule.custom_highest_price`,
        targetId: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.PARTS),
        boundOperationIds: ['create', 'update'].map((one) => `${N}operation.${line_prices_fixture_js_1.PARTS}_${one}`),
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
        absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'The price is above the highest price.',
        fieldAnchors: [PRICE.fieldId],
        predicate: {
            kind: 'comparison',
            schemaVersion: 'v6',
            operator: 'lessThanOrEqual',
            left: PRICE,
            right: HIGHEST,
        },
    },
};
const STEPS = [
    {
        kind: 'addField',
        entity: (0, line_prices_fixture_js_1.entity)(line_prices_fixture_js_1.PARTS),
        field: { ...(0, line_prices_fixture_js_1.cad)('Highest price'), required: false },
    },
    noLineAbove,
    (0, line_prices_fixture_js_1.changeSet)([
        {
            kind: 'addRecordType',
            label: 'Places',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Usual quantity', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addRecordType',
            label: 'Asked',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Quantity', type: 'decimal', scale: 2 },
                (0, line_prices_fixture_js_1.cad)('Price'),
                (0, line_prices_fixture_js_1.cad)('Amount'),
                { label: 'What', type: 'text' },
            ],
        },
        link(PLACES, 'party', 'Customer'),
        link(PLACES, 'item', 'Usual item'),
        link(ASKED, PLACES, 'Place'),
        link(line_prices_fixture_js_1.ORDERS, PLACES, 'Place'),
        link(line_prices_fixture_js_1.REPAIRS, PLACES, 'Place'),
        link(ASKED, 'party', 'Customer'),
        link(ASKED, 'item', 'Item'),
    ]),
    (0, line_prices_fixture_js_1.worksOut)(ASKED),
    (0, line_prices_fixture_js_1.changeSet)([
        {
            kind: 'declareStartingValue',
            entity: (0, line_prices_fixture_js_1.entity)(ASKED),
            fieldId: (0, line_prices_fixture_js_1.field)(`${ASKED}_price`),
            from: `priceLists ${(0, line_prices_fixture_js_1.relation)(`${ASKED}_item`)}`,
            quantityField: (0, line_prices_fixture_js_1.field)(`${ASKED}_quantity`),
            whose: (0, line_prices_fixture_js_1.relation)(`${ASKED}_customer`),
            day: 'today',
        },
        {
            kind: 'declareStartingValue',
            entity: (0, line_prices_fixture_js_1.entity)(ASKED),
            fieldId: (0, line_prices_fixture_js_1.field)(`${ASKED}_quantity`),
            from: `${(0, line_prices_fixture_js_1.relation)(`${ASKED}_place`)} ${(0, line_prices_fixture_js_1.field)(`${PLACES}_usual_quantity`)}`,
        },
        {
            kind: 'declareStartingValue',
            entity: (0, line_prices_fixture_js_1.entity)(ASKED),
            fieldId: (0, line_prices_fixture_js_1.field)(`${ASKED}_what`),
            from: `${(0, line_prices_fixture_js_1.relation)(`${ASKED}_item`)} ${(0, line_prices_fixture_js_1.field)('item_name')}`,
        },
        {
            kind: 'declareStartingValue',
            entity: (0, line_prices_fixture_js_1.entity)(ASKED),
            fieldId: (0, line_prices_fixture_js_1.relation)(`${ASKED}_item`),
            from: `${(0, line_prices_fixture_js_1.relation)(`${ASKED}_place`)} ${(0, line_prices_fixture_js_1.relation)(`${PLACES}_usual_item`)}`,
        },
        ...[line_prices_fixture_js_1.ORDERS, line_prices_fixture_js_1.REPAIRS].map((type) => ({
            kind: 'declareStartingValue',
            entity: (0, line_prices_fixture_js_1.entity)(type),
            fieldId: (0, line_prices_fixture_js_1.relation)(`${type}_customer`),
            from: `${(0, line_prices_fixture_js_1.relation)(`${type}_place`)} ${(0, line_prices_fixture_js_1.relation)(`${PLACES}_customer`)}`,
        })),
    ]),
].map((patch, at) => ({ name: `More ${String(at)}`, draft: () => patch }));
function design() {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)([...line_prices_fixture_js_1.PRICE_SETUP, ...line_prices_fixture_js_1.PRICE_RULES, ...STEPS]);
    authored.package = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')).package;
    const operations = authored.operations;
    for (const [type, link] of SETS) {
        const update = operations.find((one) => one.operationId === `${N}operation.${type}_update`);
        operations.push({
            ...update,
            operationId: `${N}operation.${type}_set_${link}`,
            label: `Set the ${link}`,
            confirmation: 'humanRequired',
            effect: {
                ...update.effect,
                kind: 'setRelationEffect',
                relationId: (0, line_prices_fixture_js_1.relation)(`${type}_${link}`),
            },
        });
    }
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
(0, node_test_1.default)('BATCH-277: the list decides the price, the item fills in the rest', { timeout: 900_000 }, async (t) => {
    const w = await (0, time_clock_world_js_1.timeWorld)('batch-277-item-fills', design());
    const tried = (operation, input) => w.run(w.ana.actor, (view) => {
        const operationId = `${N}operation.${operation}`;
        const { operationMediation, operationGateway } = w.world.runtime;
        return operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operation.includes('_set_')
                ? operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY));
    });
    const invoke = async (operation, input) => {
        const done = await tried(operation, input);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    };
    const create = async (type, values, links = {}) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const keyed = (from, id) => Object.fromEntries(Object.entries(from).map(([key, value]) => [
            id(`${type}_${key}`),
            value,
        ]));
        await invoke(`${type}_create`, {
            recordId,
            ...(SHARED.includes(type) ? {} : { legalEntityId: agent_world_js_1.COMPANY }),
            values: keyed((0, starting_values_world_js_1.typed)(values), line_prices_fixture_js_1.field),
            relations: keyed(links, line_prices_fixture_js_1.relation),
        });
        return recordId;
    };
    const read = async (type, id) => (await w.run(w.ana.actor, (view) => w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${N}query.${type}_get`,
        arguments: { recordId: id, [(0, time_clock_world_js_1.SCOPE)(type)]: agent_world_js_1.COMPANY },
    }))).records[0];
    const relink = async (type, id, link, target) => invoke(`${type}_set_${link}`, {
        recordId: id,
        expectedRevision: (await read(type, id)).revision,
        target,
    });
    /** Why it is refused. */
    const refused = (operation, input) => tried(operation, input).then((done) => {
        strict_1.default.notEqual(done.outcome, 'succeeded');
        return JSON.stringify(done);
    }, (error) => error.message);
    /** Price, amount, where the price is from; the words, and from where. */
    const shown = async (id, type = ASKED) => {
        const { values } = await read(type, id);
        const at = (name) => values[(0, line_prices_fixture_js_1.field)(`${type}_${name}`)] ?? null;
        const cents = (name) => at(name) === null ? null : Number(at(name)).toFixed(2);
        return [
            cents('price'),
            cents('amount'),
            at('price_comes_from'),
            at('what'),
            at('what_comes_from'),
        ];
    };
    let made = 0;
    const party = (name) => create('party', { number: `P-${String((made += 1))}`, name });
    const item = (name) => create('item', { sku: name, name, base_unit: 'EA' });
    const lists = new Map();
    const list = async (name, customer, prices) => {
        const id = await create('price_list', {
            code: name,
            name,
            currency: 'CAD',
            priority: '10',
            status: `${N}option.price_list_status_active`,
        });
        lists.set(name, id);
        for (const [of, price] of prices)
            await create('price_list_entry', { item_id: of, minimum_quantity: '1', unit_price: price }, { price_list: id });
        if (customer)
            await create('price_list_assignment', { party_id: customer }, { price_list: id });
    };
    /** A second list of the same rank for a customer, which no page makes. */
    const alsoFor = async (listId, customer) => {
        const { rows } = await w.admin.query(`SELECT north_star_internal.booking_projection(tenant_id, environment_id, release_id, 'storageTargetPayload') AS plan
           FROM platform.active_release_pointers`);
        const plan = rows[0].plan;
        const of = plan.entities.find((one) => one.entityId === (0, line_prices_fixture_js_1.entity)('price_list_assignment'));
        const party_ = of.columns.find((one) => one.canonicalFieldId === (0, line_prices_fixture_js_1.field)('price_list_assignment_party_id')).physicalName;
        const list_ = plan.relations.find((one) => one.relationId === (0, line_prices_fixture_js_1.relation)('price_list_assignment_price_list')).relationColumn.physicalName;
        const { rowCount } = await w.admin.query(`INSERT INTO north_star_module."${of.physicalTableName}" (tenant_id, environment_id, record_id, "${party_}", "${list_}")
         SELECT tenant_id, environment_id, gen_random_uuid(), $1, $2::uuid
           FROM north_star_module."${of.physicalTableName}" LIMIT 1`, [customer, listId]);
        strict_1.default.equal(rowCount, 1);
    };
    const line = (order, of, values) => create(line_prices_fixture_js_1.LINES, { line_number: String((made += 1)), ...values }, { parent: order, item: of });
    /** A part of a repair. */
    const part = (repair, of, values) => create(line_prices_fixture_js_1.PARTS, { line_number: String((made += 1)), ...values }, { parent: repair, part: of });
    try {
        const [oak, elm] = [await party('Oak'), await party('Elm')];
        const [bolt, nut] = [await item('Bolt'), await item('Nut')];
        await list('A', oak, [
            [bolt, '10'],
            [nut, '4'],
        ]);
        await list('B', elm, [[bolt, '8.5']]);
        const day = { order_date: '2026-07-02' };
        const orderOf = (links) => create(line_prices_fixture_js_1.ORDERS, { name: 'Order', currency: 'CAD', ...day }, links);
        const asked = (of, values) => create(ASKED, { name: 'Asked', ...values }, { customer: oak, item: of });
        await t.test('another item changes the price and the words', async () => {
            const id = await asked(bolt, { quantity: '2' });
            strict_1.default.deepEqual(await shown(id), [
                '10.00',
                '20.00',
                'Price list “A”',
                'Bolt',
                'Item name of Item',
            ]);
            await relink(ASKED, id, 'item', nut);
            strict_1.default.deepEqual(await shown(id), [
                '4.00',
                '8.00',
                'Price list “A”',
                'Nut',
                'Item name of Item',
            ]);
        });
        await t.test('a typed price stays, and the words follow', async () => {
            const id = await asked(bolt, { quantity: '2', price: '7.5' });
            await relink(ASKED, id, 'item', nut);
            const [price, amount, , what, from] = await shown(id);
            strict_1.default.deepEqual([price, amount, what, from], ['7.50', '15.00', 'Nut', 'Item name of Item']);
        });
        await t.test('typed words stay, and the price follows', async () => {
            const id = await asked(bolt, {
                quantity: '2',
                what: 'As drawn',
            });
            await relink(ASKED, id, 'item', nut);
            strict_1.default.deepEqual((await shown(id)).slice(0, 4), [
                '4.00',
                '8.00',
                'Price list “A”',
                'As drawn',
            ]);
        });
        await t.test('the customer follows the place, and the lines the customer', async () => {
            const [north, south] = [
                await create(PLACES, { name: 'North' }, { customer: oak }),
                await create(PLACES, { name: 'South' }, { customer: elm }),
            ];
            const placed = await orderOf({ place: north });
            const open = await line(placed, bolt, { quantity: '2' });
            const own = await line(placed, bolt, { quantity: '2', price: '7.5' });
            strict_1.default.deepEqual((await shown(open, line_prices_fixture_js_1.LINES)).slice(0, 3), [
                '10.00',
                '20.00',
                'Price list “A”',
            ]);
            await relink(line_prices_fixture_js_1.ORDERS, placed, 'place', south);
            strict_1.default.deepEqual((await shown(open, line_prices_fixture_js_1.LINES)).slice(0, 3), [
                '8.50',
                '17.00',
                'Price list “B”',
            ]);
            strict_1.default.deepEqual((await shown(own, line_prices_fixture_js_1.LINES)).slice(0, 2), [
                '7.50',
                '15.00',
            ]);
        });
        await t.test('the item follows the place, and the price the item', async () => {
            const [here, there] = [
                await create(PLACES, { name: 'Here' }, { usual_item: bolt }),
                await create(PLACES, { name: 'There' }, { usual_item: nut }),
            ];
            const id = await create(ASKED, { name: 'Asked', quantity: '2' }, { customer: oak, place: here });
            strict_1.default.deepEqual((await shown(id)).slice(0, 4), [
                '10.00',
                '20.00',
                'Price list “A”',
                'Bolt',
            ]);
            await relink(ASKED, id, 'place', there);
            strict_1.default.deepEqual((await shown(id)).slice(0, 4), [
                '4.00',
                '8.00',
                'Price list “A”',
                'Nut',
            ]);
        });
        const [northFirst, southFirst] = [
            await create(PLACES, { name: 'First' }, { customer: oak }),
            await create(PLACES, { name: 'Second' }, { customer: elm }),
        ];
        await t.test('the quantity starts from the place, before the price is asked: 12 at 9.00', async () => {
            const ash = await party('Ash');
            await list('G', ash, [[bolt, '10']]);
            await create('price_list_entry', { item_id: bolt, minimum_quantity: '10', unit_price: '9' }, { price_list: lists.get('G') });
            const [dozen, pair] = [
                await create(PLACES, { name: 'Dozen', usual_quantity: '12' }, { usual_item: bolt }),
                await create(PLACES, { name: 'Pair', usual_quantity: '2' }, { usual_item: bolt }),
            ];
            const id = await create(ASKED, { name: 'Asked' }, { customer: ash, place: dozen });
            strict_1.default.deepEqual((await shown(id)).slice(0, 2), ['9.00', '108.00']);
            await relink(ASKED, id, 'place', pair);
            strict_1.default.deepEqual((await shown(id)).slice(0, 2), ['10.00', '20.00']);
        });
        await t.test('the check refuses the new price of one line: all keep theirs and say so', async () => {
            const placed = await create(line_prices_fixture_js_1.REPAIRS, { name: 'Pump' }, { place: southFirst });
            const lines = [
                await part(placed, bolt, { quantity: '2' }),
                await part(placed, bolt, { quantity: '2', highest_price: '9' }),
                await part(placed, bolt, { quantity: '4' }),
            ];
            await relink(line_prices_fixture_js_1.REPAIRS, placed, 'place', northFirst);
            for (const [at, amount] of ['17.00', '17.00', '34.00'].entries()) {
                const [price, comesTo, note] = await shown(lines[at], line_prices_fixture_js_1.PARTS);
                strict_1.default.deepEqual([price, comesTo], ['8.50', amount]);
                strict_1.default.match(String(note), /Since then: Price list “A”, which makes 10\.00, 1\.50 more than here/u);
            }
            // The customer did change: the next part asks at that one's price.
            const next = await part(placed, bolt, { quantity: '2' });
            strict_1.default.deepEqual((await shown(next, line_prices_fixture_js_1.PARTS)).slice(0, 2), [
                '10.00',
                '20.00',
            ]);
        });
        // Two lists for one customer that ask as much for 8, as an older design
        // could leave them; for 12 one of them is closer.
        const fir = await party('Fir');
        const pin = await item('Pin');
        await list('C', fir, [[pin, '9']]);
        await list('D', null, [[pin, '9.5']]);
        await alsoFor(lists.get('D'), fir);
        const twelve = await create('price_list_entry', {
            item_id: pin,
            minimum_quantity: '12',
            unit_price: '8',
        }, { price_list: lists.get('C') });
        strict_1.default.ok(twelve);
        await t.test('12 to 8 pieces with two equal prices is refused: 96.00 stays', async () => {
            const order = await orderOf({ customer: fir });
            for (const [type, id] of [
                [line_prices_fixture_js_1.LINES, await line(order, pin, { quantity: '12' })],
                [
                    ASKED,
                    await create(ASKED, { name: 'Asked', quantity: '12' }, { customer: fir, item: pin }),
                ],
            ]) {
                strict_1.default.deepEqual((await shown(id, type)).slice(0, 2), [
                    '8.00',
                    '96.00',
                ]);
                strict_1.default.match(await refused(`${type}_update`, {
                    recordId: id,
                    expectedRevision: (await read(type, id)).revision,
                    patch: { [(0, line_prices_fixture_js_1.field)(`${type}_quantity`)]: '8' },
                }), /equally close/u);
                strict_1.default.deepEqual((await shown(id, type)).slice(0, 2), [
                    '8.00',
                    '96.00',
                ]);
            }
        });
        await t.test('a place whose customer has two equal prices is refused whole', async () => {
            const [north, west] = [
                await create(PLACES, { name: 'North 2' }, { customer: oak }),
                await create(PLACES, { name: 'West' }, { customer: fir }),
            ];
            await list('E', oak, [[pin, '7']]);
            const placed = await orderOf({ place: north });
            const lines = [
                await line(placed, bolt, { quantity: '2' }),
                await line(placed, pin, { quantity: '2' }),
            ];
            strict_1.default.match(await refused(`${line_prices_fixture_js_1.ORDERS}_set_place`, {
                recordId: placed,
                expectedRevision: (await read(line_prices_fixture_js_1.ORDERS, placed)).revision,
                target: west,
            }), /equally close/u);
            strict_1.default.deepEqual([
                (await shown(lines[0], line_prices_fixture_js_1.LINES)).slice(0, 2),
                (await shown(lines[1], line_prices_fixture_js_1.LINES)).slice(0, 2),
            ], [
                ['10.00', '20.00'],
                ['7.00', '14.00'],
            ]);
        });
        await t.test('30 lines ask again when the place is changed', async () => {
            const [north, south] = [
                await create(PLACES, { name: 'North 3' }, { customer: oak }),
                await create(PLACES, { name: 'South 3' }, { customer: elm }),
            ];
            const placed = await orderOf({ place: north });
            const lines = [];
            const from = performance.now();
            for (let at = 0; at < 30; at += 1)
                lines.push(await line(placed, bolt, { quantity: '2' }));
            const each = (performance.now() - from) / 30;
            const before = performance.now();
            await relink(line_prices_fixture_js_1.ORDERS, placed, 'place', south);
            const all = performance.now() - before;
            for (const id of [lines[0], lines[29]])
                strict_1.default.deepEqual((await shown(id, line_prices_fixture_js_1.LINES)).slice(0, 2), [
                    '8.50',
                    '17.00',
                ]);
            t.diagnostic(`a line takes ${each.toFixed(0)} ms, another place on 30 lines ${all.toFixed(0)} ms`);
            strict_1.default.ok(all < 20_000, `${all.toFixed(0)} ms`);
            // The same on a repair, where one part may not cost 10.00.
            const repair = await create(line_prices_fixture_js_1.REPAIRS, { name: 'Thirty' }, { place: south });
            const parts = [];
            for (let at = 0; at < 30; at += 1)
                parts.push(await part(repair, bolt, {
                    quantity: '2',
                    ...(at === 15 && { highest_price: '9' }),
                }));
            const again = performance.now();
            await relink(line_prices_fixture_js_1.REPAIRS, repair, 'place', north);
            const refusedOne = performance.now() - again;
            for (const id of [parts[0], parts[15], parts[29]])
                strict_1.default.deepEqual((await shown(id, line_prices_fixture_js_1.PARTS)).slice(0, 2), [
                    '8.50',
                    '17.00',
                ]);
            t.diagnostic(`the same with one line refused by a check ${refusedOne.toFixed(0)} ms`);
            strict_1.default.ok(refusedOne < 20_000, `${refusedOne.toFixed(0)} ms`);
        });
    }
    finally {
        await w.close();
    }
});
