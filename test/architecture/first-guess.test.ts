/**
 * FIRST-GUESS-1: a guess is only ever shown to a person. This file holds who
 * asks for one. Whoever adds a name says here where that part shows it, and no
 * part that writes a record, a draft, a rule or a proof is ever on the list.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/** By file: where the person sees the guess. */
const SHOWN: Readonly<Record<string, string>> = {
  'apps/web/src/surface-runtime.ts':
    'the form of a new record, which comes back unsaved with "A guess: ..."',
  'apps/web/src/document-editor.ts':
    'the editor of a paper with lines, unsaved, "A guess: ..." beside the field',
};
/** The way to the function, not somebody who asks. */
const WAY = [
  'packages/postgres-provider/src/first-guess.ts',
  'packages/postgres-provider/src/module-runtime-interpreter.ts',
  'packages/postgres-provider/src/serving-gateways.ts',
  'packages/runtime/src/semantic-operation-gateway.ts',
];

/** Where the switch that opens the guess stands: declared, used by nobody. */
const SWITCH: Readonly<Record<string, string>> = {
  guessWith: 'packages/postgres-provider/src/serving-gateways.ts',
  countedGuesses: 'apps/api/src/staff-assistant.ts',
};
/** Who gives this server a model for guesses. Nobody does: before a name comes
 * here, the owner has said yes to it. */
const OPENS: readonly string[] = [];
const sources = () => {
  const files = execFileSync('git', ['ls-files', 'packages', 'apps'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter((file) => /\/src\/.*\.(?:ts|mts|mjs|js)$/u.test(file));
  assert.ok(files.length > 500);
  return files;
};
const times = (file: string, word: string) =>
  readFileSync(file, 'utf8').match(new RegExp(`\\b${word}\\b`, 'gu'))?.length ??
  0;

test('no server is given a model for guesses', () => {
  const files = sources();
  for (const [name, declared] of Object.entries(SWITCH)) {
    assert.deepEqual(
      files.filter((file) => file !== declared && times(file, name) > 0),
      OPENS,
      name,
    );
    // Once where it is declared, and in no line that calls it there; the notes
    // beside `countedGuesses` name the other one, which the list above sees.
    assert.equal(times(declared, name), 1, name);
  }
});

test('what writes every record asks for no guess', () => {
  const file = 'packages/postgres-provider/src/module-runtime-interpreter.ts';
  const source = readFileSync(file, 'utf8');
  // The function and the type of what it is given.
  assert.match(source, /\n {2}async guessAsks\(\{/u);
  assert.match(source, /SemanticOperationExecutor\['guessAsks'\]/u);
  assert.equal(times(file, 'guessAsks'), 2);
  for (const name of ['guessStarts', 'guessChoices', 'firstGuess'])
    assert.equal(times(file, name), 0, name);
});

test('nobody asks for a guess but the pages that show it to a person', () => {
  const files = sources();
  const asking = files.filter(
    (file) =>
      !WAY.includes(file) &&
      /\bguess(?:Choices|Starts|Asks)\b/u.test(readFileSync(file, 'utf8')),
  );
  assert.deepEqual(asking.sort(), Object.keys(SHOWN).sort());
});

test('what was chosen before never answers with a guess', () => {
  const source = readFileSync(
    'packages/runtime/src/semantic-operation-gateway.ts',
    'utf8',
  );
  const [, body] =
    /export interface ProposedChoice[^{]*\{([\s\S]*?)\n\}/u.exec(source) ?? [];
  assert.ok(body);
  assert.doesNotMatch(body, /guess/iu);
});
