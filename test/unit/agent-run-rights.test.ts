// AI-BASE-1: the AI may do everything until a person sets a limit.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  STEP_CATALOG,
  type StepCatalogEntry,
} from '../../packages/canonical-model/src/step-catalog.js';
import { ASK_TOOLS } from '../../packages/operations-agent/src/run-asks.js';
import { CHAT_TOOLS } from '../../packages/operations-agent/src/run-chats.js';
import {
  limitWords,
  sumSentence,
  type LimitNames,
} from '../../packages/operations-agent/src/limit-words.js';
import { OPERATIONS_AGENT_TOOLS } from '../../packages/operations-agent/src/tools.js';
import { CONFIRMATION_CLASSES } from '../../packages/operations-agent/src/risk.js';
import {
  aiMay,
  deedAmount,
  deedMay,
  doneIn,
  kindsOf,
  NO_LIMITS,
  planMay,
  type AiDeed,
  type AiLimit,
  type DoneDeed,
} from '../../packages/operations-agent/src/run-rights.js';
import {
  foldRun,
  type RunEvent,
  type RunMoves,
} from '../../packages/operations-agent/src/run-state.js';

const STEP = 'made.up:operation.wobble_place';
const deed = (over: Partial<AiDeed> = {}): AiDeed => ({
  kinds: ['moneyMoving'],
  recordTypeIds: ['x:thing'],
  somebodyThere: false,
  amount: null,
  ...over,
});
const limit = (over: Partial<AiLimit> = {}): AiLimit => ({
  limitId: 'l1',
  kinds: ['moneyMoving'],
  recordTypeIds: 'all',
  how: 'ask',
  when: 'always',
  above: null,
  ...over,
});
const may = (limits: readonly AiLimit[], over?: Partial<AiDeed>) =>
  aiMay(limits, deed(over)).may;
const money = (amount: bigint, currency = 'CAD') => ({
  amount: { amount, currency },
});

test('without limits every kind of deed is done at once, also with nobody there', () => {
  for (const kind of CONFIRMATION_CLASSES)
    for (const somebodyThere of [true, false])
      assert.deepEqual(
        aiMay(NO_LIMITS, deed({ kinds: [kind], somebodyThere })),
        { may: 'do' },
      );
});

test('one deed that changes many records is "many at once"', () => {
  const step = {
    kind: 'createUpdate',
    recordTypeIds: ['x:thing'],
    amount: null,
  } as const;
  const limits = [limit({ kinds: ['bulk'] })];
  assert.equal(planMay(limits, true, [step]).may, 'do');
  assert.equal(planMay(limits, true, [{ ...step, bulk: true }]).may, 'ask');
});

test('a limit holds for its kinds and record types only', () => {
  assert.equal(may([limit()]), 'ask');
  assert.equal(may([limit()], { kinds: ['createUpdate'] }), 'do');
  // A plan that touches the kind among others is that kind too.
  assert.equal(
    may([limit()], { kinds: ['createUpdate', 'moneyMoving'] }),
    'ask',
  );
  assert.equal(may([limit({ kinds: 'all' })], { kinds: ['read'] }), 'ask');
  const other = limit({ recordTypeIds: ['x:other'] });
  assert.equal(may([other]), 'do');
  assert.equal(may([other], { recordTypeIds: ['x:thing', 'x:other'] }), 'ask');
  assert.equal(may([other], { recordTypeIds: [] }), 'ask');
});

test('a limit for when nobody is there', () => {
  const alone = limit({ when: 'nobodyThere' });
  assert.equal(may([alone]), 'ask');
  assert.equal(may([alone], { somebodyThere: true }), 'do');
});

test('a limit above an amount; what cannot be compared counts as above', () => {
  const above = [limit({ above: { currency: 'CAD', amount: 500_00n } })];
  assert.equal(may(above, money(500_00n)), 'do');
  assert.equal(may(above, money(500_01n)), 'ask');
  assert.equal(may(above, money(-500_01n)), 'ask');
  assert.equal(may(above, money(1n, 'USD')), 'ask');
  assert.equal(may(above, { amount: null }), 'ask');
});

