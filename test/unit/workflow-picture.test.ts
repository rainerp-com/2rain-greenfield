/** START-1: a workflow as a picture, from what its check found. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import test from 'node:test';

import {
  pictureProblem,
  writePicture,
  type Picture,
} from '../../packages/canonical-model/src/picture.js';
import {
  readWorkflowTrace,
  runMarks,
  workflowPicture,
  workflowTrace,
  WORKFLOW_TRACE_LIMITS,
  type WorkflowSite,
} from '../../packages/canonical-model/src/workflow-picture.js';

const site = (
  method: string,
  target: string | null = null,
  more: Partial<WorkflowSite> = {},
): WorkflowSite => ({ method, target, branch: false, loop: false, ...more });
/** It reads, and either proposes and waits or makes a note; one place is in no
 * example, and one repeats. */
const SITES = [
  site('query', 'list'),
  site('propose', 'service', { branch: true }),
  site('waitFor', null, { branch: true }),
  site('operation', 'note', { branch: true, loop: true }),
  site('withdraw', null, { branch: true }),
];
const TRACE = workflowTrace({
  sites: SITES,
  coverage: [[0, 1, 2], [0, 3, 3, 3], [0]],
})!;
const LABELS: Readonly<Record<string, string>> = {
  list: 'the list of machines',
  service: 'Needs service',
  note: 'Make a note',
};
const words = {
  label: (id: string) => LABELS[id] ?? id,
  starts: 'A clock starts it. Nothing runs before it is set.',
};
const written = (picture: Picture) => {
  assert.equal(pictureProblem(picture), null);
  return writePicture(picture, new Map(), () => '#');
};

test('it says what each step does, where it goes from there, and that it shows the examples alone', () => {
  const { texts, css, html } = written(workflowPicture(TRACE, words));
  const all = texts.join(' ');
  assert.match(all, /from the examples .* not in every case/u);
  assert.ok(
    texts.includes('1. Reads the list of machines. Then 2, or 4, or it ends.'),
  );
  assert.ok(texts.includes('2. Proposes to a person: Needs service. Then 3.'));
  assert.ok(
    texts.includes(
      '4. Does by itself: Make a note, again and again. Then 4 again, or it ends.',
    ),
  );
  assert.ok(
    texts.includes(
      '5. Takes back what it proposed. It is in the program, and no example shows it.',
    ),
  );
  // The page's own style sheet dresses it: it brings no style of its own.
  assert.equal(css, '');
  // One arrow for each way that was gone, and none for a repetition.
  assert.equal(html.match(/<polygon/gu)?.length, 7);
  if (process.env.PICTURE_OUT) writeFileSync(process.env.PICTURE_OUT, html);
});

test('a run is marked on it only where each of its steps fits one place', () => {
  const steps = [
    { kind: 'query', id: 'list', finished: true },
    { kind: 'propose', id: 'service', finished: true },
    { kind: 'waitFor', id: null, finished: false },
  ];
  const marks = runMarks(TRACE, steps)!;
  assert.deepEqual([[...marks.done], marks.here], [[0, 1], 2]);
  const { texts } = written(workflowPicture(TRACE, words, marks));
  assert.ok(
    texts.includes('3. Waits for what comes first. Then it ends. It is here.'),
  );
  assert.equal(texts.filter((one) => one === 'Not reached').length, 1);
  assert.equal(texts.filter((one) => one === 'Done').length, 2);
  // The same act in two places of the program: nobody can say which it was.
  const twice = { ...TRACE, sites: [...SITES, site('propose', 'service')] };
  assert.equal(runMarks(twice, steps), null);
  assert.equal(
    runMarks(TRACE, [{ kind: 'query', id: 'other', finished: true }]),
    null,
  );
});

test('what was kept is read back or not at all, and too much is not kept', () => {
  assert.deepEqual(readWorkflowTrace(JSON.parse(JSON.stringify(TRACE))), TRACE);
  for (const wrong of [
    null,
    [],
    {},
    { sites: SITES },
    { sites: SITES, paths: [[9]] },
    { sites: [{ method: 1 }], paths: [] },
  ])
    assert.equal(readWorkflowTrace(wrong), null);
  assert.equal(
    workflowTrace({
      sites: Array.from({ length: WORKFLOW_TRACE_LIMITS.sites + 1 }, () =>
        site('now'),
      ),
      coverage: [],
    }),
    null,
  );
  // It does nothing at all, or has no example: still a picture.
  assert.ok(written(workflowPicture({ sites: [], paths: [[]] }, words)).html);
  assert.ok(written(workflowPicture({ sites: SITES, paths: [] }, words)).html);
});
