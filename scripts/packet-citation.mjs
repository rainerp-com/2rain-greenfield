// Resolve the re-merge bot's packet record from the detached tree.
import { execFileSync, spawnSync } from 'node:child_process';
import { TextDecoder } from 'node:util';
import { git, gitPaths } from './renumber-shared.mjs';

const directory = 'docs/execution/packets';
const recordPath =
  /^docs\/execution\/packets\/(?!.*-(?:charter|test-it-yourself|review-prompt|design)\.md$)[^/]+\.md$/u;

function blobText(root, spec) {
  const bytes = execFileSync('git', ['-C', root, 'cat-file', 'blob', spec], {
    maxBuffer: 64 * 1024 * 1024,
  });
  if (bytes.includes(0)) throw new Error('Expected a text blob');
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
    bytes,
  );
}

export function packetRecord(root, branch) {
  const head = git(root, 'rev-parse', 'HEAD').trim();
  const regular = (path) =>
    recordPath.test(path) &&
    gitPaths(
      root,
      'ls-tree',
      '-z',
      head,
      '--',
      `:(literal)${path}`,
    )[0]?.startsWith('100644 blob ');
  const canonical = `${directory}/${branch.slice('packet/'.length)}.md`;
  if (branch.startsWith('packet/') && regular(canonical)) return canonical;
  const branchWord = new RegExp(
    `(?<![\\w./+-])${branch.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![\\w/+-]|\\.[\\w/+-])`,
    'u',
  );
  // Batch the content search. git grep returns 1 for no matches.
  const search = spawnSync(
    'git',
    [
      '-C',
      root,
      'grep',
      '-I',
      '-l',
      '-z',
      '-F',
      '-e',
      branch,
      head,
      '--',
      directory,
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  if (search.status === 1) return undefined;
  if (search.status !== 0)
    throw new Error(search.stderr || 'Cannot search packet records');
  const candidates = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
    .decode(search.stdout)
    .split('\0')
    .filter(Boolean)
    .map((name) => name.slice(head.length + 1))
    .filter((path) => {
      if (!regular(path)) return false;
      const text = blobText(root, `${head}:${path}`);
      return branchWord.test(text) && /^CI tier:/mu.test(text);
    });
  if (candidates.length > 1)
    throw new Error(`Ambiguous packet record for ${branch}`);
  return candidates[0];
}
