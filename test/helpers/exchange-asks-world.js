"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withAsks = exports.RecordFollowsReview = exports.wall = exports.TASK = exports.EXCHANGE = void 0;
exports.linkedRecords = linkedRecords;
exports.asksWorld = asksWorld;
/** EXCHANGE-ASKS-1: the design of `exchange-asks-steps.ts` on a database: the
 * presses as the page makes them, read first, and the page itself. */
const node_crypto_1 = require("node:crypto");
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
Object.defineProperty(exports, "RecordFollowsReview", { enumerable: true, get: function () { return record_follows_js_1.RecordFollowsReview; } });
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("./booking-edges-world.js");
const exchange_asks_steps_js_1 = require("./exchange-asks-steps.js");
const proof_hire_price_js_1 = require("./proof-hire-price.js");
const proof_hire_stock_js_1 = require("./proof-hire-stock.js");
const proof_names_js_1 = require("./proof-names.js");
const proof_world_js_1 = require("./proof-world.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
exports.EXCHANGE = `${proof_world_js_1.N}operation.${exchange_asks_steps_js_1.HIRE}_pump_exchange`;
exports.TASK = 'pump_exchange';
/** The wall clock of the company at an instant, to the minute. */
const wall = (instant) => new Date(instant)
    .toLocaleString('sv-SE', { timeZone: proof_names_js_1.ZONE })
    .replace(' ', 'T')
    .slice(0, 16);
exports.wall = wall;
/** Reads the records of a type that link to one, as they are stored. */
function linkedRecords(w) {
    const tables = new Map();
    return async (type, id) => {
        if (!tables.size) {
            const { rows } = await w.pool.query(`SELECT DISTINCT e->>'entityId' AS entity, e->>'physicalTableName' AS name
           FROM platform.active_release_pointers p,
             jsonb_array_elements(north_star_internal.booking_projection(p.tenant_id, p.environment_id, p.release_id, 'storageTargetPayload')->'entities') e`);
            for (const { entity: of, name } of rows)
                tables.set(of, name);
        }
        const { rows } = await w.pool.query(`SELECT to_jsonb(f) AS row FROM north_star_module."${tables.get((0, proof_world_js_1.entity)(type))}" f
        WHERE f.archived_at IS NULL AND EXISTS
          (SELECT FROM jsonb_each_text(to_jsonb(f)) c WHERE c.value = $1 AND c.key <> 'record_id')`, [id]);
        return rows.map(({ row }) => ({
            recordId: String(row.record_id),
            cells: Object.values(row).map(String),
        }));
    };
}
async function asksWorld(w) {
    const { runtime } = w.app;
    const small = await w.create(exchange_asks_steps_js_1.SIZE, { name: 'Small' });
    const large = await w.create(exchange_asks_steps_js_1.SIZE, { name: 'Large' });
    const y = await (0, proof_hire_stock_js_1.stocked)(w, {
        since: new Date(Date.now() - 86_400_000).toISOString(),
    });
    const pump = (name, size) => w.create(exchange_asks_steps_js_1.PUMP, { name }, {
        stock_item: y.item,
        kept_at: y.depot,
        out_at: y.out,
        ...(size ? { size } : {}),
    });
    const pumps = {
        s1: await pump('S-1', small),
        s2: await pump('S-2', small),
        s3: await pump('S-3', small),
        s4: await pump('S-4', small),
        big: await pump('L-1', large),
        none: await pump('N-1'),
    };
    const alder = await w.party('Alder');
    /** One press of the exchange as its page makes it. */
    const pressed = async (hire, other, reason, given = {}) => w.clock(Date.now()).then(() => runtime.entry.run(MANAGER, async (view) => {
        const { operationGateway, operationMediation } = runtime;
        const moves = given.input
            ? null
            : await operationGateway.previewUnitStock(view, exports.EXCHANGE, hire.id, hire.booking().bookingId, agent_world_js_1.COMPANY, other);
        const input = (given.input ??
            (await w.onRecord(exchange_asks_steps_js_1.HIRE, hire.id, {
                ...hire.now(),
                replacementResourceId: other,
                reason,
                ...moves?.arguments,
            })));
        const request = () => ({
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: exports.EXCHANGE,
            input,
            confirmationGrant: operationMediation.issueOrdinaryGrant(view, exports.EXCHANGE, input),
            idempotencyKey: given.key ?? (0, node_crypto_1.randomUUID)(),
        });
        const by = (follows) => operationMediation.issueInvocation(view, given.channel ?? 'UI', agent_world_js_1.COMPANY, undefined, follows);
        const follows = given.read === false
            ? null
            : await operationGateway.previewFollows(view, request(), by());
        if (given.only)
            return { done: null, input, read: follows?.sentences ?? [] };
        const done = await operationGateway.invoke(view, request(), by(follows?.digest));
        return { done, input, read: follows?.sentences ?? [] };
    }));
    const list = linkedRecords(w);
    const DAY_CELL = /^\d{4}-\d\d-\d\d$/u;
    /** The swaps of a hire, each with its stage, reason, pumps and trips. */
    const swaps = async (hire) => Promise.all((await list(exchange_asks_steps_js_1.SWAP, hire)).map(async ({ recordId, cells }) => ({
        id: recordId,
        state: await w.state(exchange_asks_steps_js_1.SWAP, recordId),
        cells,
        day: cells.find((cell) => DAY_CELL.test(cell)),
        trips: await Promise.all((await list(exchange_asks_steps_js_1.TRIP, recordId)).map(async (ride) => ({
            id: ride.recordId,
            words: `${ride.cells.find((cell) => cell.includes('direction_')).split('direction_')[1]} ${await w.state(exchange_asks_steps_js_1.TRIP, ride.recordId)} ${String(ride.cells.find((cell) => DAY_CELL.test(cell)))}`,
        }))),
    })));
    const checks = (hire) => list(exchange_asks_steps_js_1.CHECK, hire);
    /** A hire that began half an hour ago, booked in time; now it is now. A
     * unit is booked so once: its diary never goes back. */
    const agreed = async (unit) => {
        const from = Math.floor(Date.now() / 60_000) * 60_000 - 30 * 60_000;
        const hire = await y.hire(alder, (0, exports.wall)(from), (0, proof_hire_price_js_1.later)((0, exports.wall)(from), 10));
        await hire.move('agree');
        await w.clock(from - 60_000);
        await hire.hold(unit);
        await hire.confirm();
        await w.clock(Date.now());
        return hire;
    };
    return {
        ...y,
        pumps,
        agreed,
        pressed,
        swaps,
        checks,
        page: (hire) => (0, booking_edges_world_js_1.pageOf)(w.world, exchange_asks_steps_js_1.HIRE, hire),
    };
}
const withAsks = (slug, run, steps = exchange_asks_steps_js_1.ASKS_STEPS) => (0, proof_world_js_1.withProofWorld)(slug, steps, async (w) => run(w, await asksWorld(w)));
exports.withAsks = withAsks;
