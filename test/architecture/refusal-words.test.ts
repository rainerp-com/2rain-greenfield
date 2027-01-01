/**
 * CLOSED-WORDS-1: every refusal the database and the services can answer has a
 * sentence on the page a person presses. The database's codes are read from the
 * picture of its live functions, the services' from their source. A new code
 * without a sentence turns this red and is named: add it to
 * `apps/web/src/refusal-words.ts`, with what the person can do.
 * WORDS-PLAIN: and each is still said after every layer a press goes through.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';

import { refusalSentence } from '../../apps/web/src/plain-refusals.js';
import { translateInventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-service.js';
import {
  carriedRefusal,
  carryFault,
} from '../../packages/runtime/src/operation-fault.js';
import { typedOperationFailure } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  LISTED_REFUSAL_CODES,
  refusalWords,
} from '../../apps/web/src/refusal-words.js';

const root = process.cwd();
const CODE = String.raw`(?:[a-z][a-z_]*[A-Za-z]*(?:\.[A-Za-z]+)+|[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)`;

/** Files whose refusals never answer a press on a page, and who reads them. */
const NOT_A_PRESS: Readonly<Record<string, string>> = {
  // Preparing, checking and activating a release: the worker's own log and the
  // Customize page, which words them itself (customization-service.ts).
  'company-code-check.ts':
    'the check of a design, as `sandbox.ts` beside it: Customize words it',
  'composed-application-runtime.ts': 'release worker',
  'asked-short.ts':
    'a note beside a refusal: whoever pressed hears that refusal, the log this',
  'customization-service.ts': 'Customize, each with its own message',
  'migrations.ts': 'installer',
  'module-storage-materializer.ts': 'release worker',
  'release-activation-service.ts': 'release worker',
  'release-approval-service.ts': 'release worker',
  'release-repository.ts': 'release worker',
  'release-reverse-transition-policy.ts': 'release worker',
  'release-verification-service.ts': 'release worker',
  'reviewed-additions.ts': 'release worker',
  'request-runtime-view-service.ts': 'opening a page, app-server.ts',
  'published-stock-access-read.ts': 'Customize',
  'line-stock.ts': 'compiler of a design, Customize words it',
  'structure.ts': 'compiler of a design, Customize words it',
  'cca.ts': 'arithmetic behind a report, not yet on a page',
  'first-party-chain.ts': 'compiler',
  'spread.ts': 'arithmetic, its callers name their own refusal',
  'wip.ts': 'arithmetic, not yet on a page',
  // Machines that call this application, and workers.
  'connector-secrets.ts': 'connector worker',
  'connector-transport.ts': 'connector worker',
  'guarded-connection.ts': 'mail worker',
  'payment-listener.ts': 'the door a payment service knocks at',
  'payment-service.ts': 'the same door, and the connector worker',
  'inventory-reconciliation-service.ts': 'operator command',
  'mail-message.ts': 'mail worker',
  'mail-outbox-work.ts': 'mail worker',
  'mail-outlook.ts': 'mail worker',
  'mail-server-reading.ts': 'mail reader',
  'mail-server-transport.ts': 'mail worker',
  'outside-rows-work.ts': 'rows worker',
  'standing-yes.ts': 'the loop that answers for a signed program',
  'workflow-consumer.ts': 'workflow worker',
  // No act stands on it yet (SETUP-CHECK-1); the first that does takes this line
  // off and gives its codes a sentence.
  'act-behavior.ts': 'words its refusals itself',
  // Pages that word their own refusals beside the field.
  'file-rows.ts': 'the import page, each with its own message',
  'profile.ts': 'the import page',
  'record-file-read.ts': 'the import page',
  'record-import-csv.ts': 'the import page',
  'record-import-jobs.ts': 'the import page',
  'record-import-mapping.ts': 'the import page',
  'saved-filter-executor.ts': 'the saved views of a list',
  'strict-json.ts': 'the assistant',
};

