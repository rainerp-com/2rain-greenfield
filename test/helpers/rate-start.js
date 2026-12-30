"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.at = exports.instantOf = exports.wallOf = exports.sum = exports.total = exports.SETS = exports.FOUR = exports.ZONE = exports.DAY = exports.HOUR = void 0;
exports.planFor = planFor;
exports.review = review;
exports.atOnce = atOnce;
exports.inPieces = inPieces;
exports.cheapest = cheapest;
/**
 * RATE-START-1: a hire under a rule with several time prices, reviewed by the
 * billing engine as Generate charges reviews it, whole or bill by bill, and a
 * search of its own for the least cost of the same time.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const service_use_js_1 = require("../../packages/domain/src/billing/service-use.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
exports.HOUR = 3_600_000;
exports.DAY = 24 * exports.HOUR;
/** A zone with both clock changes in every year of its data. */
exports.ZONE = 'America/Denver';
exports.FOUR = { hour: 25, day: 100, week: 400, month: 1000 };
exports.SETS = [
    { hour: 25, day: 100, week: 400 },
    { day: 100, week: 400 },
    { hour: 25, week: 400 },
    exports.FOUR,
];
const compiled = new Map();
function planFor(prices, schedule, eachPeriod = false, terms = {}) {
    const key = JSON.stringify([prices, schedule, eachPeriod, terms]);
    let plan = compiled.get(key);
    if (!plan) {
        const [unit, ...also] = Object.keys(prices);
        const drafted = (0, index_js_1.pricePlan)({
            name: 'Time rates',
            unit: unit,
            also,
            eachPeriod,
            schedule,
            currency: 'CAD',
        });
        const { pricingWindow, ...rest } = drafted;
        plan = (0, terms_js_1.compileRatePlan)({
            ...rest,
            ...(pricingWindow && !terms.before && { pricingWindow }),
            ...terms.plan,
            components: drafted.components.map((c) => ({
                ...Object.fromEntries(Object.entries(c).filter(([term]) => !terms.before || !/^partial/u.test(term))),
                ...terms.time,
            })),
        });
        compiled.set(key, plan);
    }
    return plan;
}
const slotOf = (prices, unit) => Object.keys(prices).length === 1 ? 'price' : unit;
/** One review of the actual time, as Generate makes it. */
function review(use, asOf, prior) {
    const { plan, digest } = planFor(use.prices, use.schedule ?? 'end', use.eachPeriod, use.terms);
    const iso = (at) => new Date(at).toISOString();
    const table = (version, from, prices) => ({
        schemaVersion: 'northstar.billing-rate-table/v1',
        version,
        planDigest: digest,
        currency: 'CAD',
        effectiveFrom: from,
        selector: { kind: 'base' },
        values: Object.fromEntries(Object.entries(prices).map(([unit, price]) => [
            slotOf(prices, unit),
            String(price),
        ])),
        publishedAt: '2023-01-02T00:00:00.000Z',
    });
    const open = use.back > asOf;
    const end = use.until ? Math.max(use.back, use.until.at) : use.back;
    const evidence = {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        tenantId: '00000000-0000-4000-8000-000000000001',
        environmentId: '00000000-0000-4000-8000-000000000002',
        companyId: '00000000-0000-4000-8000-000000000003',
        serviceId: '00000000-0000-4000-8000-000000000004',
        sourceQueryId: 'source',
        sourceRevision: '1',
        cursor: '1',
        release: 'r',
        customerId: 'c',
        currency: 'CAD',
        serviceUnit: 'each',
        zone: exports.ZONE,
        anchor: iso(use.agreed),
        periodStart: prior?.periodStart ?? iso(use.agreed),
        serviceEnd: open ? null : iso(end),
        asOf: iso(asOf),
        basis: 'actual',
        bands: [
            {
                id: 'b',
                quantity: '1',
                intervals: [
                    {
                        id: 'leg',
                        revision: '1',
                        start: iso(use.out),
                        end: open ? null : iso(use.back),
                    },
                    // As `serviceUseCoverage` states the time held after a return.
                    ...(!open && use.until?.charged && end > use.back
                        ? [
                            {
                                id: (0, service_use_js_1.committedIntervalId)('b'),
                                revision: '1',
                                start: iso(use.back),
                                end: iso(end),
                            },
                        ]
                        : []),
                ],
            },
        ],
        pauses: (use.pauses ?? []).map(([from, to], k) => ({
            id: `p${String(k)}`,
            revision: '1',
            start: iso(from),
            end: to === Infinity ? null : iso(to),
        })),
        usage: [],
        tables: [
            table('v1', '2023-01-01T00:00:00.000Z', use.prices),
            ...(use.repriced
                ? [table('v2', iso(use.repriced.at), use.repriced.prices)]
                : []),
        ],
        assignments: [],
        allocations: prior?.occurrence
            ? [
                {
                    componentId: 'time_rates',
                    occurrence: prior.occurrence,
                    allocatedCents: String(prior.cents),
                    reservedCents: '0',
                },
            ]
            : [],
        ...(prior?.pins.length && { termPins: prior.pins }),
        ...(prior?.pricedAt && { pricedAt: prior.pricedAt }),
    };
    return (0, arrears_js_1.reviewArrearsCharges)(plan, evidence, undefined, {
        checkpoint: prior !== undefined,
    });
}
/** The whole time billed once, after it ended. */
function atOnce(use) {
    const result = review(use, Math.max(use.back, use.agreed) + exports.DAY);
    strict_1.default.ok(result.status === 'due');
    return result.quote;
}
const total = (use) => Number(atOnce(use).lines[0].entitlementCents);
exports.total = total;
/** Every bill of the schedule, each against what the ones before billed. */
function inPieces(use) {
    const bills = [];
    let prior;
    for (let k = 0; k < 60; k++) {
        const result = review(use, use.back + exports.DAY, prior);
        if (result.status !== 'due')
            break;
        const line = result.quote.lines[0];
        const cents = BigInt(line.differenceCents);
        if (k && !cents && Date.parse(result.cycle.end) >= use.back)
            break;
        strict_1.default.ok(cents >= 0n, 'a bill took back what an earlier one charged');
        bills.push(cents);
        prior = {
            cents: (prior?.cents ?? 0n) + cents,
            occurrence: line.occurrence,
            periodStart: result.cycle.end,
            pins: result.quote.terms,
            pricedAt: result.quote.pricedAt,
        };
    }
    return bills;
}
const sum = (bills) => Number(bills.reduce((all, cents) => all + cents, 0n));
exports.sum = sum;
// ---------------------------------------------- a search of the test's own
const wall = new Intl.DateTimeFormat('en-CA', {
    timeZone: exports.ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
});
/** The zone's wall clock of an instant, as if it were UTC. */
const walls = new Map();
const wallOf = (at) => {
    let local = walls.get(at);
    if (local === undefined)
        walls.set(at, (local = readWall(at)));
    return local;
};
exports.wallOf = wallOf;
const readWall = (at) => {
    const p = Object.fromEntries(wall.formatToParts(at).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
};
/** The first instant whose wall clock reads `local`, or the next valid one. */
const instantOf = (local) => {
    for (const offset of [6, 7]) {
        const at = local + offset * exports.HOUR;
        if ((0, exports.wallOf)(at) === local)
            return at;
    }
    return local + 7 * exports.HOUR;
};
exports.instantOf = instantOf;
const at = (civil) => (0, exports.instantOf)(Date.parse(civil + ':00.000Z'));
exports.at = at;
/** Days from a local day to the same date of the next month, clamped. */
const monthDays = (local) => {
    const from = new Date(local);
    const next = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 2, 0));
    const date = Math.min(from.getUTCDate(), next.getUTCDate());
    next.setUTCDate(date);
    return Math.round((next.valueOf() - Math.floor(local / exports.DAY) * exports.DAY) / exports.DAY);
};
/**
 * The least cost in cents to cover `length` from a start, for lengths of
 * whole and started hours, in order. A place is a local day and how far into it, as a
 * fraction; a block of days keeps the fraction, an hour is real time. The
 * places are visited in order of time and keep their least cost; no place is
 * dropped for being dominated, so it shares no shortcut with the engine.
 */
