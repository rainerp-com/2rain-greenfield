"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-276 (estimate 378 s)
/**
 * UNIT-STOCK-1 slice 1 (ruling K1): the confirmed Hand over of a bookable unit
 * that is also stock moves it from its location to its "out" location, and the
 * confirmed Return brings it back, each in the one transaction that changes the
 * booking. Fixture release: test/helpers/unit-stock-fixture.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const ROUNDS = 20;
let world;
let admin;
let finish;
let running;
let item;
let storage;
let booked;
let confirmedVisit;
let local;
let location;
let onHand;
let review;
let sides;
let stockedUnit;
let table;
let transfers;
let unitOf;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('unit-stock-custody', async (worlds) => {
            const own = await worlds.fresh('unit-stock', (0, unit_stock_fixture_js_1.unitStockRelease)());
            world = own;
            admin = new pg_1.default.Pool({ connectionString: own.databaseUrl });
            try {
                ({
                    booked,
                    confirmedVisit,
                    item,
                    local,
                    location,
                    onHand,
                    review,
                    sides,
                    stockedUnit,
                    storage,
                    table,
                    transfers,
                    unitOf,
                } = await (0, unit_stock_world_js_1.unitStockWorld)(own, admin));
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
/**
 * What a linked step, an import or a direct call does: the booking engine
 * alone, with a genuine approval.
 */