interface Routine {
  readonly name: string;
  readonly definition: string;
}
const routines = (
  JSON.parse(readFileSync(join(root, 'db/schema.snapshot.json'), 'utf8')) as {
    readonly routines: readonly Routine[];
  }
).routines;

/** Codes a live function raises, literally or through a variable. */
export function databaseCodes(
  from: readonly Routine[],
): ReadonlyMap<string, string> {
  const found = new Map<string, string>();
  const literal = new RegExp(
    String.raw`(?:RAISE\s+(?:EXCEPTION\s+)?|MESSAGE\s*=\s*)'(${CODE})(?=[': ])`,
    'gu',
  );
  const chosen = new RegExp(
    String.raw`(?:THEN|ELSE|:=)\s*'([a-z][A-Za-z]*\.[A-Za-z]+)(?:: )?'`,
    'gu',
  );
  for (const { name, definition } of from) {
    for (const [, code] of definition.matchAll(literal)) found.set(code!, name);
    if (/RAISE\s+EXCEPTION\s+'%|MESSAGE\s*=\s*[a-z]/u.test(definition))
      for (const [, code] of definition.matchAll(chosen))
        found.set(code!, name);
  }
  return found;
}

const sources = [
  'packages/postgres-provider/src',
  'packages/runtime/src',
  'packages/canonical-model/src',
  'packages/domain/src',
].flatMap((directory) =>
  readdirSync(join(root, directory), { recursive: true, withFileTypes: true })
    .filter((file) => file.isFile() && file.name.endsWith('.ts'))
    .map((file) => ({
      name: file.name,
      path: relative(root, join(file.parentPath, file.name)),
    })),
);

/** Codes given to an error, or to a function that refuses. */
export function serviceCodes(text: string): readonly string[] {
  const thrown = new RegExp(
    String.raw`\b[A-Za-z_.#]*(?:[Ee]rror|[Rr]efus[A-Za-z]*|[Ff]ail[A-Za-z]*|coded|stop|super)\(\s*(?:[A-Za-z_.]+,\s*)?['"\x60](${CODE})(?=['"\x60:])`,
    'gu',
  );
  return [...text.matchAll(thrown)].map(([, code]) => code!);
}

const unsaid = (codes: Iterable<readonly [string, string]>) =>
  [...codes]
    .filter(([code]) => refusalWords(new Error(code)) === null)
    .map(([code, where]) => `${code} (${where})`)
    .sort();

test('every refusal code of the database has a sentence', () => {
  const codes = databaseCodes(routines);
  assert.ok(codes.size > 1_000, `only ${String(codes.size)} codes were read`);
  assert.deepEqual(unsaid(codes), []);
});

test('every refusal code of the services has a sentence', () => {
  const codes = new Map<string, string>();
  for (const { name, path } of sources)
    if (!Object.hasOwn(NOT_A_PRESS, name))
      for (const code of serviceCodes(readFileSync(join(root, path), 'utf8')))
        codes.set(code, path);
  assert.ok(codes.size > 300, `only ${String(codes.size)} codes were read`);
  assert.deepEqual(unsaid(codes), []);
  const names = new Set(sources.map(({ name }) => name));
  assert.deepEqual(
    Object.keys(NOT_A_PRESS).filter((name) => !names.has(name)),
    [],
    'a file that is left out is gone',
  );
});

/** The codes of both, with where each comes from. */
const everyCode = (): ReadonlyMap<string, string> => {
  const all = new Map(databaseCodes(routines));
  for (const { name, path } of sources)
    if (!Object.hasOwn(NOT_A_PRESS, name))
      for (const code of serviceCodes(readFileSync(join(root, path), 'utf8')))
        if (!all.has(code)) all.set(code, path);
  return all;
};
/** WORDS-PLAIN: the layers a press goes through, each of which may put another
 * error in the place of the one the database or a service raised. */
const LAYERS: Readonly<Record<string, (raised: Error) => unknown>> = {
  'as it was raised': (raised) => raised,
  'a posting of stock': translateInventoryPostingError,
  'a record is written': (raised) =>
    carryFault(
      raised,
      Object.assign(new Error('module provider rejected the operation'), {
        name: 'ModuleRuntimeInterpreterError',
        code: 'MODULE_PROVIDER_FAILURE',
      }),
    ),
  'the door of every press': (raised) =>
    typedOperationFailure(new Error(raised.message)),
};
/** The names of what stands in for it: a person never reads one instead. */
const STAND_IN = [
  'INVENTORY_POSTING_STORAGE_REJECTED',
  'MODULE_PROVIDER_FAILURE',
  'SEMANTIC_OPERATION_EXECUTION_FAILED',
];
const MACHINE = new RegExp(
  String.raw`PostgreSQL rejected|execution failed|provider rejected|sqlstate|semantic operation|could not be completed safely|\bP0001\b|${STAND_IN.join('|')}`,
  'iu',
);
/** What the page says of this code after each layer, where it says it badly. */
export const badlySaid = (code: string): readonly string[] =>
  Object.entries(LAYERS).flatMap(([layer, through]) => {
    const refusal = through(
      Object.assign(new Error(code), { code: 'P0001', detail: '{}' }),
    ) as Error;
    const said = refusalSentence(refusal);
    return said === null || MACHINE.test(said) || said.startsWith(`${code}:`)
      ? [`${code}, ${layer}: ${said ?? 'nothing'}`]
      : [];
  });

test('WORDS-PLAIN: no layer takes the reason of a refusal away', () => {
  const codes = [...everyCode().keys()].filter(
    (code) => !STAND_IN.includes(code),
  );
  assert.deepEqual(codes.flatMap(badlySaid), []);
});

/**
 * WORDS-PLAIN: the closed list (`refusal-codes-shown.baseline.json`). These
 * still show their code to the person, as a reference beside "give this to
 * whoever looks after the application": checks inside the program and designs
 * that are not finished. A new code is worded for the person instead, in `OWN`
 * of refusal-words.ts; whoever words one of these takes it off the list and
 * lowers the number. Neither ever grows: the list is compared with the one this
 * branch was built on, so a new code cannot take the place of one that came off.
 */
const SHOWN_AS_A_CODE = 429;
const SHOWN_LIST = 'test/architecture/refusal-codes-shown.baseline.json';
const git = (...args: string[]) =>
  spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 1 << 26,
  });
