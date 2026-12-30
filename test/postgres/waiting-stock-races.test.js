"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-377 (estimate 150 s)
/**
 * WAITING-STOCK-1 on PostgreSQL with two connections in a forced order: two
 * arrivals of one item, an arrival beside a cancelled record, and two records
 * that let go what the other waits for. Nothing is held twice, nothing for a
 * record that ended, and neither person is refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const two_sessions_js_1 = require("../helpers/two-sessions.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
(0, node_test_1.default)('WAITING-STOCK-1: two people free the same stock at one moment', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('waiting-stock-races', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, part_for_record_designs_js_1.withWaits)((0, part_for_record_designs_js_1.withOrderingFor)()), 'waiting-stock-races', connection, pool);
        const { bring, held, truck } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        const { inOrder, deadlocks: ended } = (0, two_sessions_js_1.twoSessions)(pool);
        const RESERVATION = w.table((0, part_for_record_designs_js_1.entity)('reservation')).name;
        const BALANCE = w.table((0, part_for_record_designs_js_1.entity)('posted_stock_balance')).name;
        try {
            await t.test('two arrivals', async () => {
                const seal = await w.item('SEAL');
                const k = await w.job('K', [[seal, '4']], true);
                const l = await w.job('L', [[seal, '4']], true);
                const [a, b] = [await truck(seal, '3'), await truck(seal, '3')];
                const queued = await inOrder(RESERVATION, () => w.receive(a), 
                // What a person sees of a receipt posted in between: the cost
                // changed, look again. As before; they confirm it again.
                () => w.receive(b).catch((error) => {
                    strict_1.default.equal(error.code, 'INVENTORY_DOCUMENT_REVIEW_CHANGED');
                    return w.receive(b);
                }));
                strict_1.default.ok(queued.includes('advisory'), `the second arrival does not wait for the stock: ${queued.join()}`);
                strict_1.default.deepEqual(await held(k, l), [4, 2], 'two arrivals at one moment held other than 6 in all, oldest first');
            });
            await t.test('the oldest is cancelled meanwhile', async () => {
                const belt = await w.item('BELT');
                const k = await w.job('Ends', [[belt, '4']]);
                const l = await w.job('Stays', [[belt, '4']]);
                const a = await truck(belt, '6');
                await inOrder(
                // The cancellation has its row and stops at its evidence.
                'platform.trust_business_change_documents', () => w.move(part_for_record_designs_js_1.JOB, k.recordId, 'cancel'), () => w.receive(a));
                strict_1.default.deepEqual(await held(k, l), [0, 4], 'free stock was held for a record that had just ended');
            });
            await t.test('two records let go at one moment', async () => {
                const [cap, nut] = [await w.item('CAP'), await w.item('NUT')];
                const one = await w.job('One', [
                    [cap, '2'],
                    [nut, '2'],
                ]);
                const two = await w.job('Two', [
                    [nut, '2'],
                    [cap, '2'],
                ]);
                // One holds the caps and waits for nuts; Two the other way round.
                await bring(cap, '2');
                await bring(nut, '2');
                strict_1.default.equal(await w.letGo(one.lines[1]), 1);
                const now = async () => [
                    await w.heldFor(one.lines[0]),
                    await w.heldFor(one.lines[1]),
                    await w.heldFor(two.lines[0]),
                    await w.heldFor(two.lines[1]),
                ];
                strict_1.default.deepEqual(await now(), [2, 0, 2, 0]);
                await inOrder(RESERVATION, () => w.move(part_for_record_designs_js_1.JOB, one.recordId, 'cancel'), () => w.move(part_for_record_designs_js_1.JOB, two.recordId, 'cancel'));
                strict_1.default.deepEqual(await now(), [0, 0, 0, 0], 'a cancelled record holds what the other let go');
            });
            await t.test('an arrival and a cancel lock crosswise', async () => {
                const [ring, rod] = [await w.item('RING'), await w.item('ROD')];
                /** A job with a chosen ID: records are locked in the order of theirs. */
                const job = async (first, name, parts) => {
                    const id = first + (0, node_crypto_1.randomUUID)().slice(1);
                    await w.world.create(part_for_record_designs_js_1.JOB, { name }, { customer: w.customer, location: w.main }, id);
                    const lines = [];
                    for (const [k, product] of parts.entries())
                        lines.push((await w.world.create(`${part_for_record_designs_js_1.JOB}_lines`, {
                            line_number: String(k + 1),
                            description: 'Part',
                            needed: '2',
                        }, { parent: id, product })).recordId);
                    await w.move(part_for_record_designs_js_1.JOB, id, 'open');
                    return { recordId: id, lines };
                };
                const k = await job('f', 'Holds rings', [ring, rod]);
                await bring(ring, '2');
                const l = await job('0', 'Waits for both', [ring, rod]);
                // Enough for both, so the arrival locks both.
                const rods = await truck(rod, '4');
                // The cancel has K and wants L, for its rings; the arrival has L
                // and wants K, which waits for rods. PostgreSQL ends one of them.
                const before = await ended();
                await inOrder(RESERVATION, () => w.move(part_for_record_designs_js_1.JOB, k.recordId, 'cancel'), () => w.receive(rods));
                for (let i = 0; i < 100 && (await ended()) === before; i += 1)
                    await (0, promises_1.setTimeout)(50);
                strict_1.default.equal(await ended(), before + 1, 'the two never met');
                const now = async (id) => w.heldFor(id);
                strict_1.default.deepEqual([
                    await now(k.lines[0]),
                    await now(k.lines[1]),
                    await now(l.lines[0]),
                    await now(l.lines[1]),
                ], [0, 0, 2, 2], 'an arrival or a cancel was lost in a deadlock');
            });
            await t.test('an arrival beside a cancellation of its line', async () => {
                const hub = await w.item('HUB');
                const k = await w.job('Late end', [[hub, '3']]);
                const l = await w.job('Next one', [[hub, '3']]);
                const a = await truck(hub, '3');
                // The arrival is writing; the cancellation then lets go again.
                await inOrder(BALANCE, () => w.receive(a), () => w.move(part_for_record_designs_js_1.JOB, k.recordId, 'cancel'));
                strict_1.default.deepEqual(await held(k, l), [0, 3], 'what the cancelled record had just got stayed with it');
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
