"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-419 (estimate 303 s)
/**
 * LOT-SERIAL-2, review round 1. What fixes an item's Tracking is stock. A
 * record that only names the item, here a line an owner built and a bookable
 * unit, fixes nothing. A unit conversion: stock-tracking-binding.test.ts. A
 * drafted stock slip, which does fix it: stock-tracking-take.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const stock_tracking_screens_js_1 = require("../../packages/postgres-provider/src/stock-tracking-screens.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
(0, node_test_1.default)('LOT-SERIAL-2 history', { timeout: 600_000 }, async (t) => {
    const booking = (0, index_js_1.draftStockedBooking)(customization_fixture_js_1.firstPartyAuthored, 'Visit', {
        record: 'Tool',
        itemLink: 'Stock item',
        homeLink: 'Kept at',
        outLink: 'Out at',
    });
    strict_1.default.ok(booking);
    await (0, postgres_js_1.withEphemeralPostgres)('stock-tracking-history', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'stock-tracking-history', { before: [booking], lineStock: false });
        try {
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
            const make = (0, tracked_documents_js_1.itemsOf)(w);
            const follow = async (item, mode) => {
                const { revision } = await w.world.read('item', item);
                return w.world.invoke('item_update', {
                    recordId: item,
                    expectedRevision: revision,
                    patch: {
                        [`${line_stock_world_js_1.NS}field.item_tracking`]: `${line_stock_world_js_1.NS}option.item_tracking_${mode}`,
                    },
                });
            };
            const note = (item) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => {
                const { values } = await w.world.read('item', item);
                return w.app.runtime.stockTracking.itemNote(view, {
                    entityId: `${line_stock_world_js_1.NS}entity.item`,
                    recordId: item,
                    values,
                });
            });
            const named = async (item, why) => {
                strict_1.default.equal(await note(item), stock_tracking_screens_js_1.ITEM_TRACKING_NOTES.chooseFirst, why);
                strict_1.default.equal((await follow(item, 'batch')).outcome, 'succeeded', `${why} stopped an item that never moved`);
            };
            await t.test('LOT-SERIAL-2 history: a line of an owner-built order names the item and fixes nothing', async () => {
                const item = await make('none', 'QUOTED');
                await w.order('RP-Q', [{ description: 'Quoted', qty: '3', item }]);
                await named(item, 'an owner-built order line');
            });
            await t.test('LOT-SERIAL-2 history: a bookable unit names the item and fixes nothing', async () => {
                const item = await make('none', 'BOOKED');
                w.succeeded(await w.world.invoke('custom_tool_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [`${line_stock_world_js_1.NS}field.custom_tool_name`]: 'Tool 1' },
                    relations: {
                        [`${line_stock_world_js_1.NS}relation.custom_tool_stock_item`]: item,
                        [`${line_stock_world_js_1.NS}relation.custom_tool_kept_at`]: w.van,
                        [`${line_stock_world_js_1.NS}relation.custom_tool_out_at`]: w.van,
                    },
                }));
                await named(item, 'a bookable unit');
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
