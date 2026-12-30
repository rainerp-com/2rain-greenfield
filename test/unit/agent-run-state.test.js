"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// AI-BASE-1: runs of the AI. No model, no database: a made-up store and gate.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const run_state_js_1 = require("../../packages/operations-agent/src/run-state.js");
/** Fills in the time and the fence, so a test says only what it is about. */
const play = (events, start = null) => {
    let run = start;
    for (const event of events)
        run = (0, run_state_js_1.applyRunEvent)(run, {
            at: (run?.at ?? 0) + 1,
            fence: run?.fence ?? 0,
            ...event,
        });
    strict_1.default.ok(run);
    return run;
};
const refused = (run, event, code) => strict_1.default.throws(() => play([event], run), (error) => error instanceof run_state_js_1.RunRefusal && error.code === code, `${event.kind} should be refused as ${code}`);
const BEGUN = {
    kind: 'began',
    runId: 'r1',
    leadId: null,
    limit: 1000,
    mayWrite: true,
};
const TAKEN = { kind: 'taken', workerId: 'w1' };
const begun = (...more) => play([BEGUN, TAKEN, ...more]);
const step = (no, over = {}) => ({
    kind: 'stepBegan',
    no,
    tool: 'look',
    input: 'i',
    writes: false,
    yes: null,
    ...over,
});
const write = (no, over = {}) => step(no, { tool: 'do', writes: true, ...over });
const ended = (no) => ({ kind: 'stepEnded', no, how: 'done' });
const yesFor = (plan, deeds = 1) => ({
    kind: 'waits',
    waitId: 'q1',
    for: { kind: 'yes', plan, deeds },
    until: null,
});
const said = (answer, plan) => ({
    kind: 'answered',
    waitId: 'q1',
    answer,
    plan,
});
(0, node_test_1.default)('the key of a step hangs on the run and the number, nothing else', () => {
    strict_1.default.equal((0, run_state_js_1.runStepKey)('r1', 1), (0, run_state_js_1.runStepKey)('r1', 1));
    strict_1.default.notEqual((0, run_state_js_1.runStepKey)('r1', 1), (0, run_state_js_1.runStepKey)('r1', 2));
    strict_1.default.notEqual((0, run_state_js_1.runStepKey)('r1', 11), (0, run_state_js_1.runStepKey)('r11', 1));
    strict_1.default.match((0, run_state_js_1.runStepKey)('r1', 1), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/u);
});
(0, node_test_1.default)('one worker holds a run, and one taken for dead is refused when it returns', () => {
    const run = begun();
    refused(run, { kind: 'taken', workerId: 'w2' }, 'heldByAnother');
    const later = run.at + run_state_js_1.RUN_LIMITS.silentMilliseconds;
    refused(run, { kind: 'taken', workerId: 'w2', at: later }, 'heldByAnother');
    const next = play([{ kind: 'taken', workerId: 'w2', at: later + 1 }], run);
    refused(next, { ...step(1), fence: run.fence }, 'notTheWorker');
    strict_1.default.equal(play([step(1)], next).steps.length, 1);
    // One that is heard keeps it.
    const heard = play([{ kind: 'heard', at: later }], run);
    refused(heard, { kind: 'taken', workerId: 'w2', at: later + 1 }, 'heldByAnother');
});
(0, node_test_1.default)('after a restart, what was under way is looked up before anything else', () => {
    const run = begun(write(1));
    const late = run.at + run_state_js_1.RUN_LIMITS.silentMilliseconds + 1;
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(run, 'w2', late), { do: 'take' });
    const taken = play([{ kind: 'taken', workerId: 'w2', at: late }], run);
    const act = (state) => (0, run_state_js_1.nextRunAct)(state, 'w2', state.at).do;
    strict_1.default.equal(act(taken), 'lookUp');
    refused(taken, write(2), 'writeUnderWay');
    refused(taken, { kind: 'ended', end: 'done' }, 'lookUpFirst');
    const found = (how) => play([{ kind: 'lookedUp', no: 1, found: how }], taken);
    strict_1.default.equal(act(found('done')), 'think');
    strict_1.default.equal(act(found('notDone')), 'tryAgain');
    strict_1.default.equal(act(found('unknown')), 'askAbout');
    // The second try is the same deed under the same key, or it is refused.
    const again = found('notDone');
    refused(again, write(1, { input: 'other' }), 'badStep');
    refused(again, write(2), 'lookUpFirst');
    strict_1.default.equal(play([write(1)], again).steps[0]?.key, run.steps[0]?.key);
    // Nobody knows: no further write until a person has looked.
    const unknown = found('unknown');
    refused(unknown, write(2), 'lookUpFirst');
    refused(unknown, { kind: 'ended', end: 'done' }, 'notFinished');
    strict_1.default.equal((0, run_state_js_1.runStanding)(unknown).now, 'needsLook');
    const settled = play([{ kind: 'settled', no: 1 }], unknown);
    strict_1.default.equal(act(settled), 'think');
});
(0, node_test_1.default)('a yes counts for the plan that was shown, and each deed under it once', () => {
    const asked = begun(yesFor('A', 2));
    const yes = (deed, plan = 'A') => ({
        yes: { waitId: 'q1', plan, deed },
    });
    refused(asked, write(1, yes(1)), 'noYes');
    refused(asked, said('yes', 'B'), 'otherPlan');
    refused(asked, said('answered', null), 'badWait');
    refused(play([said('no', 'A')], asked), write(1, yes(1)), 'noYes');
    const agreed = play([said('yes', 'A')], asked);
    refused(agreed, said('no', 'A'), 'badWait');
    refused(agreed, write(1, yes(1, 'B')), 'otherPlan');
    refused(agreed, write(1, yes(3)), 'noYes');
    refused(agreed, step(1, yes(1)), 'badStep');
    const one = play([write(1, yes(1)), ended(1)], agreed);
    refused(one, write(2, yes(1)), 'deedDone');
    strict_1.default.equal(play([write(2, yes(2))], one).steps.length, 2);
    // Refused by the gate is used up too: a new plan asks again.
    const no = play([write(1, yes(1)), { kind: 'stepEnded', no: 1, how: 'refused' }], agreed);
    refused(no, write(2, yes(1)), 'deedDone');
});
(0, node_test_1.default)('a question that ran out is not a yes, and wakes the run', () => {
    const asked = begun({ ...yesFor('A'), until: 100 }, { kind: 'slept', until: 'one' });
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(asked, 'w1', 50), { do: 'nothing', wakeAt: 100 });
    refused(asked, { kind: 'timeUp', waitId: 'q1', at: 99 }, 'badWait');
    refused(asked, { ...said('yes', 'A'), at: 100 }, 'badWait');
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(asked, 'w1', 100), {
        do: 'endWaits',
        waitIds: ['q1'],
    });
    const over = play([{ kind: 'timeUp', waitId: 'q1', at: 100 }], asked);
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(over, 'w1', 100).do, 'think');
    refused(over, write(1, { yes: { waitId: 'q1', plan: 'A', deed: 1 } }), 'noYes');
});
(0, node_test_1.default)('asleep it needs no worker; a word from a person wakes it, and it stays up', () => {
    const task = {
        kind: 'waits',
        waitId: 't1',
        for: { kind: 'person', taskId: 'x' },
        until: null,
    };
    const asleep = begun(task, { ...task, waitId: 't2' }, { kind: 'slept', until: 'all' }, { kind: 'released' });
    const year = asleep.at + 365 * 86_400_000;
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(asleep, 'w2', year), {
        do: 'nothing',
        wakeAt: null,
    });
    strict_1.default.equal((0, run_state_js_1.runStanding)(asleep).now, 'waitsForPerson');
    const reply = (waitId) => ({
        kind: 'answered',
        waitId,
        answer: 'answered',
        plan: null,
    });
    const one = play([reply('t1')], asleep);
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(one, 'w2', year).do, 'nothing');
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(play([reply('t2')], one), 'w2', year).do, 'take');
    const spoken = play([{ kind: 'said' }, { kind: 'taken', workerId: 'w2' }], asleep);
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(spoken, 'w2', spoken.at), {
        do: 'think',
        unread: 1,
    });
    const read = play([{ kind: 'read', count: 1 }], spoken);
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(read, 'w2', read.at).do, 'think');
    refused(begun(), { kind: 'slept', until: 'one' }, 'nothingToWaitFor');
});
(0, node_test_1.default)("helpers may do what the lead may, unless told to look only; their money is the lead's", () => {
    const helper = play([{ ...BEGUN, leadId: 'r0' }, TAKEN]);
    strict_1.default.equal(play([write(1)], helper).steps.length, 1);
    const looks = play([{ ...BEGUN, leadId: 'r0', mayWrite: false }, TAKEN]);
    refused(looks, write(1), 'onlyLooks');
    strict_1.default.equal(play([step(1)], looks).steps.length, 1);
    refused(helper, { kind: 'helperBegan', runId: 'h', limit: 1 }, 'badHelper');
    const start = (runId, limit) => ({
        kind: 'helperBegan',
        runId,
        limit,
    });
    const lead = begun({ kind: 'spent', amount: 100 }, start('h1', 600));
    strict_1.default.equal((0, run_state_js_1.runLeft)(lead), 300);
    refused(lead, start('h2', 301), 'overLimit');
    refused(lead, start('h1', 1), 'badHelper');
    refused(lead, { kind: 'ended', end: 'done' }, 'notFinished');
    const back = play([
        {
            kind: 'waits',
            waitId: 'q',
            for: { kind: 'helper', runId: 'h1' },
            until: null,
        },
        { kind: 'slept', until: 'one' },
        { kind: 'helperEnded', runId: 'h1', end: 'failed', spent: 50 },
    ], lead);
    strict_1.default.equal((0, run_state_js_1.runLeft)(back), 850);
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(back, 'w1', back.at).do, 'think');
    strict_1.default.equal((0, run_state_js_1.runStanding)(back).helpers.failed, 1);
    // As many as the work needs: those without a place wait for one.
    const many = begun(...Array.from({ length: 200 }, (_, i) => start(`h${String(i)}`, 1)));
    strict_1.default.equal((0, run_state_js_1.runStanding)(many).helpers.working, 200);
    refused(begun(), { kind: 'helperBegan', runId: 'h', limit: null }, 'overLimit');
});
(0, node_test_1.default)('without a limit nothing it spends pauses it, also with helpers', () => {
    const free = play([
        { ...BEGUN, limit: null },
        TAKEN,
        { kind: 'spent', amount: 9_000_000_000 },
        { kind: 'helperBegan', runId: 'h1', limit: null },
        { kind: 'helperBegan', runId: 'h2', limit: 5_000 },
    ]);
    strict_1.default.equal((0, run_state_js_1.runLeft)(free), Infinity);
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(free, 'w1', free.at).do, 'think');
    const lines = Array.from({ length: 25_000 }, (_, i) => `l${String(i)}`);
    const waits = Array.from({ length: 150 }, (_, i) => ({
        kind: 'waits',
        waitId: `w${String(i)}`,
        for: { kind: 'happening', topic: 'paid' },
        until: null,
    }));
    const large = play([{ kind: 'linesAdded', lineIds: lines }, ...waits], free);
    strict_1.default.equal(large.lines.length, 25_000);
    strict_1.default.equal(large.waits.length, 150);
    // A person may set one later, and lift it.
    const paused = play([{ kind: 'paused' }], begun());
    strict_1.default.equal(play([{ kind: 'goOn', limit: null }], paused).limit, null);
});
(0, node_test_1.default)('going round is seen by the same answers, and never by how much was done', () => {
    let no = 0;
    const looks = (input, result, tool = 'look') => [
        step((no += 1), { tool, input }),
        { kind: 'stepEnded', no, how: 'done', result },
    ];
    let run = begun();
    for (let i = 0; i < 2_000; i += 1)
        run = play(looks(`page ${String(i)}`, 'nothing found'), run);
    strict_1.default.equal(run.same, 0);
    // The same page again, and it has changed: that is news.
    run = play([...looks('stock', '1'), ...looks('stock', '2')], run);
    strict_1.default.equal(run.same, 0);
    run = play([...looks('stock', '2'), ...looks('stock', '1')], run);
    strict_1.default.equal(run.same, 2, 'two that take turns go round too');
    for (let i = 0; i < 20; i += 1)
        run = play(looks('r2', 'time is up', 'chat_wait'), run);
    strict_1.default.equal(run.same, 2, 'waiting is not going round');
    strict_1.default.equal(play([{ kind: 'said' }], run).same, 0);
    strict_1.default.equal(play(looks('new', '3'), run).same, 0);
    // A deed that was done is always something.
    const wrote = play([write(no), { kind: 'stepEnded', no, how: 'done' }], run);
    strict_1.default.equal(wrote.same, 0);
});
(0, node_test_1.default)('at its limit it pauses and says so; with more it goes on', () => {
    const spent = begun({ kind: 'spent', amount: 1000 });
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(spent, 'w1', spent.at).do, 'pause');
    const paused = play([{ kind: 'paused' }], spent);
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(paused, 'w1', paused.at).do, 'nothing');
    refused(paused, write(1), 'notOpen');
    refused(paused, { kind: 'goOn', limit: 500 }, 'badAmount');
    const on = play([{ kind: 'goOn', limit: 2000 }], paused);
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(on, 'w1', on.at).do, 'think');
    // All that is left is with a helper: wait for it, do not pause.
    const lent = begun({ kind: 'helperBegan', runId: 'h', limit: 1000 });
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(lent, 'w1', lent.at).do, 'nothing');
});
(0, node_test_1.default)('it is not done while a line is open, or somebody has just said something', () => {
    const lines = begun({ kind: 'linesAdded', lineIds: ['a', 'b', 'c'] });
    const done = { kind: 'ended', end: 'done' };
    refused(lines, done, 'notFinished');
    refused(lines, { kind: 'linesAdded', lineIds: ['c'] }, 'badLine');
    refused(lines, { kind: 'linesAdded', lineIds: ['d', 'd'] }, 'badLine');
    const all = play([
        { kind: 'lineEnded', lineId: 'a', how: 'done' },
        { kind: 'lineEnded', lineId: 'b', how: 'unsure' },
        { kind: 'lineEnded', lineId: 'c', how: 'failed' },
    ], lines);
    refused(all, { kind: 'lineEnded', lineId: 'b', how: 'done' }, 'badLine');
    refused(play([{ kind: 'said' }], all), done, 'notFinished');
    strict_1.default.deepEqual((0, run_state_js_1.runStanding)(play([done], all)).lines, {
        open: 0,
        done: 1,
        unsure: 1,
        failed: 1,
    });
});
(0, node_test_1.default)('stop: what was under way is found out, helpers stop, then it ends', () => {
    let run = begun({ kind: 'helperBegan', runId: 'h', limit: 10 }, write(1), {
        kind: 'stopAsked',
    });
    const act = () => (0, run_state_js_1.nextRunAct)(run, 'w1', run.at).do;
    strict_1.default.equal(act(), 'lookUp');
    refused(run, step(2), 'notOpen');
    run = play([{ kind: 'lookedUp', no: 1, found: 'done' }], run);
    strict_1.default.equal(act(), 'stopHelpers');
    run = play([{ kind: 'helperEnded', runId: 'h', end: 'stopped', spent: 3 }], run);
    strict_1.default.equal(act(), 'end');
    refused(run, { kind: 'ended', end: 'done' }, 'notOpen');
    run = play([{ kind: 'ended', end: 'stopped' }], run);
    strict_1.default.equal(act(), 'nothing');
    refused(run, step(2), 'ended');
});
(0, node_test_1.default)('what did not happen may be given up, and does not happen after a Stop', () => {
    const looked = (yes) => [
        write(1, { yes }),
        { kind: 'lookedUp', no: 1, found: 'notDone' },
    ];
    const giveUp = { kind: 'stepEnded', no: 1, how: 'refused' };
    const run = begun(...looked(null));
    strict_1.default.equal(play([giveUp], run).steps[0].state, 'refused');
    refused(run, ended(1), 'badStep');
    // Its yes went with the Stop, so it could never be done again nor put down.
    const stopped = begun(yesFor('p1'), said('yes', 'p1'), ...looked({ waitId: 'q1', plan: 'p1', deed: 1 }), { kind: 'stopAsked' }, { kind: 'ended', end: 'stopped' }, { kind: 'said' }, TAKEN);
    strict_1.default.equal(stopped.steps[0].state, 'refused');
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(stopped, 'w1', stopped.at).do, 'think');
});
(0, node_test_1.default)('a chat rests between two words, is taken up after a stop, and goes on unseen', () => {
    const rests = begun({ kind: 'slept', until: 'word' }, { kind: 'released' });
    strict_1.default.equal((0, run_state_js_1.runStanding)(rests).now, 'resting');
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(rests, 'w1', rests.at + 1), {
        do: 'nothing',
        wakeAt: null,
    });
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(play([{ kind: 'said' }], rests), 'w1', rests.at + 1).do, 'take');
    refused(begun({ kind: 'said' }), { kind: 'slept', until: 'word' }, 'nothingToWaitFor');
    // Agreed to, stopped before it was done, taken up again: the yes is over.
    const stopped = begun(yesFor('A'), said('yes', 'A'), { kind: 'stopAsked' }, { kind: 'ended', end: 'stopped' });
    refused(stopped, { kind: 'wasTold', fromRunId: 'r2', chain: 1, idle: 1 }, 'ended');
    const up = play([{ kind: 'said' }, TAKEN], stopped);
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(up, 'w1', up.at), { do: 'think', unread: 1 });
    refused(up, write(1, { yes: { waitId: 'q1', plan: 'A', deed: 1 } }), 'noYes');
    // "Stop. Do this instead": the word after the stop is not lost.
    const instead = begun({ kind: 'said' }, { kind: 'stopAsked' }, { kind: 'said' });
    refused(instead, { kind: 'wasTold', fromRunId: 'r2', chain: 1, idle: 1 }, 'notOpen');
    const on = play([{ kind: 'ended', end: 'stopped' }, TAKEN], instead);
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(on, 'w1', on.at), { do: 'think', unread: 1 });
    // A helper that has ended is over for good.
    const helper = play([
        { ...BEGUN, leadId: 'r0' },
        TAKEN,
        { kind: 'ended', end: 'done' },
    ]);
    refused(helper, { kind: 'said' }, 'ended');
});
(0, node_test_1.default)('chats write to each other, wake each other, and cannot keep each other going for ever', () => {
    const asks = begun({ kind: 'told', toRunId: 'r2' }, {
        kind: 'waits',
        waitId: 'c',
        for: { kind: 'chat', runId: 'r2' },
        until: null,
    }, { kind: 'slept', until: 'all' });
    strict_1.default.equal((0, run_state_js_1.runStanding)(asks).now, 'waitsForChat');
    const other = play([{ kind: 'wasTold', fromRunId: 'r3', chain: 1, idle: 1 }], asks);
    strict_1.default.equal(other.waits[0]?.state, 'open');
    const told = play([{ kind: 'wasTold', fromRunId: 'r2', chain: 2, idle: 2 }], asks);
    strict_1.default.equal(told.waits[0]?.state, 'answered');
    strict_1.default.deepEqual((0, run_state_js_1.nextRunAct)(told, 'w1', told.at), { do: 'think', unread: 1 });
    refused(begun(), { kind: 'told', toRunId: 'r1' }, 'badWait');
    // Another chat is not a person: it gives no yes.
    const wantsYes = begun(yesFor('A'));
    strict_1.default.equal(play([{ kind: 'wasTold', fromRunId: 'r2', chain: 1, idle: 1 }], wantsYes)
        .waits[0]?.state, 'open');
    const talking = (work) => {
        let a = begun();
        let b = play([{ ...BEGUN, runId: 'r2' }, TAKEN]);
        let sent = 0;
        try {
            while (sent < 500) {
                if (work !== null) {
                    const no = a.steps.length + 1;
                    a = play([
                        step(no, { tool: work, input: String(no) }),
                        { kind: 'stepEnded', no, how: 'done', result: String(no) },
                    ], a);
                }
                a = play([{ kind: 'told', toRunId: b.runId }], a);
                b = play([{ kind: 'wasTold', fromRunId: a.runId, ...(0, run_state_js_1.nextChain)(a) }], b);
                [a, b] = [b, a];
                sent += 1;
            }
        }
        catch (error) {
            strict_1.default.ok(error instanceof run_state_js_1.RunRefusal && error.code === 'chatsOnly');
        }
        return { a, sent };
    };
    const { a, sent } = talking(null);
    strict_1.default.equal(sent, run_state_js_1.RUN_LIMITS.chain);
    strict_1.default.equal(play([{ kind: 'said' }], a).idle, 0);
    // Only talk between the messages, about chats or tasks, is no work.
    strict_1.default.equal(talking('tasks_list').sent, run_state_js_1.RUN_LIMITS.chain);
    // Chats that do something in between go on; still nobody is there.
    const worked = talking('erp_query');
    strict_1.default.equal(worked.sent, 500);
    strict_1.default.equal(worked.a.chain, 500);
});
(0, node_test_1.default)('events out of order in time, or before the beginning, are refused', () => {
    refused(begun(), { kind: 'said', at: 0 }, 'clockWentBack');
    refused(begun(), { kind: 'said', at: Number.NaN }, 'clockWentBack');
    strict_1.default.throws(() => (0, run_state_js_1.foldRun)([{ kind: 'said', at: 1 }]), run_state_js_1.RunRefusal);
    strict_1.default.throws(() => play([BEGUN], begun()), run_state_js_1.RunRefusal);
});
/**
 * A worker against a store and a gate that commits once per key, as the
 * semantic operation gateway does. It dies at the n-th moment; another one
 * takes over from the stored events alone.
 */
