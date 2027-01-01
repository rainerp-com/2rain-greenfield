/**
 * DAILY-STEP: the block is built switched off, and these tests hold it there. One
 * kind of work exists (REPEAT-BILL-1) and only the local demo may start it: no page
 * offers the permission, no deployment starts it, no signed-in store runs it, and
 * the default configuration leaves it off. Then the block's pure parts, both clock
 * changes included.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { calendarRecurrence } from '../../packages/canonical-model/src/calendar-recurrence.js';
import {
  dailyRefusalWords,
  dailyRunConfig,
} from '../../packages/postgres-provider/src/daily-items.js';
import {
  dailyListing,
  dailyRunLines,
  drainDailyItems,
  type ClaimedItem,
  type DailyItemsPort,
  type DailyWork,
} from '../../packages/runtime/src/daily-work.js';
import {
  carryFault,
  noteLostCommit,
  operationFaultOf,
} from '../../packages/runtime/src/operation-fault.js';
import { SemanticOperationExecutionFailedError } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  runSchedulePass,
  scheduleOccurrencesThrough,
  scheduleRecurrenceFrom,
  type ClaimedOccurrence,
} from '../../packages/runtime/src/schedule-work.js';

const OWN =
  /packages\/(?:runtime\/src\/daily-work|postgres-provider\/src\/daily-items)\.ts$/u;
const PRODUCT = globSync([
  'apps/*/src/**/*.{ts,tsx,mts,mjs}',
  'apps/*/scripts/**/*.{ts,mjs,js}',
  'packages/*/src/**/*.{ts,tsx,mts,mjs}',
]).filter((file) => !OWN.test(file));
/** The two kinds of work; the first is also the one place that may start them. */
const PREPARES = 'packages/postgres-provider/src/prepared-bills.ts';
const JOURNALS = 'packages/postgres-provider/src/repeating-journal-run.ts';
const naming = (files: readonly string[], pattern: RegExp) =>
  files.filter((file) => pattern.test(readFileSync(file, 'utf8')));

