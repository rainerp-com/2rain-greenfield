/**
 * DAILY-STEP: the block is built switched off, and these tests hold it there: no
 * kind of work is registered, no page offers it, no deployment starts it, and the
 * default configuration leaves it off. Then the block's pure parts, both clock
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
  isPassingFault,
  type ClaimedItem,
  type DailyItemsPort,
  type DailyWork,
} from '../../packages/runtime/src/daily-work.js';
import {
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
const naming = (files: readonly string[], pattern: RegExp) =>
  files.filter((file) => pattern.test(readFileSync(file, 'utf8')));

test('off 1: no kind of daily work is registered', () => {
  assert.ok(PRODUCT.length > 300, String(PRODUCT.length));
  assert.deepEqual(
    naming(
      PRODUCT,
      /daily-(?:work|items)|\bDailyWork\b|\bDueReader\b|dailyWorkRegistration|drainDailyItems|scheduleWorkRegistration\(\{/u,
    ),
    [],
    'product code names the daily block',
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
    [],
    'something starts the daily run',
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
    'db/migrations/0248_daily_items.sql',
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
  finish: async () => true,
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
  for (const code of ['40P01', '57014', '08006', '53300', 'ECONNRESET'])
    assert.ok(isPassingFault(Object.assign(new Error('x'), { code })), code);
  assert.ok(
    isPassingFault(
      new Error('outer', {
        cause: new Error('Connection terminated unexpectedly'),
      }),
    ),
  );
  for (const code of ['P0001', '23505', 'MODULE_X'])
    assert.ok(!isPassingFault(Object.assign(new Error('x'), { code })), code);
  assert.equal(
    dailyRefusalWords(new Error('Ann Smith owes 40.00')),
    'The app refused this step (Error).',
  );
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
