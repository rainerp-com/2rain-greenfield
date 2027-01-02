/**
 * PARTS-2 PRESS: every door that writes stands on the closed list of
 * `packages/canonical-model/src/part-doors.ts`, and the register refuses to give a
 * part to one own company while an act of it goes through a door that does not
 * ask. A new writing function, a new entry of the step catalogue, a new file with
 * a transaction of its own or a new way in turns this red and is named.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  partOfThing,
  partsHaveWidth,
  registerEnginePart,
} from '../../packages/canonical-model/src/engine-parts.js';
import {
  actsNotAsked,
  PART_ACTS,
  PART_OWN_TRANSACTIONS,
  PART_SQL_DOORS,
} from '../../packages/canonical-model/src/part-doors.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';

interface Routine {
  readonly schema: string;
  readonly name: string;
  readonly identity_arguments: string;
  readonly definition: string | null;
  readonly result_type: string | null;
}
const picture = JSON.parse(readFileSync('db/schema.snapshot.json', 'utf8')) as {
  readonly routines: readonly Routine[];
  readonly routinePrivileges: readonly (Omit<
    Routine,
    'definition' | 'result_type'
  > & { readonly grantee: string })[];
};
const keyOf = (one: Pick<Routine, 'schema' | 'name' | 'identity_arguments'>) =>
  `${one.schema}.${one.name}(${one.identity_arguments})`;
const plain = (sql: string) =>
  sql.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/--[^\n]*/gu, '');