test('never is stronger than ask, and the limits that decided are named', () => {
  assert.deepEqual(
    aiMay(
      [
        limit(),
        limit({ limitId: 'l2', how: 'never' }),
        limit({ limitId: 'l3', how: 'never', kinds: ['read'] }),
      ],
      deed(),
    ),
    { may: 'never', limitIds: ['l2'] },
  );
  assert.deepEqual(aiMay([limit(), limit({ limitId: 'l2' })], deed()), {
    may: 'ask',
    limitIds: ['l1', 'l2'],
  });
});

test('an amount as text becomes the smallest unit, and never looks smaller', () => {
  const cents = (text: unknown, currency: unknown = 'CAD') =>
    deedAmount(currency, text)?.amount ?? null;
  assert.equal(cents('5000.00'), 500_000n);
  assert.equal(cents('5000'), 500_000n);
  assert.equal(cents('-12.5'), -1_250n);
  assert.equal(cents('5000.001'), 500_001n);
  assert.equal(cents('-0.001'), -1n);
  assert.equal(cents('5000.000'), 500_000n);
  for (const unknown of ['', '1,000.00', '1e3', null, 5])
    assert.equal(cents(unknown), null);
  assert.equal(cents('1.00', 'XYZ'), null);
  assert.equal(cents('1.00', null), null);
  const above = limit({ above: { currency: 'CAD', amount: 500_000n } });
  const asks = (text: string | null) =>
    may([above], { amount: deedAmount('CAD', text) });
  assert.deepEqual(
    [asks('5000.00'), asks('5000.01'), asks('-5000.01'), asks(null)],
    ['do', 'ask', 'ask', 'ask'],
  );
});

test('neither the AI nor company code can reach the limits', () => {
  // What the model is offered in a kept chat is these tools, and no more.
  for (const { name } of [
    ...OPERATIONS_AGENT_TOOLS,
    ...CHAT_TOOLS,
    ...ASK_TOOLS,
  ])
    assert.doesNotMatch(name, /limit|answer/iu);
  // The doors of the store: who names them. An operation, a step, a function
  // for company code or a tool would stand in another file. The page of the
  // company reads them (`composition-root`); an owner's own two buttons write.
  const doors = /agent_limit_(?:add|lift)|AgentLimitsOfPerson|\.limitsOf\b/u;
  const named = ['packages', 'apps']
    .flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: 'utf8' }).map(
        (file) => `${root}/${file}`,
      ),
    )
    .filter(
      (file) =>
        /\/src\/.*\.ts$/u.test(file) &&
        !file.includes('/node_modules/') &&
        doors.test(readFileSync(file, 'utf8')),
    );
  assert.deepEqual(named.sort(), [
    'apps/api/src/composition-root.ts',
    // PARTS-2: the closed list of the doors, which names them and calls none.
    'packages/canonical-model/src/part-doors.ts',
    'packages/postgres-provider/src/agent-limits.ts',
    'packages/postgres-provider/src/ai-limits-action.ts',
    'packages/postgres-provider/src/composed-application-runtime.ts',
    'packages/postgres-provider/src/serving-gateways.ts',
  ]);
  // Those two buttons are no step, no ticked row, no row of an import and
  // nothing a company rule may propose; and no code of the agent, of a workflow
  // or of a company's sandbox holds the buttons at all.
  const owners = (Object.values(STEP_CATALOG) as StepCatalogEntry[]).filter(
    ({ button }) => typeof button === 'object' && button.ownerOnly,
  );
  assert.deepEqual(
    owners.map((one) => [
      one.kind,
      one.family,
      one.ticked ?? one.onRow ?? one.proposable ?? null,
    ]),
    [
      // HAND-SCREENS-2 and -3: what an owner says of lots and of the pick list.
      ['datesForLots', 'engine', null],
      ['expiredLotRule', 'engine', null],
      ['takesFromStock', 'engine', null],
      ['addAiLimit', 'engine', null],
      ['liftAiLimit', 'engine', null],
      ['setCalendar', 'engine', null],
      ['stopBulkJob', 'engine', null],
    ],
  );
  const buttons = /StepButtonGateway|stepButtons\b/u;
  for (const folder of [
    'packages/operations-agent/src',
    'packages/customization/src',
  ])
    for (const file of readdirSync(folder, { encoding: 'utf8' }))
      if (file.endsWith('.ts'))
        assert.doesNotMatch(readFileSync(`${folder}/${file}`, 'utf8'), buttons);
});

