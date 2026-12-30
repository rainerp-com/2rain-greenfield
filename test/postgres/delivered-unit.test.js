"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-112 (estimate 529 s)
/**
 * DELIVER-UNIT-1: completing a delivery also hands over the unit its booking
 * has, and that unit is stock: the job, the hire and the stock move in one
 * commit, or none of them. The same for the pickup that brings it back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const delivered_unit_fixture_js_1 = require("../helpers/delivered-unit-fixture.js");
const delivered_unit_world_js_1 = require("../helpers/delivered-unit-world.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const ROUNDS = 10;
let world;
let admin;
let u;
let j;
let finish;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('delivered-unit', async (worlds) => {
            const own = await worlds.fresh('delivered-unit', (0, delivered_unit_fixture_js_1.deliveredUnitRelease)());
            world = own;
            admin = new pg_1.default.Pool({ connectionString: own.databaseUrl });
            try {
                u = await (0, unit_stock_world_js_1.unitStockWorld)(own, admin);
                j = (0, delivered_unit_world_js_1.jobsWorld)(own, admin);
                ready();
                await new Promise((done) => (finish = done));
            }
            finally {
                await admin.end();
                await own.close();
            }
        }).catch(failed);
    });
});
(0, node_test_1.after)(async () => {
    finish?.();
    await running;
});
/** A unit in stock, booked and confirmed for now, and the job to deliver it. */
async function ready() {
    const s = await u.stockedUnit();
    const v = await u.confirmedVisit(s.unit);
    return { s, v, delivery: await j.job('delivery', v.visit) };
}
/** Nothing of a refused press stays. */
async function refusedWhole(run, expected, why) {
    const before = await j.written();
    await strict_1.default.rejects(run(), expected, why);
    strict_1.default.deepEqual(await j.written(), before, `${why}: something stayed`);
}
(0, node_test_1.test)('one confirmation completes the delivery, puts the hire out and moves exactly one unit; the pickup brings it back', async () => {
    const { s, v, delivery } = await ready();
    const prepared = await delivery.review();
    const [line] = prepared.review.lines;
    strict_1.default.equal(line.outcome, 'handOver');
    strict_1.default.equal(line.resourceRecordId, s.unit);
    strict_1.default.deepEqual([
        line.stock.quantity,
        line.stock.item.recordId,
        line.stock.from.recordId,
        line.stock.to.recordId,
    ], ['1', u.item, s.from, s.out]);
    strict_1.default.deepEqual(await u.sides(s), [1, 0], 'a review moved stock');
    const before = await delivery.revision();
    const result = await delivery.confirm(prepared);
    strict_1.default.equal(result.outcome, 'succeeded');
    strict_1.default.equal(await delivery.revision(), before + 1);
    strict_1.default.equal((await u.booked(v.bookingId)).state, 'inUse');
    strict_1.default.deepEqual(await u.sides(s), [0, 1], 'the unit did not leave stock');
    strict_1.default.deepEqual(await u.transfers(v.bookingId), [
        { phase: 'out', effect: 'transferOut', location: s.from },
        { phase: 'out', effect: 'transferIn', location: s.out },
    ]);
    strict_1.default.deepEqual(await j.runs(v.visit), [
        { outcome: 'handedOver', a_record: delivery.recordId },
    ]);
    // The stock's instant is the hire's own, to the millisecond stock keeps.
    const { rows } = await admin.query(`SELECT bool_and(m.effective_at=date_trunc('milliseconds',h.effective_at)) AS instant
       FROM platform.booking_history h
       JOIN platform.inventory_document_grants g ON g.reviewed#>>'{custody,bookingId}'=h.booking_id::text
       JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(g.tenant_id,g.environment_id,g.company_id,g.transaction_id)
      WHERE h.booking_id=$1 AND h.after_fact->>'state'='inUse'`, [v.bookingId]);
    strict_1.default.deepEqual(rows, [{ instant: true }]);
    const pickup = await j.job('pickup', v.visit);
    const back = await pickup.review();
    strict_1.default.equal(back.review.lines[0].outcome, 'return');
    strict_1.default.deepEqual([
        back.review.lines[0].stock.from.recordId,
        back.review.lines[0].stock.to.recordId,
    ], [s.out, s.from]);
    strict_1.default.equal((await pickup.confirm(back)).outcome, 'succeeded');
    strict_1.default.equal((await u.booked(v.bookingId)).state, 'returned');
    strict_1.default.deepEqual(await u.sides(s), [1, 0], 'the unit did not come back');
    strict_1.default.equal((await u.transfers(v.bookingId)).length, 4);
});
(0, node_test_1.test)('the same press twice, at once and again later, moves one unit once', async () => {
    const { s, v, delivery } = await ready();
    const prepared = await delivery.review();
    const key = (0, node_crypto_1.randomUUID)();
    const both = await Promise.allSettled([
        delivery.confirm(prepared, key),
        delivery.confirm(prepared, key),
    ]);
    for (const one of both)
        if (one.status === 'rejected')
            throw one.reason;
    await delivery.confirm(prepared, key);
    strict_1.default.equal((await u.transfers(v.bookingId)).length, 2, 'a repeated press moved the unit again');
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
    strict_1.default.equal((await j.runs(v.visit)).length, 1);
});
(0, node_test_1.test)('two people at once, on two jobs for one booking: one hands it over, the other is told, and nothing deadlocks', async () => {
    const start = await j.deadlocks();
    for (let round = 0; round < ROUNDS; round += 1) {
        const { s, v, delivery } = await ready();
        const second = await j.job('delivery', v.visit);
        const [a, b] = [await delivery.review(), await second.review()];
        const settled = await Promise.allSettled([
            delivery.confirm(a),
            second.confirm(b),
        ]);
        strict_1.default.equal(settled.filter(({ status }) => status === 'fulfilled').length, 1, 'exactly one press hands the unit over');
        const refused = settled.find((one) => one.status === 'rejected');
        const { reason } = refused.reason
            .details ?? { reason: String(refused.reason) };
        strict_1.default.ok(['stale', 'tryAgain'].includes(reason), reason);
        strict_1.default.deepEqual(await u.sides(s), [0, 1]);
    }
    strict_1.default.equal(await j.deadlocks(), start, 'a 40P01 was hidden');
});
(0, node_test_1.test)("the job against the booking's own Hand over button: whoever is first moves the unit, the other is refused, and nothing deadlocks", async () => {
    const start = await j.deadlocks();
    const won = new Set();
    const later = (ms) => new Promise((done) => setTimeout(done, ms));
    for (let round = 0; round < ROUNDS; round += 1) {
        const { s, v, delivery } = await ready();
        const prepared = await delivery.review();
        // Each is first once by a wide margin; the other rounds are a real race.
        const settled = await Promise.allSettled([
            later(round === 0 ? 1_500 : 0).then(() => delivery.confirm(prepared)),
            later(round === 1 ? 1_500 : 0).then(() => v.handOver()),
        ]);
        const first = settled.flatMap(({ status }, i) => status === 'fulfilled' ? [i === 0 ? 'job' : 'button'] : []);
        strict_1.default.equal(first.length, 1, JSON.stringify(settled));
        won.add(first[0]);
        strict_1.default.deepEqual(await u.sides(s), [0, 1]);
        strict_1.default.equal((await u.transfers(v.bookingId)).length, 2);
    }
    strict_1.default.deepEqual([...won].sort(), ['button', 'job']);
    strict_1.default.equal(await j.deadlocks(), start, 'a 40P01 was hidden');
});
(0, node_test_1.test)('one unit goes out while another of the same item comes back between the same places: no deadlock, and both arrive', async () => {
    const start = await j.deadlocks();
    for (let round = 0; round < ROUNDS; round += 1) {
        const [from, out] = [await u.location('Yard'), await u.location('Out')];
        await (0, arrange_js_1.openingStock)(world, u.item, from, '2');
        const away = await u.confirmedVisit(await u.unitOf(from, out));
        await away.handOver();
        const next = await u.confirmedVisit(await u.unitOf(from, out));
        const [pickup, delivery] = [
            await j.job('pickup', away.visit),
            await j.job('delivery', next.visit),
        ];
        const [back, sent] = [await pickup.review(), await delivery.review()];
        await Promise.all([pickup.confirm(back), delivery.confirm(sent)]);
        strict_1.default.deepEqual([await u.onHand(from), await u.onHand(out)], [1, 1]);
    }
    strict_1.default.equal(await j.deadlocks(), start, 'a 40P01 was hidden');
});
(0, node_test_1.test)('a fault after the stock was posted takes the stock, the hire and the job back with it', async () => {
    const { s, v, delivery } = await ready();
    const prepared = await delivery.review();
    // FIXTURE: the last write of the step fails; nobody can cause this.
    await admin.query(`CREATE FUNCTION public.delivered_unit_fault() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'planted fault'; END $$`);
    await admin.query('CREATE TRIGGER delivered_unit_fault BEFORE INSERT ON platform.linked_step_runs FOR EACH ROW EXECUTE FUNCTION public.delivered_unit_fault()');
    try {
        await refusedWhole(() => delivery.confirm(prepared), (error) => error instanceof Error, 'a fault after the posting');
    }
    finally {
        await admin.query('DROP TRIGGER delivered_unit_fault ON platform.linked_step_runs');
        await admin.query('DROP FUNCTION public.delivered_unit_fault()');
    }
    strict_1.default.deepEqual(await u.sides(s), [1, 0]);
    strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
    // The same confirmation, pressed again, is carried out once.
    await delivery.confirm(prepared);
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
});
(0, node_test_1.test)('a unit that went down after it was booked is refused before the yes, and at the press', async () => {
    const { s, v, delivery } = await ready();
    const prepared = await delivery.review();
    const mark = async (status) => world.invoke('custom_equipment_update', {
        recordId: s.unit,
        expectedRevision: (await world.read('custom_equipment', s.unit)).revision,
        patch: {
            [`${agent_world_js_1.NS}:field.custom_equipment_status`]: (0, booking_rule_fixture_js_1.statusValue)(status),
        },
    });
    await mark('down');
    const told = await delivery.review();
    strict_1.default.equal(told.grant, undefined, 'a yes was offered for a unit that is down');
    strict_1.default.equal(told.review.lines[0].outcome, 'wrongState');
    strict_1.default.equal(told.review.lines[0].kept.value, (0, booking_rule_fixture_js_1.statusValue)('down'));
    await refusedWhole(() => delivery.confirm(prepared), (0, delivered_unit_world_js_1.refusedBy)('wrongState', 'booking.resourceBlocked'), 'a unit that is down');
    strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
    await mark('ready');
    await delivery.press();
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
});
(0, node_test_1.test)('a list that also takes the parts of the visit: the review moves nothing, and one yes moves the unit and the parts', async () => {
    const { s, v } = await ready();
    await (0, arrange_js_1.openingStock)(world, u.item, s.from, '5');
    await world.create('custom_visit_lines', { line_number: '1', description: 'Straps', qty: '3' }, { parent: v.visit, item: u.item, take_from: s.from });
    const dispatch = await j.job('dispatch', v.visit);
    const before = await j.written();
    const prepared = await dispatch.review();
    strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
    strict_1.default.deepEqual(await j.written(), before, 'the rehearsal stayed');
    strict_1.default.deepEqual(await u.sides(s), [6, 0]);
    const key = (0, node_crypto_1.randomUUID)();
    await dispatch.confirm(prepared, key);
    await dispatch.confirm(prepared, key);
    strict_1.default.deepEqual(await u.sides(s), [2, 1], 'three parts and one unit left');
    strict_1.default.equal((await u.booked(v.bookingId)).state, 'inUse');
    // The same list with parts that are not there moves neither.
    const other = await ready();
    await world.create('custom_visit_lines', { line_number: '1', description: 'Straps', qty: '3' }, { parent: other.v.visit, item: u.item, take_from: other.s.from });
    const short = await j.job('dispatch', other.v.visit);
    const told = await short.review();
    strict_1.default.equal(told.grant, undefined, 'a yes was offered for parts that are short');
    strict_1.default.deepEqual(await u.sides(other.s), [1, 0]);
    strict_1.default.equal((await u.booked(other.v.bookingId)).state, 'confirmed');
});
(0, node_test_1.test)('a unit already out or already back is recorded as that, and no stock moves', async () => {
    const { s, v, delivery } = await ready();
    const out = await v.handOver();
    const late = await delivery.review();
    strict_1.default.equal(late.review.lines[0].outcome, 'alreadyOut');
    strict_1.default.equal(late.review.lines[0].stock, undefined);
    await delivery.confirm(late);
    strict_1.default.deepEqual(await u.sides(s), [0, 1], 'an already-out unit moved');
    await v.giveBack(out.revision);
    const pickup = await j.job('pickup', v.visit);
    await pickup.confirm(await pickup.review());
    strict_1.default.deepEqual(await u.sides(s), [1, 0], 'an already-back unit moved');
    strict_1.default.equal((await u.transfers(v.bookingId)).length, 4);
});
(0, node_test_1.test)('a unit kept elsewhere, or with other stock than the person read, is refused whole', async () => {
    const { s, v, delivery } = await ready();
    const prepared = await delivery.review();
    const elsewhere = await u.location('Another yard');
    await (0, arrange_js_1.openingStock)(world, u.item, elsewhere, '1');
    // The unit's page has no picker for its places in this fixture.
    const column = u.storage.relations.find((r) => r.relationId === unit_stock_fixture_js_1.UNIT_LINKS.location).relationColumn.physicalName;
    await admin.query(`UPDATE ${u.table('custom_equipment')} SET ${pg_1.default.escapeIdentifier(column)}=$1,revision=revision+1 WHERE record_id=$2`, [elsewhere, s.unit]);
    await refusedWhole(() => delivery.confirm(prepared), (0, delivered_unit_world_js_1.refusedBy)('stale', 'booking.stockReviewChanged'), 'the unit moved to another place since the review');
    strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
    // Read again, it names the other place, and only that one moves.
    await delivery.press();
    strict_1.default.equal(await u.onHand(elsewhere), 0);
    strict_1.default.deepEqual(await u.sides(s), [1, 1]);
});
(0, node_test_1.test)('a unit that is not in stock where it should be: nothing of the job, the hire or the stock stays', async () => {
    const from = await u.location('Empty yard');
    const unit = await u.unitOf(from, await u.location('Out'));
    const v = await u.confirmedVisit(unit);
    const delivery = await j.job('delivery', v.visit);
    const before = await delivery.revision();
    const prepared = await delivery.review();
    await refusedWhole(() => delivery.confirm(prepared), (error) => {
        (0, delivered_unit_world_js_1.refusedBy)('rule')(error);
        strict_1.default.match(error.details.message, /not in stock at the place it should leave from/u);
        return true;
    }, 'a unit that is not there');
    strict_1.default.equal(await delivery.revision(), before, 'the job was completed');
    strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
});
(0, node_test_1.test)('a unit still out on another booking is refused by the booking engine, and no stock moves', async () => {
    const { s, v, delivery } = await ready();
    await delivery.press();
    // The next hire of the same unit is confirmed for later and its time comes.
    const pickup = await j.job('pickup', v.visit);
    await pickup.press();
    const next = await u.confirmedVisit(s.unit);
    const job = await j.job('delivery', next.visit);
    const prepared = await job.review();
    await next.handOver();
    await refusedWhole(() => job.confirm(prepared), (0, delivered_unit_world_js_1.refusedBy)('stale'), 'a unit handed over meanwhile');
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
});
(0, node_test_1.test)('without the right to move that stock there is no yes, and one taken away after the review is refused whole', async () => {
    const { v, delivery } = await ready();
    const prepared = await delivery.review();
    const revoked = await admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
      WHERE permission_id=$1 AND revoked_at IS NULL`, [unit_stock_fixture_js_1.MOVE_PERMISSION]);
    strict_1.default.ok(revoked.rowCount, 'nothing to revoke');
    try {
        const told = await delivery.review();
        strict_1.default.equal(told.grant, undefined, 'a yes was offered without the right');
        strict_1.default.equal(told.review.lines[0].outcome, 'permission');
        strict_1.default.equal(told.review.lines[0].engineCode, 'booking.stockNotPermitted');
        await refusedWhole(() => delivery.confirm(prepared), (0, delivered_unit_world_js_1.refusedBy)('permission', 'booking.stockNotPermitted'), 'no right to move stock');
        strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
    }
    finally {
        await admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1`, [unit_stock_fixture_js_1.MOVE_PERMISSION]);
    }
});
(0, node_test_1.test)('a review that says nothing of the stock is not taken for one that does', async () => {
    const { delivery } = await ready();
    const prepared = await delivery.review();
    const [step] = prepared.input.linkedSteps;
    strict_1.default.ok(step.stock);
    const { stock: _stock, ...silent } = step;
    void _stock;
    await refusedWhole(() => delivery.confirm({
        ...prepared,
        input: { ...prepared.input, linkedSteps: [silent] },
    }), (error) => error instanceof Error, 'an altered confirmation');
});
(0, node_test_1.test)('the company of the job is the only one whose stock moves', async () => {
    const { v, delivery } = await ready();
    await delivery.press();
    const { rows } = await admin.query(`SELECT DISTINCT m.company_id::text AS company FROM platform.inventory_movement_facts m
       JOIN platform.inventory_document_grants g USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE g.reviewed#>>'{custody,bookingId}'=$1`, [v.bookingId]);
    strict_1.default.deepEqual(rows, [{ company: agent_world_js_1.COMPANY }]);
});
(0, node_test_1.test)('a job that is another company’s by then moves nothing of this one', async () => {
    const { s, v, delivery } = await ready();
    const other = (0, node_crypto_1.randomUUID)();
    await world.invoke('legal_entity_create', {
        recordId: other,
        relations: {},
        values: {
            [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Other company',
            [`${agent_world_js_1.NS}:field.legal_entity_code`]: `O-${other.slice(0, 8)}`,
            [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
            [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
        },
    });
    const prepared = await delivery.review();
    // FIXTURE: no page changes the company of a record; the engine does not
    // rely on that.
    const client = await admin.connect();
    const owner = async (company) => {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        await client.query(`UPDATE ${u.table('custom_delivery')} SET legal_entity_id=$1 WHERE record_id=$2`, [company, delivery.recordId]);
        await client.query('COMMIT');
    };
    try {
        await owner(other);
        await refusedWhole(() => delivery.confirm(prepared), (error) => error instanceof Error, 'the job of another company');
        // Nor is a yes offered to the other company for a booking of this one.
        const told = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), delivery.operationId, delivery.recordId, other));
        strict_1.default.equal(told.grant, undefined, 'a yes across two companies');
        strict_1.default.equal(told.review.lines[0].outcome, 'unavailable');
        strict_1.default.deepEqual(await u.sides(s), [1, 0]);
        strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
    }
    finally {
        client.release();
    }
});
(0, node_test_1.test)('0281: a trial approves its own movement and only then: not in an ordinary press, not for somebody else, and never kept', async () => {
    const s = await u.stockedUnit();
    const url = new URL(world.databaseUrl);
    const login = new pg_1.default.Pool({
        host: url.hostname,
        port: Number(url.port),
        database: url.pathname.slice(1),
        user: 'north_star_runtime',
        max: 1,
    });
    const before = await stockApprovals();
    let reached = 0;
    const attempt = (mode, given = {}) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, request_context_js_1.withTrustedRequestTransaction)(login, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (client) => {
        if (mode)
            await client.query('SELECT platform.begin_record_writer_attempt($1,$2)', [(0, node_crypto_1.randomUUID)(), mode]);
        await client.query("SELECT set_config('north_star.tried_unit_stock',$1,true)", [
            given.tried ??
                '{"custody":{"phase":"out"},"effectiveAt":null,"lines":[]}',
        ]);
        await client.query('SELECT platform.inventory_lock_document_grant($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', [
            (0, node_crypto_1.randomUUID)(),
            view.release.releaseId,
            view.pointer.fence,
            unit_stock_fixture_js_1.MOVE,
            agent_world_js_1.COMPANY,
            booking_rule_fixture_js_1.equipmentId,
            s.unit,
            1,
            'a'.repeat(64),
            given.channel ?? 'UI',
            given.human ?? view.principalId,
        ]);
        reached += 1;
    }, 'read committed'));
    try {
        for (const mode of [null, 'commit'])
            await strict_1.default.rejects(attempt(mode), /inventory\.documentApprovalRequired/u, 'stock was approved without a yes');
        for (const given of [
            { human: (0, node_crypto_1.randomUUID)() },
            { channel: 'AGENT' },
            { tried: '' },
            { tried: '{"lines":[]}' },
        ])
            await strict_1.default.rejects(attempt('rehearsal', given), /inventory\.documentApprovalRequired/u, `a trial approved ${JSON.stringify(given)}`);
        strict_1.default.equal(reached, 0);
        await strict_1.default.rejects(attempt('rehearsal'), /import\.rehearsalCannotCommit/u, 'an approval of a trial was kept');
        strict_1.default.equal(reached, 1, 'the trial could not try');
        strict_1.default.equal(await stockApprovals(), before);
    }
    finally {
        await login.end();
    }
});
/** Every approval of stock there is, spent or not. */
const stockApprovals = async () => (await admin.query('SELECT count(*)::text AS n FROM platform.inventory_document_grants')).rows[0].n;
(0, node_test_1.test)('a review without a yes leaves no approval to move stock, alone or in a list that is tried out', async () => {
    const { s, v, delivery } = await ready();
    await (0, arrange_js_1.openingStock)(world, u.item, s.from, '2');
    await world.create('custom_visit_lines', { line_number: '1', description: 'Straps', qty: '2' }, { parent: v.visit, item: u.item, take_from: s.from });
    const dispatch = await j.job('dispatch', v.visit);
    const units = async () => (await admin.query(`SELECT count(*)::text AS n FROM platform.inventory_document_grants WHERE reviewed ? 'custody'`)).rows[0].n;
    const [all, custody] = [await stockApprovals(), await units()];
    strict_1.default.ok((await delivery.review()).grant);
    strict_1.default.equal(await stockApprovals(), all, 'a review left an approval');
    strict_1.default.ok((await dispatch.review()).grant);
    strict_1.default.equal(await units(), custody, 'the trial of a list left an approval');
});
(0, node_test_1.test)('pressed late, the unit goes out and comes back when it really did: hire and stock carry the stated times, to the hour', async () => {
    const hour = 3_600_000;
    const at = (hours) => new Date(Date.now() - hours * hour).toISOString();
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const unit = await u.unitOf(from, out);
    await (0, arrange_js_1.openingStock)(world, u.item, from, '1', at(30));
    const visit = (await world.create('custom_visit', { name: 'Late' })).recordId;
    const press = async (verb, args) => (await world.invoke(`custom_visit_rental_${verb}`, {
        recordId: visit,
        expectedRevision: (await world.read('custom_visit', visit)).revision,
        arguments: args,
    })).capabilityResult;
    // FIXTURE: only the booking engine's clock is set back, while the hire is
    // held and confirmed: a hold cannot start in the past.
    const real = (await admin.query("SELECT pg_get_functiondef('north_star_internal.booking_now()'::regprocedure) AS sql")).rows[0].sql;
    await admin.query("CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT clock_timestamp()-interval '21 hours' $$");
    let held;
    try {
        held = await press('hold', {
            resourceId: unit,
            quantity: '1',
            interval: { kind: 'time', start: u.local(-20), end: u.local(6) },
        });
        await press('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
    }
    finally {
        await admin.query(real);
    }
    const instants = async (state) => (await admin.query(`SELECT to_char(h.effective_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS booking,
                to_char(max(m.effective_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS stock
           FROM platform.booking_history h
           JOIN platform.inventory_document_grants g ON g.reviewed#>>'{custody,bookingId}'=h.booking_id::text
            AND g.reviewed#>>'{custody,phase}'=$3
           JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(g.tenant_id,g.environment_id,g.company_id,g.transaction_id)
          WHERE h.booking_id=$1 AND h.after_fact->>'state'=$2 GROUP BY h.effective_at`, [held.bookingId, state, state === 'inUse' ? 'out' : 'back'])).rows;
    const delivery = await j.job('delivery', visit);
    const left = at(18);
    const plain = await delivery.review();
    strict_1.default.equal(plain.review.lines[0].moment.stated, null);
    strict_1.default.ok(plain.review.lines[0].moment.zone, 'the time has no zone');
    // Further back than this role lets a late record go: refused whole.
    await refusedWhole(async () => delivery.confirm(await delivery.review({ at: left, reason: null })), (0, delivered_unit_world_js_1.refusedBy)('refused', 'booking.backdateReasonRequired'), 'a late record without a note');
    await delivery.confirm(await delivery.review({ at: left, reason: 'Pressed at the office' }));
    strict_1.default.deepEqual(await instants('inUse'), [{ booking: left, stock: left }], 'the hire did not begin when the unit left');
    const pickup = await j.job('pickup', visit);
    const early = await pickup.review({ at: at(19), reason: 'Late' });
    strict_1.default.equal(early.grant, undefined, 'a yes for a return before it left');
    strict_1.default.equal(early.review.lines[0].engineCode, 'booking.inconsistentTimeline');
    const coming = await pickup.review({ at: at(-1), reason: 'Early' });
    strict_1.default.equal(coming.grant, undefined, 'a yes for a time still to come');
    const back = at(3);
    await pickup.confirm(await pickup.review({ at: back, reason: 'Late' }));
    strict_1.default.deepEqual(await instants('returned'), [
        { booking: back, stock: back },
    ]);
    strict_1.default.equal(Math.round((Date.parse(back) - Date.parse(left)) / hour), 15, 'fifteen hours of use, not the hours between the two presses');
    strict_1.default.deepEqual([await u.onHand(from), await u.onHand(out)], [1, 0]);
});
(0, node_test_1.test)('one connection is enough: the press asks for no second one while it holds locks', async () => {
    const { s, delivery } = await ready();
    const prepared = await delivery.review();
    await (0, pool_of_one_js_1.onPoolOfOne)('Complete with a unit', () => delivery.confirm(prepared));
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
    const jobs = [];
    for (let i = 0; i < 6; i += 1) {
        const one = await ready();
        jobs.push({ one, prepared: await one.delivery.review() });
    }
    await (0, pool_of_one_js_1.pressedTogether)('six deliveries at one moment', () => jobs.map(({ one, prepared: yes }) => one.delivery.confirm(yes)));
    for (const { one } of jobs)
        strict_1.default.deepEqual(await u.sides(one.s), [0, 1]);
});
(0, node_test_1.test)('two rounds hand over the same two units in opposite order at once: one wins whole, and nothing deadlocks', async () => {
    const start = await j.deadlocks();
    for (let round = 0; round < ROUNDS; round += 1) {
        const [a, b] = [await ready(), await ready()];
        const one = await j.job('round', { first: a.v.visit, second: b.v.visit });
        const other = await j.job('round', { first: b.v.visit, second: a.v.visit });
        const [yes, too] = [await one.review(), await other.review()];
        strict_1.default.equal(yes.review.lines.length, 2);
        const settled = await Promise.allSettled([
            one.confirm(yes),
            other.confirm(too),
        ]);
        strict_1.default.equal(settled.filter(({ status }) => status === 'fulfilled').length, 1, 'exactly one round hands both over');
        strict_1.default.deepEqual([await u.sides(a.s), await u.sides(b.s)], [
            [0, 1],
            [0, 1],
        ]);
        strict_1.default.equal((await u.transfers(a.v.bookingId)).length, 2);
        strict_1.default.equal((await u.transfers(b.v.bookingId)).length, 2);
    }
    strict_1.default.equal(await j.deadlocks(), start, 'a 40P01 was hidden');
});
(0, node_test_1.test)('one unit of a round that cannot leave keeps the other one too', async () => {
    const [a, b] = [await ready(), await ready()];
    const round = await j.job('round', { first: a.v.visit, second: b.v.visit });
    const prepared = await round.review();
    await b.v.handOver();
    await refusedWhole(() => round.confirm(prepared), (0, delivered_unit_world_js_1.refusedBy)('stale'), 'the second unit left meanwhile');
    strict_1.default.deepEqual(await u.sides(a.s), [1, 0], 'the first unit left alone');
});
(0, node_test_1.test)('undo goes by the booking: Return there brings the unit back, the job stays done and hands nothing over again', async () => {
    const { s, v, delivery } = await ready();
    const prepared = await delivery.review();
    const key = (0, node_crypto_1.randomUUID)();
    await delivery.confirm(prepared, key);
    const undo = () => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.readStepPostings(view, `${agent_world_js_1.NS}:entity.custom_delivery`, delivery.recordId));
    strict_1.default.deepEqual(await undo(), [
        {
            operationId: delivery.operationId,
            posted: [
                {
                    kind: 'handedOver',
                    entityId: `${agent_world_js_1.NS}:entity.custom_visit`,
                    recordId: v.visit,
                },
            ],
        },
    ]);
    const done = await delivery.revision();
    await v.giveBack((await u.booked(v.bookingId)).revision);
    strict_1.default.deepEqual(await u.sides(s), [1, 0]);
    strict_1.default.deepEqual(await undo(), [], 'it still says how to undo it');
    strict_1.default.equal(await delivery.revision(), done, 'the job was opened again');
    // The very press again is answered; a new one has no action to make.
    await delivery.confirm(prepared, key);
    await strict_1.default.rejects(delivery.confirm(prepared));
    strict_1.default.deepEqual(await u.sides(s), [1, 0], 'the unit went out twice');
    strict_1.default.equal((await u.transfers(v.bookingId)).length, 4);
});
(0, node_test_1.test)('another booked unit that this does not hand over is named', async () => {
    const { v, delivery } = await ready();
    const visit = await world.read('custom_visit', v.visit);
    const press = async (verb, args) => (await world.invoke(`custom_visit_spare_${verb}`, {
        recordId: v.visit,
        expectedRevision: visit.revision,
        arguments: args,
    })).capabilityResult;
    const spare = (0, node_crypto_1.randomUUID)();
    await world.invoke('item_create', {
        recordId: spare,
        values: {
            [`${agent_world_js_1.NS}:field.item_sku`]: `S-${spare.slice(0, 8)}`,
            [`${agent_world_js_1.NS}:field.item_name`]: 'Spare',
            [`${agent_world_js_1.NS}:field.item_description`]: null,
            [`${agent_world_js_1.NS}:field.item_base_unit`]: 'EA',
            [`${agent_world_js_1.NS}:field.item_price_cad`]: '25',
        },
        relations: {},
    });
    const held = await press('hold', {
        resourceId: spare,
        quantity: '1',
        interval: { kind: 'now', end: u.local(5) },
    });
    await press('confirm', {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
    });
    const [line] = (await delivery.review()).review.lines;
    strict_1.default.deepEqual(line.leaves, [
        { entityId: `${agent_world_js_1.NS}:entity.item`, recordId: spare },
    ]);
});
