"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-719 (estimate 40 s)
/**
 * KIND-COUNT-1: the count by itself, on a database without an application.
 * What is missing is compared with every way of handing things out, tried one
 * by one; and the figures of the review: a shortage stays in its shop and in
 * its month, and things that are alike never make the answer unsure.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const day = (n) => new Date(Date.UTC(2027, 5, 1 + n)).toISOString().replace('.000Z', '+00:00');
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const range = (from, end) => Array.from({ length: end - from + 1 }, (_, k) => from + k);
/** As the functions of 0345 take it. */
function asked({ things, out = [], gaps = [], asks }) {
    const sets = [...new Set(asks.map((a) => JSON.stringify(a.suits)))];
    return {
        universe: range(1, things).map(id),
        state: {
            units: range(1, things).map(id),
            out: out.map(id),
            gaps: gaps.map((g) => ({
                u: id(g.thing),
                lo: day(g.from),
                hi: day(g.end),
            })),
        },
        asks: asks.map((a) => ({
            c: a.by,
            lo: day(a.from),
            hi: day(a.end),
            n: a.many,
        })),
        suits: {
            sets: sets.map((one) => JSON.parse(one)),
            of: Object.fromEntries(asks.map((a) => [a.by, sets.indexOf(JSON.stringify(a.suits))])),
        },
    };
}
const corners = async (pool, given) => {
    const { universe, state, asks, suits } = asked(given);
    const { rows } = await pool.query(`SELECT claims,missing,sure FROM north_star_internal.booking_kind_corners($1,$2,$3,$4)`, [state, JSON.stringify(asks), universe, suits]);
    return rows;
};
/** Whether any day is shorter after than before, for all that is asked. */
const daysShorter = async (pool, before, after) => {
    const [b, a] = [asked(before), asked(after)];
    const { rows } = await pool.query(`SELECT north_star_internal.booking_kind_days_shorter($1,$2,$3,$4,$5,$6,$7,'[2027-06-01,2027-08-01)',$8) AS worse`, [
        b.state,
        a.state,
        JSON.stringify(b.asks),
        JSON.stringify(a.asks),
        b.suits,
        a.suits,
        a.universe,
        after.asks.map((one) => one.by),
    ]);
    return rows[0].worse;
};
/** Every way of giving things to places, by hand: how many stay without. */
function missingByHand({ things, out = [], gaps = [], asks }) {
    const taken = new Map();
    for (const thing of range(1, things))
        taken.set(thing, []);
    for (const g of gaps)
        taken.get(g.thing).push([g.from, g.end]);
    const places = asks.flatMap((a) => Array.from({ length: a.many }, () => a));
    let best = 0;
    const go = (k, served) => {
        if (served + places.length - k <= best)
            return;
        if (k === places.length) {
            best = served;
            return;
        }
        const a = places[k];
        for (const thing of a.suits) {
            const days = taken.get(thing);
            if (out.includes(thing) || days.some(([f, e]) => f < a.end && e > a.from))
                continue;
            days.push([a.from, a.end]);
            go(k + 1, served + 1);
            days.pop();
        }
        go(k + 1, served);
    };
    go(0, 0);
    return places.length - best;
}
(0, node_test_1.default)('what is missing of a kind', { timeout: 300_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('kind-corners', async ({ pool }) => {
        const client = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)((0, node_path_1.resolve)('db/migrations')));
        }
        finally {
            client.release();
        }
        await t.test('as every way of handing out says', async () => {
            // Always the same numbers: a failure can be looked at.
            let seed = 20_270_601;
            const roll = (below) => {
                seed = (seed * 48_271) % 2_147_483_647;
                return seed % below;
            };
            let short = 0;
            for (let k = 0; k < 1500; k += 1) {
                const things = 2 + roll(4);
                const some = () => {
                    const from = roll(8);
                    return { from, end: from + 1 + roll(5) };
                };
                const given = {
                    things,
                    out: roll(4) === 0 ? [1] : [],
                    gaps: Array.from({ length: roll(5) }, () => ({
                        thing: 1 + roll(things),
                        ...some(),
                    })),
                    asks: Array.from({ length: 1 + roll(5) }, (_, n) => ({
                        by: `A${String(n)}`,
                        ...some(),
                        many: 1 + roll(3),
                        suits: range(1, things).filter(() => roll(4) > 0),
                    })),
                };
                const found = await corners(pool, given);
                strict_1.default.ok(found.every((one) => one.sure), `unsure: ${JSON.stringify(given)}`);
                const missing = found.reduce((sum, one) => sum + one.missing, 0);
                strict_1.default.equal(missing, missingByHand(given), JSON.stringify(given));
                if (missing)
                    short += 1;
            }
            strict_1.default.ok(short > 300 && short < 1200, `${String(short)} were short`);
        });
        await t.test('one missing in North, and eight in South', async () => {
            const [north, south] = [[1, 2], range(3, 10)];
            const all = {
                things: 10,
                out: [2],
                asks: [
                    { by: 'Alder', from: 7, end: 13, many: 5, suits: south },
                    { by: 'Birk', from: 8, end: 11, many: 2, suits: north },
                ],
            };
            strict_1.default.deepEqual(await corners(pool, all), [
                { claims: ['Alder'], missing: 0, sure: true },
                { claims: ['Birk'], missing: 1, sure: true },
            ]);
        });
        await t.test('four in service in the middle of one shop', async () => {
            const every = range(1, 10);
            const [one, ...more] = await corners(pool, {
                things: 10,
                gaps: [7, 8, 9, 10].map((thing) => ({ thing, from: 10, end: 11 })),
                asks: [
                    { by: 'Alder', from: 7, end: 9, many: 2, suits: every },
                    { by: 'Birk', from: 8, end: 11, many: 7, suits: every },
                ],
            });
            strict_1.default.deepEqual(more, []);
            strict_1.default.deepEqual([one?.missing, one?.sure], [1, true]);
        });
        await t.test('four hundred, one of them booked by its name', async () => {
            const every = range(1, 400);
            for (const thing of [1, 7, 200, 400])
                strict_1.default.deepEqual(await corners(pool, {
                    things: 400,
                    gaps: [{ thing, from: 9, end: 11 }],
                    asks: [
                        { by: 'Alder', from: 4, end: 8, many: 300, suits: every },
                        { by: 'Birk', from: 7, end: 13, many: 100, suits: every },
                    ],
                }), [{ claims: ['Alder', 'Birk'], missing: 0, sure: true }], `P-${String(thing)}`);
        });
        await t.test('seven of six on one day, whoever gets which', async () => {
            const every = range(1, 8);
            const ask = (by, end) => ({
                by,
                from: 7,
                end,
                many: 1,
                suits: every,
            });
            const booked = [
                ...[7, 8].map((thing) => ({ thing, from: 10, end: 13 })),
                ...range(1, 6).map((thing) => ({ thing, from: 11 + thing, end: 40 })),
            ];
            const stands = [
                ask('Elm', 8),
                ...[11, 12, 13, 14, 15, 16].map((end) => ask(`To ${String(end)}`, end)),
            ];
            const missing = async (asks) => (await corners(pool, { things: 8, gaps: booked, asks })).map((one) => one.missing);
            strict_1.default.deepEqual(await missing(stands), [0]);
            strict_1.default.deepEqual(await missing([...stands, ask('One more', 11)]), [1]);
        });
        await t.test('a full fleet: never less than its worst day says', async () => {
            let seed = 77;
            const roll = (below) => {
                seed = (seed * 48_271) % 2_147_483_647;
                return seed % below;
            };
            const length = () => [1, 1, 2, 2, 3, 3, 4, 5, 7, 7, 10, 14][roll(12)];
            const things = 50;
            const gaps = [];
            for (const thing of range(1, things))
                for (let from = roll(6); from < 30; from += 1 + roll(6)) {
                    const end = from + length();
                    if (roll(100) < 60)
                        gaps.push({ thing, from, end });
                    from = end;
                }
            const asks = [];
            const worst = () => Math.max(...range(0, 45).map((at) => asks
                .filter((a) => a.from <= at && a.end > at)
                .reduce((sum, a) => sum + a.many, 0) -
                things +
                gaps.filter((g) => g.from <= at && g.end > at).length), 0);
            let unsure = 0;
            for (let k = 0; k < 170; k += 1) {
                const from = roll(28);
                asks.push({
                    by: `A${String(k)}`,
                    from,
                    end: from + length(),
                    many: 1 + (roll(3) ? 0 : 1 + roll(4)),
                    suits: range(1, things),
                });
                // The last ones only: the fleet is full then, and every answer counts.
                if (k < 100) {
                    if (worst())
                        asks.pop();
                    continue;
                }
                const found = await corners(pool, { things, gaps, asks });
                const missing = found.reduce((sum, one) => sum + one.missing, 0);
                const least = worst();
                strict_1.default.ok(missing >= least, `${String(missing)} of ${String(least)}`);
                if (!found.every((one) => one.sure))
                    unsure += 1;
                if (missing)
                    asks.pop();
            }
            strict_1.default.ok(unsure > 0, 'no answer was left unproved');
        });
        await t.test('two months do not pay for each other', async () => {
            const [three, all] = [3, [1, 2, 3]];
            const birk = { by: 'Birk', from: 9, end: 11, many: 2, suits: all };
            const dune = { by: 'Dune', from: 30, end: 32, many: 2, suits: all };
            const cedar = (from) => ({
                by: 'Cedar',
                from,
                end: from + 2,
                many: 1,
                suits: all,
            });
            const lost = { things: three, out: [3] };
            const june = { ...lost, asks: [birk, cedar(9), dune] };
            strict_1.default.equal(await daysShorter(pool, june, {
                ...lost,
                asks: [birk, cedar(30), dune],
            }), true);
            strict_1.default.equal(await daysShorter(pool, june, {
                ...lost,
                asks: [birk, cedar(20), dune],
            }), false);
            // Short already, and made longer over days that are free: not worse.
            strict_1.default.equal(await daysShorter(pool, june, {
                ...lost,
                asks: [birk, { ...cedar(9), end: 20 }, dune],
            }), false);
        });
    });
});
