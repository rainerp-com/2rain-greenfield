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

test('nobody asks for a guess but the pages that show it to a person', () => {
  const files = execFileSync('git', ['ls-files', 'packages', 'apps'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter((file) => /\/src\/.*\.(?:ts|mts|mjs|js)$/u.test(file));
  assert.ok(files.length > 500);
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