test('off 1: two kinds of daily work exist, and only the local demo starts them', () => {
  assert.ok(PRODUCT.length > 300, String(PRODUCT.length));
  assert.deepEqual(
    naming(
      PRODUCT,
      /daily-(?:work|items)|\bDailyWork\b|\bDueReader\b|dailyWorkRegistration|drainDailyItems|scheduleWorkRegistration\(\{/u,
    ),
    // The clocks of a workflow (START-1) take from it how a rule becomes days,
    // and are started by the worker of the workflows, not by this block.
    [
      PREPARES,
      JOURNALS,
      // It takes from it only how a refusal is said without a value of a record.
      'packages/postgres-provider/src/standing-yes.ts',
      'packages/postgres-provider/src/workflow-clock.ts',
      'packages/postgres-provider/src/workflow-clocks.ts',
    ],
    'product code names the daily block',
  );
  assert.deepEqual(
    naming(PRODUCT, /startPreparingBills|setUpPreparedBills/u).sort(),
    ['apps/api/src/composition-root.ts', PREPARES].sort(),
    'something else can start it or set it up',
  );
  // JOURNAL-READY-1: nothing sets the run of journals up but its owner's test.
  assert.deepEqual(naming(PRODUCT, /setUpRepeatingJournals|setUpDailyRun/u), [
    PREPARES,
    JOURNALS,
  ]);
  const root = readFileSync('apps/api/src/composition-root.ts', 'utf8');
  assert.equal(root.match(/startPreparingBills\(/gu)?.length, 1);
  assert.match(
    root,
    /if \(options\.prepareBills && runtime\.identityMode === 'LOCAL_DEMO'\)\s+bills = await startPreparingBills\(/u,
    'it starts outside the local demo',
  );
  // It never says that ADR-0073's condition is closed, so a store people sign
  // in to refuses it whatever started it.
  assert.match(
    readFileSync(PREPARES, 'utf8'),
    /startDailyRun\(\s*\{ \.\.\.config, signInItem1Closed: false \}/u,
  );
});

test('off 2: no page offers it', () => {
  const pages = globSync('apps/**/*.{ts,tsx,js,mjs,css,html}', {
    exclude: ['**/node_modules/**', '**/dist/**'],
  });
  assert.ok(pages.length > 200, String(pages.length));
  assert.deepEqual(
    naming(pages, /daily[_-]?(?:run|item|work|step)s?\b/iu),
    [],
    'a page names the daily run',
  );
  // The one decision that could give it a yes stays off the pages (SCHED-3A).
  assert.match(
    readFileSync('apps/api/src/staff-identity.ts', 'utf8'),
    /staff_decision_kinds WHERE kind<>'standingAuthority'/u,
  );
});

test('off 3: no deployment starts it', () => {
  const started = globSync(
    [
      '*.{json,yml,yaml,sh,mjs,toml}',
      '.github/**/*',
      'scripts/**/*',
      'analysis/**/*',
      'apps/**/*.{json,sh,mjs,yml,service}',
      'docs/**/*.{sh,yml,yaml,service,env}',
      '**/{Dockerfile,Procfile,*.env,.env*}',
    ],
    { exclude: ['**/node_modules/**', '**/dist/**'], withFileTypes: true },
  )
    .filter((entry) => entry.isFile())
    .map((entry) => `${entry.parentPath}/${entry.name}`);
  assert.ok(started.length > 50, String(started.length));
  assert.deepEqual(
    naming([...started, ...PRODUCT], /NORTH_STAR_DAILY_RUN|startDailyRun/u),
    [PREPARES],
    'something starts the daily run',
  );
  // The demo's own switch is read by the demo's own entry and set by nothing.
  assert.deepEqual(
    naming([...started, ...PRODUCT], /NORTH_STAR_PREPARE_BILLS/u),
    ['apps/api/src/main.ts'],
  );
});

test('off 4: the default configuration leaves it off, and "on" needs its own two logins', () => {
  assert.equal(dailyRunConfig({}), undefined);
  assert.equal(dailyRunConfig({ NORTH_STAR_DAILY_RUN: 'off' }), undefined);
  // The scheduler's own switch does not carry it.
  assert.equal(
    dailyRunConfig({ NORTH_STAR_WORKFLOW_SCHEDULER: 'on' }),
    undefined,
  );
  assert.throws(() => dailyRunConfig({ NORTH_STAR_DAILY_RUN: 'yes' }));
  assert.throws(
    () => dailyRunConfig({ NORTH_STAR_DAILY_RUN: 'on' }),
    /north_star_workflow_worker/u,
  );
  const urls = {
    NORTH_STAR_DAILY_RUN: 'on',
    NORTH_STAR_DAILY_RUN_WORKER_DATABASE_URL:
      'postgresql://north_star_workflow_worker@db/x',
  };
  assert.throws(
    () =>
      dailyRunConfig({
        ...urls,
        NORTH_STAR_DAILY_RUN_RUNTIME_DATABASE_URL:
          'postgresql://postgres:secret@db/x',
      }),
    (error: Error) =>
      /north_star_runtime/u.test(error.message) &&
      !error.message.includes('secret'),
  );
  assert.equal(
    dailyRunConfig({
      ...urls,
      NORTH_STAR_DAILY_RUN_RUNTIME_DATABASE_URL:
        'postgresql://north_star_runtime@db/x',
    })!.signInItem1Closed,
    false,
  );
});

test('the test-only due reader and step cannot be reached from runtime code', () => {
  assert.deepEqual(
    naming(
      [
        ...PRODUCT,
        'packages/runtime/src/daily-work.ts',
        'packages/postgres-provider/src/daily-items.ts',
      ],
      /helpers\/daily-step|testDailyWork|test\.daily|from '(?:\.\.\/)+test\//u,
    ),
    [],
  );
});

test('nothing in the block names an industry or a kind of document', () => {
  for (const file of [
    'packages/runtime/src/daily-work.ts',
    'packages/postgres-provider/src/daily-items.ts',
    'db/migrations/0255_daily_items.sql',
  ]) {
    // Comments cite the design note by its name.
    const code = readFileSync(file, 'utf8').replace(
      /\/\*[\s\S]*?\*\/|^\s*(?:\/\/|--).*$/gmu,
      '',
    );
    assert.doesNotMatch(
      code,
      /\b(?:bill|rent|invoice|hire|repair|deliver|customer|charge)/iu,
      file,
    );
  }
});

const calendar = [
  {
    calendarId: 'c',
    version: 1,
    effectiveFrom: null,
    timeZone: 'America/Toronto',
    businessDayBoundary: '00:00',
    weekStart: 1,
  },
];
const scope = { tenantId: 't', environmentId: 'e' };
const occurrence = (key: string): ClaimedOccurrence => ({
  scope,
  companyId: 'c',
  scheduleId: 's',
  kind: 'test.daily',
  revision: 1,
  recurrence: {},
  payload: {},
  occurrenceKey: key,
  dueAt: new Date(),
  leaseToken: 'token',
  attempts: 1,
  advance: false,
});
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const port = (over: Partial<DailyItemsPort> = {}): DailyItemsPort => ({
  scopes: async () => [scope],
  asRun: async (_, run) => run({} as never),
  list: async () => ({ already: 0, total: 0, last: null }),
  claim: async () => null,
  request: async (_, input) => input,
  rest: async () => undefined,
  finish: async (_, end) => end.state,
  lapse: async () => null,
  ...over,
});
const words = (error: unknown) => (error as Error).message;

test('the day is the company’s own, once each, across both clock changes', async () => {
  const recurrence = scheduleRecurrenceFrom(
    calendarRecurrence,
    (date) => date.toISOString() as never,
    (instant) => new Date(instant),
  );
  for (const [at, first, expected] of [
    // 02:30 does not exist on 14 March; 01:30 happens twice on 7 November.
    ['02:30', '2027-03-13', ['2027-03-13', '2027-03-14', '2027-03-15']],
    ['01:30', '2027-11-06', ['2027-11-06', '2027-11-07', '2027-11-08']],
    // Late evening here is already the next day in UTC.
    ['23:30', '2027-11-06', ['2027-11-06', '2027-11-07', '2027-11-08']],
  ] as const) {
    const rule = {
      pattern: {
        kind: 'weekly',
        weekdays: [1, 2, 3, 4, 5, 6, 7],
        everyWeeks: 1,
      },
      at,
      start: first,
    };
    const start = recurrence(
      rule,
      calendar,
      null,
      new Date(`${first}T04:30:00Z`),
    );
    assert.ok(start && 'key' in start, JSON.stringify(start));
    const { listed } = scheduleOccurrencesThrough(
      recurrence,
      rule,
      calendar,
      start,
      new Date(start.dueAt.getTime() + 2.2 * 86_400_000),
    );
    const days: string[] = [];
    const work: DailyWork = {
      kind: 'test.daily',
      due: {
        async read({ day }) {
          days.push(day);
          return { due: [], next: null };
        },
      },
      step: { operationId: 'o', prepare: async () => ({ nothing: '-' }) },
    };
    for (const { key } of listed)
      await dailyListing(work, port(), words).run(occurrence(key), {} as never);
    assert.deepEqual(days, expected, at);
  }
});

test('a page out of order, without a cause or past its end is refused, never half listed', async () => {
  const run = (page: object) =>
    dailyListing(
      {
        kind: 'test.daily',
        due: { read: async () => page as never },
        step: { operationId: 'o', prepare: async () => ({ nothing: '-' }) },
      },
      port({
        list: async (_, __, records) => ({
          already: 0,
          total: records.length,
          last: records.length ? 'never' : null,
        }),
      }),
      words,
    ).run(occurrence('2027-01-01'), {} as never);
  const one = { recordId: id(1), because: 'x' };
  const two = { recordId: id(2), because: 'x' };
  assert.deepEqual(await run({ due: [one, two], next: null }), {
    state: 'done',
    outcome: { listed: 2, already: 0 },
  });
  for (const [page, reason] of [
    [{ due: [two, one], next: null }, 'daily.dueOutOfOrder'],
    [{ due: [one, one], next: null }, 'daily.dueOutOfOrder'],
    [{ due: [two], next: id(1) }, 'daily.dueOutOfOrder'],
    [
      { due: [{ recordId: 'x', because: 'x' }], next: null },
      'daily.dueOutOfOrder',
    ],
    [{ due: [{ ...one, because: '' }], next: null }, 'daily.dueWithoutCause'],
  ] as const)
    assert.deepEqual(await run(page), { state: 'failed', outcome: { reason } });
});

test('a pass is bounded by count and by monotonic time', async () => {
  const item: ClaimedItem = {
    scope,
    companyId: 'c',
    scheduleId: 's',
    kind: 'test.daily',
    payload: {},
    day: '2027-01-01',
    step: 'o',
    recordId: id(1),
    because: 'x',
    request: null,
    receipt: null,
    itemId: 'i',
    leaseToken: 'l',
    attempts: 1,
  };
  let now = 0;
  const options = {
    works: [
      {
        kind: 'test.daily',
        due: { read: async () => ({ due: [], next: null }) },
        step: { operationId: 'o', prepare: async () => ({ input: {} }) },
      },
    ],
    act: async () => {
      now += 400;
      return { succeeded: true, result: {} };
    },
    words,
    monotonic: () => now,
  };
  const endless = port({ claim: async () => item });
  assert.deepEqual(
    await drainDailyItems(endless, { ...options, passBudgetMs: 1_000 }),
    { done: 3, nothing: 0, failed: 0, stopped: 0, stoppedBy: 'time' },
  );
  const counted = await drainDailyItems(endless, {
    ...options,
    passBudgetMs: 1e9,
    maxItemsPerPass: 5,
  });
  assert.equal(counted.done, 5);
  assert.equal(counted.stoppedBy, 'count');
  // Work this program does not know ends in words, and is not done.
  const unknown = await drainDailyItems(endless, {
    ...options,
    works: [],
    passBudgetMs: 1e9,
    maxItemsPerPass: 1,
  });
  assert.equal(unknown.failed, 1);
});

test('a fault of the machinery is tried again; a refusal is said in words, without the record’s text', () => {
  const coded = (code: string, more: object = {}) =>
    Object.assign(new Error('x'), { code, ...more });
  for (const code of [
    '40P01',
    '40001',
    '55P03',
    '57014',
    '57P01',
    '08006',
    '53300',
    // The database could not be reached or let nobody in: nothing was judged.
    '28P01',
    '3D000',
    '25006',
    'ECONNRESET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'EAI_AGAIN',
    'ENOTFOUND',
    'NO_SPARE_CONNECTION',
    'MODULE_WRITE_RETRYABLE',
  ])
    assert.equal(operationFaultOf(coded(code)), 'passing', code);
  assert.equal(
    operationFaultOf(
      new Error('outer', {
        cause: new Error('Connection terminated unexpectedly'),
      }),
    ),
    'passing',
  );
  // The app's own codes begin with E too.
  for (const code of [
    'P0001',
    '23505',
    '42501',
    '25001',
    'MODULE_X',
    'ENTRY_X',
  ])
    assert.equal(operationFaultOf(coded(code)), null, code);
  // The provider's wrapper keeps the SQLSTATE beside it, and the stock posting's.
  assert.equal(
    operationFaultOf(
      coded('MODULE_PROVIDER_FAILURE', {
        providerMetadata: { sqlstate: '40P01' },
      }),
    ),
    'passing',
  );
  assert.equal(
    operationFaultOf(
      coded('INVENTORY_POSTING_STORAGE_REJECTED', {
        details: { sqlstate: '23514' },
      }),
    ),
    null,
  );
  // A failure that does not say what it was is not a refusal.
  for (const error of [
    new Error('x'),
    coded('MODULE_PROVIDER_FAILURE'),
    new SemanticOperationExecutionFailedError(),
    'thrown words',
  ])
    assert.equal(operationFaultOf(error), 'unknown');
  assert.equal(
    dailyRefusalWords(new Error('Ann Smith owes 40.00')),
    'The app refused this step (Error).',
  );
});

test('the gateway’s wrapper keeps the class of what it hides, and nothing else', () => {
  const wrapped = (cause: unknown) =>
    new SemanticOperationExecutionFailedError(cause);
  const raw = (code: string) =>
    Object.assign(new Error('private words'), { code });
  assert.equal(
    operationFaultOf(wrapped(raw('40P01'))),
    'passing',
    'a deadlock is still a deadlock behind the wrapper',
  );
  assert.equal(operationFaultOf(wrapped(raw('23505'))), null);
  assert.equal(
    operationFaultOf(wrapped(new Error('Connection terminated unexpectedly'))),
    'passing',
  );
  assert.deepEqual(
    [Object.keys(wrapped(raw('40P01'))), wrapped(raw('40P01')).message],
    [
      Object.keys(new SemanticOperationExecutionFailedError()),
      'semantic operation execution failed',
    ],
    'a person’s answer does not change by a byte',
  );
  // COMMIT was sent: only the server's own ERROR says that it was undone.
  const lost = new Error('Connection terminated unexpectedly');
  noteLostCommit(lost);
  const both = new AggregateError([
    new AggregateError([lost, new Error('Client was closed')]),
    new Error('Connection terminated'),
  ]);
  assert.equal(operationFaultOf(wrapped(both)), 'unknown');
  const undone = Object.assign(raw('23514'), { severity: 'ERROR' });
  noteLostCommit(undone);
  assert.equal(operationFaultOf(wrapped(undone)), null);
  const ended = Object.assign(raw('57P01'), { severity: 'FATAL' });
  noteLostCommit(ended);
  assert.equal(operationFaultOf(wrapped(ended)), 'unknown');
  assert.equal(
    operationFaultOf(carryFault(lost, Object.assign(raw('MODULE_X')))),
    'unknown',
    'a wrapper with a code of its own is not taken for a refusal',
  );
});

test('a fault leaves the item leased; its receipt answers before anything is asked', async () => {
  const item: ClaimedItem = {
    scope,
    companyId: 'c',
    scheduleId: 's',
    kind: 'test.daily',
    payload: {},
    day: '2027-01-01',
    step: 'o',
    recordId: id(1),
    because: 'x',
    request: null,
    receipt: null,
    itemId: 'i',
    leaseToken: 'l',
    attempts: 1,
  };
  const run = async (
    error: unknown,
    claimed: Partial<ClaimedItem> = {},
    input: object = {},
  ) => {
    const said: unknown[] = [];
    let left = 1;
    let asked = 0;
    const report = await drainDailyItems(
      port({
        claim: async () => (left-- > 0 ? { ...item, ...claimed } : null),
        finish: async (_, end) => {
          said.push(end);
          return end.state;
        },
        lapse: async (_, unsure) => {
          said.push(unsure);
          return null;
        },
      }),
      {
        works: [
          {
            kind: 'test.daily',
            due: { read: async () => ({ due: [], next: null }) },
            step: {
              operationId: 'o',
              prepare: async () => ({ input: input as never }),
            },
          },
        ],
        act: async () => {
          asked += 1;
          throw error;
        },
        words,
      },
    ).catch(() => 'fault');
    return { report, said, asked };
  };
  const lost = new Error('Connection terminated unexpectedly');
  noteLostCommit(lost);
  assert.deepEqual(await run(lost), {
    report: 'fault',
    said: [true],
    asked: 1,
  });
  assert.deepEqual(
    (await run(Object.assign(new Error('x'), { code: '40P01' }))).said,
    [false],
  );
  const receipt = { invocationId: 'n' };
  assert.deepEqual((await run(lost, { attempts: 2, receipt })).said, [
    { state: 'done', reason: null, result: receipt },
  ]);
  assert.equal((await run(lost, { attempts: 2, receipt })).asked, 0);
  // An item is one record's own.
  const other = await run(lost, {}, { recordId: id(2) });
  assert.equal(other.asked, 0, 'another record’s input is never sent');
  assert.deepEqual(other.said, [
    false,
    { state: 'failed', reason: 'daily.otherRecord', result: null },
  ]);
});

test('a long list takes turns: it rests, keeps its place, and is not a failure', async () => {
  const places: (string | null)[] = [];
  let place: string | null = null;
  let rested = 0;
  let now = 0;
  const listing = dailyListing(
    {
      kind: 'test.daily',
      due: {
        async read({ after }) {
          places.push(after);
          now += 8_000;
          const n = after === null ? 0 : Number(after.slice(-3));
          return n >= 9
            ? { due: [], next: null }
            : { due: [], next: id(n + 1) };
        },
      },
      step: { operationId: 'o', prepare: async () => ({ nothing: '-' }) },
    },
    port({
      list: async (_, __, ___, looked) => {
        place = looked ?? place;
        return { already: 0, total: 0, last: place };
      },
      rest: async () => {
        rested += 1;
      },
    }),
    words,
    { monotonic: () => now },
  );
  let turns = 0;
  let finished = 0;
  const report = await runSchedulePass(
    {
      scopes: async () => [scope],
      claim: async () =>
        finished === 0 && turns++ < 20 ? [occurrence('2027-01-01')] : [],
      finish: async () => {
        finished += 1;
        return true;
      },
    },
    { kinds: [listing], recurrence: () => null },
  );
  assert.deepEqual(report, { claimed: 4, finished: 1, stoppedBy: 'idle' });
  assert.equal(rested, 3);
  assert.deepEqual(
    places,
    [null, ...Array.from({ length: 9 }, (_, n) => id(n + 1))],
    'no place is looked at twice',
  );
});

test('the pass budget does not cut a handler that has a limit of its own', async () => {
  const pass = async (options: { handlerLimitMs?: number }) => {
    let left = 1;
    return runSchedulePass(
      {
        scopes: async () => [scope],
        claim: async () => (left-- > 0 ? [occurrence('2027-01-01')] : []),
        finish: async () => true,
      },
      {
        kinds: [
          {
            id: 'test.daily',
            run: () =>
              new Promise((resolve) =>
                setTimeout(resolve, 60, { state: 'done', outcome: {} }),
              ),
          },
        ],
        recurrence: () => null,
        passBudgetMs: 20,
        ...options,
      },
    ).then(
      ({ finished }) => finished,
      () => 'cut off',
    );
  };
  assert.equal(await pass({}), 'cut off');
  assert.equal(await pass({ handlerLimitMs: 5_000 }), 1);
});

test('a run that a pause, an end or a switched-off AI employee stopped says so', async () => {
  const said = async (code: string) => {
    const outcome = await dailyListing(
      {
        kind: 'test.daily',
        due: { read: async () => ({ due: [], next: null }) },
        step: { operationId: 'o', prepare: async () => ({ nothing: '-' }) },
      },
      port({
        asRun: async () => {
          throw new Error('nobody');
        },
        lapse: async () => code,
      }),
      words,
    ).run(occurrence('2027-01-01'), {} as never);
    assert.equal(outcome!.state, 'withheld');
    return (outcome!.outcome as { words: string }).words;
  };
  for (const [code, pattern] of [
    ['paused', /^The schedule was paused/u],
    ['ended', /^The schedule was ended/u],
    ['suspended', /^The schedule was suspended/u],
    ['schedule', /^The schedule is no longer there/u],
    ['executor', /^The AI employee .* switched off/u],
  ] as const) {
    assert.match(await said(code), pattern);
    assert.doesNotMatch(await said(code), /permission/u, code);
  }
  assert.match(await said('right'), /permission .* no longer stands/u);
});

test('each day reads differently: found nothing, missed, paused, withheld, failed', () => {
  const day = (state: string, more: object = {}) => ({
    occurrenceKey: '2027-01-01',
    state,
    skipReason: null,
    outcome: null,
    ...more,
  });
  const quiet = { state: 'active', nextKey: null, nextDueAt: null } as const;
  const lines = dailyRunLines(
    quiet,
    [
      day('done', { outcome: { listed: 0, already: 0 } }),
      day('done', { outcome: { listed: 0, already: 2 } }),
      day('skipped', { skipReason: 'superseded' }),
      day('skipped', { skipReason: 'paused' }),
      day('withheld', { outcome: { reason: 'noYes', words: 'No yes.' } }),
      day('failed'),
      day('claimed'),
    ],
    new Date(),
  );
  assert.deepEqual(
    lines.map(({ state }) => state),
    [
      'foundNothing',
      'listed',
      'missed',
      'paused',
      'withheld',
      'failed',
      'underWay',
    ],
  );
  assert.equal(new Set(lines.map((line) => line.words)).size, lines.length);
  const due = new Date('2027-01-02T13:00:00Z');
  const waiting = { state: 'active', nextKey: '2027-01-02', nextDueAt: due };
  const at = (minutes: number) =>
    dailyRunLines(
      waiting as never,
      [],
      new Date(due.getTime() + minutes * 60_000),
    );
  assert.deepEqual(at(30), []);
  assert.equal(
    at(61)[0]!.words,
    'The daily run has not happened since it was due on 2027-01-02.',
  );
});
