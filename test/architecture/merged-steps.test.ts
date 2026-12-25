/**
 * COMPANY-RULES-1: nothing but `stepsOfMove` reads the steps an action stores.
 * A company rule's steps are stored with the rule, so code that reads an
 * action's own list would not see them: it would accept what it must refuse, or
 * tell an approver less than the action does. `mergedSteps` joins both and the
 * merged design is a type of its own; this test refuses the ways around the
 * type: a read of the stored key, or a cast to the merged type.
 *
 * What a runtime reads is the compiled effect (`effect.linkedSteps`), which the
 * compiler wrote from the merged list, or the reviewed token's own key.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import ts from 'typescript';

const KEY = 'linkedSteps';
/** The one reader, and the editors that write the action's own list. */
const READERS: Readonly<Record<string, string>> = {
  'packages/canonical-model/src/merged-steps.ts': 'the one reader',
  'packages/customization/src/apply/linked-step.ts':
    'the editor that adds a step and takes one off',
  'packages/customization/src/booking-rules.ts':
    'the editor that writes who has the record after a step (saySteps)',
};
/** The compiled catalogue, the reviewed input and the form's own targets: no
 * file of these packages holds a stored design's transition. */
const DESIGN = /^packages\/(?:canonical-model|compiler|customization)\/src\//u;

const files = execFileSync(
  'git',
  [
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    'packages',
    'apps',
  ],
  { encoding: 'utf8' },
)
  .split('\n')
  .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'));

/** Each read of the key off something that is not a compiled effect, and each
 * cast to the merged type, in one source text. */
function violations(file: string, text: string): string[] {
  if (!text.includes(KEY) && !text.includes('MergedDesign')) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
  const found: string[] = [];
  const at = (node: ts.Node, what: string) =>
    found.push(
      `${file}:${String(source.getLineAndCharacterOfPosition(node.getStart()).line + 1)} ${what}`,
    );
  const visit = (node: ts.Node) => {
    if (ts.isPropertyAccessExpression(node) && node.name.text === KEY) {
      const from = node.expression.getText();
      if (!/(?:^|\.|\W)(?:effect|targets|local\(\))$/u.test(from))
        at(node, `reads ${from}.${KEY}`);
    }
    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      node.argumentExpression.text === KEY
    )
      at(node, `reads [${KEY}]`);
    // `rows(transition, 'linkedSteps')` and any other helper given the key.
    if (
      ts.isCallExpression(node) &&
      node.arguments.some(
        (one) => ts.isStringLiteralLike(one) && one.text === KEY,
      )
    )
      at(node, `hands '${KEY}' to ${node.expression.getText()}`);
    if (ts.isBindingElement(node)) {
      const name = (node.propertyName ?? node.name).getText();
      if (name === KEY) at(node, `takes ${KEY} apart`);
    }
    if (
      ts.isAsExpression(node) &&
      /^MergedDesign\b/u.test(node.type.getText()) &&
      !/^(?:design|source)$/u.test(node.expression.getText())
    )
      at(node, `casts ${node.expression.getText()} to the merged type`);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

test('nothing but the merged list reads the steps an action stores', () => {
  const found = files
    .filter((file) => DESIGN.test(file) && !(file in READERS))
    .flatMap((file) => violations(file, readFileSync(file, 'utf8')));
  assert.deepEqual(found, [], 'reads the stored steps past the merged list');
  for (const file of Object.keys(READERS))
    assert.ok(files.includes(file), `${file} is not there any more`);
});

test('no runtime or page reads the steps of a stored transition', () => {
  const found = files
    .filter((file) => !DESIGN.test(file))
    .flatMap((file) =>
      violations(file, readFileSync(file, 'utf8')).filter((one) =>
        /reads (?:transition|move|machine|t)\.|reads \[|hands '/u.test(one),
      ),
    )
    .filter((one) => !/Object\.hasOwn|includes/u.test(one));
  assert.deepEqual(found, [], 'reads the stored steps past the merged list');
});

test('the check sees each way around the type', () => {
  for (const [text, what] of [
    ['const a = transition.linkedSteps;', 'reads transition.linkedSteps'],
    ["const a = move['linkedSteps'];", 'reads [linkedSteps]'],
    [
      "for (const s of rows(t, 'linkedSteps')) s;",
      "hands 'linkedSteps' to rows",
    ],
    ['const f = ({ linkedSteps }) => linkedSteps;', 'takes linkedSteps apart'],
    [
      'const a = authored as MergedDesign;',
      'casts authored to the merged type',
    ],
  ] as const)
    assert.ok(
      violations('x.ts', text).some((one) => one.includes(what)),
      `not seen: ${text}`,
    );
});
