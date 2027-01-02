// CI-SPEED-4: the unit suite runs as parts (ci.yml `unit` matrix). The parts
// are generated: existing files stay put, a new file lands in the lightest
// part, and every discovered file runs in exactly one part.
import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  regenProducers,
  regenUnitCiMatrix,
} from '../../scripts/regen-shared.mjs';
import { reachabilityProducers } from '../helpers/reachability-producers.js';
import {
  ciPartNumbers,
  ESTIMATES,
  expandUnitPartStep,
  main,
  packParts,
  partLoad,
  partProblems,
  PART_ID,
  placeNewFiles,
  readEstimates,
} from '../../scripts/unit-parts.mjs';

const estimates = readEstimates(
  JSON.stringify({
    default: 5,
    files: {
      'a.test.ts': 40,
      'b.test.ts': 30,
      'c.test.ts': 20,
      'd.test.ts': 10,
    },
  }),
);

test('a new file lands in the lightest part and no existing file moves', () => {
  const parts = [['a.test.ts'], ['b.test.ts', 'c.test.ts']];
  // 40 against 50: the new file goes to part 1.
  assert.deepEqual(placeNewFiles(parts, ['n.test.ts'], estimates), [
    ['a.test.ts', 'n.test.ts'],
    ['b.test.ts', 'c.test.ts'],
  ]);
  // Several new files: longest first, each to the part lightest at that moment.
  assert.deepEqual(
    placeNewFiles([[], []], ['d.test.ts', 'c.test.ts', 'x.test.ts'], estimates),
    [['c.test.ts'], ['d.test.ts', 'x.test.ts']],
  );
  // Ties break on the part number, then the file name: same input, same parts.
  assert.deepEqual(
    placeNewFiles([[], []], ['y.test.ts', 'x.test.ts'], estimates),
    [['x.test.ts'], ['y.test.ts']],
  );
  assert.deepEqual(parts, [['a.test.ts'], ['b.test.ts', 'c.test.ts']]);
});

test('almost every unit file has a time of its own', () => {
  // BATCH-283: part 8 held 66 files without one, counted 10 s each, and ran
  // into its limit. Then: read the times of a full run into the file, --repack.
  const { seconds } = readEstimates(readFileSync(ESTIMATES, 'utf8'));
  const without = reachabilityProducers
    .filter(({ id }) => PART_ID.test(id))
    .flatMap(({ argv }) => argv)
    .filter((file) => !seconds.has(file));
  assert.ok(
    without.length <= 10,
    `${String(without.length)} unit files have no time in ${ESTIMATES}: ${without.join(', ')}`,
  );
});

test('a repack places every file exactly once, longest first, balanced', () => {
  const files = ['d.test.ts', 'c.test.ts', 'b.test.ts', 'a.test.ts'];
  const parts = packParts(files, 2, estimates);
  assert.deepEqual(parts, [
    ['a.test.ts', 'd.test.ts'],
    ['b.test.ts', 'c.test.ts'],
  ]);
  assert.deepEqual(partProblems(parts, files), []);
  assert.deepEqual(
    parts.map((part) => partLoad(part, estimates)),
    [50, 50],
  );
});

test('a file in no part, in two parts, or not discovered is named', () => {
  const discovered = ['a.test.ts', 'b.test.ts', 'c.test.ts'];
  assert.deepEqual(
    partProblems(
      [
        ['a.test.ts', 'b.test.ts'],
        ['b.test.ts', 'z.test.ts'],
      ],
      discovered,
    ),
    [
      'UNIT_PART_MISSING: c.test.ts runs in no unit part',
      'UNIT_PART_DUPLICATE: b.test.ts runs in unit parts 1, 2',
      'UNIT_PART_UNKNOWN: z.test.ts is not a discovered unit file',
    ],
  );
});

const HYGIENE = `const suiteDefinitions = [
  {
    discoveryPattern: 'test/unit/**/*.test.ts',
    expectedFiles: [],
    parts: ['test:unit:core:1', 'test:unit:core:2'],
    script: 'test:unit:core',
  },
] as const;
`;

const PRODUCERS = `export const reachabilityProducers = [
  nodeProducer('unit-1', 'unit', 'test:unit:core:1', [
    'test/unit/a.test.ts',
    'test/unit/gone.test.ts',
  ]),
  nodeProducer('unit-2', 'unit', 'test:unit:core:2', [
    'test/unit/b.test.ts',
    'test/unit/c.test.ts',
  ]),
] as const;
`;

test('regen keeps each unit file in its part, drops a deleted one and places a new one in the lightest part', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'unit-parts-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  for (const name of ['a', 'b', 'c', 'new'])
    write(`test/unit/${name}.test.ts`, '');
  write(
    'test/helpers/unit-part-seconds.json',
    JSON.stringify({
      default: 5,
      files: {
        'test/unit/a.test.ts': 10,
        'test/unit/b.test.ts': 30,
        'test/unit/c.test.ts': 30,
      },
    }),
  );
  const next = regenProducers(root, PRODUCERS, HYGIENE);
  assert.equal(
    next,
    PRODUCERS.replace(
      "    'test/unit/gone.test.ts',\n",
      "    'test/unit/new.test.ts',\n",
    ),
  );
  // The ci.yml matrix lists one part per unit-<n> producer.
  const workflow =
    'jobs:\n  unit:\n    strategy:\n      matrix:\n        part: [1]\n';
  const regenerated = regenUnitCiMatrix(workflow, next);
  assert.deepEqual(ciPartNumbers(regenerated), [1, 2]);
  assert.equal(regenUnitCiMatrix(regenerated, next), regenerated);
});

test('the generic unit-part step expands to one step per matrix part', () => {
  const workflow =
    '        part: [1, 2]\n' +
    '        run: corepack pnpm test:unit:core:${{ matrix.part }}\n';
  assert.equal(
    expandUnitPartStep(workflow),
    '        part: [1, 2]\n' +
      '        run: corepack pnpm test:unit:core:1\n' +
      '        run: corepack pnpm test:unit:core:2\n',
  );
  assert.throws(
    () =>
      expandUnitPartStep(
        '        run: corepack pnpm test:unit:core:${{ matrix.part }}\n',
      ),
    /no part matrix/u,
  );
});

test('an unknown argument is refused and writes nothing', async () => {
  assert.equal(await main(['--chek']), 2);
});

test('the renderer keeps the runner to itself, after a new test and after a repack', () => {
  const timed = 'test/unit/row-paper-share.test.ts';
  const files = ['a.test.ts', timed, 'b.test.ts', 'c.test.ts'];
  const parts = packParts(files, 3, estimates);
  assert.deepEqual(parts[2], [timed]);
  assert.deepEqual(partProblems(parts, files), []);
  const next = placeNewFiles(parts, ['d.test.ts'], estimates);
  assert.deepEqual(next[2], [timed]);
  assert.deepEqual(partProblems(next, [...files, 'd.test.ts']), []);
  assert.deepEqual(partProblems([files], files), [
    'UNIT_PART_SHARED: the timed renderer must run alone',
  ]);
  assert.throws(() => packParts(files, 1, estimates), /no unit part beside/u);
});
