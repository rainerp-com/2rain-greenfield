/**
 * LEARN-1 S2: guided tours over the real screens. Claims and controls:
 * docs/execution/packets/LEARN-1-S2.md; expected reds:
 * test/evidence/LEARN-1-S2.expected-red.json.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  GUIDE_TOUR_CSP_HASH,
  GUIDE_TOUR_SCRIPT,
  guideTourCookie,
  guideTourDestination,
  guideTourHref,
  parseGuideTourCookie,
  parseGuideTourValue,
  renderGuideTourBanner,
  safeReturnPath,
  withGuideTourBanner,
} from '../../apps/web/src/guide-tour.js';
import { renderRoleGuidePage } from '../../apps/web/src/role-guide.js';
import { buildRoleGuide } from '../../packages/customization/src/learn-guide.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';

const lineage = parseCompiledApplication(
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
  ) as unknown,
);
const guide = buildRoleGuide({
  release: lineage.applications.at(-1)!,
  predecessor: lineage.applications.at(-2) ?? null,
  roleKey: 'admin',
})!;
const task = guide.document.tasks.find(
  (candidate) =>
    candidate.operationId === 'northstar.app:operation.legal_entity_create',
)!;

test('LEARN-1 S2: the tour place lives in one cookie, and only a well-formed one is read', () => {
  const state = { roleKey: 'admin', taskId: task.taskId, step: 2 };
  const set = guideTourCookie(state);
  assert.match(set, /HttpOnly; SameSite=Lax$/u);
  assert.deepEqual(
    parseGuideTourCookie(`other=1; ${set.split(';')[0]!}`),
    state,
  );
  assert.match(guideTourCookie(null), /Max-Age=0/u);
  for (const bad of [
    'admin|task:x|1|extra',
    'Admin|task:x|1',
    'admin|step:x|1',
    'admin|task:x|01',
    'admin|task:x|-1',
    'admin|task:x|',
  ])
    assert.equal(parseGuideTourValue(bad), null, bad);
  assert.equal(parseGuideTourCookie(undefined), null);
});

test('LEARN-1 S2: a tour only returns to a same-origin shell page', () => {
  assert.equal(safeReturnPath('/?surface=x'), '/?surface=x');
  for (const bad of [
    '//evil.example/?x',
    'https://evil.example/',
    '/\\evil',
    '/admin',
    null,
  ])
    assert.equal(safeReturnPath(bad), null, String(bad));
  assert.equal(
    guideTourDestination(task, 0, null),
    `/?surface=${encodeURIComponent(task.steps[0]!.anchor.surfaceId!)}`,
  );
  assert.equal(guideTourDestination(task, 1, '/?surface=y'), '/?surface=y');
  assert.equal(guideTourDestination(task, 1, null), '/');
});

test('LEARN-1 S2: the banner names the step and its real anchor, and moves without writing', () => {
  const here = '/?surface=northstar.app%3Asurface.legal_entity_list';
  const first = renderGuideTourBanner(
    task,
    { roleKey: 'admin', taskId: task.taskId, step: 0 },
    here,
  );
  assert.match(first, /data-guide-tour-anchor="nav"/u);
  assert.match(
    first,
    /data-guide-tour-target="northstar\.app:surface\.legal_entity_list"/u,
  );
  assert.match(first, /step 1 of \d+/u);
  assert.doesNotMatch(first, />Back</u);
  assert.match(first, /data-guide-tour-end/u);
  assert.doesNotMatch(first, /<form|<button|method=/u);
  const input = task.steps.findIndex((step) => step.kind === 'input');
  const typed = renderGuideTourBanner(
    task,
    { roleKey: 'admin', taskId: task.taskId, step: input },
    here,
  );
  assert.match(typed, /data-guide-tour-anchor="field"/u);
  assert.match(typed, />Back</u);
  const press = task.steps.findIndex((step) => step.kind === 'press');
  const pressed = renderGuideTourBanner(
    task,
    { roleKey: 'admin', taskId: task.taskId, step: press },
    here,
  );
  assert.match(
    pressed,
    /data-guide-tour-anchor="action" data-guide-tour-target="northstar\.app:operation\.legal_entity_create"/u,
  );
  const last = renderGuideTourBanner(
    task,
    { roleKey: 'admin', taskId: task.taskId, step: task.steps.length - 1 },
    here,
  );
  assert.match(last, />Finish</u);
  assert.ok(
    first.includes(
      guideTourHref(
        { roleKey: 'admin', taskId: task.taskId, step: 1 },
        here,
      ).replaceAll('&', '&amp;'),
    ),
  );
});

test('LEARN-1 S2: the highlight script only points: no click, focus, submit or write', () => {
  assert.equal(
    GUIDE_TOUR_CSP_HASH,
    `sha256-${createHash('sha256').update(GUIDE_TOUR_SCRIPT).digest('base64')}`,
  );
  assert.doesNotMatch(
    GUIDE_TOUR_SCRIPT,
    /\.click\(|\.submit\(|requestSubmit|\.focus\(|dispatchEvent|fetch\(|XMLHttpRequest|sendBeacon|\.value\s*=|location|cookie|innerHTML/u,
  );
  const page = withGuideTourBanner(
    {
      html: '<html><body class="x"><main>a</main></body></html>',
      statusCode: 200,
    },
    '<aside data-guide-tour></aside>',
  );
  assert.equal(
    page.html,
    `<html><body class="x"><aside data-guide-tour></aside><main>a</main><script>${GUIDE_TOUR_SCRIPT}</script></body></html>`,
  );
});

test('LEARN-1 S2: every task on the guide page has a "Show me" that starts its tour', () => {
  const html = renderRoleGuidePage({
    kind: 'guide',
    roles: [],
    guide,
    pendingRoleUpdate: false,
  }).html;
  assert.equal(
    (html.match(/data-guide-show-me/gu) ?? []).length,
    guide.document.tasks.length,
  );
});

test('LEARN-1 S2 conformance: every command button carries data-action-id (amendment 5)', () => {
  const sources = [
    'apps/web/src/component-registry.ts',
    'apps/web/src/surface-composition.ts',
    'apps/web/src/surface-runtime.ts',
  ];
  let checked = 0;
  for (const path of sources) {
    const lines = readFileSync(resolve(path), 'utf8').split('\n');
    lines.forEach((line, index) => {
      if (!/name="(?:operationId|compositionAction)"/u.test(line)) return;
      for (const button of line.match(/<button\b[^>]*>/gu) ?? []) {
        if (/name="taskStage"/u.test(button)) continue;
        checked += 1;
        assert.match(
          button,
          /data-action-id=/u,
          `${path}:${index + 1} renders a command button without data-action-id`,
        );
      }
    });
  }
  assert.ok(checked >= 5, `only ${checked} command buttons found`);
  const registry = readFileSync(
    resolve('apps/web/src/component-registry.ts'),
    'utf8',
  );
  assert.match(
    registry,
    /data-record-form-save\$\{operationId \? ` data-action-id=/u,
  );
  const runtime = readFileSync(
    resolve('apps/web/src/surface-runtime.ts'),
    'utf8',
  );
  assert.match(
    runtime,
    /<a href="\/\?\$\{parameters\.toString\(\)\}"\$\{current \? ' aria-current="page"' : ''\} data-nav-id=/u,
  );
  assert.match(runtime, /class="surface-grid"[^`]*data-surface-id=/u);
});