const alone = async (v, operationId, revision) => {
    const scope = (await admin.query('SELECT tenant_id AS t,environment_id AS e,release_id AS r,fence::text AS f FROM platform.active_release_pointers LIMIT 1')).rows[0];
    const principal = (await admin.query('SELECT principal_id AS p FROM platform.booking_approval_grants LIMIT 1')).rows[0].p;
    const epoch = (await admin.query('SELECT policy_version::text AS v FROM platform.current_policy_epochs WHERE (tenant_id,environment_id)=($1,$2)', [scope.t, scope.e])).rows[0].v;
    const [grant, key, request] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
    const visit = await world.read('custom_visit', v.visit);
    const input = {
        recordId: v.visit,
        expectedOwnerRevision: visit.revision,
        bookingId: v.bookingId,
        bookingRevision: revision,
        expectedRevision: revision,
        reason: null,
    };
    const client = await admin.connect();
    try {
        await client.query('BEGIN');
        for (const [name, value] of [
            ['tenant_id', scope.t],
            ['environment_id', scope.e],
            ['principal_id', principal],
            ['request_id', request],
        ])
            await client.query('SELECT set_config($1,$2,true)', [
                `north_star.${name}`,
                value,
            ]);
        await client.query('SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)', [
            grant,
            scope.t,
            scope.e,
            principal,
            principal,
            scope.r,
            scope.f,
            operationId,
            key,
            input,
            'UI',
        ]);
        const { rows } = await client.query('SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS a', [
            scope.r,
            scope.f,
            operationId,
            key,
            input,
            {
                executionPrincipal: { kind: 'HUMAN', principalId: principal },
                initiatingHumanId: principal,
                approvingHumanId: principal,
                approvalGrantId: grant,
                requestId: request,
                channel: 'UI',
                policyVersion: 'northstar.current-policy/' + epoch,
            },
        ]);
        strict_1.default.equal(rows[0].a.state, operationId === unit_stock_fixture_js_1.START ? 'inUse' : 'returned', JSON.stringify(rows[0]));
        await client.query('COMMIT');
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
};
/** One change no person or service can make, to test a check; never kept. */
async function asOwner(run) {
    const client = await admin.connect();
    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        await run(client);
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
}
(0, node_test_1.test)('a hand-over moves the unit to its out location; the return brings it back to where it left, whatever its fields say now', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    strict_1.default.deepEqual(await sides(s), [1, 0]);
    const out = await v.handOver();
    strict_1.default.equal(out.state, 'inUse');
    strict_1.default.deepEqual(await sides(s), [0, 1], 'the hand-over moved no stock');
    strict_1.default.deepEqual(await transfers(v.bookingId), [
        { phase: 'out', effect: 'transferOut', location: s.from },
        { phase: 'out', effect: 'transferIn', location: s.out },
    ]);
    // The unit's own locations are edited while it is out.
    const elsewhere = await location('Another yard');
    const named = storage.relations.find((r) => r.relationId === unit_stock_fixture_js_1.UNIT_LINKS.location).relationColumn.physicalName;
    const moved = await admin.query(`UPDATE ${table('custom_equipment')} SET ${pg_1.default.escapeIdentifier(named)}=$1,revision=revision+1 WHERE record_id=$2`, [elsewhere, s.unit]);
    strict_1.default.equal(moved.rowCount, 1);
    const back = await v.giveBack(out.revision);
    strict_1.default.equal(back.state, 'returned');
    strict_1.default.equal(await onHand(elsewhere), 0, 'the return landed at the location the unit names now');
    strict_1.default.deepEqual(await sides(s), [1, 0], 'the return lands where it left');
});
(0, node_test_1.test)('the same request twice, at once and after the unit was edited, is one pair of movements and one answer', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    const key = (0, node_crypto_1.randomUUID)();
    const settled = await Promise.allSettled([v.handOver(key), v.handOver(key)]);
    const answers = settled.flatMap((r) => r.status === 'fulfilled' ? [r.value] : []);
    for (const r of settled)
        if (r.status === 'rejected')
            throw r.reason;
    await world.invoke('custom_equipment_update', {
        recordId: s.unit,
        expectedRevision: (await world.read('custom_equipment', s.unit)).revision,
        patch: { [`${agent_world_js_1.NS}:field.custom_equipment_name`]: 'Renamed' },
    });
    answers.push(await v.handOver(key));
    for (const answer of answers)
        strict_1.default.deepEqual(answer, answers[0]);
    strict_1.default.equal((await transfers(v.bookingId)).length, 2, 'a retried hand-over must keep one pair of movements');
    strict_1.default.deepEqual(await sides(s), [0, 1]);
    // The return's retry, after the booking closed.
    const returnKey = (0, node_crypto_1.randomUUID)();
    const back = await v.giveBack(answers[0].revision, returnKey);
    strict_1.default.deepEqual(await v.giveBack(answers[0].revision, returnKey), back);
    strict_1.default.equal((await transfers(v.bookingId)).length, 4);
    strict_1.default.deepEqual(await sides(s), [1, 0]);
});
(0, node_test_1.test)('a unit already out is not handed over again, and a unit not out is not returned; both in words, neither moves stock', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    await strict_1.default.rejects(v.giveBack(v.revision), {
        message: 'booking.invalidState',
    });
    strict_1.default.deepEqual(await sides(s), [1, 0], 'a refused return moved stock');
    const out = await v.handOver();
    await strict_1.default.rejects(v.handOver((0, node_crypto_1.randomUUID)(), out.revision), { message: 'booking.invalidStart' }, 'a second hand-over of a unit already out');
    strict_1.default.deepEqual(await sides(s), [0, 1], 'a refused booking moved stock');
    strict_1.default.equal((await transfers(v.bookingId)).length, 2);
});
(0, node_test_1.test)('a unit that is not in stock where it should be stays booked and unspent; nothing is half done', async () => {
    const from = await location('Empty yard');
    const out = await location('Out');
    const unit = await unitOf(from, out);
    const v = await confirmedVisit(unit);
    const key = (0, node_crypto_1.randomUUID)();
    await strict_1.default.rejects(v.handOver(key), { code: 'INVENTORY_STOCK_NEGATIVE' });
    strict_1.default.deepEqual(await booked(v.bookingId), { state: 'confirmed', revision: v.revision }, 'a stock refusal left the unit handed over');
    const spent = await admin.query(`SELECT (SELECT count(*)::int FROM platform.booking_approval_grants WHERE request_key=$1 AND consumed) AS booking,
            (SELECT count(*)::int FROM platform.inventory_document_grants WHERE reviewed#>>'{custody,requestKey}'=$1::text AND consumed_at IS NOT NULL) AS stock`, [key]);
    strict_1.default.deepEqual(spent.rows, [{ booking: 0, stock: 0 }]);
    // The stock arrives; the same person presses again.
    await (0, arrange_js_1.openingStock)(world, item, from, '1');
    strict_1.default.equal((await v.handOver()).state, 'inUse');
    strict_1.default.equal(await onHand(out), 1);
});
(0, node_test_1.test)("a stated hand-over time is the stock movement's own time", async () => {
    // Stock keeps milliseconds and a booking microseconds; a caller may state
    // either, or neither, or a wall time with its offset. Both halves then carry
    // the same instant.
    const wall = (at) => new Date(Date.parse(at) + 330 * 60_000).toISOString();
    for (const [form, whole] of [
        [(at) => at],
        [(at) => at.replace('Z', '456Z')],
        [(at) => wall(at).replace('Z', '+05:30')],
        [(at) => wall(at).replace('Z', '456+05:30')],
        [(at) => at.replace('.000Z', 'Z'), true],
    ]) {
        const s = await stockedUnit();
        const v = await confirmedVisit(s.unit);
        // The last form has no fraction: its whole second must follow the booking.
        await new Promise((resolve) => setTimeout(resolve, 1_100));
        const now = new Date();
        if (whole)
            now.setUTCMilliseconds(0);
        const expected = now.toISOString();
        const stated = form(expected);
        await v.press('start', {
            bookingId: v.bookingId,
            bookingRevision: v.revision,
            effectiveAt: stated,
            reason: 'Written down a moment later',
        });
        const { rows } = await admin.query(`SELECT DISTINCT m.effective_at AS at, h.effective_at AS booking, m.effective_at=h.effective_at AS same FROM platform.inventory_document_grants g
       JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,transaction_id)
       JOIN platform.booking_history h ON h.booking_id=$1::text::uuid AND h.after_fact->>'state'='inUse'
      WHERE g.reviewed#>>'{custody,bookingId}'=$1::text`, [v.bookingId]);
        strict_1.default.deepEqual(rows.map((r) => [r.at.toISOString(), r.booking.toISOString(), r.same]), [[expected, expected, true]], stated);
    }
});
(0, node_test_1.test)('a unit that went out before its role was linked to stock can still be returned, and moves none', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    const pairing = (state) => admin.query(`ALTER TABLE platform.booking_history ${state} TRIGGER booking_stock_paired`);
    await pairing('DISABLE');
    try {
        await alone(v, unit_stock_fixture_js_1.START, v.revision);
    }
    finally {
        await pairing('ENABLE');
    }
    const out = await booked(v.bookingId);
    strict_1.default.equal(out.state, 'inUse');
    // The one case a review truly describes as moving no stock.
    strict_1.default.equal(await review(v.visit, 'return', v.bookingId), null);
    strict_1.default.equal((await v.giveBack(out.revision)).state, 'returned');
    strict_1.default.deepEqual(await sides(s), [1, 0]);
    strict_1.default.deepEqual(await transfers(v.bookingId), []);
});
(0, node_test_1.test)("a transfer in another company, of another unit or for another booking is not this booking's", async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    await v.handOver();
    const matches = async (forged) => (await admin.query(`SELECT north_star_internal.booking_stock_matches(
           jsonb_populate_record(g,$2::jsonb),h,'out') AS ok
           FROM platform.inventory_document_grants g JOIN platform.booking_history h
             ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}' AND h.after_fact->>'state'='inUse'
          WHERE g.consumed_at IS NOT NULL AND h.booking_id=$1`, [v.bookingId, forged])).rows[0].ok;
    strict_1.default.equal(await matches({}), true);
    for (const column of ['company_id', 'source_record_id', 'principal_id'])
        strict_1.default.equal(await matches({ [column]: (0, node_crypto_1.randomUUID)() }), false, `a transfer with another ${column} was taken for this booking's`);
    // The unit's company and the booking record's company are each compared:
    // one of them alone moved to another company is enough to refuse.
    for (const [table, key] of [
        ['booking_resources', 'resource_key'],
        ['booking_owner_cursors', 'owner_key'],
    ])
        await asOwner(async (client) => {
            const moved = await client.query(`UPDATE platform.${table} SET company_id=$1 WHERE ${key}=
           (SELECT ${key} FROM platform.booking_commitments WHERE booking_id=$2)`, [(0, node_crypto_1.randomUUID)(), v.bookingId]);
            strict_1.default.equal(moved.rowCount, 1);
            const { rows } = await client.query(`SELECT north_star_internal.booking_stock_matches(g,h,'out') AS ok
           FROM platform.inventory_document_grants g JOIN platform.booking_history h
             ON h.booking_id::text=g.reviewed#>>'{custody,bookingId}' AND h.after_fact->>'state'='inUse'
          WHERE g.consumed_at IS NOT NULL AND h.booking_id=$1`, [v.bookingId]);
            strict_1.default.deepEqual(rows, [{ ok: false }], `a transfer was taken while ${table} named another company`);
        });
});
(0, node_test_1.test)("the hand-over's reviewed line is the unit's own item and locations, asked again by the database", async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    await v.handOver();
    const declared = async (change) => (await admin.query(`SELECT north_star_internal.inventory_custody_declared(jsonb_populate_record(g,jsonb_build_object('reviewed',
           jsonb_set(g.reviewed,'{lines,0}',g.reviewed#>'{lines,0}'||$2::jsonb)))) AS ok
           FROM platform.inventory_document_grants g WHERE g.consumed_at IS NOT NULL AND g.reviewed#>>'{custody,bookingId}'=$1`, [v.bookingId, change])).rows[0].ok;
    strict_1.default.equal(await declared({}), true);
    for (const field of ['itemId', 'fromLocationId', 'toLocationId'])
        strict_1.default.equal(await declared({ [field]: (0, node_crypto_1.randomUUID)() }), false, `a line with another ${field} was taken for the unit's own`);
});
(0, node_test_1.test)('no other door commits half of it: a booking event without its transfer', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    await strict_1.default.rejects(alone(v, unit_stock_fixture_js_1.START, v.revision), { message: 'booking.stockTransferRequired' }, 'a hand-over that moved no stock was committed');
    strict_1.default.equal((await booked(v.bookingId)).state, 'confirmed');
    const out = await v.handOver();
    await strict_1.default.rejects(alone(v, unit_stock_fixture_js_1.RETURN, out.revision), { message: 'booking.stockTransferRequired' }, 'a return that moved no stock was committed');
    strict_1.default.deepEqual(await sides(s), [0, 1]);
});
(0, node_test_1.test)('a transfer whose booking event is missing cannot commit, though its receipt, audit and movements are all genuine', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    await v.handOver();
    // The same grant is spent again under its own genuine receipt; the only
    // difference between the two runs is the booking event.
    const spend = (event) => asOwner(async (client) => {
        const { rows } = await client.query(`DELETE FROM platform.inventory_document_grants g WHERE g.consumed_at IS NOT NULL
           AND g.reviewed#>>'{custody,bookingId}'=$1 RETURNING to_jsonb(g) AS g`, [v.bookingId]);
        strict_1.default.equal(rows.length, 1);
        if (event === 'dropped')
            strict_1.default.equal((await client.query("DELETE FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='inUse'", [v.bookingId])).rowCount, 1);
        await client.query("SET LOCAL session_replication_role='origin'");
        const grant = rows[0].g;
        await client.query(`INSERT INTO platform.inventory_document_grants
         SELECT (jsonb_populate_record(NULL::platform.inventory_document_grants,$1::jsonb||
           '{"invocation_id":null,"transaction_id":null,"consumed_at":null}')).*`, [grant]);
        await client.query('UPDATE platform.inventory_document_grants SET consumed_at=$2,invocation_id=$3,transaction_id=$4 WHERE grant_id=$1', [
            grant.grant_id,
            grant.consumed_at,
            grant.invocation_id,
            grant.transaction_id,
        ]);
        await client.query('SET CONSTRAINTS ALL IMMEDIATE');
    });
    await spend('kept');
    await strict_1.default.rejects(spend('dropped'), { message: 'inventory.documentIncomplete' }, 'a transfer without its booking event was accepted');
});
(0, node_test_1.test)('handing over needs the stock permission as well as the hand-over permission', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    const revoked = await admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
      WHERE permission_id=$1 AND revoked_at IS NULL RETURNING role_id`, [unit_stock_fixture_js_1.MOVE_PERMISSION]);
    strict_1.default.ok(revoked.rowCount, `no role held ${unit_stock_fixture_js_1.MOVE_PERMISSION}`);
    await strict_1.default.rejects(v.handOver(), { message: 'booking.stockNotPermitted' }, 'a person without the stock permission moved stock');
    strict_1.default.deepEqual(await sides(s), [1, 0]);
    strict_1.default.equal((await booked(v.bookingId)).state, 'confirmed');
    await admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1 AND role_id=ANY($2)`, [unit_stock_fixture_js_1.MOVE_PERMISSION, revoked.rows.map((r) => r.role_id)]);
    strict_1.default.equal((await v.handOver()).state, 'inUse');
    // The stock operation is never a button of its own.
    await strict_1.default.rejects(world.invoke(unit_stock_fixture_js_1.MOVE.split(':operation.')[1], {
        recordId: s.unit,
        expectedRevision: 1,
        arguments: { company: agent_world_js_1.COMPANY, lineSetDigest: '0'.repeat(64) },
    }));
    strict_1.default.deepEqual(await sides(s), [0, 1]);
});
(0, node_test_1.test)('a booking lock that never frees is "try again" with nothing changed', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    const holder = await admin.connect();
    try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM platform.booking_resources WHERE record_id=$1 FOR UPDATE', [s.unit]);
        await strict_1.default.rejects(v.handOver(), { message: 'booking.tryAgain' });
    }
    finally {
        await holder.query('ROLLBACK');
        holder.release();
    }
    strict_1.default.deepEqual(await sides(s), [1, 0]);
    strict_1.default.deepEqual(await booked(v.bookingId), {
        state: 'confirmed',
        revision: v.revision,
    });
    strict_1.default.equal((await v.handOver()).state, 'inUse');
});
(0, node_test_1.test)('a booking whose endpoints changed under the locks is "try again" with nothing changed', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    // The engine raises exactly this when its lock set moved during discovery.
    await admin.query(`CREATE FUNCTION public.unit_stock_moved() RETURNS trigger LANGUAGE plpgsql AS
    $$BEGIN RAISE EXCEPTION 'booking.endpointChanged' USING ERRCODE='40001'; END$$`);
    await admin.query('CREATE TRIGGER unit_stock_moved BEFORE INSERT ON platform.booking_history FOR EACH ROW EXECUTE FUNCTION public.unit_stock_moved()');
    try {
        await strict_1.default.rejects(v.handOver(), { message: 'booking.tryAgain' });
    }
    finally {
        await admin.query('DROP FUNCTION public.unit_stock_moved() CASCADE');
    }
    strict_1.default.deepEqual(await sides(s), [1, 0]);
    strict_1.default.equal((await booked(v.bookingId)).state, 'confirmed');
    strict_1.default.equal((await v.handOver()).state, 'inUse');
});
(0, node_test_1.test)('a company whose stock is in its books takes the hand-over and the return, each with one neutral decision and no journal line', async () => {
    const s = await stockedUnit();
    const v = await confirmedVisit(s.unit);
    const journals = async () => (await admin.query(`SELECT 1 FROM platform.ledger_entries WHERE source_type_id='northstar.stock:transaction'`)).rowCount;
    // Only the enrolment row is under test, so of the ledger behind it there is
    // only the day its books start, which a company cannot enrol without
    // (unit-stock-books.test.ts proves the money, with a whole one).
    const enrolment = async (sql) => {
        const client = await admin.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            await client.query(sql, [agent_world_js_1.COMPANY]);
            await client.query('COMMIT');
        }
        finally {
            client.release();
        }
    };
    await enrolment(`INSERT INTO platform.stock_accounting_companies(tenant_id,environment_id,company_id,asset_account,clearing_account,release_id)
     SELECT tenant_id,environment_id,$1,gen_random_uuid(),gen_random_uuid(),release_id FROM platform.active_release_pointers`);
    try {
        await enrolment(`INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start)
       SELECT tenant_id,environment_id,$1,'2020-01-01' FROM platform.active_release_pointers`);
        const out = await v.handOver();
        strict_1.default.deepEqual(await sides(s), [0, 1]);
        strict_1.default.equal((await v.giveBack(out.revision)).state, 'returned');
        const { rows } = await admin.query(`SELECT g.reviewed#>>'{custody,phase}' AS phase,o.disposition AS decided
         FROM platform.inventory_document_grants g JOIN platform.stock_accounting_outcomes o
           USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE g.reviewed#>>'{custody,bookingId}'=$1 ORDER BY 1`, [v.bookingId]);
        strict_1.default.deepEqual(rows, [
            { phase: 'back', decided: 'neutralTransfer' },
            { phase: 'out', decided: 'neutralTransfer' },
        ]);
        strict_1.default.equal(await journals(), 0);
    }
    finally {
        for (const table of ['outcomes', 'obligations'])
            await enrolment(`DELETE FROM platform.stock_accounting_${table} WHERE company_id=$1`);
        await enrolment('DELETE FROM platform.stock_accounting_companies WHERE company_id=$1');
        await enrolment('DELETE FROM platform.ledger_companies WHERE company_id=$1');
    }
    strict_1.default.deepEqual(await sides(s), [1, 0]);
});
const deadlocks = async () => Number((await admin.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()')).rows[0].n);
(0, node_test_1.test)(`hand-over against a Hold on the same unit, ${String(ROUNDS)} rounds: both finish, no deadlock`, async () => {
    const start = await deadlocks();
    for (let round = 0; round < ROUNDS; round += 1) {
        const s = await stockedUnit();
        const v = await confirmedVisit(s.unit);
        const next = await world.create('custom_visit', { name: 'Next' });
        const [out, hold] = await Promise.allSettled([
            v.handOver(),
            world.invoke('custom_visit_rental_hold', {
                recordId: next.recordId,
                expectedRevision: next.revision,
                arguments: {
                    resourceId: s.unit,
                    quantity: '1',
                    interval: { kind: 'time', start: local(30), end: local(36) },
                },
            }),
        ]);
        strict_1.default.equal(out.status, 'fulfilled', String(out.reason));
        strict_1.default.equal(hold.status, 'fulfilled', String(hold.reason));
        strict_1.default.deepEqual(await sides(s), [0, 1]);
    }
    strict_1.default.equal(await deadlocks(), start, 'a 40P01 was hidden by a retry');
});
(0, node_test_1.test)(`hand-over against a stock count of the same item and location, ${String(ROUNDS)} rounds: stock stays whole, no deadlock`, async (t) => {
    const start = await deadlocks();
    let counted = 0;
    for (let round = 0; round < ROUNDS; round += 1) {
        const s = await stockedUnit();
        const v = await confirmedVisit(s.unit);
        const count = await world.create('stock_count', {
            kind: `${agent_world_js_1.NS}:option.stock_count_kind_initial`,
            state: `${agent_world_js_1.NS}:option.stock_count_state_draft`,
            location_id: s.from,
            counted_at: new Date().toISOString(),
            reason_code: 'PHYSICAL_COUNT',
            reason_narrative: 'Raced by a hand-over',
            count_type: `${agent_world_js_1.NS}:option.stock_count_count_type_cycle`,
            counting_mode: `${agent_world_js_1.NS}:option.stock_count_counting_mode_open`,
        });
        const step = async (action) => world.invoke(`stock_count_${action}`, {
            recordId: count.recordId,
            expectedRevision: (await world.read('stock_count', count.recordId))
                .revision,
        });
        await step('start');
        const line = (await world.list(`${agent_world_js_1.NS}:query.stock_count_line_list`, {
            parentScope: {
                recordId: count.recordId,
                relationId: `${agent_world_js_1.NS}:relation.stock_count_line_session`,
            },
        }))[0];
        // The person finds two on the shelf: the count adds one.
        await world.invoke('stock_count_line_update', {
            recordId: line.recordId,
            expectedRevision: line.revision,
            patch: { [`${agent_world_js_1.NS}:field.stock_count_line_physical_quantity`]: '2' },
        });
        await step('review');
        const [out, posted] = await Promise.allSettled([
            v.handOver(),
            step('post'),
        ]);
        strict_1.default.equal(out.status, 'fulfilled', String(out.reason));
        // A count that lost the race refuses as stale; it never posts over it.
        if (posted.status === 'fulfilled')
            counted += 1;
        else
            strict_1.default.match(String(posted.reason.code), /^INVENTORY_/u, String(posted.reason));
        strict_1.default.deepEqual(await sides(s), [
            posted.status === 'fulfilled' ? 1 : 0,
            1,
        ]);
    }
    strict_1.default.equal(await deadlocks(), start, 'a 40P01 was hidden by a retry');
    t.diagnostic(`${String(counted)} of ${String(ROUNDS)} counts posted first`);
});
(0, node_test_1.test)('the operator reconciliation finds nothing wrong with units that went out and came back', async () => {
    const { rows } = await admin.query('SELECT tenant_id AS t,environment_id AS e,principal_id AS p FROM platform.inventory_document_grants WHERE consumed_at IS NOT NULL LIMIT 1');
    const { t, e, p } = rows[0];
    const url = new URL(world.databaseUrl);
    url.username = 'north_star_runtime';
    const { stdout } = await (0, node_util_1.promisify)(node_child_process_1.execFile)(process.execPath, ['--import', 'tsx', 'scripts/reconcile-inventory.ts', t, e, p, agent_world_js_1.COMPANY], {
        env: { ...process.env, DATABASE_URL: url.href },
        maxBuffer: 64 * 1024 * 1024,
    }).catch((error) => {
        if (!error.stdout)
            throw error;
        return { stdout: error.stdout };
    });
    const report = JSON.parse(stdout.trim().split('\n').at(-1));
    const wrong = report.arms.flatMap((arm) => arm.findings.filter((finding) => finding.severity === 'discrepant'));
    strict_1.default.deepEqual(wrong, [], JSON.stringify(wrong).slice(0, 2_000));
    // The reconciler's subject is the stock transaction's line.
    const parent = storage.relations.find((r) => r.relationId === `${agent_world_js_1.NS}:relation.inventory_transaction_line_transaction`).relationColumn.physicalName;
    const posted = await admin.query(`SELECT l.record_id::text AS id FROM ${table('inventory_transaction_line')} l
       JOIN platform.inventory_document_grants g ON g.transaction_id=l.${pg_1.default.escapeIdentifier(parent)}
      WHERE g.consumed_at IS NOT NULL AND g.reviewed ? 'custody'`);
    const documents = report.arms.find((arm) => arm.armId === 'sourceDocuments');
    strict_1.default.equal(documents?.outcome, 'consistent');
    strict_1.default.ok(posted.rows.length > 0);
    for (const { id } of posted.rows)
        strict_1.default.ok(documents.consistentSubjectIds.includes(id), id);
});
