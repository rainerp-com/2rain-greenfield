// AI-BASE-1: runs of the AI. No model, no database: a made-up store and gate.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyRunEvent,
  foldRun,
  nextChain,
  nextRunAct,
  RUN_LIMITS,
  runDueAt,
  runEnded,
  runHeard,
  runLeft,
  RunRefusal,
  runStanding,
  runStepKey,
  type RunEvent,
  type RunRefusalCode,
  type RunState,
} from '../../packages/operations-agent/src/run-state.js';

type Loose = { readonly kind: RunEvent['kind'] } & Record<string, unknown>;
/** Fills in the time and the fence, so a test says only what it is about. */
const play = (
  events: readonly Loose[],
  start: RunState | null = null,
): RunState => {
  let run = start;
  for (const event of events)
    run = applyRunEvent(run, {
      at: (run?.at ?? 0) + 1,
      fence: run?.fence ?? 0,
      ...event,
    } as unknown as RunEvent);
  assert.ok(run);
  return run;
};
const refused = (run: RunState, event: Loose, code: RunRefusalCode) =>
  assert.throws(
    () => play([event], run),
    (error) => error instanceof RunRefusal && error.code === code,
    `${event.kind} should be refused as ${code}`,
  );
const BEGUN = {
  kind: 'began',
  runId: 'r1',
  leadId: null,
  limit: 1000,
  mayWrite: true,
} as const;
const TAKEN = { kind: 'taken', workerId: 'w1' } as const;
const begun = (...more: Loose[]) => play([BEGUN, TAKEN, ...more]);
const step = (no: number, over: Record<string, unknown> = {}): Loose => ({
  kind: 'stepBegan',
  no,
  tool: 'look',
  input: 'i',
  writes: false,
  yes: null,
  ...over,
});
const write = (no: number, over: Record<string, unknown> = {}) =>
  step(no, { tool: 'do', writes: true, ...over });
const ended = (no: number): Loose => ({ kind: 'stepEnded', no, how: 'done' });
const yesFor = (plan: string, deeds = 1): Loose => ({
  kind: 'waits',
  waitId: 'q1',
  for: { kind: 'yes', plan, deeds },
  until: null,
});
const said = (answer: string, plan: string | null): Loose => ({
  kind: 'answered',
  waitId: 'q1',
  answer,
  plan,
});

test('the key of a step hangs on the run and the number, nothing else', () => {
  assert.equal(runStepKey('r1', 1), runStepKey('r1', 1));
  assert.notEqual(runStepKey('r1', 1), runStepKey('r1', 2));
  assert.notEqual(runStepKey('r1', 11), runStepKey('r11', 1));
  assert.match(
    runStepKey('r1', 1),
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/u,
  );
});

test('one worker holds a run, and one taken for dead is refused when it returns', () => {
  const run = begun();
  refused(run, { kind: 'taken', workerId: 'w2' }, 'heldByAnother');
  const later = run.at + RUN_LIMITS.silentMilliseconds;
  refused(run, { kind: 'taken', workerId: 'w2', at: later }, 'heldByAnother');
  const next = play([{ kind: 'taken', workerId: 'w2', at: later + 1 }], run);
  refused(next, { ...step(1), fence: run.fence }, 'notTheWorker');
  assert.equal(play([step(1)], next).steps.length, 1);
  // One that is heard keeps it.
  const heard = play([{ kind: 'heard', at: later }], run);
  refused(
    heard,
    { kind: 'taken', workerId: 'w2', at: later + 1 },
    'heldByAnother',
  );
});