/** The list on `origin/main`, at the commit this branch shares with it, so a
 * branch that is merely behind passes; undefined while main has none. */
function listOnMain(): readonly string[] | undefined {
  const tip = git('rev-parse', '--verify', 'origin/main^{commit}');
  assert.equal(
    tip.status,
    0,
    'the list cannot be compared with main: run git fetch origin main',
  );
  // A clone without the older history knows no shared commit: main as it is.
  const shared = git('merge-base', 'origin/main', 'HEAD');
  const at = (shared.status === 0 ? shared : tip).stdout.trim();
  if (git('ls-tree', '--name-only', at, '--', SHOWN_LIST).stdout.trim() === '')
    return undefined;
  const held = git('show', `${at}:${SHOWN_LIST}`);
  assert.equal(held.status, 0, held.stderr);
  return JSON.parse(held.stdout) as readonly string[];
}
/** Codes that came onto the list, whatever came off it. */
export const cameOn = (
  listed: readonly string[],
  before: readonly string[] | undefined,
): readonly string[] =>
  before === undefined ? [] : listed.filter((code) => !before.includes(code));
test('WORDS-PLAIN: the codes a person is still shown only grow fewer', () => {
  const listed = JSON.parse(
    readFileSync(join(root, SHOWN_LIST), 'utf8'),
  ) as readonly string[];
  const shown = [...everyCode().keys()]
    .filter((code) => refusalSentence(new Error(code))?.includes(code))
    .sort();
  assert.deepEqual(
    shown.filter((code) => !listed.includes(code)),
    [],
    'say in words what stopped the person and what helps, in OWN of refusal-words.ts',
  );
  assert.deepEqual(
    listed.filter((code) => !shown.includes(code)),
    [],
    'it is worded now, or gone: take it off the list and lower SHOWN_AS_A_CODE',
  );
  assert.equal(listed.length, SHOWN_AS_A_CODE);
  assert.deepEqual(
    cameOn(listed, listOnMain()),
    [],
    'not on the list of main: say in words what stopped the person and what helps, in OWN of refusal-words.ts, whatever else came off',
  );
});

