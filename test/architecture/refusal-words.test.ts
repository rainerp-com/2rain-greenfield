/**
 * CLOSED-WORDS-1: every refusal the database and the services can answer has a
 * sentence on the page a person presses. The database's codes are read from the
 * picture of its live functions, the services' from their source. A new code
 * without a sentence turns this red and is named: add it to
 * `apps/web/src/refusal-words.ts`, with what the person can do.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import test from 'node:test';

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
