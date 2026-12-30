"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-772 (estimate 200 s)
/**
 * BATCH-279, money: the price of a line that comes from the price lists
 * (PRICE-LIST-ANY-1), where the line goes to another record (LINES-MOVE-1) and
 * where its item is chosen later (LINES-FOLLOW-1).
 *
 * 12 at 8.50 are 102.00. The list says 8.00 since; the same line on another
 * sale of the same customer still costs 102.00. A line in words gets the price
 * of the item that is chosen for it, 4 at 8.00; a price somebody typed stays.
 *
 * Sales are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const batch_279_lines_js_1 = require("../helpers/batch-279-lines.js");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const lines_follow_world_js_1 = require("../helpers/lines-follow-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const LINE = `${lines_follow_designs_js_1.SALE}_lines`;
const authored = [
    {
        kind: 'declareStartingValue',
        entity: (0, part_for_record_designs_js_1.entity)(LINE),
        fieldId: (0, part_for_record_designs_js_1.field)(`${LINE}_price`),
        from: `priceLists ${(0, part_for_record_designs_js_1.relation)(`${LINE}_product`)}`,
        quantityField: (0, part_for_record_designs_js_1.field)(`${LINE}_needed`),
        whose: (0, part_for_record_designs_js_1.relation)(`${lines_follow_designs_js_1.SALE}_customer`),
        day: 'today',
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, part_for_record_designs_js_1.entity)(LINE),
        value: {
            kind: 'derived',
            fieldId: (0, part_for_record_designs_js_1.field)(`${LINE}_charge`),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: (0, part_for_record_designs_js_1.field)(`${LINE}_needed`) },
                right: { kind: 'field', fieldId: (0, part_for_record_designs_js_1.field)(`${LINE}_price`) },
            },
        },
    },
].reduce(part_for_record_designs_js_1.changed, (0, batch_279_lines_js_1.moving)((0, lines_follow_designs_js_1.withFollowing)({ billed: true, itemLater: true }), lines_follow_designs_js_1.SALE));
(0, node_test_1.default)('BATCH-279: what a line costs, on another record and with an item chosen later', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('batch-279-line-prices', async ({ connection, pool }) => {
        const w = await (0, lines_follow_world_js_1.linesFollowWorld)(authored, 'batch-279-line-prices', connection, pool);
        try {
            const r = w.of(lines_follow_designs_js_1.SALE);
            const { move } = (0, batch_279_lines_js_1.moverOf)(w, authored, lines_follow_designs_js_1.SALE);
            const [seal, gasket] = [await w.item('SEAL'), await w.item('GASKET')];
            /** What all companies share names none. */
            const shared = async (type, values, links = {}) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const made = await w.world.invoke(`${type}_create`, {
                    recordId,
                    values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                        (0, part_for_record_designs_js_1.field)(`${type}_${k}`),
                        v,
                    ])),
                    relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [
                        (0, part_for_record_designs_js_1.relation)(`${type}_${k}`),
                        v,
                    ])),
                });
                strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                return recordId;
            };
            const list = await shared('price_list', {
                code: 'A',
                name: 'Customer A',
                currency: 'CAD',
                priority: '10',
                status: `${part_for_record_designs_js_1.ns}option.price_list_status_active`,
            });
            await shared('price_list_assignment', { party_id: w.customer }, { price_list: list });
            const entry = (item, price) => shared('price_list_entry', { item_id: item, minimum_quantity: '1', unit_price: price }, { price_list: list });
            const sealPrice = await entry(seal, '8.5');
            await entry(gasket, '8');
            const sale = async (name) => (await r.start(name, [], w.main, '0')).recordId;
            const add = async (record, values, item) => (await w.world.create(LINE, { line_number: '1', description: 'Part', ...values }, { parent: record, ...(item && { product: item }) })).recordId;
            const costs = async (line) => {
                const { values } = await w.world.read(LINE, line);
                return ['price', 'charge'].map((name) => {
                    const value = values[(0, part_for_record_designs_js_1.field)(`${LINE}_${name}`)];
                    return value == null ? null : Number(value).toFixed(2);
                });
            };
            await t.test('the list says less today: a line that goes to another sale costs what it did, 102.00', async () => {
                const [from, to] = [await sale('S-1'), await sale('S-2')];
                const line = await add(from, { needed: '12' }, seal);
                strict_1.default.deepEqual(await costs(line), ['8.50', '102.00']);
                const { revision } = await w.world.read('price_list_entry', sealPrice);
                const changed = await w.world.invoke('price_list_entry_update', {
                    recordId: sealPrice,
                    expectedRevision: revision,
                    patch: { [(0, part_for_record_designs_js_1.field)('price_list_entry_unit_price')]: '8' },
                });
                strict_1.default.equal(changed.outcome, 'succeeded');
                strict_1.default.equal(await move(from, { lines: [line], into: to }), 'Moved: 1 line to S-2.');
                strict_1.default.deepEqual(await costs(line), ['8.50', '102.00'], 'the move fetched a new price');
                strict_1.default.equal(await move(to, { lines: [], into: 'back' }), 'Moved: 1 line to S-1.');
                strict_1.default.deepEqual(await costs(line), ['8.50', '102.00']);
                // A new line is asked for today.
                strict_1.default.deepEqual(await costs(await add(to, { needed: '12', line_number: '2' }, seal)), ['8.00', '96.00']);
            });
            await t.test('an item chosen later brings its price; a typed price stays', async () => {
                const record = await sale('S-3');
                const words = await add(record, { needed: '4' });
                strict_1.default.deepEqual(await costs(words), [null, null]);
                w.succeeded(await r.choose(words, gasket));
                strict_1.default.deepEqual(await costs(words), ['8.00', '32.00'], 'the chosen item brought no price');
                const typed = await add(record, {
                    needed: '4',
                    price: '10',
                    line_number: '2',
                });
                strict_1.default.deepEqual(await costs(typed), ['10.00', '40.00']);
                w.succeeded(await r.choose(typed, gasket));
                strict_1.default.deepEqual(await costs(typed), ['10.00', '40.00'], 'a typed price was replaced');
                // And another item after that: the untyped one is asked again.
                const other = await w.item('RING');
                await entry(other, '3');
                w.succeeded(await r.choose(words, other));
                strict_1.default.deepEqual(await costs(words), ['3.00', '12.00']);
                w.succeeded(await r.choose(typed, other));
                strict_1.default.deepEqual(await costs(typed), ['10.00', '40.00']);
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
