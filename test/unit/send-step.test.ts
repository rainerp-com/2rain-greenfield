/**
 * AI-SEND-1: which entries of the step catalogue the AI may do, how it names
 * one, and a limit of the company with a number.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SEND_WAYS,
  wayFor,
} from '../../packages/canonical-model/src/send-ways.js';
import {
  buttonEntry,
  buttonOffers,
  catalogueActId,
  entryOfActId,
  STEP_CATALOG,
} from '../../packages/canonical-model/src/step-catalog.js';
import {
  limitWords,
  sumSentence,
} from '../../packages/operations-agent/src/limit-words.js';
import {
  aiMay,
  deedMay,
  doneIn,
  kindsOf,
  movesOf,
  type AiDeed,
  type AiLimit,
  type DoneDeed,
  type PlannedFacts,
} from '../../packages/operations-agent/src/run-rights.js';
import {
  foldRun,
  type RunEvent,
} from '../../packages/operations-agent/src/run-state.js';
import {
  actAsked,
  actOfInput,
  aiActs,
  withActs,
} from '../../packages/operations-agent/src/step-acts.js';
import {
  OPERATIONS_AGENT_TOOLS,
  operationsAgentTools,
} from '../../packages/operations-agent/src/tools.js';

test('the AI may do an entry only where it says so, and its engine alone says who may', () => {
  assert.deepEqual(
    aiActs().map(({ kind }) => kind),
    ['send'],
  );
  const target = (targetId: string) => ({ targetId });
  // One type with a page and a list, one source with a list, one type without.
  const offers = buttonOffers({
    queries: [
      { queryId: 'q:own', sourceEntity: target('x:wobble') },
      { queryId: 'q:none', sourceEntity: target('x:hidden') },
    ],
    surfaces: [
      { surfaceId: 's:1', surfaceRole: 'record', dataSource: target('q:own') },
      { surfaceId: 's:2', surfaceRole: 'list', list: { sourceId: 'y:rows' } },
      {
        surfaceId: 's:3',
        surfaceRole: 'list',
        lifecycle: 'retired',
        dataSource: target('q:none'),
      },
    ],
  });
  for (const entry of Object.values(STEP_CATALOG)) {
    if (entry.byAssistant !== 'alone') continue;
    // No company rule and no workflow has a way to it, and no list of steps.
    assert.equal(entry.proposable, undefined);
    assert.equal(entry.workflowMayPrepare, undefined);
    assert.equal(entry.family, 'engine');
    assert.ok(entry.notAStep);
    assert.ok(buttonEntry(entry.kind)!.button.whoMay);
    assert.ok(!buttonEntry(entry.kind)!.button.ownerOnly);
    // It rests on no operation, whose right somebody else would have to ask.
    for (const on of ['x:wobble', 'y:rows']) {
      const offer = offers
        .get(on)
        ?.find((one) => one.entry.kind === entry.kind);
      assert.deepEqual(
        [offer?.offer.operationIds, offer?.offer.needs],
        [[], 'any'],
        on,
      );
    }
    assert.ok(!offers.get('x:hidden')?.length);
  }
});

test('every way has a name of its own, and the first that fits is taken', () => {
  assert.equal(new Set(SEND_WAYS.map(({ id }) => id)).size, SEND_WAYS.length);
  assert.equal(wayFor('colleague', 'words')?.id, 'inProgram');
  assert.equal(wayFor('colleague', 'words')?.leaves, false);
  // Nothing leaves the company in this slice.
  assert.equal(wayFor('contact', 'words'), null);
  assert.equal(wayFor('contact', 'paper'), null);
  assert.ok(SEND_WAYS.every(({ leaves }) => !leaves));
});

test('the name an act has in a proof leads back to its entry, and no other name does', () => {
  for (const { kind, button } of aiActs())
    assert.equal(
      entryOfActId(catalogueActId(kind))?.button.label,
      button.label,
    );
  assert.equal(entryOfActId('northstar.steps:act.not_there'), null);
  assert.equal(entryOfActId('send'), null);
});
test('an act is named with its answers, and nothing else is taken', () => {
  const asked = (intent: object) =>
    actAsked(intent as never, (name) =>
      name === 'wobble' ? 'x:wobble' : undefined,
    );
  assert.deepEqual(
    asked({
      act: 'send',
      on: { type: 'wobble', recordId: 'AB' },
      answers: { to: ' Ben ', words: 'Hello' },
    }),
    {
      act: 'send',
      on: { entityId: 'x:wobble', recordId: 'ab' },
      answers: { to: 'Ben', words: 'Hello' },
    },
  );
  for (const [intent, says] of [
    [{ act: 'emailPaper', answers: {} }, /no act "emailPaper"/u],
    [{ act: 'constructor', answers: {} }, /no act "constructor"/u],
    [{ act: 'send', answers: {}, operationId: 'x' }, /not operationId/u],
    [{ act: 'send', answers: { from: 'Carl' } }, /not from/u],
    [{ act: 'send', answers: { to: 7 } }, /answers\.to is a text/u],
    [{ act: 'send', answers: {}, on: { type: 'other' } }, /"on" is/u],
  ] as const) {
    const wrong = asked(intent);
    assert.ok(typeof wrong === 'string');
    assert.match(wrong, says);
  }
  // As it is written down before it is done; a job or an operation is none.
  assert.equal(
    actOfInput('{"act":"send","on":null,"answers":{"to":"b"}}')?.act,
    'send',
  );
  assert.equal(actOfInput('{"job":"j"}'), null);
  assert.equal(actOfInput('{"recordId":"r","act":"x"}'), null);
});

test('only the plan takes one more form, and only where acts are open', () => {
  const plain = JSON.stringify(OPERATIONS_AGENT_TOOLS);
  assert.ok(!plain.includes('"act"'));
  const more = withActs(operationsAgentTools(true));
  assert.deepEqual(
    more.map(({ name }) => name),
    OPERATIONS_AGENT_TOOLS.map(({ name }) => name),
  );
  for (const [at, tool] of more.entries())
    if (tool.name === 'erp_plan')
      assert.match(tool.description, /"send" \(.*answers: "to", To, by name;/u);
    else assert.equal(tool, operationsAgentTools(true)[at]);
});

test('BATCH-298: beside the acts of a design, the word for an act takes them all', () => {
  const acts = (saysEntries: boolean) => {
    const plan = withActs(
      operationsAgentTools(true, false, false, saysEntries),
    ).find(({ name }) => name === 'erp_plan')!;
    const { intents } = (
      plan.inputSchema as {
        properties: { intents: { items: { properties: object } } };
      }
    ).properties;
    return (intents.items.properties as { act: unknown }).act;
  };
  assert.deepEqual(acts(false), { type: 'string', enum: ['send'] });
  assert.deepEqual(acts(true), { type: 'string' });
});

const limit = (over: Partial<AiLimit> = {}): AiLimit => ({
  limitId: 'l1',
  kinds: ['askPerson'],
  recordTypeIds: 'all',
  how: 'ask',
  when: 'always',
  above: null,
  aboveMany: 3,
  ...over,
});
const told = (many: number | null = 1, over: Partial<AiDeed> = {}): AiDeed => ({
  kinds: ['askPerson'],
  recordTypeIds: [],
  somebodyThere: true,
  amount: null,
  many,
  ...over,
});
const done = (deed: AiDeed, cleared = false): DoneDeed => ({
  ...deed,
  cleared: () => cleared,
});

test('a number adds up from one yes to the next, and what is not known asks', () => {
  const ask = (
    now: readonly AiDeed[],
    before: readonly DoneDeed[] = [],
    over: Partial<AiLimit> = {},
  ) => aiMay([limit(over)], now, before).may;
  assert.equal(ask([told(), told(), told()]), 'do');
  assert.equal(ask([told(), told(), told(), told()]), 'ask');
  assert.equal(ask([told(4)]), 'ask');
  assert.equal(ask([told()], [done(told(3))]), 'ask');
  // A yes answered them; a limit that forbids has no yes.
  assert.equal(ask([told()], [done(told(3), true)]), 'do');
  assert.equal(ask([told()], [done(told(3), true)], { how: 'never' }), 'never');
  assert.equal(ask([told(null)]), 'ask');
  assert.equal(ask([told()], [done(told(null))]), 'ask');
  // A record counts once, whatever is done with it; a job all of its own.
  const record = (recordId: string, many = 1) =>
    told(many, { kinds: ['createUpdate'], recordId });
  const every = { kinds: 'all', aboveMany: 2 } as const;
  assert.equal(
    ask([record('a')], [done(record('a')), done(record('b'))], every),
    'do',
  );
  assert.equal(
    ask([record('c')], [done(record('a')), done(record('b'))], every),
    'ask',
  );
  assert.equal(ask([record('a', 3)], [], every), 'ask');
  // Of another kind, it is not about it.
  assert.equal(ask([record('a', 9)]), 'do');
});

test('a yes covers the number that its card showed, and no more', () => {
  const step = (many: number): PlannedFacts => ({
    ...{ kind: 'askPerson', recordTypeIds: [], amount: null, many },
  });
  const after = (many: number, showed: boolean, read: number) =>
    deedMay([limit()], true, step(many), 1, [], {
      showed: () => showed,
      amount: null,
      many: read,
    }).may;
  assert.equal(after(5, true, 5), 'do');
  assert.equal(after(6, true, 5), 'ask');
  assert.equal(after(5, false, 5), 'ask');
});

test('telling many people is not many changes at once, and is written down with its number', () => {
  const step: PlannedFacts = {
    ...{ kind: 'askPerson', recordTypeIds: [], amount: null, many: 1 },
  };
  assert.deepEqual(kindsOf(step, 40), ['askPerson']);
  assert.deepEqual(kindsOf({ kind: 'createUpdate' }, 40), [
    'createUpdate',
    'bulk',
  ]);
  const at = 1_000;
  const base = { at, fence: 1 };
  const began = (no: number, more: object): RunEvent =>
    ({
      ...base,
      kind: 'stepBegan',
      no,
      tool: 'x',
      input: 'i',
      writes: true,
      yes: null,
      ...more,
    }) as RunEvent;
  const ended = (no: number, how = 'done'): RunEvent =>
    ({ ...base, kind: 'stepEnded', no, how }) as RunEvent;
  const { many: _many, ...older } = movesOf(step, 1);
  void _many;
  const run = foldRun([
    {
      at,
      kind: 'began',
      runId: 'r',
      leadId: null,
      limit: null,
      mayWrite: true,
    },
    { at, kind: 'taken', workerId: 'w' },
    began(1, { moves: movesOf({ ...step, many: 4 }, 1) }),
    ended(1),
    // A question counts as one, once it was asked.
    began(2, { tool: 'person_ask', writes: false }),
    ended(2),
    began(3, { tool: 'person_ask', writes: false }),
    ended(3, 'refused'),
    // Of before there were numbers: one record, and of a job nobody knows.
    began(4, { moves: { ...older, kinds: ['createUpdate'] } }),
    ended(4),
    began(5, { moves: { ...older, kinds: ['createUpdate', 'bulk'] } }),
    ended(5),
  ])!;
  assert.deepEqual(
    doneIn([run]).map(({ kinds, many }) => [kinds, many]),
    [
      [['askPerson'], 4],
      [['askPerson'], 1],
      [['createUpdate'], 1],
      [['createUpdate', 'bulk'], null],
    ],
  );
});

test('a limit with a number in words, and what its card says', () => {
  const names = {
    type: () => 'Wobble',
    steps: () => ['Place'],
    otherSteps: () => [],
    amount: () => '',
  };
  const words = limitWords(limit({ aboveMany: 1_200 }), names);
  assert.equal(words.above, '1,200 in one chat');
  assert.match(words.by, /people told or asked/u);
  assert.equal(
    words.sentence,
    'Asks first: Asking or telling a colleague something, All records, Always, above 1,200 in one chat',
  );
  const sum = (over: object) =>
    sumSentence({
      ...{ limitId: 'l1', aboveMany: 3, before: 0, total: 4, now: 4 },
      ...over,
    });
  assert.match(sum({}), /asked above 3 in one chat\. This is 4\.$/u);
  assert.match(
    sum({ before: 9, total: 10, now: 1 }),
    /With the 9 .* since your last yes to this, it comes to 10\.$/u,
  );
  assert.match(sum({ now: null, total: null }), /not known before it is done/u);
  assert.match(sum({ before: null, total: null }), /this is 4\.$/u);
});
