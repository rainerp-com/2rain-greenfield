import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, lstatSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import process from 'node:process';
import console from 'node:console';

// Audited leaf-to-test map. Every unlisted source, including new siblings,
// selects full until its coverage has been reviewed.
const billingQuote = [
  'test/integration/billing-quote.test.ts',
  'test/postgres/billing-terms-compiler.test.ts',
  'test/postgres/billing-terms-cycle-journeys.test.ts',
  'test/postgres/billing-terms-quote-gateways.test.ts',
];
export const sourceCoverage = new Map([
  ...['calendar', 'cover', 'fraction', 'occurrences', 'quote', 'terms'].map(
    (name) => [`packages/domain/src/billing/${name}.ts`, billingQuote],
  ),
  [
    'packages/postgres-provider/src/commercial-amounts.ts',
    [
      'test/unit/commercial-amounts.test.ts',
      'test/postgres/payables.test.ts',
      'test/postgres/receivables.test.ts',
      'test/postgres/commercial-totals.test.ts',
    ],
  ],
  [
    'packages/domain/src/inventory/valuation.ts',
    [
      'test/unit/inventory-valuation.test.ts',
      'test/postgres/inventory-valuation.test.ts',
      'apps/web/test/browser/inventory-valuation.spec.ts',
    ],
  ],
]);

// Documents read by tests outside the fixed quick suites. Unit, compiler and
// architecture already run on every quick tier.
export const documentReaders = [
  ['docs/decisions/', ['test/integration/trust-substrate.test.ts']],
];

const shared =
  /(?:^|\/)(?:package\.json|pnpm-lock\.yaml|fixtures?|helpers?|[^/]*[-.]fixture(?:\.[^/]*)?)(?:\/|$)|^(?:\.github|db|scripts|packages\/(?:canonical-model|compiler|runtime))\//u;
export const nodeFile =
  /^test\/(?:architecture|unit|compiler|agent|integration|postgres)\/(?:[\w-]+\/)*[\w-]+\.test\.ts$/u;
export const browserFile =
  /^apps\/web\/test\/browser\/(?:[\w-]+\/)*[\w.-]+\.spec\.ts$/u;
const performance = 'test/compiler/performance-budget.test.ts';
export function selectPaths(changes) {
  const files = new Set();
  for (const { path, status } of changes) {
    if (
      !['A', 'M'].includes(status) ||
      shared.test(path) ||
      path === performance
    )
      return { tier: 'full', reason: path };
    if (sourceCoverage.has(path)) {
      for (const test of sourceCoverage.get(path)) files.add(test);
    } else if (
      nodeFile.test(path) ||
      browserFile.test(path) ||
      path === 'apps/web/test/surface-runtime-contract.test.ts'
    ) {
      files.add(path);
    } else if (/^docs\/(?:[\w.-]+\/)*[\w.-]+\.md$/u.test(path)) {
      for (const [prefix, tests] of documentReaders)
        if (path.startsWith(prefix)) for (const test of tests) files.add(test);
    } else if (!['README.md', 'learnings.md'].includes(path)) {
      return { tier: 'full', reason: path };
    }
  }
  return { tier: 'quick', files: [...files].sort() };
}

