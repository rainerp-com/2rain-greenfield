"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-666 (estimate 150 s)
/**
 * GOING-OUT-1 on PostgreSQL: a job of a made-up company goes out only when its
 * bills are paid. What counts and what does not, the same question again at the
 * hand-over, two people at once, and the one action that lets a job go unpaid.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const going_out_world_js_1 = require("../helpers/going-out-world.js");
const money_asks_design_js_1 = require("../helpers/money-asks-design.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
(0, node_test_1.default)('nothing goes out before it is paid', { timeout: 900_000 }, (t) => (0, going_out_world_js_1.withGoingWorld)('going-out-paid', async (w) => {
    const job = (name, amount = '180.00') => w.priced(money_asks_design_js_1.JOB, name, [[name, amount]]);
    const ready = (id) => w.move(money_asks_design_js_1.JOB, 'make_ready', id);
    await t.test('no bill, a draft, half of it, then all of it', async () => {
        const one = await job('Gate');
        strict_1.default.match(await ready(one.id), /Nothing is billed for Gate yet/u);
        const bill = (await w.bill(money_asks_design_js_1.JOB, one.id));
        const draft = /A bill of Gate is a draft/u;
        strict_1.default.match((await w.stops(money_asks_design_js_1.JOB, 'make_ready', one.id)) ?? '', draft);
        strict_1.default.match(await ready(one.id), draft);
        await w.issue(bill);
        const owes = /Gate is not paid yet: CAD 180\.00 is missing\. Its bills come to CAD 180\.00, and has to be paid|Gate is not paid yet: CAD 180\.00 is missing\./u;
        strict_1.default.match(await ready(one.id), owes);
        await w.pay(bill, '100');
        strict_1.default.match(await ready(one.id), /CAD 80\.00 is missing\. .* Paid CAD 100\.00, held for it CAD 0\.00\. Open: B\S* with CAD 80\.00\. .*or hold it for this record as Deposits held\./u);
        strict_1.default.equal(await w.stage(money_asks_design_js_1.JOB, one.id), 'draft');
        await w.pay(bill, '80');
        strict_1.default.equal(await w.stops(money_asks_design_js_1.JOB, 'make_ready', one.id), null);
        strict_1.default.equal(await ready(one.id), 'done');
    });
    await t.test('money held for the job counts, until it is let go', async () => {
        const one = await job('Roof');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        await w.pay(bill, '80');
        const payment = await w.receive('100');
        const held = await w.hold(payment, one.id, '100');
        strict_1.default.equal(await ready(one.id), 'done');
        const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
        await w.freeHeld(payment, held.id);
        strict_1.default.match(await tent.out(), /booking\.notPaid .*CAD 100\.00 is missing/u);
        strict_1.default.equal(await tent.state(), 'confirmed');
    });
    await t.test('a payment that is taken back stops the hand-over', async () => {
        const one = await job('Yard');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        const paid = await w.pay(bill, '180');
        strict_1.default.equal(await ready(one.id), 'done');
        const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
        strict_1.default.equal(await tent.stops(), null);
        // Between what the page showed and the yes.
        await paid.back();
        const why = /Yard is not paid yet: CAD 180\.00 is missing/u;
        strict_1.default.match(await tent.out(), why);
        strict_1.default.match((await tent.stops()) ?? '', why);
        strict_1.default.equal(await tent.state(), 'confirmed', 'it went out unpaid');
        await paid.again();
        strict_1.default.equal(await tent.out(), 'done');
        strict_1.default.equal(await tent.state(), 'inUse');
    });
    await t.test('let go by one action, not by another that leads to its stage', async () => {
        const one = await job('Tower');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        const paid = await w.pay(bill, '180');
        strict_1.default.equal(await ready(one.id), 'done');
        await paid.back();
        // An everyday action, into the stage "Send unpaid" leads to.
        strict_1.default.equal(await w.move(money_asks_design_js_1.JOB, 'go_on_site', one.id), 'done');
        strict_1.default.equal(await w.stage(money_asks_design_js_1.JOB, one.id), 'site');
        const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
        const why = /Tower is not paid yet: CAD 180\.00 is missing/u;
        strict_1.default.match((await tent.stops()) ?? 'asks nothing', why);
        strict_1.default.match(await tent.out(), why, 'it went out, and nobody was asked');
        strict_1.default.equal(await tent.state(), 'confirmed');
        await paid.again();
        strict_1.default.equal(await tent.out(), 'done');
    });
    await t.test('a deposit that is not ticked pays nothing', async () => {
        const one = await job('Tent rent');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        await w.hold(await w.receive('500'), one.id, '500');
        const why = /Tent rent is not paid yet: CAD 180\.00 is missing\. .*held for it CAD 0\.00\. CAD 500\.00 \(Deposits held\) is held for it and does not count as paid\. Open: B\S* with CAD 180\.00\. Record the payment and use it on the bill\. Nothing was changed\.$/u;
        strict_1.default.match((await w.stops(money_asks_design_js_1.JOB, 'settle', one.id)) ?? 'goes', why);
        strict_1.default.match(await w.move(money_asks_design_js_1.JOB, 'settle', one.id), /CAD 180\.00 is missing/u);
        strict_1.default.match((await w.pressed(money_asks_design_js_1.JOB, one.id, 'settle')).text, /CAD 500\.00 \(Deposits held\) is held for it and does not count as paid/u);
        // By the rule that ticks it, the same job is paid.
        strict_1.default.equal(await w.stops(money_asks_design_js_1.JOB, 'make_ready', one.id), null);
        await w.pay(bill, '180');
        strict_1.default.equal(await w.move(money_asks_design_js_1.JOB, 'settle', one.id), 'done');
    });
    await t.test('another one goes out only when it is paid', async () => {
        const one = await job('Dome');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        const paid = await w.pay(bill, '180');
        strict_1.default.equal(await ready(one.id), 'done');
        const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
        await paid.back();
        // It is only booked: an exchange puts nothing out.
        strict_1.default.equal(await tent.swapStops(), null);
        strict_1.default.equal(await tent.swap(), 'done');
        await paid.again();
        strict_1.default.equal(await tent.out(), 'done');
        const first = await tent.unit();
        strict_1.default.equal(await tent.swapStops(), null);
        await paid.back();
        strict_1.default.match((await tent.swapStops()) ?? 'asks nothing', /Dome is not paid yet: CAD 180\.00 is missing/u);
        strict_1.default.match(await tent.swap(), /booking\.notPaid .*Dome is not paid yet: CAD 180\.00 is missing/u);
        strict_1.default.equal(await tent.unit(), first, 'the exchange was kept');
        await paid.again();
        strict_1.default.equal(await tent.swap(), 'done');
        strict_1.default.notEqual(await tent.unit(), first);
    });
    await t.test('the same press again says what the first did', async () => {
        const one = await job('Stand');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        const paid = await w.pay(bill, '180');
        strict_1.default.equal(await ready(one.id), 'done');
        const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
        const press = await tent.outByKey();
        strict_1.default.equal(await press(), 'done');
        await paid.back();
        strict_1.default.equal(await press(), 'done', 'it said that nothing was done');
        strict_1.default.equal(await tent.state(), 'inUse');
        // Another press by another key is asked, and hands nothing over.
        strict_1.default.notEqual(await (await tent.outByKey())(), 'done');
        // One that was refused is no press that was done.
        const next = await job('Bench');
        await w.billAndIssue(money_asks_design_js_1.JOB, next.id);
        const other = await (await w.booked(money_asks_design_js_1.JOB, next.id)).outByKey();
        strict_1.default.match(await other(), /Bench is not paid yet/u);
        strict_1.default.match(await other(), /Bench is not paid yet/u);
    });
    await t.test('the pages say what is missing, and lead to it', async () => {
        const one = await job('Porch');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        const link = new RegExp(`<a href="[^"]*record=${bill}[^"]*">Bill B`, 'u');
        const stopped = await w.pressed(money_asks_design_js_1.JOB, one.id, 'make_ready');
        strict_1.default.match(stopped.text, /Porch is not paid yet: CAD 180\.00 is missing/u);
        strict_1.default.match(stopped.html, link);
        const paid = await w.pay(bill, '180');
        const free = await w.pressed(money_asks_design_js_1.JOB, one.id, 'make_ready');
        strict_1.default.match(free.text, /are paid as far as they have to be/u);
        strict_1.default.doesNotMatch(free.html, link);
        const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
        const button = 'unit_start';
        // Read while it was paid, confirmed when it is not.
        const read = await w.task(money_asks_design_js_1.JOB, one.id, button);
        strict_1.default.ok(read.offered, read.review.text.slice(-900));
        await paid.back();
        strict_1.default.match(await read.yes(), /Porch is not paid yet: CAD 180\.00 is missing\..*Nothing was handed over/u);
        strict_1.default.equal(await tent.state(), 'confirmed');
        const now = await w.task(money_asks_design_js_1.JOB, one.id, button);
        strict_1.default.equal(now.offered, false, 'a yes that would be refused');
        strict_1.default.match(now.review.text, /CAD 180\.00 is missing/u);
        strict_1.default.match(now.review.html, link);
        await paid.again();
        strict_1.default.match(await (await w.task(money_asks_design_js_1.JOB, one.id, button)).yes(), /Hand over|handed over|done/iu);
        strict_1.default.equal(await tent.state(), 'inUse');
    });
    await t.test('an action of another record hands nothing over unpaid', async () => {
        const one = await job('Arch');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
        const extra = await w.priced(money_asks_design_js_1.EXTRA, 'Lights', [], { job: one.id });
        const page = await w.pressed(money_asks_design_js_1.EXTRA, extra.id, 'take_along');
        const done = await w.goOn(money_asks_design_js_1.EXTRA, extra.id, page.html);
        strict_1.default.match(done.text, /Arch is not paid yet: CAD 180\.00 is missing.*Nothing was done/u);
        strict_1.default.equal(await w.stage(money_asks_design_js_1.EXTRA, extra.id), 'draft');
        strict_1.default.equal(await tent.state(), 'confirmed', 'it went out unpaid');
        await w.pay(bill, '180');
        const again = await w.pressed(money_asks_design_js_1.EXTRA, extra.id, 'take_along');
        await w.goOn(money_asks_design_js_1.EXTRA, extra.id, again.html);
        strict_1.default.equal(await w.stage(money_asks_design_js_1.EXTRA, extra.id), 'along');
        strict_1.default.equal(await tent.state(), 'inUse');
    });
    await t.test('two at once: one of them waits its turn', async () => {
        const one = await job('Wall');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        const paid = await w.pay(bill, '180');
        const other = await w.pool.connect();
        try {
            await other.query('BEGIN');
            await other.query(`SELECT 1 FROM north_star_module.${await w.tableOf(money_asks_design_js_1.BILL)} WHERE record_id=$1 FOR NO KEY UPDATE`, [bill]);
            strict_1.default.match(await ready(one.id), /Somebody is changing a bill of Wall.*Try again/u);
        }
        finally {
            await other.query('ROLLBACK');
            other.release();
        }
        strict_1.default.equal(await ready(one.id), 'done');
        // The payment is taken back while the tent is handed over: whichever is
        // first, it is never out with the money gone before.
        const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
        const [out, back] = await Promise.all([
            tent.out(),
            paid.back().then(() => 'done', (error) => error.message),
        ]);
        const state = await tent.state();
        strict_1.default.equal(state === 'inUse', out === 'done', `${out} / ${back}`);
        if (out !== 'done')
            strict_1.default.match(out, /is not paid yet|Somebody is changing a bill/u);
    });
    await t.test('one action lets a job go, with a reason', async () => {
        const one = await job('Shed');
        const bill = await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        const first = await w.letGo(money_asks_design_js_1.JOB, 'let_go_unpaid', one.id);
        strict_1.default.match(first.sentence ?? '', /CAD 180\.00 is missing/u);
        strict_1.default.match(await first.confirm(), /“Why unpaid” on Shed is empty/u);
        await w.edit(money_asks_design_js_1.JOB, one.id, { why_unpaid: 'Pays on Friday' });
        // The figures move between the review and the yes.
        const seen = await w.letGo(money_asks_design_js_1.JOB, 'let_go_unpaid', one.id);
        await w.pay(bill, '100');
        strict_1.default.match(await seen.confirm(), /are not the ones you confirmed\. Shed is not paid yet: CAD 80\.00 is missing/u);
        strict_1.default.match(await w.move(money_asks_design_js_1.JOB, 'let_go_unpaid', one.id), /only from its own page/u, 'let go by somebody who saw no figure');
        const now = await w.letGo(money_asks_design_js_1.JOB, 'let_go_unpaid', one.id);
        strict_1.default.equal(await now.confirm(), 'done');
        strict_1.default.equal(await (await w.booked(money_asks_design_js_1.JOB, one.id)).out(), 'done');
        // Back where it is asked, it is asked.
        const again = await job('Barn');
        await w.billAndIssue(money_asks_design_js_1.JOB, again.id);
        strict_1.default.match(await (await w.booked(money_asks_design_js_1.JOB, again.id)).out(), /Barn is not paid yet/u, 'one that nobody let go went out');
    });
    await t.test('a share, and what a credit or another job does', async () => {
        const go = (id) => w.move(money_asks_design_js_1.EXTRA, 'go', id);
        const host = await job('Host');
        const extra = await w.priced(money_asks_design_js_1.EXTRA, 'Lamp', [['Lamp', '333.33']], {
            job: host.id,
        });
        const bill = await w.billAndIssue(money_asks_design_js_1.EXTRA, extra.id);
        // Half of 333.33 is 166.67.
        await w.pay(bill, '166.66');
        strict_1.default.match(await go(extra.id), /CAD 0\.01 is missing\..*50 % of it has to be paid, CAD 166\.67/u);
        // The bill of another record, paid whole, pays nothing here.
        const theirs = await w.billAndIssue(money_asks_design_js_1.JOB, host.id);
        await w.pay(theirs, '180');
        strict_1.default.match(await go(extra.id), /CAD 0\.01 is missing/u);
        await w.pay(bill, '0.01');
        strict_1.default.equal(await go(extra.id), 'done');
    });
    await t.test('who may not read the bills is told no figure', async () => {
        const one = await job('Fence');
        await w.billAndIssue(money_asks_design_js_1.JOB, one.id);
        await w.without(`${proof_names_js_1.N}permission.${money_asks_design_js_1.BILL}_read`, async () => {
            const told = await ready(one.id);
            strict_1.default.match(told, /The bills of Fence are not paid.*You cannot see/u);
            strict_1.default.doesNotMatch(told, /180/u);
            const tent = await w.booked(money_asks_design_js_1.JOB, one.id);
            strict_1.default.doesNotMatch(await tent.out(), /180/u);
            await w.edit(money_asks_design_js_1.JOB, one.id, { why_unpaid: 'x' });
            const blind = await w.letGo(money_asks_design_js_1.JOB, 'let_go_unpaid', one.id);
            strict_1.default.match(await blind.confirm(), /Somebody who may see them/u);
        });
    });
}));