test('ASK-PERSON-1: a question moves no amount: a limit above one is not about it', () => {
  const ask = {
    kinds: ['askPerson'],
    recordTypeIds: [],
    amount: null,
  } as const;
  const above = { currency: 'CAD', amount: 500_000n };
  assert.equal(may([limit({ kinds: 'all', above })], ask), 'do');
  assert.equal(may([limit({ kinds: ['askPerson'], above })], ask), 'do');
  assert.equal(may([limit({ kinds: 'all' })], ask), 'ask');
  assert.equal(may([limit({ kinds: ['askPerson'] })], ask), 'ask');
  assert.equal(may([limit({ kinds: ['moneyMoving'] })], ask), 'do');
  // Nor is it a step: “asks first before Place order” is not about it.
  for (const then of [{ stepsThen: [STEP] }, {}])
    assert.equal(
      may([limit({ kinds: 'all', steps: [STEP], ...then })], ask),
      'do',
    );
});

test('BULK-1: a job is “many at once” besides all it is, for a limit on steps too', () => {
  const job = {
    kind: 'createUpdate',
    also: ['moneyMoving'],
    bulk: true,
    recordTypeIds: ['made.up:entity.wobble'],
    steps: [STEP],
    stepTypes: ['made.up:entity.wobble'],
    recordId: null,
    amount: null,
  } as const;
  assert.deepEqual(kindsOf(job, 1), ['createUpdate', 'moneyMoving', 'bulk']);
  // Counted once, also among many steps.
  assert.deepEqual(kindsOf(job, 30), ['createUpdate', 'moneyMoving', 'bulk']);
  const says = (one: Partial<AiLimit>) =>
    planMay([limit(one)], true, [job]).may;
  for (const kinds of [['bulk'], ['moneyMoving'], ['createUpdate']] as const)
    assert.equal(says({ kinds }), 'ask', kinds[0]);
  assert.equal(says({ kinds: ['outwardSend'] }), 'do');
  const other = 'made.up:operation.wobble_other';
  const named = { kinds: 'all', stepsThen: [STEP, other] } as const;
  assert.equal(says({ ...named, steps: [STEP] }), 'ask');
  assert.equal(says({ ...named, steps: [other] }), 'do');
  // A sum that has a job in it says that it was begun, not done.
  const above = { currency: 'CAD', amount: 100n };
  const done = {
    ...job,
    kinds: kindsOf(job, 1),
    amount: above,
    cleared: () => false,
  };
  const { bulk: _bulk, ...one } = job;
  void _bulk;
  const sum = planMay(
    [limit({ kinds: 'all', above })],
    true,
    [{ ...one, ...money(1n) }],
    [done],
  );
  assert.ok(sum.may === 'ask' && sum.sums?.[0]);
  assert.ok('begun' in sum.sums[0] && sum.sums[0].begun);
});

test('ASK-PERSON-1: no tool, step, rule or company code gives an answer for a person', () => {
  // The database cannot tell a person's own assistant from them: it works in
  // their name. So nothing of the AI may lead to the press.
  const doors = /person_ask_answer|\banswerAskEngine\b|\.answer\(one, said\)/u;
  const named = ['packages', 'apps'].flatMap((root) =>
    readdirSync(root, { recursive: true, encoding: 'utf8' })
      .map((file) => `${root}/${file}`)
      .filter(
        (file) =>
          /\/src\/.*\.ts$/u.test(file) &&
          !file.includes('/node_modules/') &&
          doors.test(readFileSync(file, 'utf8')),
      ),
  );
  assert.deepEqual(named.sort(), [
    // PARTS-2: the closed list of the doors, which names them and calls none.
    'packages/canonical-model/src/part-doors.ts',
    'packages/postgres-provider/src/person-asks.ts',
    'packages/postgres-provider/src/serving-gateways.ts',
  ]);
  const { notAStep, proposable, ticked, onRow, workflowMayPrepare } =
    STEP_CATALOG.answerAsk;
  assert.ok(notAStep);
  assert.deepEqual(
    [proposable, ticked, onRow, workflowMayPrepare],
    [undefined, undefined, undefined, undefined],
  );
});

