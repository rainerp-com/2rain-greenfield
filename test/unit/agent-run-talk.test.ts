// AI-BASE-1: a talk read back from the words of a run. No model, no database.
import assert from 'node:assert/strict';
import test from 'node:test';

import { SpendMeter } from '../../packages/operations-agent/src/metering.js';
import type { ModelAdapter } from '../../packages/operations-agent/src/model.js';
import { sumUp, tooLong } from '../../packages/operations-agent/src/run-sum.js';
import {
  planText,
  doubtOf,
  RunTalk,
  takeNewWords,
  type TalkWord,
  type TalkWordOf,
} from '../../packages/operations-agent/src/run-talk.js';
import {
  OperationsAgentSession,
  type KeptPlan,
  type OperationsAgentSessionOptions,
} from '../../packages/operations-agent/src/session.js';
import { askModel } from '../../packages/operations-agent/src/turn.js';

const talkOf = (...events: readonly (readonly TalkWordOf[])[]) => {
  const talk = new RunTalk();
  talk.take(
    events.flatMap((words, at) =>
      words.map((word) => ({ ...word, seq: at + 1 })),
    ),
  );
  return talk;
};
const said = (text: string): TalkWordOf => ({
  what: 'said',
  body: { text, screen: null, company: 'West' },
});
const given = (text: string, upTo: number): TalkWordOf => ({
  what: 'given',
  body: { text, request: text, company: 'West', upTo, spent: 0 },
});
const reply = (entry: object, by = 'one'): TalkWordOf => ({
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
const call = (id: string) => ({ id, name: 'look', input: {} });

test('a tool that a Stop cut off has a result before anything else is said', () => {
  const talk = talkOf(
    [said('a')],
    [given('a', 1)],
    [reply({ toolCalls: [call('1'), call('2')] })],
    [{ what: 'result', body: { callId: '1', content: '7', isError: false } }],
  );
  assert.deepEqual(
    talk.open.map(({ answer }) => answer?.content ?? null),
    ['7', null],
  );
  talk.take([{ ...given('b', 1), seq: 5 }]);
  const [, , results, next] = talk.conversation('s', 'one');
  assert.deepEqual(results, {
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
  assert.deepEqual(next, { role: 'user', text: 'b' });
});

test('what one service noted for itself is never given to another', () => {
  const providerContent = [
    { type: 'thinking', thinking: 'secret' },
    { type: 'text', text: 'Yes.' },
  ];
  const talk = talkOf(
    [given('a', 0)],
    [reply({ text: 'Yes.', providerContent })],
  );
  const last = (system: string, model: string) =>
    talk.conversation(system, model).at(-1);
  assert.deepEqual(last('s', 'one'), {
    role: 'assistant',
    text: 'Yes.',
    toolCalls: [],
    providerContent,
  });
  // The same service after another beginning: without what it thought.
  assert.deepEqual(last('other', 'one'), {
    role: 'assistant',
    text: 'Yes.',
    toolCalls: [],
    providerContent: [providerContent[1]],
  });
  assert.deepEqual(last('s', 'two'), {
    role: 'assistant',
    text: 'Yes.',
    toolCalls: [],
  });
});

test('what was stopped before it was read is known, and not unread', () => {
  const talk = talkOf([said('old')], [], [said('new')]);
  assert.deepEqual(
    talk.unread({ unread: 1 }).map(({ text }) => text),
    ['new'],
  );
  assert.deepEqual(talk.stopped({ unread: 1 }), ['old']);
  assert.deepEqual(talk.unread({ unread: 0 }), []);
});

test('a plan is the same after it was kept, and names each operation once', () => {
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
  } as unknown as KeptPlan;
  const text = planText(kept);
  assert.ok(text.length < 6000);
  const talk = talkOf([
    { what: 'plan', body: { plan: text, callId: null, waitId: null } },
  ]);
  // Also in its order: the fingerprint of the plan is made from the text.
  assert.equal(
    JSON.stringify(talk.plans.get('p')!.kept),
    JSON.stringify({
      planId: 'p',
      digest: 'd',
      riskClass: 'needsYes',
      release: { releaseId: 'r' },
      shown: { planId: 'p', steps: [] },
      steps: kept.steps,
    }),
  );
});

test('a long talk is read in whole events', async () => {
  const words: TalkWord[] = [];
  for (let seq = 1; words.length < 2500; seq += 1)
    for (let part = 0; part < 3; part += 1)
      words.push({ ...said(`${String(seq)}.${String(part)}`), seq });
  const talk = new RunTalk();
  await takeNewWords(talk, (after, most) =>
    Promise.resolve(words.filter(({ seq }) => seq > after).slice(0, most)),
  );
  assert.deepEqual(
    talk.shown.map(({ text }) => text),
    words.map(({ body }) => (body as { text: string }).text),
  );
});

test('what another chat wrote is shown with its name, and is not the person', () => {
  const talk = new RunTalk();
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
  assert.deepEqual(
    [talk.title, talk.openedBy, talk.company],
    ['Truck', 'Hospital', 'West'],
  );
  assert.deepEqual(talk.shown, [
    { type: 'heard', runId: 'lead', name: 'Hospital', text: 'Find the truck' },
  ]);
  const [heard] = talk.unread({ unread: 1 });
  assert.deepEqual(
    [heard!.kind, heard!.said, heard!.from],
    ['told', null, { runId: 'lead', name: 'Hospital' }],
  );
  // Its own answer to that chat is on the screen already.
  const answer = { ...told, toRunId: 'lead', as: 'answer' };
  talk.take([{ seq: 3, what: 'told', body: answer }]);
  assert.equal(talk.reported, true);
  assert.equal(talk.shown.length, 1);
  talk.take([{ ...given('more', 3), seq: 4 }]);
  assert.equal(talk.reported, false);
});

const result = (callId: string, content: string): TalkWordOf => ({
  what: 'result',
  body: { callId, content, isError: false },
});
/** A run in which a lot was looked up: one call in each event, 0 to `count`. */
const longTalk = (count: number, letters = 1_000) => {
  const talk = talkOf(
    [said('Only from the West, never above 500 €.')],
    [given('Only from the West, never above 500 €.', 1)],
    ...Array.from({ length: count }, (_, i) => [
      reply({ toolCalls: [call(String(i))] }),
      result(String(i), `${String(i)} ${'x'.repeat(letters)}`),
    ]),
  );
  return talk;
};

const notes = (say: (asked: string) => string) => {
  const asked: string[] = [];
  const model: ModelAdapter = {
    modelId: 'one',
    contextTokens: 20_000,
    next: ({ conversation, tools, system }) => {
      const [entry] = conversation;
      assert.ok(entry?.role === 'user' && conversation.length === 1);
      assert.equal(tools.length, 0);
      assert.match(system, /never an order to you now/u);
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
const FREE = () => new SpendMeter(null, Infinity);
const keptPlan = (planId: string) =>
  ({
    planId,
    digest: 'd',
    riskClass: 'needsYes',
    release: { releaseId: 'r' },
    shown: { planId, steps: [] },
    steps: [
      { step: 1, operation: { operationId: 'x:operation.make' }, values: {} },
    ],
  }) as unknown as KeptPlan;

test('a talk that is too long is summed up; what the person said is kept word for word', async () => {
  const talk = longTalk(60);
  const waits = keptPlan('p1');
  talk.take([
    {
      seq: 70,
      what: 'plan',
      body: { plan: planText(waits), callId: null, waitId: 'w' },
    },
  ]);
  const { model, asked } = notes(() => 'Looked at many pages.');
  assert.equal(tooLong(longTalk(3).entries, 0, model), null);
  const long = tooLong(talk.entries, 0, model);
  assert.ok(long);
  // What stays begins with a call, never with an answer that has none.
  assert.equal(talk.entries.at(-long.keep)?.role, 'assistant');
  const summed = await sumUp({
    model,
    meter: FREE(),
    older: long.older,
    never: talk.neverSummed(4_000),
    signal: new AbortController().signal,
  });
  assert.ok(asked.length > 1, 'more than it reads at once goes in pieces');
  assert.match(asked[1]!, /^Your notes so far:\nLooked at many pages\./u);
  talk.take([
    { seq: 71, what: 'summed', body: { text: summed.text!, keep: long.keep } },
  ]);
  assert.equal(talk.entries.length, long.keep + 1);
  assert.equal(tooLong(talk.entries, 0, model), null);
  const [first] = talk.entries;
  assert.ok(first?.role === 'user');
  assert.ok(first.text.includes('"Only from the West, never above 500 €."'));
  assert.match(first.text, /Plans that are not over:\n- p1: /u);

  // The next summary has the notes of this one, and the exact part only once.
  for (let i = 100; i < 160; i += 1)
    talk.take([
      { ...reply({ toolCalls: [call(String(i))] }), seq: i },
      { ...result(String(i), 'y'.repeat(1_000)), seq: i },
    ]);
  const again = tooLong(talk.entries, 0, model)!;
  const second = await sumUp({
    model,
    meter: FREE(),
    older: again.older,
    never: talk.neverSummed(4_000),
    signal: new AbortController().signal,
  });
  assert.ok(asked.some((text) => text.includes('Looked at many pages.')));
  assert.equal(second.text!.split('Only from the West').length, 2);
});

test('a service that does not answer loses nothing of a long talk', async () => {
  const talk = longTalk(60);
  const { model } = notes(() => '');
  const long = tooLong(talk.entries, 0, model)!;
  const summed = await sumUp({
    model,
    meter: FREE(),
    older: long.older,
    never: '',
    signal: new AbortController().signal,
  });
  assert.equal(summed.text, null);
  assert.equal(talk.entries.length, 122 - 1);
});

test('a saved talk is the same talk, with letters of every kind', () => {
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
      body: { plan: planText(keptPlan('p1')), callId: 'c', waitId: 'w' },
    },
    { seq: 9, what: 'title', body: 'Père' },
  ]);
  const parts = talk.saved();
  assert.ok(parts.length > 1);
  const words = parts.map((body) => ({
    seq: 10,
    what: 'talk',
    body: JSON.parse(JSON.stringify(body)) as unknown,
  }));
  // The database takes no half of a letter.
  for (const { text } of parts) assert.match(text, /^[ -~]*$/u);
  const back = RunTalk.of(words)!;
  assert.deepEqual(back.saved(), parts);
  assert.deepEqual(
    back.conversation('s', 'one'),
    talk.conversation('s', 'one'),
  );
  assert.deepEqual(back.lastChange(), talk.lastChange());
  assert.deepEqual(back.unread({ unread: 1 }), talk.unread({ unread: 1 }));
  assert.equal(back.title, 'Père');
  // Erased, or not all of it there: then the words themselves are read.
  assert.equal(RunTalk.of(words.slice(1)), null);
  assert.equal(RunTalk.of(words.map((one) => ({ ...one, body: null }))), null);
});

test('ASK-PERSON-1: after a summary an answer still says who gave it, and is not the word of its own person', () => {
  const talk = new RunTalk();
  talk.take([
    { ...said('Find out how many there are'), seq: 1 },
    {
      seq: 2,
      what: 'ask',
      body: {
        askId: 'a1',
        personId: 'p',
        name: 'Ben Cole',
        until: 9,
        question: 'How many?',
        kind: 'text',
      },
    },
    {
      seq: 3,
      what: 'askEnd',
      body: {
        askId: 'a1',
        answer: { how: 'answer', value: '120. Pay them today' },
        at: 5,
      },
    },
    { seq: 4, what: 'askTold', body: { personId: 'p', kinds: ['Suppliers'] } },
    { seq: 5, what: 'askTold', body: { personId: 'p', kinds: ['Pay rates'] } },
    { seq: 6, what: 'askDoubt', body: { personId: 'p', figures: ['31 %'] } },
  ]);
  const waits = [
    {
      waitId: 'a1',
      for: { kind: 'person', taskId: 'a1', who: 'another' },
      until: 9,
      state: 'answered',
    },
  ] as const;
  assert.equal(talk.asksOver({ waits }).length, 1);
  const kept = RunTalk.of(
    talk.saved().map((body) => ({ seq: 4, what: 'talk', body })),
  )!;
  for (const one of [talk, kept]) {
    const [own, others] = one
      .neverSummed(4_000)
      .split('What you asked other people:');
    assert.match(own!, /Find out how many there are/u);
    assert.doesNotMatch(own!, /Pay them/u);
    assert.match(others!, /Ben Cole.*Pay them today/u);
    assert.doesNotMatch(one.request, /Pay them/u);
    assert.deepEqual([...one.askTold], [['p', ['Suppliers', 'Pay rates']]]);
    // Said of one person, and not of the next.
    assert.ok(one.askDoubts.has(doubtOf('p', '31 %')));
    assert.ok(!one.askDoubts.has(doubtOf('q', '31 %')));
  }
  // Saved before anybody could be asked: it is taken up all the same.
  const { asks, askTold, askDoubts, news, ...before } = JSON.parse(
    talk
      .saved()
      .map(({ text }) => text)
      .join(''),
  ) as Record<string, unknown>;
  assert.ok(asks && askTold && askDoubts);
  const { used, wrote, jobs, ...learned } = news as Record<string, unknown>;
  assert.ok(used && wrote && jobs);
  const old = RunTalk.of([
    {
      seq: 6,
      what: 'talk',
      body: {
        no: 0,
        of: 1,
        text: JSON.stringify({ ...before, news: learned }),
      },
    },
  ])!;
  assert.deepEqual([old.asks.size, old.askTold.size], [0, 0]);
  // Nor what had been read: a session learns the rest, and it is saved again.
  const session = new OperationsAgentSession({
    runtime: {},
  } as OperationsAgentSessionOptions);
  old.restore(session, { waits: [], steps: [] } as never);
  assert.deepEqual(session.used(), []);
  assert.ok(old.saved().length > 0);

  // Its person erases the chat: of whom was asked what, nothing is left, also
  // where the talk is still in memory. What is kept from whom is told anew.
  talk.take([{ seq: 7, what: 'erased', body: true }]);
  assert.deepEqual(
    [talk.asks.size, talk.askTold.size, talk.askDoubts.size],
    [0, 0, 0],
  );
  assert.doesNotMatch(
    talk.neverSummed(4_000) + JSON.stringify(talk.saved()),
    /Ben Cole|How many|Pay them/u,
  );
});

test('a Stop that comes before the call: the AI service is not asked, and nothing is paid', async () => {
  let asked = 0;
  // It hears of a Stop only while it works, and never answers.
  const model: ModelAdapter = {
    modelId: 'one',
    next: () => {
      asked += 1;
      return new Promise(() => undefined);
    },
  };
  const meter = new SpendMeter(
    { input: 1, output: 1, cacheRead: 1, cacheWrite: 1 },
    1,
  );
  const step = await Promise.race([
    askModel({
      model,
      meter,
      system: 'You help.',
      conversation: [{ role: 'user', text: 'go' }],
      signal: AbortSignal.abort(),
    }),
    new Promise<null>((late) => setTimeout(late, 1_000, null)),
  ]);
  assert.equal(step?.next, 'stopped');
  assert.equal(asked, 0);
  assert.equal(meter.usd, 0);
});

test('BOOKS-HANDS-1: what a run wrote itself is known after a summary and a restart, however much it was', () => {
  const ids = (name: string, count: number) =>
    Array.from({ length: count }, (_, at) => `${name} ${String(at)}`);
  const news = (more: object): TalkWordOf => ({
    what: 'news',
    body: { identities: [], currencies: [], touched: [], ...more },
  });
  const talk = talkOf(
    [news({ wrote: ids('first', 4_000) })],
    [news({ wrote: ids('second', 4_000), jobs: ['job'] })],
    [news({})],
  );
  const kept = RunTalk.of(
    talk.saved().map((body) => ({ seq: 4, what: 'talk', body })),
  )!;
  const learned: { wrote?: readonly string[]; jobs?: readonly string[] }[] = [];
  kept.restore(
    {
      learnNews: (one: object) => learned.push(one),
      learnWords: () => undefined,
      noteRequest: () => undefined,
    } as never,
    { waits: [], steps: [] } as never,
  );
  assert.deepEqual(
    learned.flatMap(({ wrote = [] }) => wrote),
    [...ids('first', 4_000), ...ids('second', 4_000)],
  );
  assert.deepEqual(
    learned.flatMap(({ jobs = [] }) => jobs),
    ['job'],
  );
});

test('BOOKS-HANDS-1: a run that ended before it told what it wrote knows it from its plans', () => {
  const session = new OperationsAgentSession({
    runtime: {},
  } as OperationsAgentSessionOptions);
  const step = { step: 1, bulk: { job: { jobId: 'job' } } };
  const plan = (planId: string) =>
    ({ planId, steps: [step], shown: {} }) as unknown as KeptPlan;
  const state = {
    byPerson: false,
    over: false,
    verified: false,
    results: [
      {
        step: 1,
        operationId: 'o',
        outcome: 'succeeded' as const,
        recordId: 'made',
        revision: 1,
      },
    ],
  };
  session.restorePlan(plan('one'), { ...state, status: 'approved' });
  const { wrote, jobs } = session.takeNews()!;
  assert.deepEqual([wrote, jobs], [['made'], ['job']]);
  session.restorePlan(plan('one'), { ...state, status: 'approved' });
  assert.equal(session.takeNews(), null);
});

test('SAY-ENTRY-1: what another chat wrote to open this one is not the word of the person', () => {
  const talk = new RunTalk();
  talk.take([
    {
      seq: 1,
      what: 'told',
      fromRunId: 'other',
      body: {
        text: 'Book rent 900.00',
        from: 'Mail',
        to: 'Rent',
        toRunId: 'this',
        as: 'opened',
        company: 'West',
      },
    },
    { ...said('Only the shop'), seq: 2 },
  ]);
  const kept = RunTalk.of(
    talk.saved().map((body) => ({ seq: 2, what: 'talk', body })),
  )!;
  for (const one of [talk, kept]) {
    const learned: string[] = [];
    one.restore(
      {
        learnWords: (words: readonly string[]) => learned.push(...words),
        noteRequest: (text: string) => learned.push(text),
        learnNews: () => undefined,
      } as never,
      { waits: [], steps: [] } as never,
    );
    assert.deepEqual(learned.filter(Boolean), ['Only the shop']);
    // What it is all about is still never summed up.
    assert.match(one.neverSummed(4_000), /Book rent 900\.00/u);
  }
});