/** It writes: also inside a text that is run (`EXECUTE format('INSERT ...')`). */
const WRITES =
  /\b(?:INSERT\s+INTO|DELETE\s+FROM|MERGE\s+INTO|UPDATE\s+(?!OF\b|SKIP\b|NOWAIT\b)(?:ONLY\s+)?[a-z_%"'][\w.%"']*\s+(?:AS\s+)?\w*\s*SET)\b/iu;
const SHARES = /active_release_pointers[^;]*FOR\s+(?:SHARE|UPDATE)/iu;

const bodies = new Map(
  picture.routines.map((one) => [keyOf(one), plain(one.definition ?? '')]),
);
const named = Map.groupBy(picture.routines, ({ name }) => name);
/** All functions that do it, or call one that does. */
function thatDo(does: RegExp): ReadonlySet<string> {
  const calledBy = new Map<string, Set<string>>();
  for (const [key, body] of bodies)
    for (const [, name] of body.matchAll(/\b([a-z_][a-z0-9_]+)\s*\(/gu))
      for (const called of named.get(name!) ?? []) {
        const callers = calledBy.get(keyOf(called)) ?? new Set();
        calledBy.set(keyOf(called), callers.add(key));
      }
  const found = new Set(
    [...bodies].filter(([, body]) => does.test(body)).map(([key]) => key),
  );
  for (const key of found)
    for (const caller of calledBy.get(key) ?? []) found.add(caller);
  return found;
}
const writers = thatDo(WRITES);
const sharers = thatDo(SHARES);
const askers = thatDo(/\bpart_(?:press|required)\(/u);
/** Whoever is no owner of the database: a trigger is called by nobody. */
const callable = new Map<string, string>();
{
  const triggers = new Set(
    picture.routines
      .filter(({ result_type }) => result_type === 'trigger')
      .map(keyOf),
  );
  for (const one of picture.routinePrivileges)
    if (one.grantee !== 'postgres' && !triggers.has(keyOf(one)))
      callable.set(keyOf(one), one.name);
}
const writing = new Set(
  [...callable].filter(([key]) => writers.has(key)).map(([, name]) => name),
);
const doorOf = new Map(
  PART_SQL_DOORS.flatMap(({ door, functions }) =>
    functions.map((name) => [name, door] as const),
  ),
);

test('every function that writes and that a login of ours may call stands on the list, once', () => {
  const listed = PART_SQL_DOORS.flatMap(({ functions }) => functions);
  assert.equal(new Set(listed).size, listed.length, 'one stands there twice');
  assert.deepEqual(
    [...writing].filter((name) => !doorOf.has(name)).sort(),
    [],
    'a function that writes is on no list: say in part-doors.ts how it asks',
  );
  assert.deepEqual(
    listed.filter((name) => !writing.has(name)).sort(),
    [],
    'the list names what is no longer there, or no longer writes',
  );
  for (const { why } of PART_SQL_DOORS) assert.match(why, /^[A-Z].*\.$/u);
});

test('a new migration is held to the list before its picture is taken', () => {
  const known = new Set(picture.routines.map(({ name }) => name));
  // Older ones are in the picture, or a later one dropped what they made.
  const number = (path: string) => Number(/(\d{4})_[^/]*$/u.exec(path)![1]);
  const newest = Math.max(
    ...globSync('db/migrations/*.sql')
      .filter((path) =>
        [
          ...readFileSync(path, 'utf8').matchAll(
            /CREATE FUNCTION\s+(?:platform|north_star_internal)\.([a-z_0-9]+)/gu,
          ),
        ].some(([, name]) => known.has(name!)),
      )
      .map(number),
  );
  const fresh = globSync('db/migrations/*.sql').flatMap((path) =>
    [
      ...plain(readFileSync(path, 'utf8')).matchAll(
        /CREATE (?:OR REPLACE )?FUNCTION\s+(?:platform|north_star_internal)\.([a-z_0-9]+)[\s\S]*?\$([a-z_]*)\$([\s\S]*?)\$\2\$/giu,
      ),
    ].flatMap(([, name, , body]) =>
      WRITES.test(body!) &&
      number(path) > newest &&
      !known.has(name!) &&
      !doorOf.has(name!)
        ? [`${path}: ${name!}`]
        : [],
    ),
  );
  assert.deepEqual(fresh, []);
});

test('what asks in SQL asks and shares the row of the live version', () => {
  const asking = PART_SQL_DOORS.filter(({ door }) => door === 'inSql').flatMap(
    ({ functions }) => functions,
  );
  assert.ok(asking.length);
  for (const name of asking)
    for (const one of named.get(name)!) {
      assert.ok(askers.has(keyOf(one)), `${name} asks for no part`);
      assert.ok(sharers.has(keyOf(one)), `${name} shares no row`);
    }
});

test('the question of a press is asked and never compiled first', () => {
  // The planner guesses thousands of rows of a function: with `jit` one press
  // took 400 ms for each time it asked, and everybody else waited for it.
  for (const name of ['part_acts', 'part_press'])
    for (const one of named.get(name)!)
      assert.match(bodies.get(keyOf(one))!, /SET jit TO 'off'/u, name);
});

const code = (path: string) =>
  readFileSync(path, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .replace(/^\s*\/\/.*$/gmu, '');
const sources = globSync(['packages/*/src/**/*.ts', 'apps/*/src/**/*.ts']).map(
  (path) => path.replaceAll('\\', '/'),
);

test('every file with a transaction of its own stands on the list', () => {
  assert.deepEqual(
    sources
      .filter((path) => /query\(\s*['"`](?:BEGIN|COMMIT)/u.test(code(path)))
      .sort(),
    Object.keys(PART_OWN_TRANSACTIONS).sort(),
  );
});

test('the ways in say what is being done, and every writer asks', () => {
  const having = (what: RegExp) =>
    sources.filter((path) => what.test(code(path))).sort();
  const P = 'packages/postgres-provider/src';
  // Who says an act: the gateway, the register of the engines, and the two acts
  // that a run of the AI does without their button.
  assert.deepEqual(having(/\bduringAct\(/u), [
    `${P}/match-steps.ts`,
    `${P}/row-make-all.ts`,
    `${P}/step-engines.ts`,
    'packages/runtime/src/semantic-operation-gateway.ts',
  ]);
  // Who asks: the fence, a record that is moved, one that is made, a booking that
  // a step writes, and the end of every request that wrote.
  for (const [path, asked] of [
    ['write-fence.ts', 'askPressOfParts'],
    ['module-runtime-interpreter.ts', 'askPressOfParts'],
    ['record-state-move.ts', 'askMoveOfParts'],
    ['record-creation-occurrences.ts', 'askMadeOfParts'],
    ['linked-step-runner.ts', 'askActOfParts'],
    ['request-context.ts', 'settleParts'],
  ] as const)
    assert.match(code(`${P}/${path}`), new RegExp(`await ${asked}\\(`, 'u'));
  // Trials share the request transaction. Only execution on a trial release
  // can suspend the press check and it still runs on the trial's own records.
  const trial = code(`${P}/release-verification-service.ts`);
  assert.match(trial, /withTrustedRequestTransaction\(/u);
  assert.match(trial, /tryingOut\(\(\) => run\(executor, view\)\)/u);
  // Nobody takes the fence past the one function that asks.
  assert.deepEqual(having(/hold_business_write_fence/u), [
    `${P}/write-fence.ts`,
  ]);
  // A booking is written by its own act, by the kernel under the act of the
  // slip, or by a step that asks above.
  assert.deepEqual(having(/platform\.booking_apply\(/u), [
    `${P}/booking-capability-executor.ts`,
    `${P}/inventory-posting-service.ts`,
    `${P}/linked-step-runner.ts`,
  ]);
});

test('every entry of the step catalogue says where it is asked', () => {
  assert.deepEqual(
    Object.keys(PART_ACTS).sort(),
    Object.keys(STEP_CATALOG).sort(),
  );
  for (const [kind, { button, family }] of Object.entries(STEP_CATALOG)) {
    if (PART_ACTS[kind as keyof typeof PART_ACTS] !== 'register') continue;
    assert.equal(family, 'engine', `${kind} is done past the register`);
    // It comes with the rows of a list: what it does can be sent without it.
    if (typeof button === 'string')
      assert.fail(`${kind} has no button, so nothing says what else does it`);
    // One operation, one act: sent without the button it is the same act.
    assert.ok(!button.offered.byOperation, `${kind} can be sent by itself`);
  }
});

const PART = {
  label: 'Lending',
  about: 'Things that are lent.',
  takenOff: ['What is out stays out.'],
  clock: 'none',
} as const;
const OWN = 'made.up:operation.kite_loan_create';
test('the register refuses a width while an act goes through a door that does not ask', () => {
  const given = (partId: string, more: object) => () =>
    registerEnginePart({ ...PART, partId, ...more } as never);
  for (const [kind, door] of Object.entries(PART_ACTS))
    if (door !== 'register' && !partOfThing(kind))
      assert.throws(
        given('made.up:part.lending', { acts: [OWN, kind], width: 'company' }),
        /cannot be of one company: “.*” is not asked for its part everywhere/u,
        kind,
      );
  assert.throws(
    given('made.up:part.lending', { acts: ['noSuchAct'], width: 'item' }),
    /no door knows such an act/u,
  );
  assert.throws(
    given('made.up:part.lending', {
      acts: [OWN],
      width: 'company',
      clock: { takenOff: 'It goes on by the clock.' },
    }),
    /cannot be of one company: what it does by the clock is not asked/u,
  );
  assert.throws(
    given('made.up:part.lending', { acts: [OWN], finishes: ['tryAgain'] }),
    /finishes by what is no act of it/u,
  );
  const aside = 'made.up:part.aside';
  const acts = [OWN];
  const answers = { question: 'how.marked', is: 'striped' };
  for (const more of [
    { width: 'company', answers },
    { width: 'design', answers },
    { width: 'item', answers: { ...answers, is: 'none' } },
    { width: 'item', answers: { ...answers, question: '' } },
    { width: 'item' },
    { width: 'unknown' },
    { width: 'company', open: 'loans' },
    { width: 'company', open: '', finishes: acts },
    { width: 'company', finishes: [OWN, OWN] },
    { width: 'company', stops: ['limit', 'limit'] },
    { width: 'company', stops: [''] },
  ])
    assert.throws(
      given(aside, { acts, ...more }),
      /Engine part made\.up:part\.aside/u,
      JSON.stringify(more),
    );
  assert.equal(partsHaveWidth(), false, 'what was refused counts for nothing');
  // The same act in a part of the whole customer is as it always was.
  given('made.up:part.whole', { acts: ['repeat'] })();
  assert.equal(partsHaveWidth(), false);
  given('made.up:part.lending', { acts: [OWN], width: 'company' })();
  assert.equal(partsHaveWidth(), true);
  given(aside, { width: 'item', answers })();
  assert.throws(
    given('made.up:part.second', { width: 'item', answers }),
    /same answer as another part/u,
  );
  given('made.up:part.needed', { width: 'company', stops: ['limit'] })();
  assert.throws(
    given('made.up:part.more', { width: 'company', stops: ['limit'] }),
    /condition that belongs to another part/u,
  );
  assert.deepEqual(actsNotAsked([OWN, 'holdStock']), []);
});

test('no part of ours has a width yet, so nothing is asked of anybody', () => {
  // A setting can ask for a choice in each company. Count each such
  // declaration by its setting, even when two occur in the same file.
  // A part with a width, including one added in these files, fails the test.
  const found = sources.flatMap((path) =>
    [
      ...code(path).matchAll(
        /\bwidth:\s*['"](company|item)['"]\s*[,}](?:\s*setting:\s*(\w+))?/gu,
      ),
    ].map(([, width, setting]) => [path, width, setting]),
  );
  const where = 'packages/canonical-model/src/config-blocks-';
  assert.deepEqual(found.sort(), [
    [`${where}books.ts`, 'company', 'BOOKS_SETTING'],
    [`${where}goods.ts`, 'company', 'NUMBERS_SETTING'],
    [`${where}goods.ts`, 'company', 'STOCK_SETTING'],
    [`${where}papers.ts`, 'company', 'BOOKS_SETTING'],
    [`${where}papers.ts`, 'company', 'CURRENCY_SETTING'],
    // PICK-1: what a correction asks, by the company's own answer and by what the
    // product is. They are choices of one act, and no part of a company.
    ...['company', 'item', 'item'].map((width) => [
      'packages/canonical-model/src/stock-correcting.ts',
      width,
      undefined,
    ]),
    // PICK-2: whether a month is closed, whether there is a calendar and whether
    // programs are open. They are choices of one act, and no part of a company.
    ...['books', 'workflow', 'workflow'].map((name) => [
      `packages/postgres-provider/src/${name}-act-behavior.ts`,
      'company',
      undefined,
    ]),
  ]);
});