test('a sum: what is not known, or in another currency, asks; each size counts', () => {
  const above = limit({ above: { currency: 'CAD', amount: 500_000n } });
  const cad = (amount: bigint | null, currency = 'CAD') =>
    amount === null ? null : { currency, amount };
  const done = (
    amount: ReturnType<typeof cad>,
    more: Partial<DoneDeed> = {},
  ): DoneDeed => ({
    kinds: ['moneyMoving'],
    recordTypeIds: [],
    amount,
    cleared: () => false,
    ...more,
  });
  const says = (before: DoneDeed[], now = cad(100_000n), one = above) =>
    aiMay([one], deed({ amount: now }), before).may;
  assert.equal(says([done(cad(400_000n))]), 'do');
  assert.equal(says([done(cad(400_001n))]), 'ask');
  assert.equal(says([done(cad(-400_001n))]), 'ask');
  assert.equal(says([done(null)]), 'ask');
  assert.equal(says([done(cad(1n, 'USD'))]), 'ask');
  assert.equal(says([done(cad(400_001n), { cleared: () => true })]), 'do');
  // Of another kind, it is not in this sum; of an unknown one, it is.
  assert.equal(says([done(cad(400_001n), { kinds: ['createUpdate'] })]), 'do');
  assert.equal(says([done(cad(400_001n), { kinds: [] })]), 'ask');
  const never = { ...above, how: 'never' } as const;
  assert.equal(
    says([done(cad(400_001n), { cleared: () => true })], undefined, never),
    'never',
  );
});

test('the card says what is known of the amount, and what is not', () => {
  const above = [limit({ above: { currency: 'CAD', amount: 500_000n } })];
  const wants =
    'Your company wants to be asked above 5,000.00 CAD in one chat. ';
  const card = (
    now: readonly AiDeed['amount'][],
    before: readonly AiDeed['amount'][] = [],
  ) => {
    const answer = aiMay(
      above,
      now.map((amount) => deed({ amount })),
      before.map((amount) => ({
        kinds: [],
        recordTypeIds: [],
        amount,
        cleared: () => false,
      })),
    );
    assert.ok(answer.may === 'ask');
    const said = sumSentence(answer.sums![0]!);
    assert.ok(said.startsWith(wants), said);
    return said.slice(wants.length);
  };
  const cad = (amount: bigint) => ({ currency: 'CAD', amount });
  const usd = (amount: bigint) => ({ currency: 'USD', amount });
  // In another currency: known, and it stands there.
  assert.equal(
    card([usd(800_000n)]),
    'This is 8,000.00 USD, which cannot be compared with that.',
  );
  assert.equal(
    card([cad(-100n), usd(800_000n), cad(200n)], [null]),
    'This is 3.00 CAD and 8,000.00 USD, which cannot be compared with that.',
  );
  // An earlier one without an amount: this one is known.
  for (const earlier of [null, usd(1n)])
    assert.equal(
      card([cad(120_000n)], [earlier]),
      'How much was done before is not known in CAD; this one is 1,200.00 CAD.',
    );
  // Only then: nobody knows this one.
  assert.equal(
    card([null, cad(1n)]),
    'How much this comes to is not known before it is done. Your yes covers it, whatever it is.',
  );
});

test('a limit on a step, and the amount of the record that it goes by', () => {
  const one = limit({
    kinds: 'all',
    recordTypeIds: ['x:thing'],
    steps: ['x:lift', 'x:drop'],
    stepsThen: ['x:lift', 'x:drop', 'x:turn'],
    goesBy: 'x:worth',
    above: { currency: 'CAD', amount: 500_000n },
  });
  const cad = (amount: bigint) => ({ currency: 'CAD', amount });
  const lift = (over: Partial<AiDeed> = {}): Partial<AiDeed> => ({
    steps: ['x:lift'],
    recordId: 'a',
    by: { 'x:worth': cad(500_000n) },
    ...over,
  });
  assert.equal(may([one], lift()), 'do');
  assert.equal(may([one], lift({ by: { 'x:worth': cad(500_001n) } })), 'ask');
  // Another step is not its business; one that nobody can name may be it.
  assert.equal(may([one], lift({ steps: ['x:turn'], by: {} })), 'do');
  assert.equal(may([one], { by: {} }), 'ask');
  // Not known, and what a posting rule books does not stand in for it.
  assert.equal(may([one], lift({ by: {}, amount: cad(1n) })), 'ask');
  // A step that names an amount itself goes by that one.
  assert.equal(may([one], lift({ by: null, amount: cad(500_000n) })), 'do');
  assert.equal(may([one], lift({ by: null, amount: cad(500_001n) })), 'ask');
  assert.equal(may([one], lift({ by: null })), 'ask');
  // Without that amount a limit reads as it always did.
  const { goesBy: _by, ...plain } = one;
  void _by;
  assert.equal(may([plain], lift()), 'ask');
  assert.equal(may([plain], lift({ amount: cad(1n) })), 'do');
});

