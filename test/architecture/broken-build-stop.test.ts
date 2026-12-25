import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { expandWorkflowAnchors } from '../helpers/workflow-anchors.js';

// RUN-FASTER-1, part 3: a broken build stops the run at once, any other red
// lets the rest go on, and no red becomes green. Whether GitHub hands on the
// output of a failed job is seen only on a real run (the packet record).
const workflow = expandWorkflowAnchors(
  readFileSync('.github/workflows/ci.yml', 'utf8'),
);

function job(id: string): string {
  const start = workflow.indexOf(`\n  ${id}:\n`);
  assert.notEqual(start, -1, id);
  const end = workflow.slice(start + 1).search(/\n {2}[a-z][\w-]*:\n/u);
  return workflow.slice(start, end === -1 ? undefined : start + 1 + end);
}

type Results = Record<string, string>;

/** A GitHub expression of `==`, `&&`, `||`, `!` and dotted names, evaluated. */
function evaluate(expression: string, context: Results): boolean {
  const source = expression
    .replace(/^\$\{\{ | \}\}$/gu, '')
    .replaceAll('always()', 'true')
    .replaceAll('cancelled()', 'false')
    .replace(/\b(?:needs|steps)\.[\w.-]+/gu, (name) => {
      assert.ok(name in context, `the expression reads ${name}`);
      return JSON.stringify(context[name]);
    });
  assert.match(source, /^(?:'[^']*'|"[^"]*"|true|false|==|&&|\|\||[!() ])+$/u);
  // The text is the pinned workflow's own and holds only the tokens above.
  return Boolean(new Function(`return (${source});`)());
}

const quality = job('quality');
const steps = quality
  .split(/\n(?= {6}- )/u)
  .slice(1)
  .map((text) => ({
    name: /- name: (.+)/u.exec(text)?.[1] ?? '',
    condition: /^ {8}if: (.+)$/mu.exec(text)?.[1],
  }));
const broken = /^ {4}outputs:\n {6}broken: (.+)$/mu.exec(quality)?.[1] ?? '';
const stop = /^ {4}if: (.+)$/mu.exec(job('fail-fast'))?.[1] ?? '';

test('types and build run first in quality, right after the install', () => {
  assert.deepEqual(
    steps.slice(0, 9).map(({ name }) => name),
    [
      'Check out repository',
      'Empty the folder after a failed checkout',
      'Check out repository again',
      'Prove the commit checked out',
      'Set up pinned Node.js',
      'Enable Corepack',
      'Install frozen dependencies',
      'Typecheck',
      'Build',
    ],
  );
  // Only the second checkout waits for a red (CHECKOUT-RETRY-1).
  assert.deepEqual(
    steps.slice(0, 9).flatMap(({ condition }, at) => (condition ? [at] : [])),
    [1, 2],
  );
});

test('only red types or a red build stop the run', () => {
  assert.match(job('fail-fast'), /^ {4}needs: quality$/mu);
  for (const [result, typecheck, build, stops] of [
    ['failure', 'failure', 'skipped', true],
    ['failure', 'success', 'failure', true],
    // A red format, lint or freshness check, or a failed install.
    ['failure', 'success', 'success', false],
    ['failure', 'skipped', 'skipped', false],
    ['success', 'success', 'success', false],
    ['cancelled', 'cancelled', 'skipped', false],
  ] as const) {
    const output = evaluate(broken, {
      'steps.typecheck.outcome': typecheck,
      'steps.build.outcome': build,
    });
    assert.equal(
      evaluate(stop, {
        'needs.quality.result': result,
        'needs.quality.outputs.broken': String(output),
      }),
      stops,
      `${result}: types ${typecheck}, build ${build}`,
    );
  }
  // No other job, and no other part of the workflow, cancels a run.
  assert.equal(workflow.match(/\/cancel"/gu)?.length, 1);
});

test('after a good build every static check runs, whatever was red before it', () => {
  const checks = steps.slice(9).filter(({ name }) => !/^Retain /u.test(name));
  assert.deepEqual(
    checks.map(({ name }) => name),
    [
      'Check packet CI tier declarations',
      'Check formatting',
      'Check shared derived values match the tree (MERGE-TOOLING-1)',
      'Lint',
      'Check mutation manifests still name live production text',
      'Prove the expected-red gate can fail',
      'Check compiled demo release freshness',
      'Check compiled application release freshness',
      'Check the recorded releases only grew',
      'Check patch whitespace and repository cleanliness',
    ],
  );
  for (const { name, condition } of checks) {
    assert.ok(condition, `${name} stops at the first red`);
    for (const [build, runs] of [
      ['success', true],
      ['failure', false],
      ['skipped', false],
    ] as const)
      assert.equal(
        evaluate(condition, { 'steps.build.outcome': build }),
        runs,
        name,
      );
  }
  // The one exception is a first checkout: checkout-retry.test.ts.
  assert.doesNotMatch(
    workflow.replaceAll(
      /^ {8}id: checkout\n {8}timeout-minutes: \d\n {8}continue-on-error: true\n/gmu,
      '',
    ),
    /continue-on-error/u,
    'a red step may pass',
  );
});
