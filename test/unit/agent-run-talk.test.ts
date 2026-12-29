// AI-BASE-1: a talk read back from the words of a run. No model, no database.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  planText,
  RunTalk,
  takeNewWords,
  type TalkWord,
  type TalkWordOf,
} from '../../packages/operations-agent/src/run-talk.js';
import type { KeptPlan } from '../../packages/operations-agent/src/session.js';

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