test('a step that came after the limit was set is held by it as well', () => {
  const one = limit({
    kinds: 'all',
    recordTypeIds: ['x:thing'],
    steps: ['x:lift'],
    stepsThen: ['x:lift', 'x:turn'],
  });
  const does = (
    which: AiLimit,
    steps: readonly string[],
    stepTypes: readonly string[] | undefined = steps.map(() => 'x:thing'),
  ) => may([which], { steps, stepTypes });
  assert.equal(does(one, ['x:lift']), 'ask');
  assert.equal(does(one, ['x:turn']), 'do');
  assert.equal(does(one, ['x:spin']), 'ask');
  assert.equal(does({ ...one, how: 'never' }, ['x:spin']), 'never');
  // The step of a line of it, or of a record that is opened beside it, is not
  // one of its own; and one whose type is not known may be.
  assert.equal(does(one, ['x:line'], ['x:part']), 'do');
  assert.equal(does(one, ['x:turn', 'x:line'], ['x:thing', 'x:part']), 'do');
  assert.equal(does(one, ['x:line', 'x:spin'], ['x:part', 'x:thing']), 'ask');
  assert.equal(may([one], { steps: ['x:line'] }), 'ask');
  // Stored without which steps there were: any other may be new, so it asks.
  const { stepsThen: _then, ...unknown } = one;
  void _then;
  assert.equal(does(unknown, ['x:turn']), 'ask');
  assert.equal(does({ ...unknown, how: 'never' }, ['x:turn']), 'ask');
  assert.equal(does({ ...unknown, how: 'never' }, ['x:lift']), 'never');
  assert.equal(does(unknown, ['x:line'], ['x:part']), 'do');
  // What was done by such a step counts in the sum.
  const cad = (amount: bigint) => ({ currency: 'CAD', amount });
  const spun = { amount: cad(300n), steps: ['x:spin'], stepTypes: ['x:thing'] };
  assert.equal(
    aiMay([{ ...one, above: cad(500n) }], deed(spun), [
      { ...deed(spun), cleared: () => false },
    ]).may,
    'ask',
  );
});

test('the amount of a record counts once for each record and step', () => {
  const one = limit({
    kinds: 'all',
    goesBy: 'x:worth',
    above: { currency: 'CAD', amount: 500_000n },
  });
  const cad = (amount: bigint | null) =>
    amount === null ? null : { currency: 'CAD', amount };
  const done = (
    recordId: string,
    step: string,
    amount: bigint | null,
    cleared = false,
  ): DoneDeed => ({
    kinds: [],
    recordTypeIds: [],
    amount: null,
    steps: [step],
    recordId,
    by: { 'x:worth': cad(amount) },
    cleared: () => cleared,
  });
  const total = (before: readonly DoneDeed[], amount: bigint) => {
    const answer = aiMay(
      [{ ...one, above: { currency: 'CAD', amount: 0n } }],
      deed({
        steps: ['x:lift'],
        recordId: 'a',
        by: { 'x:worth': cad(amount) },
      }),
      before,
    );
    assert.ok(answer.may === 'ask');
    const [sum] = answer.sums!;
    assert.ok(sum && 'above' in sum);
    return sum.total?.amount ?? null;
  };
  assert.equal(total([done('a', 'x:lift', 300n)], 300n), 300n);
  // It was changed in between: the larger one, whichever came first.
  assert.equal(total([done('a', 'x:lift', 300n)], 400n), 400n);
  assert.equal(total([done('a', 'x:lift', 300n)], 200n), 300n);
  assert.equal(total([done('b', 'x:lift', 300n)], 300n), 600n);
  assert.equal(total([done('a', 'x:drop', 300n)], 300n), 600n);
  assert.equal(total([done('a', 'x:lift', null)], 300n), null);
  assert.equal(total([done('a', 'x:lift', 300n, true)], 200n), 200n);
});