function cheapest(prices, start, ends) {
    const local = (0, exports.wallOf)(start);
    const dayStarts = [];
    const last = Math.max(...ends);
    for (let k = 0; !k || dayStarts[k - 1] < last + 40 * exports.DAY; k++)
        dayStarts.push((0, exports.instantOf)(local + k * exports.DAY));
    dayStarts[0] = start;
    const whole = [
        ...(prices.day === undefined ? [] : [[1, prices.day]]),
        ...(prices.week === undefined ? [] : [[7, prices.week]]),
        ...(prices.fourWeek === undefined ? [] : [[28, prices.fourWeek]]),
    ];
    // Places by day; within a day by instant (rounded to a millisecond).
    const places = new Map();
    const reach = (day, instant, cents) => {
        const row = places.get(day) ?? new Map();
        places.set(day, row);
        row.set(instant, Math.min(row.get(instant) ?? Infinity, cents));
    };
    const least = ends.map(() => Infinity);
    /** The first of the ends, which are in order, after a place. */
    const firstAfter = (place) => {
        let low = 0, high = ends.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (ends[middle] > place)
                high = middle;
            else
                low = middle + 1;
        }
        return low;
    };
    reach(0, start, 0);
    for (let day = 0; day < dayStarts.length - 1; day++) {
        const row = places.get(day);
        if (!row)
            continue;
        if (dayStarts[day] >= last)
            break;
        const from = dayStarts[day];
        const size = dayStarts[day + 1] - from;
        const queue = [...row.keys()].sort((a, b) => a - b);
        for (let k = 0; k < queue.length; k++) {
            const place = queue[k];
            const cost = row.get(place);
            const take = (to, cents, toDay) => {
                for (let e = firstAfter(place); e < ends.length && ends[e] <= to; e++)
                    least[e] = Math.min(least[e], cost + cents);
                if (to >= last)
                    return;
                if (toDay === day && !row.has(to)) {
                    // Kept in order of time; almost always the last.
                    let k = queue.length;
                    while (queue[k - 1] > to)
                        k--;
                    queue.splice(k, 0, to);
                }
                reach(toDay, to, cost + cents);
            };
            for (const [days, price] of [
                ...whole,
                ...(prices.month === undefined
                    ? []
                    : [[monthDays(local + day * exports.DAY), prices.month]]),
            ]) {
                const target = day + days;
                const next = dayStarts[target];
                const length = (dayStarts[target + 1] ?? next + exports.DAY) - next;
                take(Math.round(next + ((place - from) / size) * length), Math.round(price * 100), target);
            }
            if (prices.hour !== undefined) {
                const to = place + exports.HOUR;
                take(to, Math.round(prices.hour * 100), to >= dayStarts[day + 1] ? day + 1 : day);
            }
        }
        places.delete(day);
    }
    return least;
}