function work(dieAt, deeds) {
    const store = [];
    const committed = new Map();
    const tries = [];
    let now = 1;
    let moment = 0;
    class Died extends Error {
    }
    const mayDie = () => {
        moment += 1;
        if (moment === dieAt)
            throw new Died();
    };
    const put = (event) => {
        const run = (0, run_state_js_1.foldRun)(store);
        const whole = {
            at: now,
            fence: run?.fence ?? 0,
            ...event,
        };
        (0, run_state_js_1.applyRunEvent)(run, whole);
        store.push(whole);
        mayDie();
    };
    const gate = (key, deed) => {
        tries.push(key);
        committed.set(key, committed.get(key) ?? deed);
        mayDie();
    };
    const live = (workerId) => {
        for (;;) {
            now += 1;
            const run = (0, run_state_js_1.foldRun)(store);
            const act = (0, run_state_js_1.nextRunAct)(run, workerId, now);
            const again = (no) => {
                const { tool, input, writes, yes, key } = run.steps[no - 1];
                put(step(no, { tool, input, writes, yes }));
                gate(key, no);
                put(ended(no));
            };
            switch (act.do) {
                case 'nothing':
                    if ((0, run_state_js_1.runEnded)(run.status))
                        return;
                    strict_1.default.fail('a run that is not over must have something to do');
                    break;
                case 'take':
                    put({ kind: 'taken', workerId });
                    break;
                case 'lookUp':
                    for (const { no, key } of act.steps)
                        put({
                            kind: 'lookedUp',
                            no,
                            found: committed.has(key) ? 'done' : 'notDone',
                        });
                    break;
                case 'tryAgain':
                    for (const { no } of act.steps)
                        again(no);
                    break;
                case 'think': {
                    const no = run.steps.length + 1;
                    if (no > deeds) {
                        put({ kind: 'ended', end: 'done' });
                        break;
                    }
                    put(write(no, { input: String(no) }));
                    gate((0, run_state_js_1.runStepKey)('r1', no), no);
                    put(ended(no));
                    break;
                }
                default:
                    strict_1.default.fail(act.do);
            }
        }
    };
    store.push({ ...BEGUN, at: 1 });
    let died = false;
    try {
        live('w1');
    }
    catch (error) {
        if (!(error instanceof Died))
            throw error;
        died = true;
        now += run_state_js_1.RUN_LIMITS.silentMilliseconds + 1;
        live('w2');
    }
    return { died, committed, tries, run: (0, run_state_js_1.foldRun)(store) };
}
(0, node_test_1.default)('a run is due when a worker has something to do in it, and not before', () => {
    const worked = begun();
    strict_1.default.equal((0, run_state_js_1.runDueAt)(worked, worked.at), worked.at + run_state_js_1.RUN_LIMITS.silentMilliseconds + 1);
    strict_1.default.equal((0, run_state_js_1.runDueAt)(play([{ kind: 'released' }], worked), 100), 100);
    const waits = begun({ kind: 'waits', waitId: 't', for: { kind: 'time' }, until: 500 }, { kind: 'slept', until: 'one' }, { kind: 'released' });
    strict_1.default.equal((0, run_state_js_1.runDueAt)(waits, 100), 500);
    strict_1.default.equal((0, run_state_js_1.runDueAt)(waits, 500), 500);
    const kept = begun({ kind: 'read', count: 0 }, { kind: 'slept', until: 'word' });
    strict_1.default.ok(kept.worker);
    strict_1.default.equal((0, run_state_js_1.runDueAt)(kept, 100), null, 'asleep, though a worker has it');
    // All its money is with a helper: due only when that one has ended. Were it
    // due now, a worker would take it and put it down without end.
    const lent = begun({ kind: 'helperBegan', runId: 'h', limit: 1000 }, { kind: 'released' });
    strict_1.default.equal((0, run_state_js_1.runDueAt)(lent, 100), null);
    const back = play([{ kind: 'helperEnded', runId: 'h', end: 'done', spent: 10 }], lent);
    strict_1.default.equal((0, run_state_js_1.runDueAt)(back, 100), 100);
});
(0, node_test_1.default)('a sign of life kept beside the events counts for the worker that gave it', () => {
    const run = begun();
    const alive = (0, run_state_js_1.runHeard)(run, { fence: 1, at: 70_000 });
    strict_1.default.deepEqual(alive, play([{ kind: 'heard', at: 70_000 }], run));
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(alive, 'w2', 100_000).do, 'nothing');
    strict_1.default.equal((0, run_state_js_1.nextRunAct)(run, 'w2', 100_000).do, 'take');
    const next = play([{ kind: 'taken', workerId: 'w2', at: 100_000 }], run);
    strict_1.default.equal((0, run_state_js_1.runHeard)(next, { fence: 1, at: 110_000 }), next);
});
(0, node_test_1.default)('killed at any moment of a job of 20 deeds: each is done once, none is lost', () => {
    const deeds = 20;
    let moments = 0;
    for (let dieAt = 1;; dieAt += 1) {
        const { died, committed, run } = work(dieAt, deeds);
        strict_1.default.equal(run.status, 'done');
        strict_1.default.deepEqual([...committed.values()].sort((a, b) => a - b), Array.from({ length: deeds }, (_, i) => i + 1), `died at moment ${String(dieAt)}`);
        if (!died)
            break;
        moments = dieAt;
    }
    // One for taking the run, three for each deed, one for the end.
    strict_1.default.equal(moments, 2 + deeds * 3);
});
(0, node_test_1.default)('a new name changes nothing of what comes next, whatever the run does', () => {
    const at = (run) => play([{ kind: 'named' }], run);
    const asked = begun(yesFor('A'), { kind: 'slept', until: 'one' });
    const stopping = play([{ kind: 'stopAsked' }], begun());
    const over = play([{ kind: 'ended', end: 'stopped' }], stopping);
    for (const run of [begun(), asked, stopping, over])
        strict_1.default.deepEqual(at(run), { ...run, at: at(run).at });
});
