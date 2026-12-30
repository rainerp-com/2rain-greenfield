"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-585 (estimate 120 s)
/**
 * RECORD-FOLLOWS-1 on a database: the dates of the charter, by three trades
 * that share one part (`record-follows-fixture.ts`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const record_follows_world_js_1 = require("../helpers/record-follows-world.js");
const J12 = '2031-06-12';
const J15 = '2031-06-15';
const J18 = '2031-06-18';
async function confirmedLine(w, name, stops) {
    const order = await w.add('order', { name: `O-${name}` });
    await w.move('order', order.recordId, 'confirm');
    const line = await w.line(order.recordId, name, stops);
    return { order: order.recordId, line: line.recordId, made: line };
}
(0, node_test_1.default)('a record that follows: made, moved and called off with the first one', async (t) => {
    await (0, record_follows_world_js_1.followsWorld)(async (w) => {
        await t.test('today: the button alone, without the part, is pressed by hand and once', async () => {
            const { line } = await confirmedLine(w, 'L-today');
            strict_1.default.deepEqual(await w.plan('collection', line), []);
        });
        await t.test('H1: a stop on 12 June plans one collection for 12 June, and says so first', async () => {
            const { line } = await confirmedLine(w, 'L1');
            const saved = await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J12 });
            const said = [
                'Collection for 12 June 2031 is planned (Line “L1”).',
                'Check for 12 June 2031 is planned (Collection “L1”).',
            ];
            strict_1.default.deepEqual(saved.read, said);
            strict_1.default.deepEqual(saved.notes, said);
            strict_1.default.deepEqual(await w.plan('collection', line), [`planned ${J12}`]);
            const [job] = await w.following('collection', line);
            strict_1.default.deepEqual(await w.plan('check', job.recordId), [
                `planned ${J12}`,
            ]);
            const moved = await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J15 });
            strict_1.default.deepEqual(moved.read, [
                'Collection “L1” moves from 12 June 2031 to 15 June 2031 (Line “L1”).',
                'Check “L1” moves from 12 June 2031 to 15 June 2031 (Collection “L1”).',
            ]);
            const after = await w.following('collection', line);
            strict_1.default.deepEqual(after.map(({ recordId, day }) => [recordId, day]), [[job.recordId, J15]], 'the same collection moved');
            await w.move('collection', job.recordId, 'leave');
            const late = await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J18 });
            strict_1.default.deepEqual(late.read, [
                'Collection “L1” is started already, so it stays as it is, on 15 June 2031 (Line “L1”).',
            ]);
            strict_1.default.deepEqual(await w.plan('collection', line), [
                `under_way ${J15}`,
            ]);
            strict_1.default.deepEqual(await w.plan('check', job.recordId), [
                `planned ${J15}`,
            ]);
        });
        await t.test('H2: the order goes back to a quote: first stage called off, started named; and up again', async () => {
            const { order, line } = await confirmedLine(w, 'L2a', J12);
            const second = await w.line(order, 'L2b', J12);
            const [one] = await w.following('collection', line);
            const [two] = await w.following('collection', second.recordId);
            strict_1.default.ok(one && two, 'two lines on one day have one collection each');
            strict_1.default.notEqual(one.recordId, two.recordId);
            await w.move('collection', two.recordId, 'leave');
            const back = await w.move('order', order, 'back_to_quote');
            strict_1.default.deepEqual([...back.read].sort(), [
                'Check “L2a” for 12 June 2031 is called off (Collection “L2a”).',
                'Collection “L2a” for 12 June 2031 is called off (Line “L2a”).',
                'Collection “L2b” is started already, so it stays as it is, on 12 June 2031 (Line “L2b”).',
            ]);
            strict_1.default.deepEqual(await w.plan('collection', line), [
                `not_needed ${J12}`,
            ]);
            strict_1.default.deepEqual(await w.plan('collection', second.recordId), [
                `under_way ${J12}`,
            ]);
            // While it is a quote a new date plans nothing.
            const quoted = await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J15 });
            strict_1.default.deepEqual(quoted.read, []);
            const again = await w.move('order', order, 'confirm');
            strict_1.default.ok(again.read.includes('Collection “L2a” is taken up again for 15 June 2031 (Line “L2a”).'), JSON.stringify(again.read));
            const now = await w.following('collection', line);
            strict_1.default.deepEqual(now.map(({ recordId, stage, day }) => [recordId, stage, day]), [[one.recordId, 'planned', J15]], 'back and forth again: one record');
            strict_1.default.deepEqual(await w.plan('check', one.recordId), [
                `planned ${J15}`,
            ]);
        });
        await t.test('H3: planned on another day by hand, called off by hand, the date taken away', async () => {
            const { line } = await confirmedLine(w, 'L3', J12);
            const [job] = await w.following('collection', line);
            await w.edit('collection', job.recordId, { day: '2031-06-14' });
            const saved = await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J15 });
            strict_1.default.deepEqual(saved.read, [
                'Collection “L3” is on 14 June 2031, not on 12 June 2031, so it stays there (Line “L3”). Change its day on its own page.',
            ]);
            const gone = await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: null });
            strict_1.default.ok(gone.read[0].includes('is called off'), gone.read[0]);
            strict_1.default.deepEqual(await w.plan('collection', line), [
                'not_needed 2031-06-14',
            ]);
            const other = await confirmedLine(w, 'L3b', J12);
            const [byHand] = await w.following('collection', other.line);
            await w.move('collection', byHand.recordId, 'call_off');
            const asked = await w.edit(record_follows_fixture_js_1.LINE, other.line, { stops_on: J15 });
            strict_1.default.deepEqual(asked.read, [
                'Collection “L3b” was called off, so no Collection is planned for 15 June 2031 (Line “L3b”).',
            ]);
            strict_1.default.equal((await w.following('collection', other.line)).length, 1);
        });
        await t.test('H4: a press that changes no follower asks nothing, and one without the yes does nothing', async () => {
            const { line } = await confirmedLine(w, 'L4', J12);
            strict_1.default.deepEqual((await w.edit(record_follows_fixture_js_1.LINE, line, { note: 'Gate 2' })).read, []);
            await strict_1.default.rejects(w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J15 }, { yes: 'none' }), (error) => error instanceof record_follows_js_1.RecordFollowsReview &&
                !error.changed &&
                error.sentences.length === 2);
            await strict_1.default.rejects(w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J15 }, { yes: 'f'.repeat(64) }), (error) => error instanceof record_follows_js_1.RecordFollowsReview && error.changed);
            await strict_1.default.rejects(w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J15 }, { yes: 'none', channel: 'AGENT' }), (error) => error instanceof record_follows_js_1.RecordFollowsRefusal &&
                error.sentence.startsWith('Nothing was saved. This would also change'));
            strict_1.default.deepEqual(await w.plan('collection', line), [`planned ${J12}`]);
            const stored = await w.stored(record_follows_fixture_js_1.LINE, line);
            strict_1.default.ok(JSON.stringify(stored.values).includes(J12), 'the line kept its date');
        });
        await t.test('M1: a unit reaches Painting and its assembly is there; back and forth leaves one that stands', async () => {
            const unit = await w.add('unit', { name: 'U1' });
            const painted = await w.move('unit', unit.recordId, 'paint');
            strict_1.default.deepEqual(painted.read, ['Assembly is planned (Unit “U1”).']);
            const cut = await w.move('unit', unit.recordId, 'cut_again');
            strict_1.default.deepEqual(cut.read, [
                'Assembly “U1” is called off (Unit “U1”).',
            ]);
            await w.move('unit', unit.recordId, 'paint');
            const all = await w.plan('assembly', unit.recordId);
            strict_1.default.deepEqual([...all].sort(), ['not_needed null', 'planned null']);
        });
        await t.test('R1: a repair that is agreed has its test planned; nothing before that', async () => {
            const repair = await w.add('repair', { name: 'R1', promised: J12 });
            strict_1.default.deepEqual(repair.read, []);
            const agreed = await w.move('repair', repair.recordId, 'agree');
            strict_1.default.deepEqual(agreed.read, [
                'Test for 12 June 2031 is planned (Repair “R1”).',
            ]);
            strict_1.default.deepEqual(await w.plan('test', repair.recordId), [
                `planned ${J12}`,
            ]);
        });
        await t.test('H5: given again while a started one stands, scheduled still follows, one made by hand is the one', async () => {
            const { line } = await confirmedLine(w, 'L5', J12);
            const [job] = await w.following('collection', line);
            await w.move('collection', job.recordId, 'schedule');
            const moved = await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: J15 });
            strict_1.default.ok(moved.read[0].includes('moves from 12 June 2031 to 15 June 2031'), moved.read[0]);
            strict_1.default.deepEqual(await w.plan('collection', line), [
                `scheduled ${J15}`,
            ]);
            await w.move('collection', job.recordId, 'start');
            await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: null });
            const again = await w.edit(record_follows_fixture_js_1.LINE, line, { stops_on: '2031-06-20' });
            strict_1.default.deepEqual(again.read, [
                'Collection “L5” is started already, so it stays as it is, on 15 June 2031 (Line “L5”).',
            ]);
            strict_1.default.deepEqual(await w.plan('collection', line), [
                `under_way ${J15}`,
            ]);
            // Called off from Scheduled by the action for that stage.
            const other = await confirmedLine(w, 'L5b', J12);
            const [two] = await w.following('collection', other.line);
            await w.move('collection', two.recordId, 'schedule');
            await w.edit(record_follows_fixture_js_1.LINE, other.line, { stops_on: null });
            strict_1.default.deepEqual(await w.plan('collection', other.line), [
                `not_needed ${J12}`,
            ]);
            const third = await confirmedLine(w, 'L5c');
            const hand = await w.add('collection', { name: 'By hand' }, { line: third.line });
            const given = await w.edit(record_follows_fixture_js_1.LINE, third.line, { stops_on: J12 });
            strict_1.default.deepEqual(given.read.slice(0, 1), [
                'Collection “By hand” moves to 12 June 2031 (Line “L5c”).',
            ]);
            strict_1.default.deepEqual((await w.following('collection', third.line)).map((one) => one.recordId), [hand.recordId]);
        });
    });
});
