import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

// MAIN-PUSH-1: the push-to-main CI reuses an exact-SHA full run, and a push to
// main reproduces the expected-red controls its merge added or changed.
const sha = 'a'.repeat(40);
const other = 'b'.repeat(40);
type Decision = { reuse: boolean; runId?: number };
type Decide = (input: {
  sha: string;
  tier: string;
  runs: object[];
}) => Decision;
const load = async () =>
  (
    (await import(
      pathToFileURL(resolve('.github/scripts/main-push-reuse.mjs')).href
    )) as { decideReuse: Decide }
  ).decideReuse;
const good = {
  id: 7,
  event: 'workflow_dispatch',
  status: 'completed',
  conclusion: 'success',
  head_sha: sha,
  display_title: `CI full · ${sha}`,
};

test('an exact-SHA successful full dispatched run is reused', async () => {
  const decideReuse = await load();
  assert.deepEqual(decideReuse({ sha, tier: 'full', runs: [good] }), {
    reuse: true,
    runId: 7,
    url: null,
  });
});

test('every other case runs normally', async () => {
  const decideReuse = await load();
  const decide = (run: object, tier = 'full') =>
    decideReuse({ sha, tier, runs: [run] }).reuse;
  assert.equal(decide({ ...good, head_sha: other }), false, 'SHA mismatch');
  assert.equal(decide({ ...good, conclusion: 'failure' }), false);
  assert.equal(decide({ ...good, conclusion: 'cancelled' }), false);
  assert.equal(
    decide({ ...good, conclusion: null, status: 'in_progress' }),
    false,
  );
  assert.equal(decide({ ...good, display_title: `CI quick · ${sha}` }), false);
  assert.equal(decide({ ...good, display_title: `CI full · ${other}` }), false);
  assert.equal(decide({ ...good, event: 'push' }), false);
  assert.equal(decide({ ...good, event: 'pull_request' }), false);
  assert.equal(
    decide(good, 'quick'),
    false,
    'a docs-only push already runs quick',
  );
  assert.equal(decideReuse({ sha, tier: 'full', runs: [] }).reuse, false);
  assert.equal(
    decideReuse({ sha: 'abc', tier: 'full', runs: [good] }).reuse,
    false,
  );
  assert.equal(
    decideReuse({
      sha,
      tier: 'full',
      runs: [
        { ...good, conclusion: 'failure' },
        { ...good, id: 9 },
      ],
    }).runId,
    9,
    'a later green run is found past a red one',
  );
});

test('ci.yml wires the reuse through the select job and keeps scans on every push', () => {
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    ci,
    /permissions:\n {6}contents: read\n {6}actions: read\n {4}outputs:/u,
  );
  assert.match(
    ci,
    /- id: reuse\n {8}if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/u,
  );
  assert.match(
    ci,
    /tier: \$\{\{ steps\.reuse\.outputs\.tier \|\| steps\.select\.outputs\.tier \}\}/u,
  );
  assert.match(ci, /node \.github\/scripts\/main-push-reuse\.mjs/u);
  // Security, quality and architecture do not depend on the tier being full.
  for (const job of ['security', 'quality', 'architecture']) {
    const block = ci.match(
      new RegExp(`\\n  ${job}:\\n[\\s\\S]*?\\n    if: ([^\\n]+)`, 'u'),
    );
    assert.equal(block?.[1], "needs.select.outputs.promote == 'false'", job);
  }
  const selectJob = ci.slice(
    ci.indexOf('\n  select:'),
    ci.indexOf('\n  promote:'),
  );
  assert.doesNotMatch(selectJob, /: write\b/u, 'the lookup token is read-only');
});

test('main-evidence.yml runs the changed controls on every push to main, read-only', () => {
  const wf = readFileSync('.github/workflows/main-evidence.yml', 'utf8');
  assert.match(
    wf,
    /^on:\n {2}push:\n {4}branches:\n {6}- main\n\npermissions:\n {2}contents: read$/mu,
  );
  assert.doesNotMatch(wf, /:\s*write\b/u);
  assert.match(wf, /BEFORE_SHA: \$\{\{ github\.event\.before \}\}/u);
  assert.match(wf, /select \\\n\s+--base "\$base" \\\n\s+--head "\$HEAD_SHA"/u);
  assert.match(wf, /bash scripts\/check-expected-red\.sh --run "\$CONTROL"/u);
  assert.match(wf, /expected-red-on-demand\.mjs outcome/u);
  assert.match(wf, /if: needs\.select-controls\.outputs\.count != '0'/u);
  for (const [, ref] of wf.matchAll(/uses: [^@\s]+@(\S+)/gu))
    assert.match(ref ?? '', /^[0-9a-f]{40}$/u);
  for (const m of wf.matchAll(
    /uses: actions\/checkout@[^\n]+\n {8}with:\n {10}ref: (.+)\n/gu,
  ))
    assert.equal(m[1], '${{ github.sha }}');
});
