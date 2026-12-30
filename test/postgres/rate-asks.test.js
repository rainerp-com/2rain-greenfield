"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-711 (estimate 120 s)
/**
 * MADE-COST-1, part 3, on PostgreSQL: an hour is valued at the cost rate that
 * fits it closest. The record type is made up (Kiln loads) and named by no
 * code. Every amount is worked out by hand beside its test.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const rate_asks_fixture_js_1 = require("../helpers/rate-asks-fixture.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
let shared;
const world = () => (shared ??= (async () => {
    const w = await (0, time_clock_world_js_1.timeWorld)('rate-asks', (0, rate_asks_fixture_js_1.loadsRelease)());
    await w.link(w.ana);
    await w.link(w.ben);
    return w;
})());
let minute = Date.parse('2031-05-06T08:00:00Z');
/** The day the clock stands on. */
const today = () => new Date(minute).toISOString().slice(0, 10);
const newDay = () => {
    minute = Date.parse(`${today()}T08:00:00Z`) + 86_400_000;
};
async function load(w, name, links = {}) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const made = await w.invoke('manager', `${rate_asks_fixture_js_1.LOAD}_create`, {
        recordId,
        legalEntityId: agent_world_js_1.COMPANY,
        values: { [`${agent_world_js_1.NS}:field.${rate_asks_fixture_js_1.LOAD}_name`]: name },
        relations: links,
    });
    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
    return recordId;
}
/** One clocked time, ended with what was done. */
async function clocked(w, who, recordId, minutes, work) {
    await w.clock(new Date(minute).toISOString());
    const opened = await w.clockIn(who, rate_asks_fixture_js_1.LOAD, recordId);
    minute += minutes * 60_000;
    await w.clock(new Date(minute).toISOString());
    const closed = await w.invoke(who.actor, `${rate_asks_fixture_js_1.LOAD}_clock_out`, {
        recordId,
        arguments: {
            entryId: String(opened.entryId),
            entryRevision: 1,
            answers: { [rate_asks_fixture_js_1.WORK]: (0, rate_asks_fixture_js_1.WORK_OF)(work) },
        },
    });
    strict_1.default.equal(closed.outcome, 'succeeded', JSON.stringify(closed));
}
const tryRate = (w, recordId, rate, about, { person, from = '2031-05-01' } = {}) => (0, time_clock_world_js_1.outcome)(w
    .invoke(w.ana.actor, `${rate_asks_fixture_js_1.LOAD}_set_rate`, {
    recordId,
    arguments: {
        effectiveFrom: from,
        rate,
        currency: 'CAD',
        ...(person && { workerRecordId: person }),
        ...Object.fromEntries(Object.entries(about).map(([id, value]) => [`about:${id}`, value])),
    },
})
    .then((done) => {
    if (done.outcome !== 'succeeded')
        throw new Error(JSON.stringify(done));
}));
async function rate(...given) {
    strict_1.default.equal(await tryRate(...given), 'succeeded');
}
async function labour(w, recordId) {
    return w.run('manager', async (view) => {
        const result = await w.world.runtime.queryGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-query-request/v1',
            queryId: `${agent_world_js_1.NS}:query.${rate_asks_fixture_js_1.LOAD}_get`,
            arguments: { recordId, [(0, time_clock_world_js_1.SCOPE)(rate_asks_fixture_js_1.LOAD)]: agent_world_js_1.COMPANY },
        });
        const { labourCost } = result.records[0];
        return [labourCost.totals.map(({ amount }) => amount), labourCost.missing];
    });
}
(0, node_test_1.default)('firing 2 hours at 40.00 and glazing 1 hour at 25.00 are 105.00, whoever does it; no rate is said, never zero', async () => {
    const w = await world();
    const one = await load(w, 'Mugs');
    await clocked(w, w.ana, one, 120, 'firing');
    strict_1.default.deepEqual(await labour(w, one), [[], 1]);
    await rate(w, one, '40', { [rate_asks_fixture_js_1.WORK]: (0, rate_asks_fixture_js_1.WORK_OF)('firing') });
    await clocked(w, w.ben, one, 60, 'glazing');
    strict_1.default.deepEqual(await labour(w, one), [['80.00'], 1]);
    await rate(w, one, '25', { [rate_asks_fixture_js_1.WORK]: (0, rate_asks_fixture_js_1.WORK_OF)('glazing') });
    strict_1.default.deepEqual(await labour(w, one), [['105.00'], 0]);
    // A person's own rate counts only where no rate of the work fits.
    await rate(w, one, '60', {}, { person: w.ana.worker });
    strict_1.default.deepEqual(await labour(w, one), [['105.00'], 0], 'a person’s own rate took the place of the rate of the work');
});
(0, node_test_1.default)('the rate that names most of the hour wins, then the one that names the person', async () => {
    const w = await world();
    newDay();
    const kiln = await w.record(rate_asks_fixture_js_1.KILN, 'Big kiln');
    const inKiln = await load(w, 'Bowls', { [rate_asks_fixture_js_1.KILN_LINK]: kiln });
    const elsewhere = await load(w, 'Plates');
    await clocked(w, w.ana, inKiln, 60, 'firing');
    await clocked(w, w.ana, elsewhere, 60, 'firing');
    // Firing in the big kiln: 55.00 an hour, dated before the 40.00 for firing.
    await rate(w, inKiln, '55', { [rate_asks_fixture_js_1.WORK]: (0, rate_asks_fixture_js_1.WORK_OF)('firing'), [rate_asks_fixture_js_1.KILN_LINK]: kiln }, { from: '2031-04-01' });
    strict_1.default.deepEqual(await labour(w, inKiln), [['55.00'], 0], 'the rate that names most of the hour does not count');
    strict_1.default.deepEqual(await labour(w, elsewhere), [['40.00'], 0]);
    // Both name one thing of it; the one that also names Ana is closer.
    await rate(w, elsewhere, '47', { [rate_asks_fixture_js_1.WORK]: (0, rate_asks_fixture_js_1.WORK_OF)('firing') }, { person: w.ana.worker, from: '2031-04-01' });
    strict_1.default.deepEqual(await labour(w, elsewhere), [['47.00'], 0]);
    await clocked(w, w.ben, elsewhere, 60, 'firing');
    strict_1.default.deepEqual(await labour(w, elsewhere), [['87.00'], 0]);
});
(0, node_test_1.default)('a later rate leaves earlier days alone, and a correction of the same day counts', async () => {
    const w = await world();
    newDay();
    const one = await load(w, 'Tiles');
    await clocked(w, w.ben, one, 60, 'glazing');
    newDay();
    await rate(w, one, '31', { [rate_asks_fixture_js_1.WORK]: (0, rate_asks_fixture_js_1.WORK_OF)('glazing') }, { from: today() });
    await clocked(w, w.ben, one, 60, 'glazing');
    // 25.00 on the first day, 31.00 on the second.
    strict_1.default.deepEqual(await labour(w, one), [['56.00'], 0]);
    await rate(w, one, '30', { [rate_asks_fixture_js_1.WORK]: (0, rate_asks_fixture_js_1.WORK_OF)('glazing') }, { from: today() });
    strict_1.default.deepEqual(await labour(w, one), [['55.00'], 0]);
});
(0, node_test_1.default)('a rate for a kiln that was merged into another one counts for that one', async () => {
    const w = await world();
    newDay();
    const [old, kept] = [
        await w.record(rate_asks_fixture_js_1.KILN, 'Old kiln'),
        await w.record(rate_asks_fixture_js_1.KILN, 'Kept kiln'),
    ];
    const one = await load(w, 'Vases', { [rate_asks_fixture_js_1.KILN_LINK]: kept });
    await clocked(w, w.ben, one, 60, 'firing');
    await rate(w, one, '70', {
        [rate_asks_fixture_js_1.WORK]: (0, rate_asks_fixture_js_1.WORK_OF)('firing'),
        [rate_asks_fixture_js_1.KILN_LINK]: old,
    });
    // Two kilns still: the load's own is named by no rate, so firing is 40.00.
    strict_1.default.deepEqual(await labour(w, one), [['40.00'], 0]);
    const { recordMerges } = w.world.runtime;
    const pair = {
        entityId: `${agent_world_js_1.NS}:entity.${rate_asks_fixture_js_1.KILN}`,
        duplicateId: old,
        keepId: kept,
    };
    const seen = await w.run('manager', (view) => recordMerges.preview(view, pair));
    strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
    const { confirmation } = seen;
    const answer = await w.run('manager', (view) => recordMerges.confirm(view, {
        ...pair,
        ...confirmation,
        requestKey: (0, node_crypto_1.randomUUID)(),
    }));
    strict_1.default.equal(answer.kind, 'merged', JSON.stringify(answer));
    strict_1.default.deepEqual(await labour(w, one), [['70.00'], 0]);
});
(0, node_test_1.default)('a rate that leads to a person is kept as theirs, by itself or by a link, and one for work is not', async () => {
    const w = await world();
    newDay();
    const kiln = await w.record(rate_asks_fixture_js_1.KILN, 'Small kiln');
    const one = await load(w, 'Cups', { [rate_asks_fixture_js_1.POTTER_LINK]: w.ben.worker });
    await rate(w, one, '91', { [rate_asks_fixture_js_1.KILN_LINK]: kiln });
    await rate(w, one, '92', { [rate_asks_fixture_js_1.POTTER_LINK]: w.ben.worker });
    await rate(w, one, '93', {}, { person: w.ben.worker });
    const { rows } = await w.admin.query(`SELECT trim_scale(rate)::text AS rate,names_person FROM platform.labour_rate_lines
      WHERE tenant_id=$1 AND rate BETWEEN 91 AND 93 ORDER BY rate`, [w.tenant]);
    strict_1.default.deepEqual(rows, [
        { rate: '91', names_person: false },
        { rate: '92', names_person: true },
        { rate: '93', names_person: true },
    ], 'a rate that leads to a person is kept as anybody’s');
});
(0, node_test_1.default)('a rate names only what is offered and is there: another option, another company, another field are refused', async () => {
    const w = await world();
    const one = await load(w, 'Jugs');
    const foreign = await w.record(rate_asks_fixture_js_1.KILN, 'Kiln next door', w.companyB);
    for (const about of [
        { [rate_asks_fixture_js_1.WORK]: `${agent_world_js_1.NS}:option.other` },
        { [rate_asks_fixture_js_1.KILN_LINK]: foreign },
        { [rate_asks_fixture_js_1.KILN_LINK]: 'no record' },
        { [`${agent_world_js_1.NS}:field.${rate_asks_fixture_js_1.LOAD}_name`]: 'Jugs' },
    ])
        strict_1.default.equal(await tryRate(w, one, '1', about), 'timeClock.rateAboutUnknown', Object.values(about)[0] === foreign
            ? 'a record of another company was taken'
            : JSON.stringify(about));
    // Left empty is for every one.
    strict_1.default.equal(await tryRate(w, one, '20', { [rate_asks_fixture_js_1.KILN_LINK]: '' }), 'succeeded');
});
(0, node_test_1.default)('the page asks what a rate is for and lists it in words', async () => {
    const w = await world();
    const one = await load(w, 'Lids');
    // One for everybody and all work, of its own: no other test has to stand.
    strict_1.default.equal(await tryRate(w, one, '20', { [rate_asks_fixture_js_1.KILN_LINK]: '' }), 'succeeded');
    const { html } = await w.run('manager', (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, '/?' +
        new URLSearchParams({
            surface: `${agent_world_js_1.NS}:surface.${rate_asks_fixture_js_1.LOAD}_detail`,
            record: one,
            [(0, time_clock_world_js_1.SCOPE)(rate_asks_fixture_js_1.LOAD)]: agent_world_js_1.COMPANY,
        }).toString(), w.world.runtime));
    const list = /<section class="panel pay-rates"[\s\S]*?<\/section>/u.exec(html)[0];
    strict_1.default.match(list, /<th scope="col">For<\/th>/u);
    strict_1.default.match(list, /Whoever does it<\/td><td>[^<]*Work: Firing/u);
    strict_1.default.match(list, /Kiln: Big kiln/u);
    strict_1.default.match(list, /Whoever does it<\/td><td>All work/u);
});
