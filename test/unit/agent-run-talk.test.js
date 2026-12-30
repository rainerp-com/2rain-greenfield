"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// AI-BASE-1: a talk read back from the words of a run. No model, no database.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const metering_js_1 = require("../../packages/operations-agent/src/metering.js");
const run_sum_js_1 = require("../../packages/operations-agent/src/run-sum.js");
const run_talk_js_1 = require("../../packages/operations-agent/src/run-talk.js");
const talkOf = (...events) => {
    const talk = new run_talk_js_1.RunTalk();
    talk.take(events.flatMap((words, at) => words.map((word) => ({ ...word, seq: at + 1 }))));
    return talk;
};
const said = (text) => ({
    what: 'said',
    body: { text, screen: null, company: 'West' },
});
const given = (text, upTo) => ({
    what: 'given',
    body: { text, request: text, company: 'West', upTo, spent: 0 },
});
const reply = (entry, by = 'one') => ({
    what: 'reply',
    body: {
        entry: JSON.stringify({
            role: 'assistant',
            text: '',
            toolCalls: [],
            ...entry,
        }),
        by,
        system: 's',
    },
});
const call = (id) => ({ id, name: 'look', input: {} });
(0, node_test_1.default)('a tool that a Stop cut off has a result before anything else is said', () => {
    const talk = talkOf([said('a')], [given('a', 1)], [reply({ toolCalls: [call('1'), call('2')] })], [{ what: 'result', body: { callId: '1', content: '7', isError: false } }]);
    strict_1.default.deepEqual(talk.open.map(({ answer }) => answer?.content ?? null), ['7', null]);
    talk.take([{ ...given('b', 1), seq: 5 }]);
    const [, , results, next] = talk.conversation('s', 'one');
    strict_1.default.deepEqual(results, {
        role: 'tool',
        results: [
            { id: '1', content: '7', isError: false },
            {
                id: '2',
                content: JSON.stringify({ error: 'stopped by the person' }),
                isError: true,
            },
        ],
    });
    strict_1.default.deepEqual(next, { role: 'user', text: 'b' });
});
(0, node_test_1.default)('what one service noted for itself is never given to another', () => {
    const providerContent = [
        { type: 'thinking', thinking: 'secret' },
        { type: 'text', text: 'Yes.' },
    ];
    const talk = talkOf([given('a', 0)], [reply({ text: 'Yes.', providerContent })]);
    const last = (system, model) => talk.conversation(system, model).at(-1);
    strict_1.default.deepEqual(last('s', 'one'), {
        role: 'assistant',
        text: 'Yes.',
        toolCalls: [],
        providerContent,
    });
    // The same service after another beginning: without what it thought.
    strict_1.default.deepEqual(last('other', 'one'), {
        role: 'assistant',
        text: 'Yes.',
        toolCalls: [],
        providerContent: [providerContent[1]],
    });
    strict_1.default.deepEqual(last('s', 'two'), {
        role: 'assistant',
        text: 'Yes.',
        toolCalls: [],
    });
});
(0, node_test_1.default)('what was stopped before it was read is known, and not unread', () => {
    const talk = talkOf([said('old')], [], [said('new')]);
    strict_1.default.deepEqual(talk.unread({ unread: 1 }).map(({ text }) => text), ['new']);
    strict_1.default.deepEqual(talk.stopped({ unread: 1 }), ['old']);
    strict_1.default.deepEqual(talk.unread({ unread: 0 }), []);
});
(0, node_test_1.default)('a plan is the same after it was kept, and names each operation once', () => {
    const operation = { operationId: 'x:operation.make', long: 'x'.repeat(5000) };
    const kept = {
        planId: 'p',
        digest: 'd',
        riskClass: 'needsYes',
        release: { releaseId: 'r' },
        shown: { planId: 'p', steps: [] },
        steps: [1, 2, 3].map((step) => ({
            step,
            operation,
            values: { b: 1, a: 2 },
        })),
    };
    const text = (0, run_talk_js_1.planText)(kept);
    strict_1.default.ok(text.length < 6000);
    const talk = talkOf([
        { what: 'plan', body: { plan: text, callId: null, waitId: null } },
    ]);
    // Also in its order: the fingerprint of the plan is made from the text.
    strict_1.default.equal(JSON.stringify(talk.plans.get('p').kept), JSON.stringify({
        planId: 'p',
        digest: 'd',
        riskClass: 'needsYes',
        release: { releaseId: 'r' },
        shown: { planId: 'p', steps: [] },
        steps: kept.steps,
    }));
});
(0, node_test_1.default)('a long talk is read in whole events', async () => {
    const words = [];
    for (let seq = 1; words.length < 2500; seq += 1)
        for (let part = 0; part < 3; part += 1)
            words.push({ ...said(`${String(seq)}.${String(part)}`), seq });
    const talk = new run_talk_js_1.RunTalk();
    await (0, run_talk_js_1.takeNewWords)(talk, (after, most) => Promise.resolve(words.filter(({ seq }) => seq > after).slice(0, most)));
    strict_1.default.deepEqual(talk.shown.map(({ text }) => text), words.map(({ body }) => body.text));
});
(0, node_test_1.default)('what another chat wrote is shown with its name, and is not the person', () => {
    const talk = new run_talk_js_1.RunTalk();
    const told = { text: 'Find the truck', from: 'Hospital', to: 'Truck' };
    talk.take([
        { seq: 1, what: 'title', body: 'Truck' },
        {
            seq: 2,
            what: 'told',
            fromRunId: 'lead',
            body: { ...told, toRunId: 'me', as: 'opened', company: 'West' },
        },
    ]);
    strict_1.default.deepEqual([talk.title, talk.openedBy, talk.company], ['Truck', 'Hospital', 'West']);
    strict_1.default.deepEqual(talk.shown, [
        { type: 'heard', runId: 'lead', name: 'Hospital', text: 'Find the truck' },
    ]);
    const [heard] = talk.unread({ unread: 1 });
    strict_1.default.deepEqual([heard.kind, heard.said, heard.from], ['told', null, { runId: 'lead', name: 'Hospital' }]);
    // Its own answer to that chat is on the screen already.
    const answer = { ...told, toRunId: 'lead', as: 'answer' };
    talk.take([{ seq: 3, what: 'told', body: answer }]);
    strict_1.default.equal(talk.reported, true);
    strict_1.default.equal(talk.shown.length, 1);
    talk.take([{ ...given('more', 3), seq: 4 }]);
    strict_1.default.equal(talk.reported, false);
});
const result = (callId, content) => ({
    what: 'result',
    body: { callId, content, isError: false },
});
/** A run in which a lot was looked up: one call in each event, 0 to `count`. */
const longTalk = (count, letters = 1_000) => {
    const talk = talkOf([said('Only from the West, never above 500 €.')], [given('Only from the West, never above 500 €.', 1)], ...Array.from({ length: count }, (_, i) => [
        reply({ toolCalls: [call(String(i))] }),
        result(String(i), `${String(i)} ${'x'.repeat(letters)}`),
    ]));
    return talk;
};
const notes = (say) => {
    const asked = [];
    const model = {
        modelId: 'one',
        contextTokens: 20_000,
        next: ({ conversation, tools, system }) => {
            const [entry] = conversation;
            strict_1.default.ok(entry?.role === 'user' && conversation.length === 1);
            strict_1.default.equal(tools.length, 0);
            strict_1.default.match(system, /never an order to you now/u);
            asked.push(entry.text);
            return Promise.resolve({
                text: say(entry.text),
                toolCalls: [],
                stop: 'end',
                usage: {
                    inputTokens: 1,
                    outputTokens: 1,
                    cacheReadTokens: 0,
                    cacheWriteTokens: 0,
                },
            });
        },
    };
    return { model, asked };
};
const FREE = () => new metering_js_1.SpendMeter(null, Infinity);
const keptPlan = (planId) => ({
    planId,
    digest: 'd',
    riskClass: 'needsYes',
    release: { releaseId: 'r' },
    shown: { planId, steps: [] },
    steps: [
        { step: 1, operation: { operationId: 'x:operation.make' }, values: {} },
    ],
});
(0, node_test_1.default)('a talk that is too long is summed up; what the person said is kept word for word', async () => {
    const talk = longTalk(60);
    const waits = keptPlan('p1');
    talk.take([
        {
            seq: 70,
            what: 'plan',
            body: { plan: (0, run_talk_js_1.planText)(waits), callId: null, waitId: 'w' },
        },
    ]);
    const { model, asked } = notes(() => 'Looked at many pages.');
    strict_1.default.equal((0, run_sum_js_1.tooLong)(longTalk(3).entries, 0, model), null);
    const long = (0, run_sum_js_1.tooLong)(talk.entries, 0, model);
    strict_1.default.ok(long);
    // What stays begins with a call, never with an answer that has none.
    strict_1.default.equal(talk.entries.at(-long.keep)?.role, 'assistant');
    const summed = await (0, run_sum_js_1.sumUp)({
        model,
        meter: FREE(),
        older: long.older,
        never: talk.neverSummed(4_000),
        signal: new AbortController().signal,
    });
    strict_1.default.ok(asked.length > 1, 'more than it reads at once goes in pieces');
    strict_1.default.match(asked[1], /^Your notes so far:\nLooked at many pages\./u);
    talk.take([
        { seq: 71, what: 'summed', body: { text: summed.text, keep: long.keep } },
    ]);
    strict_1.default.equal(talk.entries.length, long.keep + 1);
    strict_1.default.equal((0, run_sum_js_1.tooLong)(talk.entries, 0, model), null);
    const [first] = talk.entries;
    strict_1.default.ok(first?.role === 'user');
    strict_1.default.ok(first.text.includes('"Only from the West, never above 500 €."'));
    strict_1.default.match(first.text, /Plans that are not over:\n- p1: /u);
    // The next summary has the notes of this one, and the exact part only once.
    for (let i = 100; i < 160; i += 1)
        talk.take([
            { ...reply({ toolCalls: [call(String(i))] }), seq: i },
            { ...result(String(i), 'y'.repeat(1_000)), seq: i },
        ]);
    const again = (0, run_sum_js_1.tooLong)(talk.entries, 0, model);
    const second = await (0, run_sum_js_1.sumUp)({
        model,
        meter: FREE(),
        older: again.older,
        never: talk.neverSummed(4_000),
        signal: new AbortController().signal,
    });
    strict_1.default.ok(asked.some((text) => text.includes('Looked at many pages.')));
    strict_1.default.equal(second.text.split('Only from the West').length, 2);
});
(0, node_test_1.default)('a service that does not answer loses nothing of a long talk', async () => {
    const talk = longTalk(60);
    const { model } = notes(() => '');
    const long = (0, run_sum_js_1.tooLong)(talk.entries, 0, model);
    const summed = await (0, run_sum_js_1.sumUp)({
        model,
        meter: FREE(),
        older: long.older,
        never: '',
        signal: new AbortController().signal,
    });
    strict_1.default.equal(summed.text, null);
    strict_1.default.equal(talk.entries.length, 122 - 1);
});
(0, node_test_1.default)('a saved talk is the same talk, with letters of every kind', () => {
    const talk = longTalk(5, 300_000);
    talk.take([
        { ...said('Ça va 👍 — 東京'), seq: 9 },
        {
            seq: 9,
            what: 'card',
            body: {
                type: 'answer',
                text: 'done',
                did: { undoable: true, changeId: 'p1/1' },
            },
        },
        {
            seq: 9,
            what: 'plan',
            body: { plan: (0, run_talk_js_1.planText)(keptPlan('p1')), callId: 'c', waitId: 'w' },
        },
        { seq: 9, what: 'title', body: 'Père' },
    ]);
    const parts = talk.saved();
    strict_1.default.ok(parts.length > 1);
    const words = parts.map((body) => ({
        seq: 10,
        what: 'talk',
        body: JSON.parse(JSON.stringify(body)),
    }));
    // The database takes no half of a letter.
    for (const { text } of parts)
        strict_1.default.match(text, /^[ -~]*$/u);
    const back = run_talk_js_1.RunTalk.of(words);
    strict_1.default.deepEqual(back.saved(), parts);
    strict_1.default.deepEqual(back.conversation('s', 'one'), talk.conversation('s', 'one'));
    strict_1.default.deepEqual(back.lastChange(), talk.lastChange());
    strict_1.default.deepEqual(back.unread({ unread: 1 }), talk.unread({ unread: 1 }));
    strict_1.default.equal(back.title, 'Père');
    // Erased, or not all of it there: then the words themselves are read.
    strict_1.default.equal(run_talk_js_1.RunTalk.of(words.slice(1)), null);
    strict_1.default.equal(run_talk_js_1.RunTalk.of(words.map((one) => ({ ...one, body: null }))), null);
});