test('a yes covers the amount of the record that its card showed, and no more', () => {
  const one = limit({
    kinds: 'all',
    goesBy: 'x:worth',
    above: { currency: 'CAD', amount: 0n },
  });
  const worth = (amount: bigint | null) => ({
    amount: null,
    by: {
      'x:worth': amount === null ? null : { currency: 'CAD', amount },
    },
  });
  const says = (now: bigint, shown: bigint | null) =>
    deedMay(
      [one],
      false,
      { kind: 'createUpdate', recordTypeIds: [], ...worth(now) },
      1,
      [],
      { showed: () => true, ...worth(shown) },
    ).may;
  assert.deepEqual(
    [says(300n, 300n), says(301n, 300n), says(301n, null)],
    ['do', 'ask', 'do'],
  );
});

test('a limit in words, on types and steps that the code never names', () => {
  const names: LimitNames = {
    type: (id) => ({ a: 'Site entry', b: 'RMA box' })[id] ?? id,
    steps: (_, ids) => ids.map((id) => `Do ${id}`),
    otherSteps: (_, named, then) =>
      ['x', 'y', 'z']
        .filter((id) => !named.includes(id) && !then.includes(id))
        .map((id) => `Do ${id}`),
    amount: () => 'Worth',
  };
  const says = (over: Partial<AiLimit>) =>
    limitWords(limit({ kinds: 'all', recordTypeIds: ['a'], ...over }), names);
  const above = { currency: 'CAD', amount: 500_000n };
  assert.equal(
    says({ steps: ['x'], stepsThen: ['x', 'y', 'z'], above, goesBy: 'w' })
      .sentence,
    'Asks first before Do x on site entries, above 5,000.00 CAD by Worth',
  );
  assert.equal(
    says({
      how: 'never',
      recordTypeIds: ['b'],
      steps: ['x', 'y'],
      stepsThen: ['x', 'y', 'z'],
      when: 'nobodyThere',
    }).sentence,
    'Never does Do x or Do y on RMA boxes, only when nobody is in the chat',
  );
  // A step that came later is named, and so is that nobody knows it.
  const later = says({ steps: ['x'], stepsThen: ['x', 'y'] });
  assert.equal(later.deeds, 'Do x. New since then, and held as well: Do z');
  assert.equal(
    later.sentence,
    'Asks first before Do x on site entries. New since then, and held as well: Do z',
  );
  assert.equal(
    says({ steps: ['x'] }).deeds,
    'Do x. It is not known whether these came later, so the AI asks first: Do y, Do z',
  );
  // As before for a limit without steps, with what it goes by where it says so.
  assert.equal(
    says({ above, recordTypeIds: 'all' }).sentence,
    'Asks first: Everything it does, All records, Always, above 5,000.00 CAD in one chat',
  );
  assert.deepEqual(
    [says({ above, goesBy: 'w' }).by, says({ above }).by, says({}).by],
    ['Worth', 'What the step itself names or books', ''],
  );
});

test('every deed counts of which nobody knows that it was not done', () => {
  const runId = 'r';
  const events: RunEvent[] = [
    { kind: 'began', runId, leadId: null, limit: null, mayWrite: true, at: 1 },
    { kind: 'taken', workerId: 'w', at: 1 },
  ];
  const step = (no: number, moves?: RunMoves | null) =>
    ({
      kind: 'stepBegan',
      no,
      tool: 'pay',
      input: String(no),
      writes: true,
      yes: null,
      fence: 1,
      at: 1,
      ...(moves === undefined ? {} : { moves }),
    }) as const;
  const moves = (amount: string): RunMoves => ({
    kinds: ['moneyMoving'],
    recordTypeIds: [],
    currency: 'CAD',
    amount,
  });
  const ends = (no: number, how: 'done' | 'refused') =>
    ({ kind: 'stepEnded', no, how, fence: 1, at: 1 }) as const;
  const run = foldRun([
    ...events,
    step(1, moves('1')),
    ends(1, 'done'),
    step(2, moves('20')),
    ends(2, 'refused'),
    // The person's own Undo.
    step(3, null),
    ends(3, 'done'),
    // Written down before there were sums.
    step(4),
    ends(4, 'done'),
    step(5, moves('300')),
    { kind: 'lookedUp', no: 5, found: 'unknown', fence: 1, at: 1 },
    { kind: 'settled', no: 5, at: 1 },
    step(6, moves('4000')),
  ])!;
  assert.deepEqual(
    doneIn([run]).map(({ amount }) => amount?.amount ?? null),
    [1n, null, 300n, 4000n],
  );
  assert.equal(doneIn([run], { runId, no: 6 }).length, 3);
});
