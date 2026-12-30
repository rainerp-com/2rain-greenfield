"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withPickSheet = exports.TUESDAY = exports.MONDAY = void 0;
/**
 * PICK-LIST-1: the company that `pick-sheet` and `pick-sheet-lots` ask about, a
 * distributor's orders and its kits to build, for each file one of its own. Its
 * changes go live as one: what is asked is the design they lead to.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("./daily-stock-world.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const line_stock_world_js_1 = require("./line-stock-world.js");
const lot_press_js_1 = require("./lot-press.js");
const postgres_js_1 = require("./postgres.js");
const tracked_documents_js_1 = require("./tracked-documents.js");
exports.MONDAY = '2027-05-03';
exports.TUESDAY = '2027-05-04';
const KIT = { label: 'Kit build', unit: true };
const dated = (label) => ({
    kind: 'addField',
    entity: (0, line_stock_fixture_js_1.ent)(label),
    field: { label: 'Needed by', type: 'date' },
});
const design = () => ({
    kind: 'changeSet',
    patches: [
        daily_stock_world_js_1.PICKS,
        ...(0, lot_press_js_1.lotButtons)().patches,
        ...(0, line_stock_fixture_js_1.hostChange)(KIT).patches,
        dated('repair_order'),
        dated('kit_build'),
        {
            kind: 'addField',
            entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
            field: { label: 'Unit', type: 'text' },
        },
        (0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts', unit: true }),
        // Kits are taken for only once they are begun; the company has them
        // picked before that.
        (0, line_stock_fixture_js_1.lineStockMember)({ ...KIT, noun: 'parts' }, {
            take: {
                when: 'button',
                inStates: [`${line_stock_world_js_1.NS}state.custom_kit_build_parts_used`],
            },
            // Begun, it holds its parts.
            hold: {
                on: [(0, line_stock_fixture_js_1.op)('kit_build_action_parts_used')],
                releaseOn: [
                    (0, line_stock_fixture_js_1.op)('kit_build_action_cancel'),
                    (0, line_stock_fixture_js_1.op)('kit_build_action_invoice'),
                    (0, line_stock_fixture_js_1.op)('kit_build_action_reopen'),
                ],
            },
        }),
    ],
});
async function pickSheetCompany({ connection, pool, }, slug) {
    const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, slug, {
        lineStock: false,
        before: [design()],
    });
    /** The server's own login, for the reads asked beside the pages. */
    const runtimePool = new pg_1.default.Pool({
        host: String(connection.host),
        port: Number(connection.port),
        database: String(connection.database),
        user: 'north_star_runtime',
    });
    const close = async () => {
        await runtimePool.end();
        await w.close();
    };
    try {
        const { world, succeeded, baseUnit: EA } = w;
        const base = w.app.baseUrl;
        const scope = {
            tenantId: w.app.runtime.identity.tenantId,
            environmentId: w.app.runtime.identity.environmentId,
        };
        await w.reloadPlan();
        const place = (await world.read('location', w.van)).values;
        const placeNamed = async (name) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke('location_create', {
                recordId,
                values: {
                    ...Object.fromEntries(Object.entries(place).filter(([, value]) => value !== null)),
                    [`${line_stock_world_js_1.NS}field.location_code`]: name,
                    [`${line_stock_world_js_1.NS}field.location_name`]: name,
                },
                relations: {},
            }));
            return recordId;
        };
        const [north, south] = [
            await placeNamed('North'),
            await placeNamed('South'),
        ];
        const item = (0, tracked_documents_js_1.itemsOf)(w);
        /** Goods without a number, at one place. */
        const goods = async (name, qty, at = north) => {
            const id = await item('none', name);
            const recordId = (0, node_crypto_1.randomUUID)();
            const now = new Date().toISOString();
            await world.create('inventory_transaction', {
                actor_id: 'fixture',
                effective_at: now,
                recorded_at: now,
                reason_code: 'SETUP',
                reason_narrative: `Opening balance ${name}`,
                source_id: recordId,
                source_type: 'inventoryTransaction',
                state: `${line_stock_world_js_1.NS}option.inventory_transaction_state_draft`,
                type: `${line_stock_world_js_1.NS}option.inventory_transaction_type_adjustment`,
            }, {}, recordId);
            await world.create('inventory_transaction_line', {
                item_id: id,
                to_location_id: at,
                line_number: '1',
                quantity: qty,
                unit_id: EA,
            }, { transaction: recordId });
            succeeded(await world.invoke('inventory_transaction_post', {
                recordId,
                expectedRevision: 1,
            }));
            return id;
        };
        const make = async (type, name, day, lines, at = north) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke(`custom_${type}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, line_stock_fixture_js_1.fld)(`${type}_name`)]: name,
                    ...(day && { [(0, line_stock_fixture_js_1.fld)(`${type}_needed_by`)]: day }),
                },
                relations: at ? { [(0, line_stock_fixture_js_1.rel)(`${type}_take_from`)]: at } : {},
            }));
            const lineIds = [];
            for (const [index, [id, qty, unit]] of lines.entries()) {
                const lineId = (0, node_crypto_1.randomUUID)();
                lineIds.push(lineId);
                succeeded(await world.invoke(`custom_${type}_lines_create`, {
                    recordId: lineId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_stock_fixture_js_1.fld)(`${type}_lines_line_number`)]: String(index + 1),
                        [(0, line_stock_fixture_js_1.fld)(`${type}_lines_qty`)]: qty,
                        ...(unit && { [(0, line_stock_fixture_js_1.fld)(`${type}_lines_unit`)]: unit }),
                    },
                    relations: {
                        [(0, line_stock_fixture_js_1.rel)(`${type}_lines_parent`)]: recordId,
                        [(0, line_stock_fixture_js_1.rel)(`${type}_lines_item`)]: id,
                    },
                }));
            }
            return { recordId, lineIds };
        };
        const move = async (type, name, recordId) => succeeded(await world.invoke(`custom_${type}_action_${name}`, {
            recordId,
            expectedRevision: (await world.read(`custom_${type}`, recordId))
                .revision,
        }));
        const page = async (asked = {}, cookie = line_stock_world_js_1.MANAGER.headers.cookie) => {
            const response = await fetch((0, daily_stock_world_js_1.pickListUrl)(base, asked), {
                headers: { cookie },
            });
            return { status: response.status, html: await response.text() };
        };
        const day = { from: exports.MONDAY, to: exports.MONDAY };
        const STAGES = {
            stages: [`${line_stock_world_js_1.NS}state.custom_repair_order_open`],
            by: (0, line_stock_fixture_js_1.fld)('repair_order_needed_by'),
        };
        const KITS = {
            stages: [`${line_stock_world_js_1.NS}state.custom_kit_build_open`],
            by: (0, line_stock_fixture_js_1.fld)('kit_build_needed_by'),
        };
        return {
            w,
            pool,
            runtimePool,
            world,
            succeeded,
            EA,
            base,
            scope,
            north,
            south,
            item,
            goods,
            make,
            move,
            page,
            day,
            STAGES,
            KITS,
            close,
        };
    }
    catch (error) {
        await close();
        throw error;
    }
}
const withPickSheet = (slug, run) => (0, postgres_js_1.withEphemeralPostgres)(slug, async (database) => {
    const company = await pickSheetCompany(database, slug);
    try {
        await run(company);
    }
    finally {
        await company.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
exports.withPickSheet = withPickSheet;