test('after a restart, what was under way is looked up before anything else', () => {
  const run = begun(write(1));
  const late = run.at + RUN_LIMITS.silentMilliseconds + 1;
  assert.deepEqual(nextRunAct(run, 'w2', late), { do: 'take' });
  const taken = play([{ kind: 'taken', workerId: 'w2', at: late }], run);
  const act = (state: RunState) => nextRunAct(state, 'w2', state.at).do;
  assert.equal(act(taken), 'lookUp');
  refused(taken, write(2), 'writeUnderWay');
  refused(taken, { kind: 'ended', end: 'done' }, 'lookUpFirst');
  const found = (how: string) =>
    play([{ kind: 'lookedUp', no: 1, found: how }], taken);
  assert.equal(act(found('done')), 'think');
  assert.equal(act(found('notDone')), 'tryAgain');
  assert.equal(act(found('unknown')), 'askAbout');
  // The second try is the same deed under the same key, or it is refused.
  const again = found('notDone');
  refused(again, write(1, { input: 'other' }), 'badStep');
  refused(again, write(2), 'lookUpFirst');
  assert.equal(play([write(1)], again).steps[0]?.key, run.steps[0]?.key);
  // Nobody knows: no further write until a person has looked.
  const unknown = found('unknown');
  refused(unknown, write(2), 'lookUpFirst');
  refused(unknown, { kind: 'ended', end: 'done' }, 'notFinished');
  assert.equal(runStanding(unknown).now, 'needsLook');
  const settled = play([{ kind: 'settled', no: 1 }], unknown);
  assert.equal(act(settled), 'think');
});

