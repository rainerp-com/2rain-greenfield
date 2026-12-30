"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-724 (estimate 280 s)
/**
 * KIND-COUNT-1, a company that wants to be told and not stopped: more can be
 * promised than there is, the page says so before the yes, and the bookings
 * that are short are named on their own page and in one list, in the order in
 * which they were asked for. A thing counts from the day it is expected.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
(0, node_test_1.default)('told, not stopped', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('kind-count-told', (0, kind_count_steps_js_1.KIND_STEPS)('warn'), async (w) => {
    await w.clock('2027-06-01T09:00');
    const y = await (0, kind_count_world_js_1.kindYard)(w);
    const [p1, p2, p3] = y.pumps;
    const alder = await y.lineOf('Alder');
    const birk = await y.lineOf('Birk');
    const cedar = await y.lineOf('Cedar');
    await alder.unit.hold(p1);
    await alder.unit.confirm();
    await birk.asks.hold('1');
    await birk.asks.confirm();
    await t.test('two when one is free: the page says 1, and makes it', async () => {
        const page = await (0, kind_count_world_js_1.askPage)(w, cedar.unit.line, y.kind, '2');
        strict_1.default.match(page, /Small: only 1 is free then\. It can be booked all the same/u);
        strict_1.default.match(await (0, kind_count_world_js_1.askPage)(w, cedar.unit.line, y.kind, '1'), /1 of Small is free for these hours\./u);
        await w.clock('2027-06-01T09:05');
        strict_1.default.equal(await cedar.asks.hold('2'), 'succeeded');
        // The press itself says it too; one that fits says that nothing is.
        strict_1.default.equal(cedar.asks.answer()?.missingOfKind, 1);
        strict_1.default.equal(birk.asks.answer()?.missingOfKind, 0);
        strict_1.default.equal(await cedar.asks.confirm(), 'succeeded');
        // Birk asked first and is served; Cedar has one of two.
        const short = await y.short();
        strict_1.default.deepEqual(short?.lines.map((one) => [one.by.recordId, one.asked, one.missing]), [[cedar.unit.line, 2, 1]]);
    });
    await t.test('one is lost: both are short, nobody is cancelled', async () => {
        await w.move(several_units_js_1.PUMP, p3, 'report_lost');
        await w.move(several_units_js_1.PUMP, p2, 'break');
        const short = await y.short();
        strict_1.default.deepEqual(short?.lines.map((one) => [one.by.recordId, one.asked, one.missing]), [
            [birk.unit.line, 1, 1],
            [cedar.unit.line, 2, 2],
        ]);
        for (const one of [birk, cedar])
            strict_1.default.match(await w.page(several_units_js_1.UNIT, one.unit.line), /More is asked for than there is .*of Small, 2027-06-10 09:00 to 2027-06-12 09:00: \d (?:is|are) missing\. .*Nothing was cancelled\./u);
        strict_1.default.doesNotMatch(await w.page(several_units_js_1.UNIT, alder.unit.line), /More is asked for/u);
        const list = await (0, kind_count_world_js_1.listPage)(w, several_units_js_1.KIND);
        strict_1.default.match(list, /More is asked for than there is/u);
        strict_1.default.equal((list.match(/asks for \d of Small/gu) ?? []).length, 2);
        strict_1.default.equal((await y.asks(cedar.unit.line).seen())?.quantity, 2);
        await w.move(several_units_js_1.PUMP, p2, 'mend');
        await w.move(several_units_js_1.PUMP, p3, 'find');
    });
    await t.test('by name while another needs it: said, and made', async () => {
        const dune = await y.lineOf('Dune');
        const page = await y.namePage(dune.unit.line, p3);
        strict_1.default.match(page, /P-3 is not available: it is needed for what others asked for by kind\. It can be booked all the same/u);
        await dune.unit.hold(p3);
        await dune.unit.confirm();
        strict_1.default.equal((await y.live(dune.unit.line, several_units_js_1.SLOT))?.state, 'confirmed');
        strict_1.default.deepEqual((await y.short())?.lines.map((one) => [one.by.recordId, one.missing]), [[cedar.unit.line, 2]]);
        // Booked by somebody already it is refused all the same: that is one thing.
        const elm = await y.lineOf('Elm');
        await strict_1.default.rejects(elm.unit.hold(p3), /booking\.noLongerAvailable/u);
        await dune.unit.cancel();
    });
    await t.test('one that is expected counts from its day', async () => {
        await cedar.asks.cancel();
        const p4 = await y.pump('P-4');
        await w.edit(several_units_js_1.PUMP, p4, { expected: '2027-06-11' });
        strict_1.default.equal(await y.belongs('add', y.kind, p4), 'succeeded');
        strict_1.default.equal(await y.free(kind_count_world_js_1.FROM, kind_count_world_js_1.TO), 1);
        strict_1.default.equal(await y.free('2027-06-10T09:00', '2027-06-10T18:00'), 1);
        strict_1.default.equal(await y.free('2027-06-11T09:00', '2027-06-12T09:00'), 2);
        strict_1.default.match(await birk.asks.choose(p4), /booking\.kindNotArrived/u);
    });
    await t.test('moved into days that are full: made, and named', async () => {
        const own = await (0, kind_count_world_js_1.kindYard)(w, '-J');
        const [from, to] = ['2027-07-01T09:00', '2027-07-03T09:00'];
        const [one, two, three] = [
            await own.lineOf('Gale'),
            await own.lineOf('Hill'),
            await own.lineOf('Isle', from, to),
        ];
        strict_1.default.equal(await one.asks.hold('2'), 'succeeded');
        await w.clock('2027-06-01T09:10');
        strict_1.default.equal(await two.asks.hold('1'), 'succeeded');
        await w.clock('2027-06-01T09:12');
        strict_1.default.equal(await three.asks.hold('2', from, to), 'succeeded');
        await w.move(several_units_js_1.PUMP, own.pumps[2], 'report_lost');
        const short = async () => (await own.short(own.kind))?.lines.map((l) => [
            l.by.recordId,
            l.missing,
        ]);
        strict_1.default.deepEqual(await short(), [[two.unit.line, 1]]);
        strict_1.default.equal(await two.asks.dates(from, to), 'succeeded');
        // Nobody is short in June any more. In July Hill asked before Isle did.
        const [[who, missing] = []] = (await short()) ?? [];
        strict_1.default.deepEqual([who, missing], [three.unit.line, 1]);
    });
}));
