"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-284 (estimate 374 s)
/**
 * UNIT-STOCK-2: a booked unit that is stock, in a company WITH stock
 * accounting. A hand-over and a return move no value and post nothing, and
 * every later issue of the item costs what it would have cost without them.
 * Also here: what the person reviewed is what moves, the booking and the stock
 * share one instant, and a release that changes the link waits for the unit.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const builder_stock_books_js_1 = require("../helpers/builder-stock-books.js");
const unit_stock_costs_js_1 = require("../helpers/unit-stock-costs.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const { release, swapped, take, back } = (0, unit_stock_fixture_js_1.costedUnitStock)(builder_stock_books_js_1.withReceiptBooks);
let world;
let admin;
let u;
let work;
let scope;
let finish;
let running;
/** Setup and reads as the database owner, in the tenant's trusted scope. */
async function scoped(run, keep = true) {
    const db = await admin.connect();
    try {
        await db.query('BEGIN');
        await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [scope.t, scope.e]);
        const result = await run(db);
        await db.query(keep ? 'COMMIT' : 'ROLLBACK');
        return result;
    }
    catch (error) {
        await db.query('ROLLBACK');
        throw error;
    }
    finally {
        db.release();
    }
}
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('unit-stock-books', async (worlds) => {
            world = await worlds.fresh('unit-books', release);
            admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
            try {
                u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
                scope = (await admin.query('SELECT tenant_id::text AS t,environment_id::text AS e FROM platform.active_release_pointers')).rows[0];
                const supplier = (await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`)).rows[0].id;
                work = (0, unit_stock_costs_js_1.costedStockWork)({ world, admin, supplier, take, back });
                await scoped(async (db) => {
                    await db.query('SELECT north_star_internal.ledger_provision_company($1)', [agent_world_js_1.COMPANY]);
                    await db.query("SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')", [agent_world_js_1.COMPANY]);
                });
                const books = await (0, builder_stock_books_js_1.enrolBuilderBooks)(admin, [scope.t, scope.e, agent_world_js_1.COMPANY], false);
                await books.enable(take.operation.operationId);
                await books.enable(back.operation.operationId);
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
/** The company's stock value by its facts and by its ledger, in cents, the
 * number of ledger lines, and what the reconciliation finds wrong. */
const books = () => scoped(async (db) => {
    const one = async (sql, values = []) => (await db.query(sql, values)).rows[0].n;
    const reconciled = await db.query('SELECT first_movement::text AS first,difference::text AS diff FROM north_star_internal.stock_books_reconcile($1)', [agent_world_js_1.COMPANY]);
    return {
        facts: await one('SELECT coalesce(sum(minor_delta),0)::text AS n FROM platform.inventory_cost_components WHERE company_id=$1', [agent_world_js_1.COMPANY]),
        ledger: await one(`SELECT coalesce(sum(CASE side WHEN 'D' THEN amount ELSE -amount END),0)::text AS n
           FROM platform.ledger_lines WHERE company_id=$1 AND role_id='northstar.ledger:role.inventory_asset'`, [agent_world_js_1.COMPANY]),
        lines: await one('SELECT count(*)::text AS n FROM platform.ledger_lines WHERE company_id=$1', [agent_world_js_1.COMPANY]),
        wrong: reconciled.rows.filter((r) => r.first !== null || r.diff !== '0'),
    };
}, false);
(0, node_test_1.test)('received at two costs, handed over, issued, returned, issued again: the hand-over and the return change no value and no ledger line, and every issue costs the same as without them', async () => {
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const cycle = async (handOver) => {
        const item = await work.newItem();
        await work.receive(item, from);
        const costs = [];
        // Around each half of the booking, the books stand still.
        const unmoved = async (run) => {
            const before = await books();
            const result = await run();
            strict_1.default.deepEqual(await books(), before, 'a unit moving changed the books');
            return result;
        };
        costs.push((await work.takeOut(item, from, '3')).cost);
        const v = handOver
            ? await u.confirmedVisit(await u.unitOf(from, out, item))
            : undefined;
        const sent = v && (await unmoved(() => v.handOver()));
        if (v) {
            strict_1.default.deepEqual([await u.onHand(from, item), await u.onHand(out, item)], [16, 1]);
            strict_1.default.deepEqual((await admin.query(`SELECT o.disposition,o.currency_code,o.entry_id FROM platform.stock_accounting_outcomes o
               JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
              WHERE g.reviewed#>>'{custody,bookingId}'=$1`, [v.bookingId])).rows, [
                {
                    disposition: 'neutralTransfer',
                    currency_code: null,
                    entry_id: null,
                },
            ]);
        }
        // While it is out: an issue of the others, and one put back.
        const during = await work.takeOut(item, from, '5');
        costs.push(during.cost, await work.putBack(during));
        costs.push((await work.takeOut(item, from, '7')).cost);
        if (v && sent)
            await unmoved(() => v.giveBack(sent.revision));
        // Everything left, the unit's own one included: the value ends at zero.
        costs.push((await work.takeOut(item, from, '10')).cost);
        strict_1.default.equal(await u.onHand(from, item), 0);
        strict_1.default.equal(await u.onHand(out, item), 0);
        const left = await admin.query(`SELECT sum(c.minor_delta)::text AS n FROM platform.inventory_cost_components c
         JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id) WHERE m.item_id=$1`, [item]);
        strict_1.default.equal(left.rows[0].n, '0');
        return costs;
    };
    const plain = await cycle(false);
    const [moved, end] = [await cycle(true), await books()];
    // Ten at 5 and ten at 15 are 10.00 each.
    strict_1.default.deepEqual(plain, [
        'issue -3 complete CAD -3000',
        'issue -5 complete CAD -5000',
        'return 5 complete CAD 5000',
        'issue -7 complete CAD -7000',
        'issue -10 complete CAD -10000',
    ]);
    strict_1.default.deepEqual(moved, plain);
    strict_1.default.equal(end.facts, '0');
    strict_1.default.equal(end.ledger, '0');
    strict_1.default.deepEqual(end.wrong, []);
});
(0, node_test_1.test)('a transfer in these books needs its own reviewed grant, in this company', async () => {
    // The database's own check before anything is written: a custody grant of
    // another company, of an operation that is no transfer, or none at all.
    const asked = (company, operation, custody) => scoped(async (db) => {
        const [grant, principal] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        await db.query("SET LOCAL session_replication_role='replica'");
        await db.query(`INSERT INTO platform.inventory_document_grants(grant_id,tenant_id,environment_id,principal_id,human_id,release_id,fence,
             operation_id,company_id,source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed)
         SELECT $1,tenant_id,environment_id,$2,$2,release_id,fence,$3,$4,'x',$1,1,repeat('a',64),'UI',$5
           FROM platform.active_release_pointers`, [
            grant,
            principal,
            operation,
            company,
            custody ? { custody: { phase: 'out' } } : { lines: [] },
        ]);
        await db.query("SELECT set_config('north_star.principal_id',$1,true)", [
            principal,
        ]);
        return db
            .query('SELECT north_star_internal.stock_check_document($1,$2)', [
            agent_world_js_1.COMPANY,
            grant,
        ])
            .then(() => 'allowed', (error) => error.message);
    }, false);
    strict_1.default.equal(await asked(agent_world_js_1.COMPANY, unit_stock_fixture_js_1.MOVE, true), 'allowed');
    for (const refused of [
        await asked((0, node_crypto_1.randomUUID)(), unit_stock_fixture_js_1.MOVE, true),
        await asked(agent_world_js_1.COMPANY, take.operation.operationId, true),
        await asked(agent_world_js_1.COMPANY, unit_stock_fixture_js_1.MOVE, false),
    ])
        strict_1.default.equal(refused, 'stockAccounting.valuedRefused');
});
/** A unit in stock, in these books: received, never counted in. */
async function receivedUnit() {
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const item = await work.newItem();
    await work.receive(item, from);
    const unit = await u.unitOf(from, out, item);
    return { from, out, item, unit, sides: () => sides(item, from, out) };
}
const sides = async (item, from, out) => [
    await u.onHand(from, item),
    await u.onHand(out, item),
];
const edit = async (unit, relation, to) => {
    const { revision } = await world.read('custom_equipment', unit);
    await admin.query(`UPDATE ${u.table('custom_equipment')} SET ${pg_1.default.escapeIdentifier(u.storage.relations.find((r) => r.relationId === `${agent_world_js_1.NS}:relation.custom_equipment_${relation}`).relationColumn.physicalName)}=$2, revision=revision+1 WHERE record_id=$1 AND revision=$3`, [unit, to, revision]);
};
(0, node_test_1.test)('the confirmation is for one item, from one place to another: a change after the review is refused, and nothing moves', async () => {
    const s = await receivedUnit();
    const v = await u.confirmedVisit(s.unit);
    const args = { bookingId: v.bookingId, bookingRevision: v.revision };
    const shown = (await u.review(v.visit, 'start', v.bookingId));
    strict_1.default.deepEqual([
        shown.quantity,
        shown.item.recordId,
        shown.from.recordId,
        shown.to.recordId,
    ], ['1', s.item, s.from, s.out]);
    await strict_1.default.rejects(v.press('start', args, { unreviewed: true }), {
        message: 'booking.stockReviewRequired',
    });
    const elsewhere = await u.location('Elsewhere');
    await edit(s.unit, 'out_at', elsewhere);
    await strict_1.default.rejects(v.press('start', { ...args, ...shown.arguments }), {
        message: 'booking.stockReviewChanged',
    });
    // Reviewed again, the change arrives between the last read and the locks:
    // the unit's row is held with the edit until the hand-over waits for it.
    const again = (await u.review(v.visit, 'start', v.bookingId));
    const editor = await admin.connect();
    try {
        await editor.query('BEGIN');
        await editor.query(`UPDATE ${u.table('custom_equipment')} SET ${pg_1.default.escapeIdentifier(u.storage.relations.find((r) => r.relationId === `${agent_world_js_1.NS}:relation.custom_equipment_out_at`).relationColumn.physicalName)}=$2, revision=revision+1 WHERE record_id=$1`, [s.unit, s.out]);
        const pressed = v.press('start', { ...args, ...again.arguments }).then(() => 'moved', (error) => error.message);
        for (let i = 0;; i++) {
            const { rows } = await admin.query(`SELECT EXISTS (SELECT FROM pg_stat_activity WHERE wait_event_type='Lock' AND datname=current_database()) AS waits`);
            if (rows[0].waits)
                break;
            strict_1.default.ok(i < 400, 'the hand-over never waited for the unit');
            await new Promise((done) => setTimeout(done, 25));
        }
        await editor.query('COMMIT');
        strict_1.default.equal(await pressed, 'booking.stockReviewChanged');
    }
    finally {
        editor.release();
    }
    strict_1.default.deepEqual(await s.sides(), [20, 0]);
    strict_1.default.equal(await u.onHand(elsewhere, s.item), 0);
    strict_1.default.deepEqual(await u.booked(v.bookingId), {
        state: 'confirmed',
        revision: v.revision,
    });
    // An edit that changes none of the three is no reason to stop.
    const last = (await u.review(v.visit, 'start', v.bookingId));
    await edit(s.unit, 'out_at', s.out);
    const out = await v.press('start', { ...args, ...last.arguments });
    strict_1.default.deepEqual(await s.sides(), [19, 1]);
    // The return shows the opposite of what left, whatever the unit says now.
    await edit(s.unit, 'available_at', elsewhere);
    const home = (await u.review(v.visit, 'return', v.bookingId));
    strict_1.default.deepEqual([home.item.recordId, home.from.recordId, home.to.recordId], [s.item, s.out, s.from]);
    await v.giveBack(out.revision);
    strict_1.default.deepEqual(await s.sides(), [20, 0]);
});
(0, node_test_1.test)('with no stated time the booking and its stock carry one instant', async () => {
    const s = await receivedUnit();
    const v = await u.confirmedVisit(s.unit);
    await v.giveBack((await v.handOver()).revision);
    const { rows } = await admin.query(`SELECT g.reviewed#>>'{custody,phase}' AS phase,
            bool_and(m.effective_at=date_trunc('milliseconds',h.effective_at) AND m.recorded_at=m.effective_at) AS same
       FROM platform.inventory_document_grants g JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
       JOIN platform.booking_history h ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}'
        AND h.after_fact->>'state'=CASE g.reviewed#>>'{custody,phase}' WHEN 'out' THEN 'inUse' ELSE 'returned' END
      WHERE g.reviewed#>>'{custody,bookingId}'=$1 GROUP BY 1 ORDER BY 1`, [v.bookingId]);
    strict_1.default.deepEqual(rows, [
        { phase: 'back', same: true },
        { phase: 'out', same: true },
    ]);
    // The database's own comparison, asked of the same two rows with the
    // booking's instant as it is, and one second off.
    const matches = (seconds) => scoped(async (db) => (await db.query(`SELECT north_star_internal.booking_stock_matches(g,
                jsonb_populate_record(h,jsonb_build_object('effective_at',h.effective_at+make_interval(secs=>$2))),'out') AS same
               FROM platform.inventory_document_grants g JOIN platform.booking_history h
                 ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}' AND h.after_fact->>'state'='inUse'
              WHERE g.reviewed#>>'{custody,bookingId}'=$1 AND g.reviewed#>>'{custody,phase}'='out'`, [v.bookingId, seconds])).rows.map((row) => row.same), false);
    strict_1.default.deepEqual(await matches(0), [true]);
    strict_1.default.deepEqual(await matches(1), [false], 'another instant was taken for the booking’s');
});
(0, node_test_1.test)('a review of a booking that is no longer live is refused, and never says that it moves no stock', async () => {
    const s = await receivedUnit();
    const v = await u.confirmedVisit(s.unit);
    await v.press('cancel', {
        bookingId: v.bookingId,
        bookingRevision: v.revision,
        reason: null,
    });
    for (const verb of ['start', 'return'])
        await strict_1.default.rejects(u.review(v.visit, verb, v.bookingId), {
            message: 'booking.endpointUnavailable',
        });
});
(0, node_test_1.test)('a hand-over dated before the books start is refused, as a location transfer is', async () => {
    const s = await receivedUnit();
    const v = await u.confirmedVisit(s.unit);
    // Set behind the company's back: its own setter refuses this once it has stock.
    const start = (day) => scoped(async (db) => {
        await db.query("SET LOCAL session_replication_role='replica'");
        await db.query('UPDATE platform.ledger_companies SET books_start=$2 WHERE company_id=$1', [agent_world_js_1.COMPANY, day]);
    });
    await start('2999-01-01');
    try {
        await strict_1.default.rejects(v.handOver(), {
            message: "INVENTORY_STOCK_ACCOUNTING_REFUSED: Choose a time on or after the day this company's books start.",
        });
        // BOOKING-TIMES-1: a time the person stated is refused as that time.
        await strict_1.default.rejects(v.press('start', {
            bookingId: v.bookingId,
            bookingRevision: v.revision,
            effectiveAt: new Date().toISOString(),
            reason: 'Written down later',
        }), { message: 'booking.beforeBooksStart' });
    }
    finally {
        await start('2020-01-01');
    }
    strict_1.default.deepEqual(await s.sides(), [20, 0]);
    const out = await v.handOver();
    strict_1.default.deepEqual(await s.sides(), [19, 1]);
    await v.giveBack(out.revision);
});
// Last: it moves this database to the next release.
(0, node_test_1.test)('a release that changes where a linked unit sits waits until the unit is back', async () => {
    const s = await receivedUnit();
    const v = await u.confirmedVisit(s.unit);
    const out = await v.handOver();
    const compiledApplication = swapped();
    const publish = async () => {
        const next = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            compiledApplication,
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
        });
        const upgrade = next.customizationUpgrade;
        await next.close();
        const { rows } = await admin.query('SELECT release_id::text AS r FROM platform.active_release_pointers');
        return { live: rows[0].r, upgrade };
    };
    const live = (await admin.query('SELECT release_id::text AS r FROM platform.active_release_pointers')).rows[0].r;
    const held = await publish();
    strict_1.default.equal(held.live, live, 'the places changed with a unit out');
    // The start-up that kept the old release says why, and the way out.
    strict_1.default.deepEqual(held.upgrade && 'code' in held.upgrade
        ? [held.upgrade.code, held.upgrade.message]
        : held.upgrade, [
        'CUSTOMIZE_STOCK_UNITS_OUT',
        '1 record is handed over now, and this change removes or changes the stock it moves when returned, so it could not come back into stock. Press Return on its booking, then start the application again. The verified release is still live.',
    ]);
    await v.giveBack(out.revision);
    strict_1.default.deepEqual(await s.sides(), [20, 0]);
    strict_1.default.notEqual((await publish()).live, live);
});