test('a yes counts for the plan that was shown, and each deed under it once', () => {
  const asked = begun(yesFor('A', 2));
  const yes = (deed: number, plan = 'A') => ({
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
  assert.equal(play([write(2, yes(2))], one).steps.length, 2);
  // Refused by the gate is used up too: a new plan asks again.
  const no = play(
    [write(1, yes(1)), { kind: 'stepEnded', no: 1, how: 'refused' }],
    agreed,
  );
  refused(no, write(2, yes(1)), 'deedDone');
});

test('a question that ran out is not a yes, and wakes the run', () => {
  const asked = begun(
    { ...yesFor('A'), until: 100 },
    { kind: 'slept', until: 'one' },
  );
  assert.deepEqual(nextRunAct(asked, 'w1', 50), { do: 'nothing', wakeAt: 100 });
  refused(asked, { kind: 'timeUp', waitId: 'q1', at: 99 }, 'badWait');
  refused(asked, { ...said('yes', 'A'), at: 100 }, 'badWait');
  assert.deepEqual(nextRunAct(asked, 'w1', 100), {
    do: 'endWaits',
    waitIds: ['q1'],
  });
  const over = play([{ kind: 'timeUp', waitId: 'q1', at: 100 }], asked);
  assert.equal(nextRunAct(over, 'w1', 100).do, 'think');
  refused(
    over,
    write(1, { yes: { waitId: 'q1', plan: 'A', deed: 1 } }),
    'noYes',
  );
});

test('asleep it needs no worker; a word from a person wakes it, and it stays up', () => {
  const task: Loose = {
    kind: 'waits',
    waitId: 't1',
    for: { kind: 'person', taskId: 'x' },
    until: null,
  };
  const asleep = begun(
    task,
    { ...task, waitId: 't2' },
    { kind: 'slept', until: 'all' },
    { kind: 'released' },
  );
  const year = asleep.at + 365 * 86_400_000;
  assert.deepEqual(nextRunAct(asleep, 'w2', year), {
    do: 'nothing',
    wakeAt: null,
  });
  assert.equal(runStanding(asleep).now, 'waitsForPerson');
  const reply = (waitId: string): Loose => ({
    kind: 'answered',
    waitId,
    answer: 'answered',
    plan: null,
  });
  const one = play([reply('t1')], asleep);
  assert.equal(nextRunAct(one, 'w2', year).do, 'nothing');
  assert.equal(nextRunAct(play([reply('t2')], one), 'w2', year).do, 'take');
  const spoken = play(
    [{ kind: 'said' }, { kind: 'taken', workerId: 'w2' }],
    asleep,
  );
  assert.deepEqual(nextRunAct(spoken, 'w2', spoken.at), {
    do: 'think',
    unread: 1,
  });
  const read = play([{ kind: 'read', count: 1 }], spoken);
  assert.equal(nextRunAct(read, 'w2', read.at).do, 'think');
  refused(begun(), { kind: 'slept', until: 'one' }, 'nothingToWaitFor');
});

test("helpers may do what the lead may, unless told to look only; their money is the lead's", () => {
  const helper = play([{ ...BEGUN, leadId: 'r0' }, TAKEN]);
  assert.equal(play([write(1)], helper).steps.length, 1);
  const looks = play([{ ...BEGUN, leadId: 'r0', mayWrite: false }, TAKEN]);
  refused(looks, write(1), 'onlyLooks');
  assert.equal(play([step(1)], looks).steps.length, 1);
  refused(helper, { kind: 'helperBegan', runId: 'h', limit: 1 }, 'badHelper');
  const start = (runId: string, limit: number): Loose => ({
    kind: 'helperBegan',
    runId,
    limit,
  });
  const lead = begun({ kind: 'spent', amount: 100 }, start('h1', 600));
  assert.equal(runLeft(lead), 300);
  refused(lead, start('h2', 301), 'overLimit');
  refused(lead, start('h1', 1), 'badHelper');
  refused(lead, { kind: 'ended', end: 'done' }, 'notFinished');
  const back = play(
    [
      {
        kind: 'waits',
        waitId: 'q',
        for: { kind: 'helper', runId: 'h1' },
        until: null,
      },
      { kind: 'slept', until: 'one' },
      { kind: 'helperEnded', runId: 'h1', end: 'failed', spent: 50 },
    ],
    lead,
  );
  assert.equal(runLeft(back), 850);
  assert.equal(nextRunAct(back, 'w1', back.at).do, 'think');
  assert.equal(runStanding(back).helpers.failed, 1);
  // As many as the work needs: those without a place wait for one.
  const many = begun(
    ...Array.from({ length: 200 }, (_, i) => start(`h${String(i)}`, 1)),
  );
  assert.equal(runStanding(many).helpers.working, 200);
  refused(
    begun(),
    { kind: 'helperBegan', runId: 'h', limit: null },
    'overLimit',
  );
});

test('without a limit nothing it spends pauses it, also with helpers', () => {
  const free = play([
    { ...BEGUN, limit: null },
    TAKEN,
    { kind: 'spent', amount: 9_000_000_000 },
    { kind: 'helperBegan', runId: 'h1', limit: null },
    { kind: 'helperBegan', runId: 'h2', limit: 5_000 },
  ]);
  assert.equal(runLeft(free), Infinity);
  assert.equal(nextRunAct(free, 'w1', free.at).do, 'think');
  const lines = Array.from({ length: 25_000 }, (_, i) => `l${String(i)}`);
  const waits = Array.from({ length: 150 }, (_, i) => ({
    kind: 'waits' as const,
    waitId: `w${String(i)}`,
    for: { kind: 'happening', topic: 'paid' },
    until: null,
  }));
  const large = play([{ kind: 'linesAdded', lineIds: lines }, ...waits], free);
  assert.equal(large.lines.length, 25_000);
  assert.equal(large.waits.length, 150);
  // A person may set one later, and lift it.
  const paused = play([{ kind: 'paused' }], begun());
  assert.equal(play([{ kind: 'goOn', limit: null }], paused).limit, null);
});

test('going round is seen by the same answers, and never by how much was done', () => {
  let no = 0;
  const looks = (input: string, result: string, tool = 'look'): Loose[] => [
    step((no += 1), { tool, input }),
    { kind: 'stepEnded', no, how: 'done', result },
  ];
  let run = begun();
  for (let i = 0; i < 2_000; i += 1)
    run = play(looks(`page ${String(i)}`, 'nothing found'), run);
  assert.equal(run.same, 0);
  // The same page again, and it has changed: that is news.
  run = play([...looks('stock', '1'), ...looks('stock', '2')], run);
  assert.equal(run.same, 0);
  run = play([...looks('stock', '2'), ...looks('stock', '1')], run);
  assert.equal(run.same, 2, 'two that take turns go round too');
  for (let i = 0; i < 20; i += 1)
    run = play(looks('r2', 'time is up', 'chat_wait'), run);
  assert.equal(run.same, 2, 'waiting is not going round');
  assert.equal(play([{ kind: 'said' }], run).same, 0);
  assert.equal(play(looks('new', '3'), run).same, 0);
  // A deed that was done is always something.
  const wrote = play([write(no), { kind: 'stepEnded', no, how: 'done' }], run);
  assert.equal(wrote.same, 0);
});

test('at its limit it pauses and says so; with more it goes on', () => {
  const spent = begun({ kind: 'spent', amount: 1000 });
  assert.equal(nextRunAct(spent, 'w1', spent.at).do, 'pause');
  const paused = play([{ kind: 'paused' }], spent);
  assert.equal(nextRunAct(paused, 'w1', paused.at).do, 'nothing');
  refused(paused, write(1), 'notOpen');
  refused(paused, { kind: 'goOn', limit: 500 }, 'badAmount');
  const on = play([{ kind: 'goOn', limit: 2000 }], paused);
  assert.equal(nextRunAct(on, 'w1', on.at).do, 'think');
  // All that is left is with a helper: wait for it, do not pause.
  const lent = begun({ kind: 'helperBegan', runId: 'h', limit: 1000 });
  assert.equal(nextRunAct(lent, 'w1', lent.at).do, 'nothing');
});

test('it is not done while a line is open, or somebody has just said something', () => {
  const lines = begun({ kind: 'linesAdded', lineIds: ['a', 'b', 'c'] });
  const done: Loose = { kind: 'ended', end: 'done' };
  refused(lines, done, 'notFinished');
  refused(lines, { kind: 'linesAdded', lineIds: ['c'] }, 'badLine');
  refused(lines, { kind: 'linesAdded', lineIds: ['d', 'd'] }, 'badLine');
  const all = play(
    [
      { kind: 'lineEnded', lineId: 'a', how: 'done' },
      { kind: 'lineEnded', lineId: 'b', how: 'unsure' },
      { kind: 'lineEnded', lineId: 'c', how: 'failed' },
    ],
    lines,
  );
  refused(all, { kind: 'lineEnded', lineId: 'b', how: 'done' }, 'badLine');
  refused(play([{ kind: 'said' }], all), done, 'notFinished');
  assert.deepEqual(runStanding(play([done], all)).lines, {
    open: 0,
    done: 1,
    unsure: 1,
    failed: 1,
  });
});

test('stop: what was under way is found out, helpers stop, then it ends', () => {
  let run = begun({ kind: 'helperBegan', runId: 'h', limit: 10 }, write(1), {
    kind: 'stopAsked',
  });
  const act = () => nextRunAct(run, 'w1', run.at).do;
  assert.equal(act(), 'lookUp');
  refused(run, step(2), 'notOpen');
  run = play([{ kind: 'lookedUp', no: 1, found: 'done' }], run);
  assert.equal(act(), 'stopHelpers');
  run = play(
    [{ kind: 'helperEnded', runId: 'h', end: 'stopped', spent: 3 }],
    run,
  );
  assert.equal(act(), 'end');
  refused(run, { kind: 'ended', end: 'done' }, 'notOpen');
  run = play([{ kind: 'ended', end: 'stopped' }], run);
  assert.equal(act(), 'nothing');
  refused(run, step(2), 'ended');
});

test('what did not happen may be given up, and does not happen after a Stop', () => {
  const looked = (yes: unknown): Loose[] => [
    write(1, { yes }),
    { kind: 'lookedUp', no: 1, found: 'notDone' },
  ];
  const giveUp: Loose = { kind: 'stepEnded', no: 1, how: 'refused' };
  const run = begun(...looked(null));
  assert.equal(play([giveUp], run).steps[0]!.state, 'refused');
  refused(run, ended(1), 'badStep');
  // Its yes went with the Stop, so it could never be done again nor put down.
  const stopped = begun(
    yesFor('p1'),
    said('yes', 'p1'),
    ...looked({ waitId: 'q1', plan: 'p1', deed: 1 }),
    { kind: 'stopAsked' },
    { kind: 'ended', end: 'stopped' },
    { kind: 'said' },
    TAKEN,
  );
  assert.equal(stopped.steps[0]!.state, 'refused');
  assert.equal(nextRunAct(stopped, 'w1', stopped.at).do, 'think');
});

test('a chat rests between two words, is taken up after a stop, and goes on unseen', () => {
  const rests = begun({ kind: 'slept', until: 'word' }, { kind: 'released' });
  assert.equal(runStanding(rests).now, 'resting');
  assert.deepEqual(nextRunAct(rests, 'w1', rests.at + 1), {
    do: 'nothing',
    wakeAt: null,
  });
  assert.equal(
    nextRunAct(play([{ kind: 'said' }], rests), 'w1', rests.at + 1).do,
    'take',
  );
  refused(
    begun({ kind: 'said' }),
    { kind: 'slept', until: 'word' },
    'nothingToWaitFor',
  );
  // Agreed to, stopped before it was done, taken up again: the yes is over.
  const stopped = begun(
    yesFor('A'),
    said('yes', 'A'),
    { kind: 'stopAsked' },
    { kind: 'ended', end: 'stopped' },
  );
  refused(
    stopped,
    { kind: 'wasTold', fromRunId: 'r2', chain: 1, idle: 1 },
    'ended',
  );
  const up = play([{ kind: 'said' }, TAKEN], stopped);
  assert.deepEqual(nextRunAct(up, 'w1', up.at), { do: 'think', unread: 1 });
  refused(up, write(1, { yes: { waitId: 'q1', plan: 'A', deed: 1 } }), 'noYes');
  // "Stop. Do this instead": the word after the stop is not lost.
  const instead = begun(
    { kind: 'said' },
    { kind: 'stopAsked' },
    { kind: 'said' },
  );
  refused(
    instead,
    { kind: 'wasTold', fromRunId: 'r2', chain: 1, idle: 1 },
    'notOpen',
  );
  // STOP-CALL-1: the store refuses to write a "read" now; a history that holds
  // one from before still opens.
  assert.equal(
    play([{ kind: 'read', count: 1 }], instead).unread,
    0,
    'a history with a word read after a Stop does not open',
  );
  const on = play([{ kind: 'ended', end: 'stopped' }, TAKEN], instead);
  assert.deepEqual(nextRunAct(on, 'w1', on.at), { do: 'think', unread: 1 });
  // A helper that has ended is over for good.
  const helper = play([
    { ...BEGUN, leadId: 'r0' },
    TAKEN,
    { kind: 'ended', end: 'done' },
  ]);
  refused(helper, { kind: 'said' }, 'ended');
});

test('chats write to each other, wake each other, and cannot keep each other going for ever', () => {
  const asks = begun(
    { kind: 'told', toRunId: 'r2' },
    {
      kind: 'waits',
      waitId: 'c',
      for: { kind: 'chat', runId: 'r2' },
      until: null,
    },
    { kind: 'slept', until: 'all' },
  );
  assert.equal(runStanding(asks).now, 'waitsForChat');
  const other = play(
    [{ kind: 'wasTold', fromRunId: 'r3', chain: 1, idle: 1 }],
    asks,
  );
  assert.equal(other.waits[0]?.state, 'open');
  const told = play(
    [{ kind: 'wasTold', fromRunId: 'r2', chain: 2, idle: 2 }],
    asks,
  );
  assert.equal(told.waits[0]?.state, 'answered');
  assert.deepEqual(nextRunAct(told, 'w1', told.at), { do: 'think', unread: 1 });
  refused(begun(), { kind: 'told', toRunId: 'r1' }, 'badWait');
  // Another chat is not a person: it gives no yes.
  const wantsYes = begun(yesFor('A'));
  assert.equal(
    play([{ kind: 'wasTold', fromRunId: 'r2', chain: 1, idle: 1 }], wantsYes)
      .waits[0]?.state,
    'open',
  );
  const talking = (work: string | null) => {
    let a = begun();
    let b = play([{ ...BEGUN, runId: 'r2' }, TAKEN]);
    let sent = 0;
    try {
      while (sent < 500) {
        if (work !== null) {
          const no = a.steps.length + 1;
          a = play(
            [
              step(no, { tool: work, input: String(no) }),
              { kind: 'stepEnded', no, how: 'done', result: String(no) },
            ],
            a,
          );
        }
        a = play([{ kind: 'told', toRunId: b.runId }], a);
        b = play([{ kind: 'wasTold', fromRunId: a.runId, ...nextChain(a) }], b);
        [a, b] = [b, a];
        sent += 1;
      }
    } catch (error) {
      assert.ok(error instanceof RunRefusal && error.code === 'chatsOnly');
    }
    return { a, sent };
  };
  const { a, sent } = talking(null);
  assert.equal(sent, RUN_LIMITS.chain);
  assert.equal(play([{ kind: 'said' }], a).idle, 0);
  // Only talk between the messages, about chats or tasks, is no work.
  assert.equal(talking('tasks_list').sent, RUN_LIMITS.chain);
  // Chats that do something in between go on; still nobody is there.
  const worked = talking('erp_query');
  assert.equal(worked.sent, 500);
  assert.equal(worked.a.chain, 500);
});

test('events out of order in time, or before the beginning, are refused', () => {
  refused(begun(), { kind: 'said', at: 0 }, 'clockWentBack');
  refused(begun(), { kind: 'said', at: Number.NaN }, 'clockWentBack');
  assert.throws(() => foldRun([{ kind: 'said', at: 1 }]), RunRefusal);
  assert.throws(() => play([BEGUN], begun()), RunRefusal);
});

/**
 * A worker against a store and a gate that commits once per key, as the
 * semantic operation gateway does. It dies at the n-th moment; another one
 * takes over from the stored events alone.
 */
function work(dieAt: number, deeds: number) {
  const store: RunEvent[] = [];
  const committed = new Map<string, number>();
  const tries: string[] = [];
  let now = 1;
  let moment = 0;
  class Died extends Error {}
  const mayDie = () => {
    moment += 1;
    if (moment === dieAt) throw new Died();
  };
  const put = (event: Loose) => {
    const run = foldRun(store);
    const whole = {
      at: now,
      fence: run?.fence ?? 0,
      ...event,
    } as unknown as RunEvent;
    applyRunEvent(run, whole);
    store.push(whole);
    mayDie();
  };
  const gate = (key: string, deed: number) => {
    tries.push(key);
    committed.set(key, committed.get(key) ?? deed);
    mayDie();
  };
  const live = (workerId: string) => {
    for (;;) {
      now += 1;
      const run = foldRun(store)!;
      const act = nextRunAct(run, workerId, now);
      const again = (no: number) => {
        const { tool, input, writes, yes, key } = run.steps[no - 1]!;
        put(step(no, { tool, input, writes, yes }));
        gate(key, no);
        put(ended(no));
      };
      switch (act.do) {
        case 'nothing':
          if (runEnded(run.status)) return;
          assert.fail('a run that is not over must have something to do');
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
          for (const { no } of act.steps) again(no);
          break;
        case 'think': {
          const no = run.steps.length + 1;
          if (no > deeds) {
            put({ kind: 'ended', end: 'done' });
            break;
          }
          put(write(no, { input: String(no) }));
          gate(runStepKey('r1', no), no);
          put(ended(no));
          break;
        }
        default:
          assert.fail(act.do);
      }
    }
  };
  store.push({ ...BEGUN, at: 1 });
  let died = false;
  try {
    live('w1');
  } catch (error) {
    if (!(error instanceof Died)) throw error;
    died = true;
    now += RUN_LIMITS.silentMilliseconds + 1;
    live('w2');
  }
  return { died, committed, tries, run: foldRun(store)! };
}

test('a run is due when a worker has something to do in it, and not before', () => {
  const worked = begun();
  assert.equal(
    runDueAt(worked, worked.at),
    worked.at + RUN_LIMITS.silentMilliseconds + 1,
  );
  assert.equal(runDueAt(play([{ kind: 'released' }], worked), 100), 100);
  const waits = begun(
    { kind: 'waits', waitId: 't', for: { kind: 'time' }, until: 500 },
    { kind: 'slept', until: 'one' },
    { kind: 'released' },
  );
  assert.equal(runDueAt(waits, 100), 500);
  assert.equal(runDueAt(waits, 500), 500);
  const kept = begun(
    { kind: 'read', count: 0 },
    { kind: 'slept', until: 'word' },
  );
  assert.ok(kept.worker);
  assert.equal(runDueAt(kept, 100), null, 'asleep, though a worker has it');
  // All its money is with a helper: due only when that one has ended. Were it
  // due now, a worker would take it and put it down without end.
  const lent = begun(
    { kind: 'helperBegan', runId: 'h', limit: 1000 },
    { kind: 'released' },
  );
  assert.equal(runDueAt(lent, 100), null);
  const back = play(
    [{ kind: 'helperEnded', runId: 'h', end: 'done', spent: 10 }],
    lent,
  );
  assert.equal(runDueAt(back, 100), 100);
});

test('a sign of life kept beside the events counts for the worker that gave it', () => {
  const run = begun();
  const alive = runHeard(run, { fence: 1, at: 70_000 });
  assert.deepEqual(alive, play([{ kind: 'heard', at: 70_000 }], run));
  assert.equal(nextRunAct(alive, 'w2', 100_000).do, 'nothing');
  assert.equal(nextRunAct(run, 'w2', 100_000).do, 'take');
  const next = play([{ kind: 'taken', workerId: 'w2', at: 100_000 }], run);
  assert.equal(runHeard(next, { fence: 1, at: 110_000 }), next);
});

test('killed at any moment of a job of 20 deeds: each is done once, none is lost', () => {
  const deeds = 20;
  let moments = 0;
  for (let dieAt = 1; ; dieAt += 1) {
    const { died, committed, run } = work(dieAt, deeds);
    assert.equal(run.status, 'done');
    assert.deepEqual(
      [...committed.values()].sort((a, b) => a - b),
      Array.from({ length: deeds }, (_, i) => i + 1),
      `died at moment ${String(dieAt)}`,
    );
    if (!died) break;
    moments = dieAt;
  }
  // One for taking the run, three for each deed, one for the end.
  assert.equal(moments, 2 + deeds * 3);
});

test('a new name changes nothing of what comes next, whatever the run does', () => {
  const at = (run: RunState) => play([{ kind: 'named' }], run);
  const asked = begun(yesFor('A'), { kind: 'slept', until: 'one' });
  const stopping = play([{ kind: 'stopAsked' }], begun());
  const over = play([{ kind: 'ended', end: 'stopped' }], stopping);
  for (const run of [begun(), asked, stopping, over])
    assert.deepEqual(at(run), { ...run, at: at(run).at });
});

test('ASK-PERSON-1: somebody else is asked: it may rest, and their answer wakes it', () => {
  const ask: Loose = {
    kind: 'waits',
    waitId: 'a1',
    for: { kind: 'person', taskId: 'a1', who: 'another' },
    until: 1_000,
  };
  const rests = begun(
    ask,
    { kind: 'slept', until: 'word' },
    { kind: 'released' },
  );
  assert.equal(runStanding(rests).now, 'waitsForAnother');
  assert.equal(nextRunAct(rests, 'w2', 999).do, 'nothing');
  const answer = (over: Record<string, unknown>): Loose => ({
    kind: 'answered',
    waitId: 'a1',
    answer: 'answered',
    plan: null,
    ...over,
  });
  // In time is when it was given, however late it is heard.
  const heard = play([answer({ at: 5_000, givenAt: 999 })], rests);
  assert.equal(heard.waits[0]!.state, 'answered');
  assert.equal(heard.asleep, null);
  // It is no word of its own person, and nothing is unread.
  assert.equal(heard.unread, 0);
  refused(rests, answer({ at: 5_000, givenAt: 1_000 }), 'badWait');
  refused(rests, answer({ at: 500, givenAt: 501 }), 'badWait');
  refused(rests, answer({ at: 5_000 }), 'badWait');
  refused(rests, answer({ answer: 'yes', plan: 'P' }), 'badWait');
  // A yes is given now or not at all.
  const yes = begun({
    kind: 'waits',
    waitId: 'y1',
    for: { kind: 'yes', plan: 'P', deeds: 1 },
    until: null,
  });
  refused(
    yes,
    { kind: 'answered', waitId: 'y1', answer: 'yes', plan: 'P', givenAt: 1 },
    'badWait',
  );
  const late = play([{ kind: 'timeUp', waitId: 'a1', at: 1_000 }], rests);
  assert.equal(late.asleep, null);
  // Its own person's card is said first, whatever else is open.
  const both = play(
    [
      { kind: 'taken', workerId: 'w2' },
      { kind: 'said' },
      { kind: 'read', count: 1 },
      {
        kind: 'waits',
        waitId: 'y1',
        for: {
          kind: 'yes',
          plan: 'P',
          deeds: 1,
          clears: { limit: { r: 2 } },
        },
        until: null,
      },
    ],
    rests,
  );
  assert.equal(runStanding(both).now, 'needsYes');
  // Beside each other: an answer given in time clears no sum, and takes back
  // none that a yes has answered.
  const given = answer({ at: 5_000, givenAt: 999 });
  const yesTo: Loose = {
    kind: 'answered',
    waitId: 'y1',
    answer: 'yes',
    plan: 'P',
  };
  assert.deepEqual(play([given], both).cleared, {});
  assert.deepEqual(play([yesTo, given], both).cleared, { limit: { r: 2 } });
});
