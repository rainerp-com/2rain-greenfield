// CI-SPEED-3: which jobs a full run of ci.yml must show, read from the
// workflow file itself. The select job installs nothing, so this reads only the
// plain shapes ci.yml uses and throws on anything else: the caller then runs
// the normal full CI. Nothing is listed here by hand, so a job that is added,
// renamed or removed in ci.yml changes the answer with it.

const SELECTED = "needs.select.outputs.promote == 'false'";
// CI-ONCE-2: the security scans also run on main after a landing, alone.
const SCANS = `${SELECTED} || needs.select.outputs.landed == 'true'`;
// What each job condition of ci.yml means on a full run (tier full, promote
// false, nothing failed). A condition that is not here is unknown: throw.
const FULL_RESULT = new Map([
  [undefined, 'success'],
  [SELECTED, 'success'],
  [`${SELECTED} && needs.select.outputs.tier == 'full'`, 'success'],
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
  for (const { id, name, condition, matrix } of readCiJobs(workflow)) {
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
