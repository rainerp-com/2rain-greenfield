"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RECORD-FOLLOWS-1: the order of one press, without a database: nothing is
 * kept without the yes, the same press again asks nothing, a part of a larger
 * commit does nothing unseen, and one press has a limit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_follows_js_1 = require("../../packages/runtime/src/record-follows.js");
const record_follows_press_js_1 = require("../../packages/runtime/src/record-follows-press.js");
const entry = {
    operationId: 'make',
    buttonLabel: 'Make',
    date: { from: 'stop', to: 'day' },
    withoutRight: 'stop',
    sourceEntityId: 'a:entity.line',
    sourceLabel: 'Line',
    entityId: 'a:entity.job',
    label: 'Job',
    backLinkRelationId: 'back',
    updateOperationId: 'a:operation.job_update',
};
/** `count` lines get a day with one press; `done`: it was pressed before. */
function world(count, options = {}) {
    const without = options.hidden ?? options.noRight;
    const rule = without
        ? { ...entry, withoutRight: without }
        : entry;
    let lost = options.lost ?? 0;
    let given = false;
    const kept = [];
    const doors = {
        entries: [rule],
        host: {
            verifying: () => false,
            inside: () => options.inside === true,
            together: async (_view, _attempt, undo, work) => {
                const [was, before] = [given, kept.length];
                const back = () => {
                    given = was;
                    kept.length = before;
                };
                try {
                    const value = await work();
                    if (undo)
                        back();
                    return value;
                }
                catch (error) {
                    back();
                    throw error;
                }
            },
            asPart: (view, _id, run) => run(view),
            open: () => Promise.resolve(options.done ? 'done' : 'new'),
            sources: (_view, _entries, records) => Promise.resolve(records[0]?.entityId !== entry.sourceEntityId
                ? []
                : Array.from({ length: count }, (_, at) => ({
                    entry: rule,
                    source: {
                        recordId: String(at),
                        revision: 1,
                        company: 'c',
                        needed: given,
                        day: given ? '2031-06-12' : null,
                        title: `L${String(at)}`,
                    },
                }))),
            followers: (_view, _entry, { recordId }) => Promise.resolve(options.hidden
                ? [
                    {
                        recordId: `job-${recordId}`,
                        revision: 1,
                        day: '2031-06-01',
                        title: 'Secret',
                        calledOff: false,
                        // Every other one is started already.
                        started: Number(recordId) % 2 === 1,
                        callOff: null,
                        billed: false,
                    },
                ]
                : []),
            made: () => Promise.resolve([]),
        },
        reach: (_view, { operationId }) => ({
            records: operationId === 'save'
                ? [{ entityId: entry.sourceEntityId, recordId: '0' }]
                : [],
            named: [],
            makes: [],
            steps: [],
        }),
        press: () => {
            if (lost > 0) {
                lost -= 1;
                return Promise.reject(Object.assign(new Error('deadlock detected'), { code: '40P01' }));
            }
            given = true;
            kept.push('saved');
            return Promise.resolve({ outcome: 'succeeded' });
        },
        deed: (_view, { operationId }) => {
            kept.push(operationId);
            return Promise.resolve({ outcome: 'succeeded' });
        },
        may: () => Promise.resolve(!options.noRight),
        mayReadType: () => Promise.resolve(!options.noRight),
        mayRead: (_view, operationId) => Promise.resolve(!options.hidden || operationId !== entry.updateOperationId),
        key: (press, part) => `${press}:${part}`,
    };
    const press = (yes = {}) => (0, record_follows_press_js_1.pressWithFollowers)(doors, 'view', { operationId: 'save', idempotencyKey: 'k', input: null }, 'c', [rule], 'attempt', { channel: 'UI', ...yes });
    const post = () => (0, record_follows_press_js_1.tellAfterPosting)(doors, 'view', {
        operationId: 'save',
        idempotencyKey: 'k',
        input: null,
    });
    return { press, post, kept, doors };
}
const asked = async (run) => {
    try {
        await run;
    }
    catch (error) {
        return error;
    }
    throw new Error('nothing was asked');
};
(0, node_test_1.default)('without the yes nothing is kept; with it exactly what was read', async () => {
    const { press, kept } = world(2);
    const question = await asked(press());
    strict_1.default.ok(question instanceof record_follows_js_1.RecordFollowsReview);
    strict_1.default.deepEqual(question.sentences, [
        'Job for 12 June 2031 is planned (Line “L0”).',
        'Job for 12 June 2031 is planned (Line “L1”).',
    ]);
    strict_1.default.deepEqual(kept, []);
    const looked = await press({ ask: true });
    strict_1.default.equal(looked.lines.length, 2);
    strict_1.default.deepEqual(kept, [], 'a look leaves nothing');
    const wrong = await asked(press({ read: '0'.repeat(64) }));
    strict_1.default.ok(wrong instanceof record_follows_js_1.RecordFollowsReview && wrong.changed);
    await press({ read: question.digest });
    strict_1.default.deepEqual(kept, ['saved', 'make', 'make']);
});
(0, node_test_1.default)('the same press sent again asks nothing and does nothing more', async () => {
    const { press, kept } = world(1, { done: true });
    const again = await press({ read: 'f'.repeat(64) });
    strict_1.default.deepEqual(again.lines, []);
    strict_1.default.deepEqual(kept, ['saved'], 'only the press itself, which replays');
});
(0, node_test_1.default)('a part of a larger commit, and a door without a page, do nothing unseen', async () => {
    const part = world(1, { inside: true });
    const inside = await asked(part.press());
    strict_1.default.ok(inside instanceof record_follows_js_1.RecordFollowsRefusal);
    strict_1.default.ok(!part.kept.includes('make'));
    const file = world(1);
    const said = await asked(file.press({ channel: 'IMPORT' }));
    strict_1.default.ok(said instanceof record_follows_js_1.RecordFollowsRefusal);
    strict_1.default.match(said.sentence, /A file cannot do that/u);
    strict_1.default.deepEqual(file.kept, []);
});
(0, node_test_1.default)('one press has a limit, and says it', async () => {
    const most = await world(record_follows_js_1.FOLLOW_DEEDS_CAP).press({ ask: true });
    strict_1.default.equal(most.lines.length, record_follows_js_1.FOLLOW_DEEDS_CAP);
    const over = world(record_follows_js_1.FOLLOW_DEEDS_CAP + 1);
    const said = await asked(over.press({ ask: true }));
    strict_1.default.ok(said instanceof record_follows_js_1.RecordFollowsRefusal);
    strict_1.default.match(said.sentence, /^One press changes at most 60 records/u);
    strict_1.default.deepEqual(over.kept, []);
});
(0, node_test_1.default)('of those the person may not see: one sentence for a press, however many, whatever stands', async () => {
    const text = 'Something that belongs to this record may have to change with it, and you may not see it. Ask somebody who may.';
    for (const count of [1, 2, 10]) {
        const { press, kept } = world(count, { hidden: 'goOn' });
        const { lines } = await press();
        strict_1.default.deepEqual(lines.map((one) => [one.text, one.sourceId, one.followerId, one.day]), [[text, null, null, null]]);
        strict_1.default.deepEqual(kept, ['saved'], 'nothing is done to them');
        const stopped = world(count, { hidden: 'stop' });
        const said = await asked(stopped.press());
        strict_1.default.ok(said instanceof record_follows_js_1.RecordFollowsRefusal);
        strict_1.default.equal(said.sentence, text.replace('Ask', 'Nothing was saved. Ask'));
        strict_1.default.deepEqual(stopped.kept, []);
    }
});
(0, node_test_1.default)('without any right on that type the words are the same where there is none yet', async () => {
    const one = world(2, { noRight: 'goOn' });
    const there = await world(2, { hidden: 'goOn' }).press();
    strict_1.default.deepEqual((await one.press()).lines, there.lines);
    strict_1.default.deepEqual(one.kept, ['saved']);
    strict_1.default.deepEqual((await world(2, { noRight: 'goOn' }).post()).lines, (await world(2, { hidden: 'goOn' }).post()).lines);
    const [stopped, hidden] = await Promise.all([world(1, { noRight: 'stop' }), world(1, { hidden: 'stop' })].map((w) => asked(w.press())));
    strict_1.default.ok(stopped instanceof record_follows_js_1.RecordFollowsRefusal);
    strict_1.default.ok(hidden instanceof record_follows_js_1.RecordFollowsRefusal);
    strict_1.default.equal(stopped.sentence, hidden.sentence);
});
(0, node_test_1.default)('a save that loses to another person’s lock is tried once more, and then says so', async () => {
    const once = world(1, { lost: 1 });
    const question = await asked(once.press());
    strict_1.default.ok(question instanceof record_follows_js_1.RecordFollowsReview, String(question));
    await once.press({ read: question.digest });
    strict_1.default.deepEqual(once.kept, ['saved', 'make']);
    const twice = world(1, { lost: 2 });
    const said = await asked(twice.press());
    strict_1.default.ok(said instanceof record_follows_js_1.RecordFollowsRefusal, String(said));
    strict_1.default.match(said.sentence, /Nothing was saved\. Try again\.$/u);
    strict_1.default.deepEqual(twice.kept, []);
});
(0, node_test_1.default)('a posting is never stopped, does nothing to what follows, and says what is left to do', async () => {
    const { post, kept } = world(1);
    const told = await post();
    strict_1.default.deepEqual(told.lines.map(({ text }) => text), [
        'A Job for 12 June 2031 is needed now (Line “L0”), and is not made by this. Press “Make” on the page of the Line.',
    ]);
    strict_1.default.deepEqual(kept, ['saved']);
    const unread = world(1);
    Object.assign(unread.doors.host, {
        sources: () => Promise.reject(new record_follows_js_1.RecordFollowsRefusal('too many')),
    });
    const done = await unread.post();
    strict_1.default.equal(done.result.outcome, 'succeeded');
    strict_1.default.match(done.lines[0].text, /^This is done\. What follows/u);
});