export const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
export function criticalDiff(base, tip) {
  // Read the definition at the accepted base, including when the packet edits it.
  const definition =
    /<!-- critical-pathspecs -->\n([\s\S]+?)\n<!-- end-critical-pathspecs -->/u;
  const rules = git('show', `${base}:AGENTS.md`).match(definition)?.[1];
  if (!rules) return true; // Includes the CI-3 bootstrap from the prose-only definition.
  if (
    !git('ls-tree', tip, '--', 'AGENTS.md') ||
    git('show', `${tip}:AGENTS.md`).match(definition)?.[1] !== rules
  )
    return true;
  const paths = [...rules.matchAll(/^`([^`\n]+)`$/gmu)].map(
    (match) => match[1],
  );
  if (!paths.length || paths.length !== rules.trim().split('\n').length)
    throw new Error('Malformed Critical pathspecs in AGENTS.md');
  if (
    git('diff', '--no-renames', '--name-only', '-z', base, tip, '--', ...paths)
  )
    return true;
  // RLS/grant SQL can also be embedded in executable source. Search both sides
  // of changed files so a split-line statement or an edited grantee is covered.
  const sql =
    /\b(?:(?:grant|revoke)\s+\S|(?:create|alter|drop)\s+policy\b|row\s+level\s+security\b)/iu;
  const changed = git('diff', '--no-renames', '--name-only', '-z', base, tip);
  for (const path of changed.split('\0').filter(Boolean)) {
    if (path.endsWith('.md')) continue;
    for (const rev of [base, tip]) {
      if (
        git('ls-tree', '-z', rev, '--', `:(literal)${path}`) &&
        sql.test(git('show', `${rev}:${path}`))
      )
        return true;
    }
  }
  return false;
}

export function docsOnly(base, tip) {
  const policy = 'scripts/non-executable-pathspec.json';
  if (git('diff', '--no-renames', '--name-only', base, tip, '--', policy))
    return false;
  if (!git('ls-tree', base, '--', policy)) return false;
  const nonExecutablePaths = JSON.parse(git('show', `${base}:${policy}`));

  // The record pathspec includes whole directories. Only regular Markdown
  // qualifies for quick CI there. Inspect both modes, including on deletion.
  const fields = git('diff', '--raw', '--no-renames', '-z', base, tip).split(
    '\0',
  );
  for (let i = 0; i < fields.length - 1; i += 2) {
    if (
      !fields[i + 1].endsWith('.md') ||
      !/^:(?:000000|100644) (?:000000|100644) /u.test(fields[i])
    )
      return false;
  }
  return !git(
    'diff',
    '--no-renames',
    '--name-only',
    '-z',
    base,
    tip,
    '--',
    '.',
    ...nonExecutablePaths,
    ':!README.md',
  );
}

function fullDiff(base, tip) {
  return !docsOnly(base, tip) || criticalDiff(base, tip);
}

export function requiresFull(base, tip) {
  if (fullDiff(base, tip)) return true;
  // The endpoint diff can be empty after two packets undo each other.
  // Inspect the first-parent change of each commit introduced by the push.
  const history = git('rev-list', '--parents', `${base}..${tip}`).trim();
  for (const line of history.split('\n').filter(Boolean)) {
    const [commit, parent] = line.split(' ');
    if (!parent) return true;
    if ((parent !== base || commit !== tip) && fullDiff(parent, commit))
      return true;
  }
  return false;
}

function selectMainPush(event, head) {
  const before = event.before;
  if (
    event.created ||
    !/^[0-9a-f]{40}$/u.test(before) ||
    /^0+$/u.test(before) ||
    spawnSync('git', ['cat-file', '-e', `${before}^{commit}`]).status !== 0
  )
    return { tier: 'full', reason: 'No usable push base' };
  if (requiresFull(before, head))
    return { tier: 'full', reason: 'Executable or Critical push range' };
  // The main docs exemption also covers deletions and renames. Include every
  // affected document reader, regardless of change status.
  const files = new Set();
  for (const [prefix, tests] of documentReaders)
    if (
      git(
        'diff',
        '--no-renames',
        '--name-only',
        '-z',
        before,
        head,
        '--',
        prefix,
      )
    )
      for (const test of tests) files.add(test);
  return { tier: 'quick', files: [...files].sort() };
}

export function selectRange(base, tip, packetRef = false) {
  const fields = git(
    'diff',
    '--no-renames',
    '--name-status',
    '-z',
    base,
    tip,
  ).split('\0');
  const changes = [];
  for (let i = 0; i < fields.length - 1; i += 2)
    changes.push({ status: fields[i], path: fields[i + 1] });
  const plan = selectPaths(changes);
  if (!packetRef && plan.tier === 'quick' && criticalDiff(base, tip))
    return { tier: 'full', reason: 'Critical diff' };
  if (plan.tier === 'quick') {
    for (const path of [
      ...changes.map((change) => change.path),
      ...plan.files,
    ]) {
      if (!lstatSync(path, { throwIfNoEntry: false })?.isFile())
        return { tier: 'full', reason: path };
    }
  }
  return plan;
}

export function isQueueRun(eventName, ref) {
  return (
    eventName === 'merge_group' ||
    ref.startsWith('refs/heads/gh-readonly-queue/')
  );
}

// CI-SMALL-CHANGES-1: a draft pull request is work in progress. It gets the
// quick jobs at each push and no full run, until it is marked ready for review
// (ci.yml listens to that event). `withheld` keeps its CI gate red until then: a
// green one would still stand on the commit in the first minutes after the mark.
// CI-ONCE-2: a packet whose own record does not say BUILT is in progress too.
export function withPromotion(
  plan,
  { forced, mainPush, draft, unfinished = false },
) {
  const full = !mainPush && !forced && plan.tier === 'full';
  if (full && (draft || unfinished))
    return {
      tier: 'quick',
      files: [],
      reason: `${draft ? 'draft; ready for review' : 'not finished; "Status: BUILT" in its packet record'} runs full (${plan.reason})`,
      promote: false,
      withheld: true,
    };
  return { ...plan, promote: full, withheld: false };
}

// A pull request from packet/<ID> is finished when docs/execution/packets/<ID>.md
// says so in its Status line. Other branches have no such record and no such rule.
export function unfinishedPacket(headRef, read) {
  const id = /^packet\/([\w.-]+)$/u.exec(headRef ?? '')?.[1];
  if (!id) return false;
  return !/^Status:\s*\**\s*(?:BUILT|CODE FINAL)\b/mu.test(
    read(`docs/execution/packets/${id}.md`) ?? '',
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const pr = event.pull_request;
  const head = git('rev-parse', 'HEAD').trim();
  const main = process.env.GITHUB_REF === 'refs/heads/main';
  const mainPush = main && process.env.GITHUB_EVENT_NAME === 'push';
  const queue = isQueueRun(
    process.env.GITHUB_EVENT_NAME,
    process.env.GITHUB_REF,
  );
  if (queue && head !== process.env.GITHUB_SHA)
    throw new Error('Queue CI must execute the exact queue commit');
  const forced =
    queue ||
    (main && !mainPush) ||
    event.inputs?.tier === 'full' ||
    (pr && pr.head.repo.full_name !== process.env.GITHUB_REPOSITORY);
  if (
    event.inputs?.expected_head &&
    event.inputs.expected_head !== process.env.GITHUB_SHA
  )
    throw new Error('The packet moved before the requested run started');
  if (event.inputs?.merge_sha) {
    const parents = git('show', '-s', '--format=%P', 'HEAD').trim().split(' ');
    if (
      !forced ||
      head !== event.inputs.merge_sha ||
      parents.length !== 2 ||
      !parents.includes(process.env.GITHUB_SHA) ||
      git('rev-parse', `${head}:.github/workflows/ci.yml`).trim() !==
        git(
          'rev-parse',
          `${process.env.GITHUB_SHA}:.github/workflows/ci.yml`,
        ).trim()
    ) {
      throw new Error(
        'Promoted CI must execute the workflow of the exact PR merge tree from one of its parents',
      );
    }
  }
  const selected = forced
    ? { tier: 'full', reason: 'full requested' }
    : mainPush
      ? selectMainPush(event, head)
      : selectRange(
          pr?.base.sha ?? git('merge-base', 'origin/main', head).trim(),
          head,
          (pr?.head.ref ?? process.env.GITHUB_REF_NAME)?.startsWith('packet/'),
        );
  const { promote, withheld, ...plan } = withPromotion(selected, {
    forced,
    mainPush,
    draft: pr?.draft === true,
    unfinished:
      Boolean(pr) &&
      unfinishedPacket(pr.head.ref, (path) =>
        git('ls-tree', 'HEAD', '--', path) ? git('show', `HEAD:${path}`) : '',
      ),
  });
  // A lane opened before CI-3 may still have CI-2 on its head. Dispatch
  // from the parent that supplies the workflow GitHub actually selected.
  let dispatchRef = process.env.GITHUB_REF_NAME;
  let dispatchHead = process.env.GITHUB_SHA;
  if (promote && pr) {
    const workflow = git('rev-parse', 'HEAD:.github/workflows/ci.yml').trim();
    const parent = [pr.head, pr.base].find(
      (candidate) =>
        git('rev-parse', `${candidate.sha}:.github/workflows/ci.yml`).trim() ===
        workflow,
    );
    if (!parent)
      throw new Error(
        'Both sides changed ci.yml. Merge the base into the packet to test the combined workflow.',
      );
    dispatchRef = parent.ref;
    dispatchHead = parent.sha;
  }
  const files = plan.files ?? [];
  console.log(JSON.stringify({ ...plan, head, promote }));
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `ref=${dispatchRef}\nhead=${dispatchHead}\ntier=${plan.tier}\npromote=${Boolean(promote)}\nwithheld=${withheld}\nfiles=${JSON.stringify(files)}\nbrowser=${files.some((path) => browserFile.test(path))}\n`,
  );
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `CI **${plan.tier}** at \`${head}\`\n\n${JSON.stringify(plan)}\n`,
  );
}
