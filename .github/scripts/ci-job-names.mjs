// CI-SPEED-3: which jobs a full run of ci.yml must show, read from the
// workflow file itself. The select job installs nothing, so this reads only the
// plain shapes ci.yml uses and throws on anything else: the caller then runs
// the normal full CI. Nothing is listed here by hand, so a job that is added,
// renamed or removed in ci.yml changes the answer with it.

const SELECTED = "needs.select.outputs.promote == 'false'";
// CI-ONCE-2: the security scans also run on main after a landing, alone.
const SCANS = `${SELECTED} || needs.select.outputs.landed == 'true'`;
const FULL_ONLY = `${SELECTED} && needs.select.outputs.tier == 'full'`;
// What each job condition of ci.yml means on a full run (tier full, promote
// false, nothing failed). A condition that is not here is unknown: throw.
const FULL_RESULT = new Map([
  [undefined, 'success'],
  [SELECTED, 'success'],
  [FULL_ONLY, 'success'],
  ["${{ !cancelled() && needs.select.outputs.promote != 'true' }}", 'success'],
  ['always()', 'success'],
  ["needs.select.outputs.promote == 'true'", 'skipped'],
  [SCANS, 'success'],
  [
    "needs.select.outputs.promote == 'true' && needs.select.outputs.proven == ''",
    'skipped',
  ],
  [
    "always() && needs.quality.result == 'failure' && needs.quality.outputs.broken == 'true'",
    'skipped',
  ],
]);
// Jobs with these conditions also run on a quick tier; every other job is
// either skipped there or one of the two judges.
export const runsOnQuick = (job) =>
  [undefined, SELECTED, SCANS].includes(job.condition);

// CI-ONCE-4: a full-only job that a quick run may repeat whole, when the select
// job names it in `repeat`. The id in the condition must be the job's own.
const repeatCondition = (id) =>
  `${SELECTED} && (needs.select.outputs.tier == 'full' || contains(fromJSON(needs.select.outputs.repeat), '${id}'))`;
export const repeatsWhole = (job) =>
  !job.matrix && job.condition === repeatCondition(job.id);

// Steps that say nothing by themselves: they fetch, install and keep evidence.
const PLUMBING =
  /^(?:bash -c "\$DOWNLOAD" download one|corepack enable|bash scripts\/ci-install\.sh|node --import tsx test\/helpers\/begin-reachability-run\.ts|node --import tsx test\/helpers\/older-commits\.ts [\w -]+)$/u;
const PLUMBING_ACTION =
  /^(?:actions\/(?:checkout|setup-node|upload-artifact)@[0-9a-f]{40} # v4|\.\/\.github\/actions\/install-chromium)$/u;
const SUITE = /^corepack pnpm (test:[\w:-]+)$/u;

/** Each step of a job: name, what it runs or uses, and its condition. */
export function readSteps(job) {
  const at = job.body.indexOf('    steps:\n');
  if (at < 0) return [];
  return `\n${job.body.slice(at + '    steps:\n'.length)}`
    .split(/\n {6}- /u)
    .slice(1)
    .map((text) => {
      const one = (key) =>
        new RegExp(`^(?: {8})?${key}: (.+)$`, 'mu').exec(text)?.[1];
      return {
        name: one('name') ?? one('uses') ?? one('run') ?? 'without a name',
        run: one('run'),
        uses: one('uses'),
        condition: one('if'),
      };
    });
}

/** The one package script a job runs, or the step that says more than that. */
export function onlySuite(job) {
  let script;
  for (const { name, run, uses, condition } of readSteps(job)) {
    if (uses && !run && PLUMBING_ACTION.test(uses)) continue;
    if (run && !condition && PLUMBING.test(run)) continue;
    const suite = !condition && SUITE.exec(run ?? '')?.[1];
    if (!suite || script) return { ownStep: name };
    script = suite;
  }
  return script ? { script } : { ownStep: 'none that runs a suite' };
}

/** Every job of ci.yml: id, name template, condition, matrix and text. */
export function readCiJobs(workflow) {
  const start = workflow.indexOf('\njobs:\n');
  if (start < 0) throw new Error('ci.yml has no jobs');
  const jobs = [];
  for (const line of workflow.slice(start + '\njobs:\n'.length).split('\n')) {
    if (/^[^\s#]/u.test(line)) throw new Error(`text after the jobs: ${line}`);
    if (/^ {2}[^\s#]/u.test(line)) {
      const id = /^ {2}([a-z][a-z0-9-]*):$/u.exec(line)?.[1];
      if (!id) throw new Error(`unreadable job line: ${line}`);
      jobs.push({ id, lines: [] });
    } else if (!/^\s*(?:#.*)?$/u.test(line)) {
      if (!jobs.length) throw new Error(`text before the first job: ${line}`);
      jobs.at(-1).lines.push(line);
    }
  }
  return jobs.map(({ id, lines }) => {
    const one = (key) => {
      const found = lines.filter((line) => line.startsWith(`    ${key}:`));
      if (found.length > 1) throw new Error(`${id}: ${key} twice`);
      return found[0]?.slice(`    ${key}:`.length).trim();
    };
    const name = one('name');
    // A plain one-line scalar only: no quotes, blocks, anchors or comments.
    if (!name || /^["'|>&*!]|\s#/u.test(name))
      throw new Error(`${id}: unreadable name`);
    if (one('uses') !== undefined)
      throw new Error(`${id}: a called workflow names its own jobs`);
    return {
      id,
      name,
      condition: one('if'),
      matrix: readMatrix(id, lines),
      body: lines.join('\n'),
    };
  });
}

// One dimension written as a flow list, on one line or over several.
function readMatrix(id, lines) {
  const at = lines.findIndex((line) => /^ {6}matrix:/u.test(line));
  if (at < 0) {
    if (lines.some((line) => /^\s*matrix:/u.test(line)))
      throw new Error(`${id}: unreadable matrix`);
    return null;
  }
  const block = [];
  for (const line of lines.slice(at + 1)) {
    if (!/^ {8}/u.test(line)) break;
    block.push(line.trim());
  }
  const text = block.join(' ');
  const match = /^([a-z]+): ?\[([\w\s,-]+)\]$/u.exec(text);
  if (lines[at].trim() !== 'matrix:' || !match)
    throw new Error(`${id}: unreadable matrix`);
  const values = match[2]
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!values.length || new Set(values).size !== values.length)
    throw new Error(`${id}: unreadable matrix`);
  return { key: match[1], values };
}

/** Job name -> conclusion for a green full run that tested `mergeSha`. */
export function fullRunJobs(workflow, mergeSha) {
  const expected = new Map();
  for (const job of readCiJobs(workflow)) {
    const { id, name, matrix } = job;
    const condition = repeatsWhole(job) ? FULL_ONLY : job.condition;
    if (!FULL_RESULT.has(condition))
      throw new Error(`${id}: unknown job condition ${condition}`);
    for (const value of matrix?.values ?? [null]) {
      let shown = name
        .replaceAll('${{ needs.select.outputs.tier }}', 'full')
        .replaceAll('${{ inputs.merge_sha || github.sha }}', mergeSha);
      if (matrix)
        shown = shown.replaceAll(`\${{ matrix.${matrix.key} }}`, value);
      if (shown.includes('${{')) throw new Error(`${id}: unknown name ${name}`);
      if (expected.has(shown)) throw new Error(`two jobs named ${shown}`);
      expected.set(shown, FULL_RESULT.get(condition));
    }
  }
  return expected;
}
