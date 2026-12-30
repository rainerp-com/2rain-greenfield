"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-163 (estimate 461 s)
/**
 * DELIVER-UNIT-1: a Return that opens a check, done by an action of another
 * record. However the unit came back -- by the booking's own button, by the
 * action, by both at once, twice, after an exchange, two in one press -- each
 * return opened one check, counted in the database, about the right unit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const collected_unit_fixture_js_1 = require("../helpers/collected-unit-fixture.js");
const collected_unit_world_js_1 = require("../helpers/collected-unit-world.js");
const returned_unit_exchange_js_1 = require("../helpers/returned-unit-exchange.js");
const returned_unit_stocked_js_1 = require("../helpers/returned-unit-stocked.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('collected-unit', (0, collected_unit_fixture_js_1.collectedUnitRelease)()));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const out = async (code) => (0, returned_unit_stocked_js_1.stockedRental)(await shared(), code);
const job = async (type, links) => (0, collected_unit_world_js_1.returningJob)(await shared(), type, links);
const one = async (hire) => {
    strict_1.default.equal((await hire.w.named(hire.w.CHECK, hire.name)).length, 1);
    strict_1.default.deepEqual(await hire.stock(), { [hire.make.place]: 1 });
    strict_1.default.equal(await hire.w.state(hire.w.TYPES.unit, hire.unit), 'in_repair');
};
(0, node_test_1.default)('the action alone: the unit is back in stock, and one check is open about it with its two questions', async () => {
    const hire = await out('C1');
    const collection = await job(collected_unit_fixture_js_1.COLLECTION, { rental: hire.rental });
    await hire.later(async () => {
        const prepared = await collection.review();
        const [line] = prepared.review.lines;
        strict_1.default.equal(line.outcome, 'return');
        strict_1.default.equal(line.opening.entityId, `${agent_world_js_1.NS}:entity.${hire.w.CHECK}`);
        const key = (0, node_crypto_1.randomUUID)();
        const done = await collection.confirm(prepared, key);
        const [check] = await hire.w.named(hire.w.CHECK, hire.name);
        strict_1.default.equal(done.opened?.recordId, check.recordId);
        strict_1.default.equal((await hire.w.linesOf(hire.w.LINES, check.recordId)).length, 2);
        // The same press again names the same check and opens no other.
        const again = await collection.confirm(prepared, key);
        strict_1.default.equal(again.opened?.recordId, check.recordId);
    });
    await one(hire);
});
(0, node_test_1.default)('the button first, then the action: the action records that it is back and opens nothing', async () => {
    const hire = await out('C2');
    const collection = await job(collected_unit_fixture_js_1.COLLECTION, { rental: hire.rental });
    await hire.later(async () => {
        await hire.w.press(hire.rental, 'return', hire.booking);
        const prepared = await collection.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'alreadyReturned');
        const done = await collection.confirm(prepared);
        strict_1.default.equal(done.opened, undefined);
    });
    await one(hire);
});
(0, node_test_1.default)('the button and the action at one moment: one return, one check', async () => {
    for (const code of ['C3', 'C4', 'C5']) {
        const hire = await out(code);
        const collection = await job(collected_unit_fixture_js_1.COLLECTION, { rental: hire.rental });
        await hire.later(async () => {
            const prepared = await collection.review();
            const settled = await Promise.allSettled([
                collection.confirm(prepared),
                hire.w.press(hire.rental, 'return', hire.booking),
            ]);
            strict_1.default.equal(settled.filter(({ status }) => status === 'fulfilled').length, 1, 'the unit came back once');
        });
        await one(hire);
    }
});
(0, node_test_1.default)('two returns in one press open two checks, each about its own unit', async () => {
    const [a, b] = [await out('C6'), await out('C7')];
    const sweep = await job(collected_unit_fixture_js_1.SWEEP, { first: a.rental, second: b.rental });
    await a.later(async () => {
        const prepared = await sweep.review();
        strict_1.default.equal(prepared.review.lines.length, 2);
        const key = (0, node_crypto_1.randomUUID)();
        await sweep.confirm(prepared, key);
        await sweep.confirm(prepared, key);
    });
    await one(a);
    await one(b);
    strict_1.default.notEqual((await a.w.named(a.w.CHECK, a.name))[0].recordId, (await b.w.named(b.w.CHECK, b.name))[0].recordId);
});
(0, node_test_1.default)('after an exchange the check is about the unit that came back, not the one signed for', async () => {
    const hire = await (0, returned_unit_stocked_js_1.stockedRental)(await shared(), 'C9', 10, 2);
    const { w, make, later } = hire;
    const { world } = w;
    const other = (await make.unit('Loader C9 spare', {})).recordId;
    const collection = await job(collected_unit_fixture_js_1.COLLECTION, { rental: hire.rental });
    await later(async () => {
        const moved = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.previewUnitStock(view, (0, booking_edges_world_js_1.op)(collected_unit_fixture_js_1.EXCHANGE_UNIT), hire.rental, hire.booking.bookingId, agent_world_js_1.COMPANY, other));
        await world.invoke(collected_unit_fixture_js_1.EXCHANGE_UNIT, {
            recordId: hire.rental,
            expectedRevision: (await world.read(w.TYPES.rental, hire.rental))
                .revision,
            arguments: {
                bookingId: hire.booking.bookingId,
                bookingRevision: hire.booking.revision,
                replacementResourceId: other,
                reason: null,
                ...moved.arguments,
            },
        });
        const prepared = await collection.review();
        strict_1.default.equal(prepared.review.lines[0].resourceRecordId, other, 'the review names the unit signed for');
        await collection.confirm(prepared);
    });
    const checks = await w.named(w.CHECK, hire.name);
    strict_1.default.equal(checks.length, 1);
    strict_1.default.equal(await (0, returned_unit_exchange_js_1.linkOf)(w, w.CHECK, checks[0].recordId, 'fleet_unit'), other);
    strict_1.default.deepEqual(await hire.stock(), { [make.place]: 2 });
});
(0, node_test_1.default)('a check for the unit is open already: the action opens what the button opens, no more', async () => {
    const [button, action] = [await out('C10'), await out('C11')];
    const { w } = button;
    const about = async ({ unit }) => {
        const rows = await w.world.list(`${agent_world_js_1.NS}:query.${w.CHECK}_list`);
        const links = await Promise.all(rows.map(({ recordId }) => (0, returned_unit_exchange_js_1.linkOf)(w, w.CHECK, recordId, 'fleet_unit')));
        return links.filter((link) => link === unit).length;
    };
    for (const { unit, name, rental, make } of [button, action])
        await w.world.create(w.CHECK, { name: `By hand ${name}`, currency: 'CAD' }, {
            fleet_unit: unit,
            rental_order: rental,
            customer: make.customer,
            location: make.place,
        });
    const collection = await job(collected_unit_fixture_js_1.COLLECTION, { rental: action.rental });
    await button.later(async () => {
        await w.press(button.rental, 'return', button.booking);
        const prepared = await collection.review();
        const key = (0, node_crypto_1.randomUUID)();
        await collection.confirm(prepared, key);
        await collection.confirm(prepared, key);
    });
    strict_1.default.equal(await about(button), 2);
    strict_1.default.equal(await about(action), 2);
    await one(button);
    await one(action);
});
(0, node_test_1.default)('who may not add the check reads it before the yes; taken away after it, the unit stays out', async () => {
    const hire = await out('C8');
    const { w, stock, away, later } = hire;
    const collection = await job(collected_unit_fixture_js_1.COLLECTION, { rental: hire.rental });
    await later(async () => {
        const prepared = await collection.review();
        for (const permission of [`${w.CHECK}_create`, `${w.CHECK}_lines_create`]) {
            const told = await w.without(permission, () => collection.review());
            strict_1.default.equal(told.grant, undefined, permission);
            strict_1.default.equal(told.review.lines[0].opening.denied, true);
            const refused = await w.without(permission, () => collection.confirm(prepared).then(() => 'recorded', (error) => error.message));
            strict_1.default.match(refused, /^Done was not recorded, because /u);
            strict_1.default.deepEqual(await stock(), away, 'the unit came back alone');
            strict_1.default.equal((await w.named(w.CHECK, hire.name)).length, 0);
        }
        await collection.confirm(prepared);
    });
    await one(hire);
});
