"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-223 (estimate 413 s)
/**
 * UNIT-STOCK-1 fix round 1: a unit handed over in a company that is NOT in
 * stock accounting leaves every costed stock document of that company as it
 * was. Also here, because they need this release: the item's place in the
 * booking engine's lock order, and a stock link removed while a unit is out.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const unit_stock_costs_js_1 = require("../helpers/unit-stock-costs.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const ROUNDS = 20;
const { release, after: unlinked, take, back } = (0, unit_stock_fixture_js_1.costedUnitStock)();
const field = (name) => `${agent_world_js_1.NS}:field.${name}`;
let world;
let admin;
let u;
let supplier = '';
let finish;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('unit-stock-costs', async (worlds) => {
            world = await worlds.fresh('unit-costs', release);
            admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
            try {
                u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
                const party = await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`);
                supplier = party.rows[0].id;
                ready();
                await new Promise((done) => (finish = done));
            }
            finally {
                await admin.end();
                await world.close();
            }
        }).catch(failed);
    });
});
(0, node_test_1.after)(async () => {
    finish?.();
    await running;
});
const work = () => (0, unit_stock_costs_js_1.costedStockWork)({ world, admin, supplier, take, back });
/** The same costed work on two items; the unit's own item is the first. */
async function costedWork(handOver) {
    const { newItem, receive, takeOut, putBack } = work();
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const [own, other] = [await newItem(), await newItem()];
    for (const item of [own, other])
        await receive(item, from);
    const costs = [];
    const cycle = async (quantity) => {
        for (const item of [own, other]) {
            const taken = await takeOut(item, from, quantity);
            costs.push(taken.cost, await putBack(taken));
        }
    };
    const before = [];
    for (const item of [own, other]) {
        const taken = await takeOut(item, from, '2');
        costs.push(taken.cost);
        before.push(taken);
    }
    const v = handOver
        ? await u.confirmedVisit(await u.unitOf(from, out, own))
        : undefined;
    const sent = await v?.handOver();
    await cycle('3');
    // Taken before the unit left, put back while it is out.
    for (const taken of before)
        costs.push(await putBack(taken));
    if (v && sent) {
        strict_1.default.equal(await u.onHand(out, own), 1);
        await v.giveBack(sent.revision);
    }
    await cycle('4');
    strict_1.default.deepEqual([await u.onHand(from, own), await u.onHand(from, other)], [20, 20]);
    return costs;
}
const scoped = async (client) => {
    const { rows } = await client.query(`SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true),
       set_config('north_star.principal_id',(SELECT principal_id::text FROM platform.booking_approval_grants LIMIT 1),true),
       release_id::text AS r FROM platform.active_release_pointers LIMIT 1`);
    return rows[0].r;
};
(0, node_test_1.test)('costed takes and put-backs cost the same with a unit out, and after it came back, as with no hand-over at all', async () => {
    // First: no transfer exists anywhere in the company yet.
    const plain = await costedWork(false);
    strict_1.default.deepEqual(plain.slice(0, 4), [
        'issue -2 complete CAD -2000',
        'issue -2 complete CAD -2000',
        'issue -3 complete CAD -3000',
        'return 3 complete CAD 3000',
    ]);
    const { rows } = await admin.query('SELECT FROM platform.stock_accounting_companies');
    strict_1.default.equal(rows.length, 0, 'this company must not be in stock accounting');
    strict_1.default.deepEqual(await costedWork(true), plain);
});
(0, node_test_1.test)('a transfer with neither a legacy grant nor a custody grant still withholds the company cost history', async () => {
    await (await u.confirmedVisit((await u.stockedUnit()).unit)).handOver();
    const client = await admin.connect();
    const history = async (releaseId) => (await client.query('SELECT north_star_internal.inventory_book_history($1,$2,$3) IS NOT NULL AS known', [take.operation.operationId, agent_world_js_1.COMPANY, releaseId])).rows[0].known;
    // BATCH-252: the Inventory value page's own read proves a hand-over the same
    // way; without that, one unit handed over would hide every cost.
    const shown = async (releaseId) => (await client.query('SELECT north_star_internal.inventory_value_costs($1,$2) IS NOT NULL AS known', [agent_world_js_1.COMPANY, releaseId])).rows[0].known;
    try {
        await client.query('BEGIN');
        const releaseId = await scoped(client);
        strict_1.default.equal(await history(releaseId), true);
        strict_1.default.equal(await shown(releaseId), true, 'a unit handed over hid the costs on the inventory value page');
        await client.query("SET LOCAL session_replication_role='replica'");
        for (const change of [
            `reviewed=reviewed-'custody'`,
            `source_revision=source_revision+1`,
            `source_record_id=gen_random_uuid()`,
        ]) {
            await client.query('SAVEPOINT genuine');
            const changed = await client.query(`UPDATE platform.inventory_document_grants SET ${change} WHERE grant_id=(SELECT grant_id
           FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL AND reviewed ? 'custody' LIMIT 1)`);
            strict_1.default.equal(changed.rowCount, 1);
            strict_1.default.equal(await history(releaseId), false, `an unproven transfer was read as neutral (${change})`);
            strict_1.default.equal(await shown(releaseId), false, `an unproven transfer left the value page its costs (${change})`);
            await client.query('ROLLBACK TO SAVEPOINT genuine');
        }
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
});
const waitsOnItem = async (holder, statement) => {
    const deadline = performance.now() + 10_000;
    for (;;) {
        const { rows } = await admin.query('SELECT query FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))', [holder]);
        if (rows[0])
            return strict_1.default.match(rows[0].query, new RegExp(statement, 'u'));
        strict_1.default.ok(performance.now() < deadline, 'nothing waited for the item');
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
};
(0, node_test_1.test)("a hand-over takes its item's row in the booking engine's own order, before a record that sorts after it", async () => {
    const s = await u.stockedUnit();
    const v = await u.confirmedVisit(s.unit);
    const holder = await admin.connect();
    try {
        await holder.query('BEGIN');
        const pid = (await holder.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
        await holder.query(`SELECT FROM ${u.table('item')} WHERE record_id=$1 FOR UPDATE`, [u.item]);
        // The booking step itself waits for the item, not the posting after it.
        const out = v.handOver();
        out.catch(() => undefined);
        await waitsOnItem(pid, 'platform\\.booking_apply');
        // An authored owner may sort after the item. While the item is held, its
        // row must still be free: whoever holds the item may want it next.
        const order = await world.create('sales_order', {
            customer_party_id: supplier,
            order_date: new Date().toISOString(),
            requested_date: null,
            currency: 'CAD',
            notes: null,
            payment_terms: `${agent_world_js_1.NS}:option.sales_order_payment_terms_net_30`,
            freight_amount: '0',
            other_fee_amount: '0',
            ship_to_name: 'Dock',
            ship_to_street: '1 Way',
            ship_to_city: 'Calgary',
            ship_to_region: 'AB',
            ship_to_postal_code: 'T2P 0A1',
            ship_to_country: 'Canada',
        });
        const other = await admin.connect();
        try {
            await other.query('BEGIN');
            await other.query("SET LOCAL lock_timeout='500ms'");
            await strict_1.default.rejects(other.query('SELECT north_star_internal.booking_lock_endpoint_plans(tenant_id,environment_id,$1,$2) FROM platform.active_release_pointers', [
                u.storage,
                JSON.stringify([
                    {
                        binding: {
                            ownerEntity: `${agent_world_js_1.NS}:entity.sales_order`,
                            resourceEntity: `${agent_world_js_1.NS}:entity.sales_order`,
                        },
                        member: { recordId: order.recordId },
                        target: order.recordId,
                        stockItem: { entity: `${agent_world_js_1.NS}:entity.item`, id: u.item },
                    },
                ]),
            ]), { code: '55P03' }, 'the record was locked without waiting for the item');
        }
        finally {
            await other.query('ROLLBACK');
            other.release();
        }
        await holder.query('ROLLBACK');
        strict_1.default.equal((await out).state, 'inUse');
    }
    finally {
        await holder.query('ROLLBACK');
        holder.release();
    }
});
(0, node_test_1.test)(`hand-over against a Hold on the unit's own item by the same record, ${String(ROUNDS)} rounds: no deadlock`, async () => {
    const start = await deadlocks();
    for (let round = 0; round < ROUNDS; round += 1) {
        const s = await u.stockedUnit();
        const v = await u.confirmedVisit(s.unit);
        const revision = (await world.read('custom_visit', v.visit)).revision;
        const settled = await Promise.allSettled([
            v.handOver(),
            world.invoke('custom_visit_spare_hold', {
                recordId: v.visit,
                expectedRevision: revision,
                arguments: {
                    resourceId: u.item,
                    quantity: '1',
                    interval: {
                        kind: 'time',
                        start: u.local(30 + 10 * round),
                        end: u.local(36 + 10 * round),
                    },
                },
            }),
        ]);
        for (const one of settled)
            strict_1.default.equal(one.status, 'fulfilled', String(one.reason));
        strict_1.default.deepEqual(await u.sides(s), [0, 1]);
    }
    strict_1.default.equal(await deadlocks(), start, 'a 40P01 was hidden by a retry');
});
const deadlocks = async () => (await admin.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()')).rows[0].n;
/** Until `n` sessions of this database wait for a lock. */
const queued = async (n) => {
    const deadline = performance.now() + 10_000;
    for (;;) {
        const { rows } = await admin.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'");
        if (rows[0].n >= n)
            return;
        strict_1.default.ok(performance.now() < deadline, `${String(n)} never waited`);
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
};
/**
 * One visit that holds stock of the unit's own item at another place, its
 * "Take from stock" slip (or the slip's put-back) reviewed and ready to
 * confirm, and its booked unit ready to hand over.
 */
async function visitWithSlip(kind) {
    const s = await u.stockedUnit();
    const shelf = await u.location('Shelf');
    await (0, arrange_js_1.openingStock)(world, u.item, shelf, '5');
    const v = await u.confirmedVisit(s.unit);
    await world.invoke(`${unit_stock_fixture_js_1.VISIT_LINES}_create`, {
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: agent_world_js_1.COMPANY,
        values: {
            [field(`${unit_stock_fixture_js_1.VISIT_LINES}_line_number`)]: '1',
            [field(`${unit_stock_fixture_js_1.VISIT_LINES}_qty`)]: '3',
        },
        relations: {
            [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_parent`]: v.visit,
            [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_item`]: u.item,
            [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_take_from`]: shelf,
        },
    });
    await world.invoke('custom_visit_action_begin', {
        recordId: v.visit,
        expectedRevision: (await world.read('custom_visit', v.visit)).revision,
    });
    const draft = async (verb, recordId) => (await world.invoke(`${unit_stock_fixture_js_1.VISIT_LINES}_stock_draft_${verb}`, { recordId }))
        .readBack.recordId;
    const issue = `${agent_world_js_1.NS}:operation.${unit_stock_fixture_js_1.VISIT_LINES}_stock_slip_take`;
    const slip = await draft('take', v.visit);
    if (kind === 'take')
        return {
            s,
            shelf,
            v,
            left: 2,
            confirm: await work().reviewed(issue, slip),
        };
    await (await work().reviewed(issue, slip))();
    strict_1.default.equal(await u.onHand(shelf), 2);
    return {
        s,
        shelf,
        v,
        left: 5,
        confirm: await work().reviewed(`${agent_world_js_1.NS}:operation.${unit_stock_fixture_js_1.VISIT_LINES}_stock_return_put_back`, await draft('put_back', slip)),
    };
}
// The item is held until both sides wait, so each round is one exact order:
// whoever asked first gets the item first.
for (const kind of ['take', 'put back'])
    for (const first of ['slip', 'hand-over'])
        (0, node_test_1.test)(`hand-over against confirming a "${kind}" slip of the same record and item elsewhere, ${first} first: both finish, no deadlock`, async () => {
            const { s, shelf, v, left, confirm } = await visitWithSlip(kind);
            const start = await deadlocks();
            const holder = await admin.connect();
            const running = [];
            try {
                await holder.query('BEGIN');
                await holder.query(`SELECT FROM ${u.table('item')} WHERE record_id=$1 FOR UPDATE`, [u.item]);
                const sides = [confirm, () => v.handOver()];
                if (first === 'hand-over')
                    sides.reverse();
                for (const [index, side] of sides.entries()) {
                    const one = side();
                    one.catch(() => undefined);
                    running.push(one);
                    await queued(index + 1);
                }
            }
            finally {
                await holder.query('ROLLBACK');
                holder.release();
            }
            const settled = await Promise.allSettled(running);
            strict_1.default.equal(await deadlocks(), start, 'the two undid each other: 40P01');
            strict_1.default.deepEqual(settled.map((one) => one.status === 'fulfilled' ? 'done' : String(one.reason)), ['done', 'done']);
            strict_1.default.deepEqual(await u.sides(s), [0, 1]);
            strict_1.default.equal(await u.onHand(shelf), left);
        });
(0, node_test_1.test)('a hand-over time that is no time is refused on a stock-linked role exactly as on an unlinked one, with booking and stock unchanged', async () => {
    const s = await u.stockedUnit();
    const v = await u.confirmedVisit(s.unit);
    // The same record's other tracked role, which moves no stock.
    const other = async (verb, args) => (await world.invoke(`custom_visit_spare_${verb}`, {
        recordId: v.visit,
        expectedRevision: (await world.read('custom_visit', v.visit)).revision,
        arguments: args,
    })).capabilityResult;
    const held = await other('hold', {
        resourceId: u.item,
        quantity: '1',
        interval: { kind: 'now', end: u.local(6) },
    });
    const spare = await other('confirm', {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
    });
    const refusal = async (started) => started.then(() => 'accepted', (error) => `${String(error.code)} ${String(error.message)}`);
    // After both bookings began, so a reading of it would be accepted.
    const at = new Date().toISOString();
    for (const effectiveAt of [
        at.replace('Z', ''),
        at.slice(0, 16),
        at.slice(0, 10),
        '2026-02-30T10:00:00Z',
        '',
        'now',
        // PostgreSQL reads these as times; the booking engine's pattern does not.
        'infinity',
        'epoch',
        Date.parse(at),
        true,
    ]) {
        const press = { effectiveAt, reason: 'Written down later' };
        const linked = await refusal(v.press('start', {
            ...press,
            bookingId: v.bookingId,
            bookingRevision: v.revision,
        }));
        const plain = await refusal(other('start', {
            ...press,
            bookingId: spare.bookingId,
            bookingRevision: spare.revision,
        }));
        const stated = JSON.stringify(effectiveAt);
        strict_1.default.notEqual(linked, 'accepted', `${stated} was read as a time`);
        strict_1.default.equal(linked, plain, stated);
        if (effectiveAt !== '2026-02-30T10:00:00Z')
            strict_1.default.match(linked, /booking\.invalidEffectiveTime$/u, stated);
        strict_1.default.deepEqual(await u.booked(v.bookingId), {
            state: 'confirmed',
            revision: v.revision,
        });
        strict_1.default.deepEqual(await u.sides(s), [1, 0]);
    }
    await v.handOver();
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
});
// Last: it moves this database to the next release.
(0, node_test_1.test)('a unit that left as stock says so when a later release no longer links its role, and stays out', async () => {
    const s = await u.stockedUnit();
    const v = await u.confirmedVisit(s.unit);
    const out = await v.handOver();
    const compiledApplication = unlinked();
    const open = () => (0, composition_root_js_1.openComposedApplicationRuntime)({
        compiledApplication,
        databaseUrl: world.databaseUrl,
        tenantSlug: world.tenantSlug,
    });
    // UNIT-STOCK-2: such a release is not activated while the unit is out; the
    // release that links the role stays live, so the unit can still come back.
    const live = async () => (await admin.query('SELECT release_id::text AS r FROM platform.active_release_pointers')).rows[0].r;
    const before = await live();
    await (await open()).close();
    strict_1.default.equal(await live(), before, 'the link was removed with a unit out');
    // One that was activated before that check existed (0224) is still possible.
    await admin.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER booking_stock_activation');
    const next = await open();
    strict_1.default.notEqual(await live(), before);
    try {
        const later = (0, agent_world_js_1.worldOver)(next, world.databaseName, world.databaseUrl, world.tenantSlug);
        await strict_1.default.rejects(later.invoke('custom_visit_rental_return', {
            recordId: v.visit,
            expectedRevision: (await later.read('custom_visit', v.visit)).revision,
            arguments: {
                bookingId: v.bookingId,
                bookingRevision: out.revision,
                reason: null,
            },
        }), { message: 'booking.stockLinkRemoved' });
    }
    finally {
        await next.close();
    }
    strict_1.default.equal((await u.booked(v.bookingId)).state, 'inUse');
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
});
