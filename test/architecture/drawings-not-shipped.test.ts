/**
 * CODE-SCREEN-1, RULE ZERO (owner, 27 December 2026): what we ship is made of
 * general blocks. A program that draws is a company's own; no release,
 * starter, module or product fixture of ours holds one. It reads the finished
 * designs, not the text of the source.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null;

/** Where in a design a program draws, or gives a picture. */
export function drawsIn(value: unknown): readonly string[] {
  const found: string[] = [];
  const waiting: { readonly at: string; readonly value: unknown }[] = [
    { at: '$', value },
  ];
  while (waiting.length) {
    const { at, value: one } = waiting.pop()!;
    // A design may stand in another as text (a recorded change, an artifact).
    if (
      typeof one === 'string' &&
      /"(?:draws|picture)"/u.test(one) &&
      /^\s*[[{]/u.test(one)
    ) {
      try {
        waiting.push({ at: `${at}(text)`, value: JSON.parse(one) as unknown });
      } catch {
        // No design.
      }
    }
    if (!isRow(one)) continue;
    if ('logicBlockId' in one) {
      const outputs = Array.isArray(one.outputs)
        ? (one.outputs as unknown[])
        : [];
      const looksUp = isRow(one.looksUp) ? one.looksUp : {};
      if (
        one.draws !== undefined ||
        outputs.some((port) => isRow(port) && port.type === 'picture') ||
        (isRow(looksUp.gives) && looksUp.gives.kind === 'picture')
      )
        found.push(`${at}: ${String(one.logicBlockId)}`);
    }
    for (const [key, entry] of Object.entries(one))
      waiting.push({ at: `${at}.${key}`, value: entry });
  }
  return found;
}

test('nothing we ship draws: every finished design of the product holds no program that gives a picture', () => {
  const files = execFileSync(
    'git',
    ['ls-files', '--', 'apps/**/*.json', 'packages/**/*.json', 'db/**/*.json'],
    { encoding: 'utf8' },
  )
    .split('\n')
    .filter(Boolean);
  assert.ok(files.includes('apps/web/release/app.authored.json'));
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    // Only a file that could hold one is taken apart.
    if (!/logicBlockId/u.test(text)) continue;
    assert.deepEqual(drawsIn(JSON.parse(text)), [], file);
  }
});

test('the signed-in server runs no drawing: it is given none until a company’s programs have a process without logins', () => {
  for (const file of execFileSync('git', ['ls-files', '--', 'apps/api/src'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter((one) => one.endsWith('.ts')))
    if (file !== 'apps/api/src/composition-root.ts')
      assert.doesNotMatch(
        readFileSync(file, 'utf8'),
        /drawingGateway|\bdrawings\b/u,
        `${file} runs a company's drawings`,
      );
  // The demo's own root names it once, for the local demo alone.
  const root = readFileSync('apps/api/src/composition-root.ts', 'utf8');
  const at = root.indexOf('drawings: runtime.drawings');
  assert.ok(at > 0 && at === root.lastIndexOf('drawings: runtime.drawings'));
  const block = root.lastIndexOf('...(', at);
  assert.match(
    root.slice(block, at),
    /^\.\.\.\(runtime\.identityMode === 'LOCAL_DEMO' && \{/u,
    'drawings run outside the local demo',
  );
});

test('a planted drawing is found, however it stands in the design', () => {
  const block = {
    logicBlockId: 'a-nice-yard',
    outputs: [{ key: 'yard', type: 'picture' }],
  };
  assert.equal(drawsIn({ logicBlocks: [block] }).length, 1);
  assert.equal(
    drawsIn({ logicBlocks: [{ logicBlockId: 'x', draws: {} }] }).length,
    1,
  );
  assert.equal(drawsIn({ payload: JSON.stringify({ block }) }).length, 1);
  assert.equal(
    drawsIn({ logicBlocks: [{ logicBlockId: 'x', outputs: [] }] }).length,
    0,
  );
});
