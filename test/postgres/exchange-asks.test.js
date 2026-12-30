"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-651 (estimate 290 s)
/**
 * EXCHANGE-ASKS-1 on a database: an exchange asks for one of the same size and
 * for a reason, by whichever door; it is written down as a Swap with one trip
 * each way; and the exchange that puts the first one back calls them off.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const exchange_asks_steps_js_1 = require("../helpers/exchange-asks-steps.js");
const exchange_asks_world_js_1 = require("../helpers/exchange-asks-world.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const words = (trips) => trips.map((one) => one.words).sort();
(0, node_test_1.default)('an exchange that asks', { timeout: 1_200_000 }, async (t) => {
    await (0, exchange_asks_world_js_1.withAsks)('exchange-asks', async (w, a) => {
        const { s1, s2, s3, s4, big, none } = a.pumps;
        /** Before the exchange: a unit in a check is put in order again. */
        const inOrder = async (hire) => {
            for (const check of await a.checks(hire))
                if ((await w.state('custom_checks', check.recordId)) !== 'in_order')
                    await w.move('custom_checks', check.recordId, 'in_order');
        };
        const day = () => (0, exchange_asks_world_js_1.wall)(Date.now()).slice(0, 10);
        await t.test('before the hand-over too: only the same size and with a reason; nothing is written down yet, and the page says why', async () => {
            const hire = await a.agreed(s3);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(a.pressed(hire, big, 'Too small', { read: false })), /booking\.exchangeOtherKind/u);
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(a.pressed(hire, s4, null, { read: false })), /booking\.exchangeReasonRequired/u);
            const { done } = await a.pressed(hire, s4, 'S-3 is wanted elsewhere');
            strict_1.default.equal(done.outcome, 'succeeded');
            strict_1.default.deepEqual(await a.swaps(hire.id), []);
            strict_1.default.equal(await a.pieces(), '3/0');
            const page = await a.page(hire.id).actions();
            strict_1.default.match(page, /data-exchange-reason>[^<]*S-4 took the place of S-3\. Reason: S-3 is wanted elsewhere</u);
            await w.press(`${exchange_asks_steps_js_1.HIRE}_pump_cancel`, await w.onRecord(exchange_asks_steps_js_1.HIRE, hire.id, {
                bookingId: hire.booking().bookingId,
                bookingRevision: hire.booking().revision + 1,
                reason: null,
            }));
        });
        const hire = await a.agreed(s1);
        await hire.out();
        strict_1.default.equal(await a.pieces(), '2/1');
        await t.test('a Large, one without a size, no reason or blanks: refused at every door, and nothing moved', async () => {
            for (const channel of ['UI', 'API', 'AGENT']) {
                for (const other of [big, none])
                    strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(a.pressed(hire, other, 'Broken', { channel, read: false })), channel === 'AGENT'
                        ? /nobody has said yes to|exchangeOtherKind/u
                        : /booking\.exchangeOtherKind/u);
                for (const reason of [null, '', ' \t\n'])
                    strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(a.pressed(hire, s2, reason, { channel, read: false })), channel === 'AGENT'
                        ? /nobody has said yes to|exchangeReasonRequired/u
                        : /booking\.exchangeReasonRequired/u);
            }
            strict_1.default.equal(await a.pieces(), '2/1');
            strict_1.default.deepEqual(await a.swaps(hire.id), []);
            strict_1.default.equal((await a.checks(hire.id)).length, 0);
            const { rows } = await w.pool.query('SELECT 1 FROM platform.booking_history WHERE operation = $1 AND booking_id = $2', [exchange_asks_world_js_1.EXCHANGE, hire.booking().bookingId]);
            strict_1.default.equal(rows.length, 0);
        });
        let revision = hire.booking().revision;
        const exchange = async (other, reason, given = {}) => {
            const answer = await a.pressed({
                ...hire,
                now: () => ({
                    bookingId: hire.booking().bookingId,
                    bookingRevision: revision,
                }),
            }, other, reason, given);
            revision = answer.done.capabilityResult.revision;
            return answer;
        };
        await t.test('what is only read leaves nothing: no Swap, no trip, no stock and no approval that would wait', async () => {
            const approvals = async () => (await w.pool.query('SELECT count(*)::text AS n FROM platform.inventory_document_grants')).rows[0].n;
            const before = await approvals();
            const { read } = await a.pressed(hire, s2, 'The seal leaks', {
                only: true,
            });
            strict_1.default.equal(read.length, 2);
            strict_1.default.equal(await approvals(), before, 'an approval was left behind');
            strict_1.default.deepEqual(await a.swaps(hire.id), []);
            strict_1.default.equal(await a.pieces(), '2/1');
            strict_1.default.equal(await w.state(exchange_asks_steps_js_1.PUMP, s1), 'available');
        });
        await t.test('read first: a trip each way; then one Swap, one check, 2/1, once however often it is sent', async () => {
            await strict_1.default.rejects(a.pressed(hire, s2, 'The seal leaks', { read: false }), (error) => error instanceof record_follows_js_1.RecordFollowsReview &&
                error.sentences.length === 2);
            await strict_1.default.rejects(a.pressed(hire, s2, 'The seal leaks', {
                read: false,
                channel: 'API',
            }), (error) => error instanceof record_follows_js_1.RecordFollowsRefusal ||
                /Nothing was changed/u.test(error.message));
            strict_1.default.deepEqual(await a.swaps(hire.id), [], 'the review left nothing');
            strict_1.default.equal(await a.pieces(), '2/1');
            const key = (0, node_crypto_1.randomUUID)();
            const first = await exchange(s2, 'The seal leaks', { key });
            strict_1.default.equal(first.read.length, 2);
            strict_1.default.match(first.read.join(' '), /Trip \(Out\) for .* is planned/u);
            strict_1.default.match(first.read.join(' '), /Trip \(Back\) for .* is planned/u);
            const [swap, ...more] = await a.swaps(hire.id);
            strict_1.default.deepEqual(more, []);
            strict_1.default.equal(swap.state, 'open');
            strict_1.default.equal(swap.day, day());
            for (const cell of ['The seal leaks', s1, s2])
                strict_1.default.ok(swap.cells.includes(cell), cell);
            // The page says which came and which went, by the link of each.
            strict_1.default.match(await w.page(exchange_asks_steps_js_1.SWAP, swap.id), /Fetched S-1.*Brought S-2|Brought S-2.*Fetched S-1/u);
            strict_1.default.deepEqual(words(swap.trips), [
                `back planned ${day()}`,
                `out planned ${day()}`,
            ]);
            strict_1.default.equal(await a.pieces(), '2/1');
            strict_1.default.equal(await w.state(exchange_asks_steps_js_1.PUMP, s1), 'in_check');
            strict_1.default.equal((await a.checks(hire.id)).length, 1);
            // The same press again: one answer, nothing more.
            const { done } = await a.pressed(hire, s2, 'The seal leaks', {
                key,
                input: first.input,
                read: false,
            });
            strict_1.default.equal(done.outcome, 'succeeded');
            const again = await a.swaps(hire.id);
            strict_1.default.equal(again.length, 1);
            strict_1.default.equal(again[0].trips.length, 2);
            strict_1.default.equal(await a.pieces(), '2/1');
            strict_1.default.match(await a.page(hire.id).actions(), /data-exchange-reason>[^<]*S-2 took the place of S-1\. Reason: The seal leaks</u);
        });
        await t.test('the first one back in its place: the Swap and both trips are called off, and no new one is written', async () => {
            await inOrder(hire.id);
            const { read } = await exchange(s1, 'It was the wrong one');
            strict_1.default.equal(read.length, 2);
            for (const one of read)
                strict_1.default.match(one, /is called off/u);
            const [swap, ...more] = await a.swaps(hire.id);
            strict_1.default.deepEqual(more, []);
            strict_1.default.equal(swap.state, 'taken_back');
            strict_1.default.deepEqual(words(swap.trips), [
                `back not_needed ${day()}`,
                `out not_needed ${day()}`,
            ]);
            strict_1.default.equal(await a.pieces(), '2/1');
        });
        await t.test('again, and the way out has begun: undone, the way back is called off and the other is named and stays', async () => {
            await inOrder(hire.id);
            await exchange(s2, 'It leaks again');
            const open = (await a.swaps(hire.id)).find(({ state }) => state === 'open');
            const out = open.trips.find((one) => one.words.startsWith('out'));
            await w.move(exchange_asks_steps_js_1.TRIP, out.id, 'start');
            await inOrder(hire.id);
            const { read } = await exchange(s1, 'It was tight after all');
            strict_1.default.match(read.join(' '), /Trip \(Out\) .*is started already/u);
            strict_1.default.match(read.join(' '), /Trip \(Back\) .*is called off/u);
            const all = await a.swaps(hire.id);
            strict_1.default.equal(all.length, 2);
            strict_1.default.deepEqual(words(all.find(({ id }) => id === open.id).trips), [
                `back not_needed ${day()}`,
                `out under_way ${day()}`,
            ]);
        });
        await t.test('one that was carried out is no undo: the way back is an exchange of its own, with its own pair', async () => {
            await inOrder(hire.id);
            // Two people at the same moment: one exchange, one Swap, one pair.
            const seen = {
                ...hire,
                now: () => ({
                    bookingId: hire.booking().bookingId,
                    bookingRevision: revision,
                }),
            };
            const both = await Promise.allSettled([
                a.pressed(seen, s2, 'Third time'),
                a.pressed(seen, s2, 'Third time'),
            ]);
            const won = both.flatMap((one) => one.status === 'fulfilled' ? [one.value] : []);
            strict_1.default.equal(won.length, 1, JSON.stringify(both.map(String)));
            revision = won[0].done.capabilityResult.revision;
            strict_1.default.equal((await a.swaps(hire.id)).filter(({ state }) => state === 'open')
                .length, 1);
            const open = (await a.swaps(hire.id)).find(({ state }) => state === 'open');
            await w.move(exchange_asks_steps_js_1.SWAP, open.id, 'finish');
            // A Swap that a person typed is never taken for one of these.
            await w.create(exchange_asks_steps_js_1.SWAP, { name: 'By hand' }, { hire: hire.id, fetched: s1, brought: s2 });
            await inOrder(hire.id);
            const { read } = await exchange(s1, 'Repaired');
            strict_1.default.equal(read.filter((one) => /is planned/u.test(one)).length, 2);
            const all = await a.swaps(hire.id);
            const mine = all.find(({ cells }) => cells.includes('Repaired'));
            strict_1.default.equal(mine.state, 'open');
            strict_1.default.equal(mine.trips.length, 2);
            strict_1.default.equal(all.find(({ id }) => id === open.id).state, 'carried_out');
        });
    });
});
