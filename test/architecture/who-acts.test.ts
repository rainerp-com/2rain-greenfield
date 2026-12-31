import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

// DOOR-1: "is this a person?" has one closed answer, `whoActs` in
// packages/runtime/src/request-context.ts. Whoever asks only "is it an AI
// employee, is it a run" takes everybody else for a person, and the next kind
// of actor would pass there in silence. The SQL side of the same rule is held
// against the installed database in test/postgres/program-door.test.ts.

const HOME = 'packages/runtime/src/request-context.ts';
const sources = globSync([
  'apps/*/src/**/*.{ts,tsx}',
  'packages/*/src/**/*.ts',
]).map((file) => ({ file, text: readFileSync(file, 'utf8') }));

test('nobody reads a claim back but whoActs', () => {
  const home = sources.find(({ file }) => file === HOME)!.text;
  for (const store of [
    'agentDelegations',
    'standingAuthorities',
    'programCalls',
  ])
    assert.equal(
      home.split(`${store}.get(`).length - 1,
      1,
      `${store} is read outside whoActs`,
    );
  assert.deepEqual(
    sources
      .filter(({ text }) => /agentDelegationOf|standingAuthorityOf/u.test(text))
      .map(({ file }) => file),
    [],
  );
});

test('a place that rules on one kind alone is listed with its reason', () => {
  // `kind !== 'person'` treats every later kind as nobody's person, and
  // `ruleByActor` does not compile without an answer for each: both are closed.
  // Naming one kind leaves the others to the text around it, so it is read here.
  const listed: Readonly<Record<string, readonly [number, string]>> = {
    'packages/postgres-provider/src/billing-generate.ts': [
      1,
      'whether nobody is there to look: chooses words, gives no right',
    ],
    'packages/postgres-provider/src/choice-memory.ts': [
      1,
      'whose approval stands behind what an AI employee chose; a program’s choice never counts as a person’s',
    ],
    'packages/postgres-provider/src/current-policy.ts': [
      1,
      "the channel of a program's refusals",
    ],
    'packages/postgres-provider/src/module-runtime-interpreter.ts': [
      2,
      'the audit row of a run and of a program names its company',
    ],
    'packages/postgres-provider/src/repeating-journals.ts': [
      1,
      'whether nobody is there to look: chooses words, gives no right',
    ],
    'packages/postgres-provider/src/request-context.ts': [
      5,
      "the settings each kind's transaction carries, and its login",
    ],
    'packages/postgres-provider/src/trust/postgres-trust-service.ts': [
      1,
      "an app's act is opened, written and told by functions of the database",
    ],
    'packages/runtime/src/semantic-operation-gateway.ts': [
      5,
      'no yes is signed for a run or a program; one prepared act of a run; an app does only what stands beside the act; a run hears that a yes is needed, of any record',
    ],
  };
  const found: Record<string, number> = {};
  for (const { file, text } of sources) {
    if (file === HOME || !/\bwhoActs\(/u.test(text)) continue;
    const count = text.match(
      /\bkind ===\s*'(?:aiEmployee|scheduledRun|program)'/gu,
    )?.length;
    if (count) found[file] = count;
  }
  assert.deepEqual(
    found,
    Object.fromEntries(
      Object.entries(listed).map(([file, [count]]) => [file, count]),
    ),
  );
});
