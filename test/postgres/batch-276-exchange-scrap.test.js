"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-693 (estimate 200 s)
/**
 * BATCH-276: a pump is written off (SELL-HOME-1) after an exchange took it off
 * a hire (EXCHANGE-ASKS-1); the exchange that would put it back is then tried.
 * Three small pumps in stock, one of them out: 2 at the depot, 1 out.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const exchange_asks_steps_js_1 = require("../helpers/exchange-asks-steps.js");
const exchange_asks_world_js_1 = require("../helpers/exchange-asks-world.js");
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const sell_home_steps_js_1 = require("../helpers/sell-home-steps.js");
const SCRAP = [
    {
        name: 'A pump can be written off from where it stands',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(exchange_asks_steps_js_1.PUMP),
            states: [],
            transitions: [{ label: 'Scrap', from: 'Available', to: 'Written off' }],
        }),
    },
    {
        name: 'Written off only while free',
        draft: () => (0, sell_home_steps_js_1.free)('Scrap', 'adjustment'),
    },
];
(0, node_test_1.default)('written off after an exchange, a pump does not come back onto the hire', { timeout: 1_200_000 }, async (t) => {
    await (0, exchange_asks_world_js_1.withAsks)('batch-276-exchange-scrap', async (w, a) => {
        const { s1, s2, s3 } = a.pumps;
        const hire = await a.agreed(s1);
        await hire.out();
        let revision = hire.booking().revision;
        const exchange = async (other, reason) => {
            const { done } = await a.pressed({
                ...hire,
                now: () => ({
                    bookingId: hire.booking().bookingId,
                    bookingRevision: revision,
                }),
            }, other, reason);
            ({ revision } = done.capabilityResult);
        };
        const inOrder = async () => {
            for (const { recordId } of await a.checks(hire.id))
                if ((await w.state(exchange_asks_steps_js_1.CHECK, recordId)) !== 'in_order')
                    await w.move(exchange_asks_steps_js_1.CHECK, recordId, 'in_order');
        };
        /** What stands: the pumps, the pieces, the swaps and their trips. */
        const stands = async () => ({
            pumps: await Promise.all([s1, s2, s3].map((p) => w.state(exchange_asks_steps_js_1.PUMP, p))),
            pieces: await a.pieces(),
            swaps: (await a.swaps(hire.id)).map(({ state, trips }) => [
                state,
                ...trips.map(({ words }) => words.split(' ')[1]).sort(),
            ]),
            bookings: (await w.pool.query('SELECT count(*)::text AS n FROM platform.booking_history WHERE booking_id = $1', [hire.booking().bookingId])).rows[0].n,
        });
        await t.test('on the hire it cannot be written off: 2/1', async () => {
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(exchange_asks_steps_js_1.PUMP, s1, 'scrap')), /S-1 is not free: Hires /u);
            strict_1.default.equal(await a.pieces(), '2/1');
        });
        await t.test('exchanged, checked and written off with its slip: 1/1, and the other is not free now', async () => {
            await exchange(s2, 'The casing is cracked');
            strict_1.default.equal(await a.pieces(), '2/1');
            await inOrder();
            await w.move(exchange_asks_steps_js_1.PUMP, s1, 'scrap');
            await a.writtenOff('1', a.depot);
            strict_1.default.equal(await a.pieces(), '1/1');
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(w.move(exchange_asks_steps_js_1.PUMP, s2, 'scrap')), /S-2 is not free: Hires /u);
            strict_1.default.deepEqual((await stands()).pumps, [
                'written_off',
                'available',
                'available',
            ]);
        });
        await t.test('the exchange back is refused and moves nothing: 1/1, one open swap with both trips', async () => {
            const before = await stands();
            strict_1.default.deepEqual(before.swaps, [['open', 'planned', 'planned']]);
            for (const channel of ['UI', 'API']) {
                const said = await (0, proof_hire_stock_js_1.refusal)(a.pressed({
                    ...hire,
                    now: () => ({
                        bookingId: hire.booking().bookingId,
                        bookingRevision: revision,
                    }),
                }, s1, 'It was the wrong one', { channel, read: channel === 'UI' }));
                strict_1.default.notEqual(said, 'done', `${channel}: a scrapped pump went out`);
                strict_1.default.match(said, /written off|cannot be booked|booking\./iu);
                strict_1.default.deepEqual(await stands(), before);
            }
        });
        await t.test('the third pump takes the place: 1/1, a swap of its own, and the scrapped one stays scrapped', async () => {
            await exchange(s3, 'It leaks too');
            strict_1.default.equal(await a.pieces(), '1/1');
            const now = await stands();
            strict_1.default.equal(now.pumps[0], 'written_off');
            strict_1.default.equal(now.swaps.length, 2);
            strict_1.default.match(await w.page(exchange_asks_steps_js_1.HIRE, hire.id), /S-3/u);
        });
    }, [...exchange_asks_steps_js_1.ASKS_STEPS, ...SCRAP]);
});