test('WORDS-PLAIN-CURE: a new code does not hide behind one that came off', () => {
  // One off, one on: the number stays.
  assert.deepEqual(cameOn(['a.stays', 'c.isNew'], ['a.stays', 'b.worded']), [
    'c.isNew',
  ]);
  assert.deepEqual(cameOn(['a.stays'], ['a.stays', 'b.worded']), []);
  // Until the list itself is on main there is nothing to compare it with.
  assert.deepEqual(cameOn(['a.stays'], undefined), []);
});

test('WORDS-PLAIN: a layer that loses the reason, and a code nobody worded, are found', () => {
  assert.equal(badlySaid('ledger.neverHeardOf').length, 4);
  assert.deepEqual(badlySaid('ledger.closeFuture'), []);
  // Replaced without `carryFault`, the reason is gone and the page is silent.
  assert.equal(
    refusalSentence(new Error('module provider rejected the operation')),
    null,
  );
  // What stands behind a name is never carried, only the name.
  const carried = carryFault(
    new Error('ledger.closedBooks: 2026-01-31'),
    new Error('replaced'),
  );
  assert.equal(carriedRefusal(carried), 'ledger.closedBooks');
  assert.equal(
    carriedRefusal(carryFault(new Error('Ann owes 5.00'), new Error('x'))),
    undefined,
  );
  // A fault of the machinery is no refusal, whatever it is called.
  assert.equal(
    carriedRefusal(
      carryFault(
        Object.assign(new Error('INVENTORY_POSTING_LOCK_TIMEOUT: waited'), {
          code: 'INVENTORY_POSTING_LOCK_TIMEOUT',
        }),
        new Error('x'),
      ),
    ),
    undefined,
  );
});

test('a new code without a sentence is found and named', () => {
  const definition = `BEGIN IF x THEN RAISE EXCEPTION 'ledger.neverHeardOf: %', x; END IF;
    refusal:=CASE WHEN y THEN 'stock.neverSaid' ELSE NULL END;
    RAISE EXCEPTION '%', refusal; END`;
  assert.deepEqual(
    unsaid(databaseCodes([{ name: 'a_function', definition }])),
    ['ledger.neverHeardOf (a_function)', 'stock.neverSaid (a_function)'],
  );
  assert.deepEqual(
    serviceCodes(`throw new Error('booking.neverSaid');
      return failure(\n 'MODULE_NEVER_SAID', 'words');`),
    ['booking.neverSaid', 'MODULE_NEVER_SAID'],
  );
});

test('each code stands once, is raised somewhere, and reads as a sentence', () => {
  const once = new Set<string>();
  assert.deepEqual(
    LISTED_REFUSAL_CODES.filter((code) => once.size === once.add(code).size),
    [],
    'listed twice',
  );
  const everything =
    routines.map(({ definition }) => definition).join('\n') +
    sources
      .map(({ path }) => readFileSync(join(root, path), 'utf8'))
      .join('\n');
  const known = new Set(everything.match(new RegExp(CODE, 'gu')));
  assert.deepEqual(
    LISTED_REFUSAL_CODES.filter((code) => !known.has(code)),
    [],
    'nothing raises it any more',
  );
  const broken = [...once, ...databaseCodes(routines).keys()]
    .map((code) => [code, refusalWords(new Error(code))?.sentence ?? ''])
    .filter(
      ([code, sentence]) =>
        !/^[A-Z“].*[.!?]”?$/su.test(sentence!) ||
        / {2}| [.,]|\(\)|undefined|NaN/u.test(sentence!) ||
        (code !== undefined &&
          !/reference/u.test(sentence!) &&
          sentence!.includes(code)),
    );
  assert.deepEqual(broken, []);
});
