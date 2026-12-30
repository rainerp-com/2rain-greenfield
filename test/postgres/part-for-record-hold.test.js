"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-390 (estimate 169 s)
/**
 * PART-FOR-JOB-1 on PostgreSQL: a part ordered for a record's line is held for
 * that line when its receipt is confirmed, never more than the line still
 * needs, and let go when the need goes. The table was worked out by hand:
 * held = min(arrived for the line, needed - taken - held before).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const refusal = async (work) => {
    try {
        return JSON.stringify(await work);
    }
    catch (error) {
        return String(error.message);
    }
};
(0, node_test_1.default)('PART-FOR-JOB-1: what arrives for a line is held for it and let go with the need', { timeout: 900_000 }, async (t) => {
    const authored = (0, part_for_record_designs_js_1.withOrderingFor)();
    await (0, postgres_js_1.withEphemeralPostgres)('part-for-record-hold', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'part-for-record-hold', connection, pool);
        try {
            await t.test('two jobs on one order, received in parts', async () => {
                const pump = await w.item('PUMP');
                const a = await w.job('Job A', [[pump, '4']]);
                const b = await w.job('Job B', [[pump, '3']]);
                const o = await w.order('Order AB', [
                    { item: pump, quantity: '4', for: a.lines[0] },
                    { item: pump, quantity: '5', for: b.lines[0] },
                    { item: pump, quantity: '2' },
                ]);
                const got = async () => [
                    await w.heldFor(a.lines[0]),
                    await w.heldFor(b.lines[0]),
                ];
                const receive = async (name, cells) => {
                    await w.receive(await w.arrival(name, o.recordId, cells.flatMap((quantity, k) => quantity === '0'
                        ? []
                        : [
                            {
                                item: pump,
                                quantity,
                                origin: o.lines[k],
                                cost: '12',
                            },
                        ])));
                    return got();
                };
                strict_1.default.deepEqual(await got(), [0, 0], 'held before anything came');
                // 1 of 4 for A; 5 for B, which needs 3; 2 for the shelf.
                strict_1.default.deepEqual(await receive('Truck 1', ['1', '5', '2']), [1, 3], 'a line holds something other than what came for it');
                strict_1.default.deepEqual(await receive('Truck 2', ['3', '0', '0']), [4, 3]);
                // On hand 11, held 7: a job that ordered nothing gets the 4 free.
                const other = await w.job('Job C', [[pump, '5']]);
                const slip = await w.takeSlip(other.recordId);
                strict_1.default.match(await refusal(w.tryTake(slip)), /reserv|held|available/iu, 'another job took a part that is held');
                strict_1.default.deepEqual(await got(), [4, 3]);
                // Job A takes its own 4: its hold is used up, B's stands.
                await w.confirmTake(await w.takeSlip(a.recordId));
                strict_1.default.deepEqual(await got(), [0, 3]);
            });
            await t.test('a lowered line gives up the rest', async () => {
                const seal = await w.item('SEAL');
                const j = await w.job('Lowered', [[seal, '6']]);
                const o = await w.order('Order L', [
                    { item: seal, quantity: '6', for: j.lines[0] },
                ]);
                await w.receive(await w.arrival('Truck L', o.recordId, [
                    { item: seal, quantity: '6', origin: o.lines[0], cost: '2' },
                ]));
                strict_1.default.equal(await w.heldFor(j.lines[0]), 6);
                await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'reopen');
                strict_1.default.equal(await w.heldFor(j.lines[0]), 6, 'going back to draft let the part go');
                await w.setNeeded(j.lines[0], '2');
                strict_1.default.equal(await w.heldFor(j.lines[0]), 2, 'a lowered line still holds what it no longer needs');
                // Raised again: nothing is taken back by itself.
                await w.setNeeded(j.lines[0], '5');
                strict_1.default.equal(await w.heldFor(j.lines[0]), 2);
                w.succeeded(await w.world.invoke(`${part_for_record_designs_js_1.JOB}_lines_archive`, {
                    recordId: j.lines[0],
                    expectedRevision: (await w.world.read(`${part_for_record_designs_js_1.JOB}_lines`, j.lines[0])).revision,
                }));
                strict_1.default.equal(await w.heldFor(j.lines[0]), 0, 'a removed line still holds its part');
            });
            await t.test('a cancelled job lets go, and gets no more', async () => {
                const belt = await w.item('BELT');
                const j = await w.job('Cancelled', [[belt, '5']]);
                const o = await w.order('Order X', [
                    { item: belt, quantity: '5', for: j.lines[0] },
                ]);
                const truck = (name, quantity) => w.arrival(name, o.recordId, [
                    { item: belt, quantity, origin: o.lines[0], cost: '7' },
                ]);
                await w.receive(await truck('Truck X1', '2'));
                strict_1.default.equal(await w.heldFor(j.lines[0]), 2);
                const late = await truck('Truck X2', '3');
                await w.move(part_for_record_designs_js_1.JOB, j.recordId, 'cancel');
                strict_1.default.equal(await w.heldFor(j.lines[0]), 0, 'a cancelled job still holds its part');
                await w.receive(late);
                strict_1.default.equal(await w.heldFor(j.lines[0]), 0, 'a part was held for a cancelled job');
                // All five are free: another job takes them.
                const next = await w.job('Next', [[belt, '5']]);
                await w.confirmTake(await w.takeSlip(next.recordId));
            });
            await t.test('another item or another place is not held', async () => {
                const [cap, lid] = [await w.item('CAP'), await w.item('LID')];
                const yard = await w.place('YARD');
                const j = await w.job('Mixed', [
                    [cap, '2'],
                    [cap, '2'],
                ]);
                const o = await w.order('Order M', [
                    { item: lid, quantity: '2', for: j.lines[0] },
                    { item: cap, quantity: '2', for: j.lines[1] },
                ]);
                await w.receive(await w.arrival('Truck M', o.recordId, [
                    { item: lid, quantity: '2', origin: o.lines[0], cost: '1' },
                    {
                        item: cap,
                        quantity: '2',
                        origin: o.lines[1],
                        cost: '1',
                        at: yard,
                    },
                ]));
                strict_1.default.deepEqual([await w.heldFor(j.lines[0]), await w.heldFor(j.lines[1])], [0, 0], 'something the line cannot take is held for it');
            });
            await t.test('cancel and receive at the same moment', async () => {
                const hose = await w.item('HOSE');
                const j = await w.job('Race', [[hose, '3']]);
                const o = await w.order('Order R', [
                    { item: hose, quantity: '3', for: j.lines[0] },
                ]);
                const truck = await w.arrival('Truck R', o.recordId, [
                    { item: hose, quantity: '3', origin: o.lines[0], cost: '4' },
                ]);
                // The receipt reads what it needs, then waits to write its stock;
                // the cancellation starts while it waits.
                const balance = w.table((0, part_for_record_designs_js_1.entity)('posted_stock_balance')).name;
                const blocker = await pool.connect();
                let cancelled = false;
                const waiting = async (n) => {
                    for (let i = 0; !cancelled; i += 1) {
                        const { rows } = await pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE datname = current_database() AND wait_event_type = 'Lock'`);
                        if (rows[0].n >= n)
                            return;
                        strict_1.default.ok(i < 400, 'the sessions never queued');
                        await (0, promises_1.setTimeout)(25);
                    }
                };
                let both = [];
                try {
                    await blocker.query('BEGIN');
                    await blocker.query(`LOCK TABLE ${balance} IN SHARE MODE`);
                    both = [w.receive(truck)];
                    await waiting(1);
                    both.push(w.move(part_for_record_designs_js_1.JOB, j.recordId, 'cancel').finally(() => {
                        cancelled = true;
                    }));
                    await waiting(2);
                    await blocker.query('COMMIT');
                }
                catch (error) {
                    await blocker.query('ROLLBACK').catch(() => undefined);
                    throw error;
                }
                finally {
                    blocker.release();
                    await Promise.allSettled(both);
                }
                await Promise.all(both);
                strict_1.default.equal(await w.heldFor(j.lines[0]), 0, 'a part stays held for a job cancelled at the same moment');
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
