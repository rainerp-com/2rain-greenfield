"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deadlocks = void 0;
exports.lostOfSeveral = lostOfSeveral;
exports.lostOfSeveralCases = lostOfSeveralCases;
/**
 * LOST-UNIT-2, step 3, on PostgreSQL: one of several units of an order is lost.
 * 90.00 a day; a pump costs 9,400.00 to replace. Its days and its price end, the
 * others go on, and one bill says all that is due by then.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const lost_of_several_steps_js_1 = require("./lost-of-several-steps.js");
const press_followed_js_1 = require("./press-followed.js");
const lost_unit_world_js_1 = require("./lost-unit-world.js");
const proof_world_js_1 = require("./proof-world.js");
const several_units_js_1 = require("./several-units.js");
/** The worlds whose price is published. */
const priced = new WeakSet();
const as = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
async function lostOfSeveral(w, 
/** Another set of pumps beside the first, in the same books. */
code = '', 
/** So many pieces of their product are at the depot. */
stocked = '20') {
    const s = await (0, several_units_js_1.severalUnits)(w, stocked, new Date(Date.now() - 6 * 86_400_000).toISOString(), code);
    const alder = await w.party('Alder');
    const { entry, operationGateway, operationMediation } = w.world.runtime;
    const review = (operationId, recordId, given, actor = 'manager') => entry.run(as(actor), (view) => operationGateway.prepareMoveReview(view, operationMediation.issueInvocation(view, 'UI'), operationId, recordId, agent_world_js_1.COMPANY, given));
    /** What follows the unit is read with it, and the yes is to that too. */
    const follows = (operationId, reviewed, actor = 'manager') => entry.run(as(actor), async (view) => operationGateway.previewFollows(view, requestOf(operationId, reviewed), operationMediation.issueInvocation(view, 'UI')));
    const requestOf = (operationId, reviewed) => ({
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.input ?? null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: reviewed.grant ?? null,
    });
    const confirm = async (operationId, reviewed, actor = 'manager') => {
        const read = await follows(operationId, reviewed, actor);
        return entry.run(as(actor), (view) => operationGateway.invoke(view, requestOf(operationId, reviewed), operationMediation.issueInvocation(view, 'UI', undefined, undefined, read?.digest)));
    };
    const said = ({ review: told }) => [
        ...(told.actionLines ?? []).flatMap((line) => [
            ...(line.notes ?? []),
            line.figures?.summary ?? '',
            ...(line.figures?.rows.map((row) => row.join(' | ')) ?? []),
            line.outcome === 'run'
                ? ''
                : `${line.operationId} ${line.outcome}: ${(0, plain_refusals_js_1.plainRefusalSentence)(line.refusal) ?? String(line.refusal?.stack)}`,
        ]),
        String(told.stopped?.stack ?? ''),
    ]
        .filter(Boolean)
        .join('\n');
    const lostOn = (day) => ({ [(0, proof_world_js_1.field)(`${several_units_js_1.UNIT}_lost_on`)]: day });
    let named = 0;
    /** An order with a line for each of these, agreed, out since its start. */
    const out = async (start, ends, 
    /** The day for which a visit is planned, where there is one. */
    stops, 
    /** By place in the order: a price a day agreed for that line alone. */
    own = {}, 
    /** By place in the order: a unit of another product, kept elsewhere. */
    stocks = {}) => {
        await w.clock(start);
        const one = await s.order(alder, `Order ${String((named += 1))}`);
        const lines = [];
        for (const end of ends)
            lines.push(await one.unit(start, end));
        if (!priced.has(w)) {
            priced.add(w);
            await w.publish(several_units_js_1.UNIT, lines[0].line, several_units_js_1.RULE, {
                day: '90',
                week: '630',
                fourWeek: '2520',
            });
        }
        if (stops !== undefined)
            for (const unit of lines)
                await w.edit(several_units_js_1.UNIT, unit.line, { stops_on: stops });
        for (const [k, day] of Object.entries(own))
            await w.publish(several_units_js_1.UNIT, lines[Number(k)].line, several_units_js_1.RULE, { day, week: '2520', fourWeek: '9000' }, { own: true });
        await one.move('agree');
        const units = [];
        for (const [k, unit] of lines.entries()) {
            const name = `L-${String(named)}${String(k + 1)}`;
            const pump = await w.create(several_units_js_1.PUMP, { name, replacement_price: '9400' }, {
                stock_item: (stocks[k] ?? s).item,
                kept_at: (stocks[k] ?? s).depot,
                out_at: (stocks[k] ?? s).out,
            });
            if (stops === undefined)
                await unit.move('agree');
            else
                await (0, press_followed_js_1.pressFollowed)(w.world.runtime, `northstar.app:operation.${several_units_js_1.UNIT}_action_agree`, (await w.onRecord(several_units_js_1.UNIT, unit.line)));
            await unit.hold(pump);
            await unit.confirm();
            // Stock is recorded at the real time, for the time it happened.
            await w.clock(Date.now());
            await unit.out(new Date((0, proof_world_js_1.at)(start)).toISOString());
            await w.clock(start);
            units.push({ ...unit, pump, name });
        }
        return { ...one, units };
    };
    const cents = async (line) => (await w.charges(line, several_units_js_1.INVOICE)).map((c) => c.cents);
    /** The invoices of an order that stand, with what their lines come to. */
    const bills = async () => {
        const found = [];
        for (const row of await w.world.list(`northstar.app:query.${several_units_js_1.INVOICE}_list`)) {
            const lines = await w.linesOf(several_units_js_1.INVOICE, row.recordId);
            found.push({
                id: row.recordId,
                state: await w.state(several_units_js_1.INVOICE, row.recordId),
                lines: lines
                    .map(({ values }) => Number(values[(0, proof_world_js_1.field)(`${several_units_js_1.INVOICE}_lines_amount`)]))
                    .sort((x, y) => x - y),
                text: JSON.stringify(lines.map(({ values }) => values)),
            });
        }
        return found;
    };
    const report = async (line, day) => {
        const reviewed = await review(lost_of_several_steps_js_1.REPORT, line, lostOn(day));
        strict_1.default.ok(reviewed.grant, said(reviewed));
        const done = await confirm(lost_of_several_steps_js_1.REPORT, reviewed);
        strict_1.default.equal(done.outcome, 'succeeded');
        return said(reviewed);
    };
    const undo = async (line) => {
        const reviewed = await review(lost_of_several_steps_js_1.UNDO, line);
        strict_1.default.ok(reviewed.grant, said(reviewed));
        const done = await confirm(lost_of_several_steps_js_1.UNDO, reviewed);
        strict_1.default.equal(done.outcome, 'succeeded');
        return said(reviewed);
    };
    const losses = async (order) => (await w.world.list(`northstar.app:query.${lost_of_several_steps_js_1.LOSS}_list`, {
        parentScope: {
            recordId: order,
            relationId: (0, proof_world_js_1.relation)(`${lost_of_several_steps_js_1.LOSS}_parent`),
        },
    })).length;
    /** The visits planned since `known` for the unit of that name. */
    const visits = async (unit, known) => Promise.all((await w.world.list(`northstar.app:query.${lost_of_several_steps_js_1.VISIT}_list`))
        .filter(({ recordId, values }) => !known.has(recordId) && values[(0, proof_world_js_1.field)(`${lost_of_several_steps_js_1.VISIT}_name`)] === unit)
        .map(async ({ recordId, values }) => ({
        id: recordId,
        day: String(values[(0, proof_world_js_1.field)(`${lost_of_several_steps_js_1.VISIT}_day`)]),
        state: await w.state(lost_of_several_steps_js_1.VISIT, recordId),
    })));
    return {
        ...s,
        outAt: s.out,
        customer: alder,
        review,
        follows,
        visits,
        confirm,
        said,
        lostOn,
        out,
        cents,
        bills,
        report,
        undo,
        losses,
    };
}
async function lostOfSeveralCases(t, w, code = '') {
    /** Stock is recorded at the real time, so all of it happened these days, and
     * each case has a stock item of its own. */
    const day = (days) => (0, lost_unit_world_js_1.at)(days).slice(0, 10);
    const start = (0, lost_unit_world_js_1.at)(-5);
    const now = () => w.clock(Date.now());
    const instant = (days) => new Date((0, proof_world_js_1.at)((0, lost_unit_world_js_1.at)(days))).toISOString();
    const fresh = async (own) => {
        const s = await lostOfSeveral(w, `${code}${own}`);
        const known = await s.bills();
        return {
            ...s,
            since: async () => (await s.bills()).filter(({ id }) => !known.some((one) => one.id === id)),
        };
    };
    await t.test('one of three is lost: its days and its price end, one bill, the others go on', async () => {
        const s = await fresh('');
        const o = await s.out(start, [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
        const [a, b, c] = o.units;
        strict_1.default.equal(await s.pieces(), '17/3');
        // C comes back after two days and is not billed yet.
        await now();
        await c.back(instant(-3));
        const told = await s.report(a.line, day(-3));
        // To the end of that day: three days. C: two.
        strict_1.default.deepEqual(await s.cents(a.line), ['27000'], told);
        strict_1.default.deepEqual(await s.cents(c.line), ['18000'], told);
        strict_1.default.deepEqual(await s.cents(b.line), [], told);
        const [bill, ...more] = await s.since();
        strict_1.default.equal(more.length, 0);
        strict_1.default.deepEqual(bill.lines, [180, 270, 9400]);
        strict_1.default.equal(bill.state, 'open');
        strict_1.default.match(bill.text, new RegExp(a.name, 'u'));
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, a.line), 'lost');
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, b.line), 'agreed');
        strict_1.default.equal(await w.state(several_units_js_1.ORDER, o.id), 'agreed');
        strict_1.default.equal(await w.state(several_units_js_1.PUMP, a.pump), 'lost');
        strict_1.default.equal(await s.losses(o.id), 1);
        // One came back, one is gone, one is still out.
        strict_1.default.equal(await s.pieces(), '18/1');
        // B goes on, comes back after four days, and is billed alone.
        await now();
        await b.back(instant(-1));
        strict_1.default.equal(await w.generate(several_units_js_1.ORDER, o.id), 'succeeded');
        strict_1.default.deepEqual(await s.cents(b.line), ['36000']);
        strict_1.default.deepEqual(await s.cents(a.line), ['27000']);
    });
    await t.test('the undo: it is out again with its price, its bill is void, and the others are billed again once', async () => {
        const s = await fresh('-U');
        const o = await s.out(start, [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
        const [a, b] = o.units;
        await now();
        await b.back(instant(-3));
        await s.report(a.line, day(-4));
        const [bill] = await s.since();
        strict_1.default.deepEqual(bill.lines, [180, 180, 9400]);
        strict_1.default.equal(await s.pieces(), '19/0');
        await s.undo(a.line);
        strict_1.default.equal(await w.state(several_units_js_1.INVOICE, bill.id), 'void');
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, a.line), 'agreed');
        strict_1.default.equal(await w.state(several_units_js_1.PUMP, a.pump), 'available');
        strict_1.default.equal(await s.losses(o.id), 0);
        strict_1.default.equal(await s.pieces(), '19/1');
        a.written(2);
        // A comes back now after all: every day since, each begun one whole.
        const days = Math.ceil((Date.now() - (0, proof_world_js_1.at)(start)) / 86_400_000);
        await now();
        await a.back();
        strict_1.default.equal(await w.generate(several_units_js_1.ORDER, o.id), 'succeeded');
        const standing = (await s.since()).filter(({ state }) => state !== 'void');
        strict_1.default.deepEqual(standing.map(({ lines }) => lines), [[180, days * 90]]);
    });
    await t.test('two units of one order are lost, one after the other, and the first is taken back alone', async () => {
        const s = await fresh('-T');
        const o = await s.out(start, [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
        const [a, b] = o.units;
        await now();
        await s.report(a.line, day(-4));
        await s.report(b.line, day(-3));
        strict_1.default.deepEqual((await s.since())
            .map(({ lines }) => lines)
            .sort((x, y) => x[0] - y[0]), [
            [180, 9400],
            [270, 9400],
        ]);
        await s.undo(a.line);
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, a.line), 'agreed');
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, b.line), 'lost');
        strict_1.default.equal(await s.losses(o.id), 1);
        strict_1.default.deepEqual((await s.since())
            .filter(({ state }) => state !== 'void')
            .map(({ lines }) => lines), [[270, 9400]]);
        strict_1.default.equal(await s.pieces(), '18/1');
    });
    await t.test('a unit exchanged on its line and then lost: the one that is out now is lost, and the undo brings that one back', async () => {
        const s = await fresh('-X');
        const o = await s.out(start, [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
        const [a] = o.units;
        const other = await w.create(several_units_js_1.PUMP, { name: 'L-X9', replacement_price: '8800' }, { stock_item: s.item, kept_at: s.depot, out_at: s.outAt });
        await now();
        await a.exchange(other);
        strict_1.default.equal(await s.pieces(), '18/2');
        const days = Math.ceil((Date.now() - (0, proof_world_js_1.at)(start)) / 86_400_000);
        const told = await s.report(a.line, day(0));
        const [bill] = await s.since();
        // The line's days run on over the exchange; the price is the second pump's.
        strict_1.default.deepEqual(bill.lines, [days * 90, 8800], told);
        strict_1.default.match(bill.text, /L-X9/u);
        strict_1.default.equal(await w.state(several_units_js_1.PUMP, other), 'lost');
        strict_1.default.equal(await w.state(several_units_js_1.PUMP, a.pump), 'available');
        strict_1.default.equal(await s.pieces(), '18/1');
        await s.undo(a.line);
        strict_1.default.equal(await w.state(several_units_js_1.INVOICE, bill.id), 'void');
        strict_1.default.equal(await w.state(several_units_js_1.PUMP, other), 'available');
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, a.line), 'agreed');
        strict_1.default.equal(await s.pieces(), '18/2');
    });
    await t.test('a line with a price of its own is billed at it to the day of the loss, the others at the list', async () => {
        const s = await fresh('-P');
        const o = await s.out(start, [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)], undefined, { 0: '120' });
        const [a, b] = o.units;
        await now();
        await b.back(instant(-3));
        const told = await s.report(a.line, day(-3));
        const [bill] = await s.since();
        // Three days at 120.00, two at 90.00.
        strict_1.default.deepEqual(await s.cents(a.line), ['36000'], told);
        strict_1.default.deepEqual(bill.lines, [180, 360, 9400], told);
        await s.undo(a.line);
        strict_1.default.deepEqual(await s.cents(a.line), []);
    });
    await t.test('a unit booked in a set: the report says before the yes that it cannot be taken back, and the undo says why', async () => {
        const s = await fresh('-S');
        const o = await s.out(start, [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
        const [a, b] = o.units;
        await now();
        // FIXTURE: as a set books it; this design has none.
        await w.pool.query(`DO $$ BEGIN SET LOCAL session_replication_role=replica;
           UPDATE platform.booking_commitments f SET group_id=gen_random_uuid(),group_kind='kit'
             FROM platform.booking_owner_cursors c
            WHERE c.owner_key=f.owner_key AND c.record_id='${a.line}'; END $$`);
        const other = await s.review(lost_of_several_steps_js_1.REPORT, b.line, s.lostOn(day(-3)));
        strict_1.default.doesNotMatch(s.said(other), /one of a set/u);
        strict_1.default.match(await s.report(a.line, day(-3)), /booked as one of a set\. Once it is reported lost, that cannot be taken back/u);
        const undone = await s.review(lost_of_several_steps_js_1.UNDO, a.line);
        strict_1.default.match(s.said(undone), /booked as one of a set, so the report cannot be taken back/u);
        strict_1.default.equal(await w.state(several_units_js_1.UNIT, a.line), 'lost');
    });
    await t.test('what was planned for the lost unit is named before the yes and called off with it; the others keep theirs, and the undo takes it up again', async () => {
        const s = await fresh('-F');
        const earlier = new Set((await w.world.list(`northstar.app:query.${lost_of_several_steps_js_1.VISIT}_list`)).map(({ recordId }) => recordId));
        const o = await s.out(start, [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)], day(5));
        const [a, b] = o.units;
        const planned = { day: day(5), state: 'planned' };
        const of = async (unit) => (await s.visits(unit, earlier)).map(({ day, state }) => ({
            day,
            state,
        }));
        strict_1.default.deepEqual(await of('Unit 1'), [planned]);
        await now();
        const reviewed = await s.review(lost_of_several_steps_js_1.REPORT, a.line, s.lostOn(day(-3)));
        strict_1.default.ok(reviewed.grant, s.said(reviewed));
        const read = await s.follows(lost_of_several_steps_js_1.REPORT, reviewed);
        strict_1.default.match(read?.sentences.join(' ') ?? '', /called off/iu);
        await s.confirm(lost_of_several_steps_js_1.REPORT, reviewed);
        strict_1.default.deepEqual(await of('Unit 1'), [
            { day: day(5), state: 'not_needed' },
        ]);
        strict_1.default.deepEqual(await of('Unit 2'), [planned]);
        const undone = await s.review(lost_of_several_steps_js_1.UNDO, a.line);
        strict_1.default.ok(undone.grant, s.said(undone));
        const again = await s.follows(lost_of_several_steps_js_1.UNDO, undone);
        strict_1.default.match(again?.sentences.join(' ') ?? '', /taken up again/iu);
        await s.confirm(lost_of_several_steps_js_1.UNDO, undone);
        strict_1.default.deepEqual(await of('Unit 1'), [planned]);
        // One that is under way is left alone, and named.
        const [visit] = await s.visits('Unit 2', earlier);
        await w.move(lost_of_several_steps_js_1.VISIT, visit.id, 'start');
        const other = await s.review(lost_of_several_steps_js_1.REPORT, b.line, s.lostOn(day(-3)));
        strict_1.default.ok(other.grant, s.said(other));
        const done = await s.confirm(lost_of_several_steps_js_1.REPORT, other);
        strict_1.default.equal(done.outcome, 'succeeded');
        strict_1.default.match(JSON.stringify(done.capabilityResult), /is started already, so it stays as it is/u);
        strict_1.default.equal((await s.visits('Unit 2', earlier))[0].state, 'under_way');
    });
    await t.test('two people report two units of one order at the same moment, beside a Generate: nobody is ended, each is billed once', async () => {
        const s = await fresh('-R');
        const o = await s.out(start, [(0, lost_unit_world_js_1.at)(5), (0, lost_unit_world_js_1.at)(5)]);
        const [a, b] = o.units;
        const before = await (0, exports.deadlocks)(w);
        await now();
        const press = async (line, actor) => {
            for (let turn = 0;; turn += 1) {
                const reviewed = await s.review(lost_of_several_steps_js_1.REPORT, line, s.lostOn(day(-4)), actor);
                // On a slow machine a page can wait longer than it may for the other
                // one: it says "try again", and it is asked again.
                if (turn < 3 &&
                    !reviewed.grant &&
                    (reviewed.review.actionLines ?? []).some((line) => line.outcome === 'tryAgain'))
                    continue;
                strict_1.default.ok(reviewed.grant, s.said(reviewed));
                try {
                    return (await s.confirm(lost_of_several_steps_js_1.REPORT, reviewed, actor)).outcome;
                }
                catch (error) {
                    // Whoever was second reads it again, with what the first one billed.
                    if (turn > 2)
                        throw error;
                }
            }
        };
        strict_1.default.deepEqual(await Promise.all([
            press(a.line, 'manager'),
            press(b.line, 'buyer'),
            w.generate(several_units_js_1.ORDER, o.id),
        ]).then((all) => all.slice(0, 2)), ['succeeded', 'succeeded']);
        strict_1.default.equal(await (0, exports.deadlocks)(w), before);
        strict_1.default.deepEqual(await s.cents(a.line), ['18000']);
        strict_1.default.deepEqual(await s.cents(b.line), ['18000']);
        strict_1.default.deepEqual((await s.since()).flatMap(({ lines }) => lines).sort((x, y) => x - y), [180, 180, 9400, 9400]);
    });
}
/** How many PostgreSQL ended because two waited for each other. */
const deadlocks = async (w) => Number((await w.pool.query('SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname=current_database()')).rows[0].n);
exports.deadlocks = deadlocks;
