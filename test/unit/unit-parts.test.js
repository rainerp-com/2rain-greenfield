"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// CI-SPEED-4: the unit suite runs as parts (ci.yml `unit` matrix). The parts
// are generated: existing files stay put, a new file lands in the lightest
// part, and every discovered file runs in exactly one part.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const regen_shared_mjs_1 = require("../../scripts/regen-shared.mjs");
const reachability_producers_js_1 = require("../helpers/reachability-producers.js");
const unit_parts_mjs_1 = require("../../scripts/unit-parts.mjs");
const estimates = (0, unit_parts_mjs_1.readEstimates)(JSON.stringify({
    default: 5,
    files: {
        'a.test.ts': 40,
        'b.test.ts': 30,
        'c.test.ts': 20,
        'd.test.ts': 10,
    },
}));
(0, node_test_1.default)('a new file lands in the lightest part and no existing file moves', () => {
    const parts = [['a.test.ts'], ['b.test.ts', 'c.test.ts']];
    // 40 against 50: the new file goes to part 1.
    strict_1.default.deepEqual((0, unit_parts_mjs_1.placeNewFiles)(parts, ['n.test.ts'], estimates), [
        ['a.test.ts', 'n.test.ts'],
        ['b.test.ts', 'c.test.ts'],
    ]);
    // Several new files: longest first, each to the part lightest at that moment.
    strict_1.default.deepEqual((0, unit_parts_mjs_1.placeNewFiles)([[], []], ['d.test.ts', 'c.test.ts', 'x.test.ts'], estimates), [['c.test.ts'], ['d.test.ts', 'x.test.ts']]);
    // Ties break on the part number, then the file name: same input, same parts.
    strict_1.default.deepEqual((0, unit_parts_mjs_1.placeNewFiles)([[], []], ['y.test.ts', 'x.test.ts'], estimates), [['x.test.ts'], ['y.test.ts']]);
    strict_1.default.deepEqual(parts, [['a.test.ts'], ['b.test.ts', 'c.test.ts']]);
});
(0, node_test_1.default)('almost every unit file has a time of its own', () => {
    // BATCH-283: part 8 held 66 files without one, counted 10 s each, and ran
    // into its limit. Then: read the times of a full run into the file, --repack.
    const { seconds } = (0, unit_parts_mjs_1.readEstimates)((0, node_fs_1.readFileSync)(unit_parts_mjs_1.ESTIMATES, 'utf8'));
    const without = reachability_producers_js_1.reachabilityProducers
        .filter(({ id }) => unit_parts_mjs_1.PART_ID.test(id))
        .flatMap(({ argv }) => argv)
        .filter((file) => !seconds.has(file));
    strict_1.default.ok(without.length <= 10, `${String(without.length)} unit files have no time in ${unit_parts_mjs_1.ESTIMATES}: ${without.join(', ')}`);
});
(0, node_test_1.default)('a repack places every file exactly once, longest first, balanced', () => {
    const files = ['d.test.ts', 'c.test.ts', 'b.test.ts', 'a.test.ts'];
    const parts = (0, unit_parts_mjs_1.packParts)(files, 2, estimates);
    strict_1.default.deepEqual(parts, [
        ['a.test.ts', 'd.test.ts'],
        ['b.test.ts', 'c.test.ts'],
    ]);
    strict_1.default.deepEqual((0, unit_parts_mjs_1.partProblems)(parts, files), []);
    strict_1.default.deepEqual(parts.map((part) => (0, unit_parts_mjs_1.partLoad)(part, estimates)), [50, 50]);
});
(0, node_test_1.default)('a file in no part, in two parts, or not discovered is named', () => {
    const discovered = ['a.test.ts', 'b.test.ts', 'c.test.ts'];
    strict_1.default.deepEqual((0, unit_parts_mjs_1.partProblems)([
        ['a.test.ts', 'b.test.ts'],
        ['b.test.ts', 'z.test.ts'],
    ], discovered), [
        'UNIT_PART_MISSING: c.test.ts runs in no unit part',
        'UNIT_PART_DUPLICATE: b.test.ts runs in unit parts 1, 2',
        'UNIT_PART_UNKNOWN: z.test.ts is not a discovered unit file',
    ]);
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
(0, node_test_1.default)('regen keeps each unit file in its part, drops a deleted one and places a new one in the lightest part', (t) => {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'unit-parts-'));
    t.after(() => (0, node_fs_1.rmSync)(root, { recursive: true, force: true }));
    const write = (path, text) => {
        (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)((0, node_path_1.join)(root, path)), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(root, path), text);
    };
    for (const name of ['a', 'b', 'c', 'new'])
        write(`test/unit/${name}.test.ts`, '');
    write('test/helpers/unit-part-seconds.json', JSON.stringify({
        default: 5,
        files: {
            'test/unit/a.test.ts': 10,
            'test/unit/b.test.ts': 30,
            'test/unit/c.test.ts': 30,
        },
    }));
    const next = (0, regen_shared_mjs_1.regenProducers)(root, PRODUCERS, HYGIENE);
    strict_1.default.equal(next, PRODUCERS.replace("    'test/unit/gone.test.ts',\n", "    'test/unit/new.test.ts',\n"));
    // The ci.yml matrix lists one part per unit-<n> producer.
    const workflow = 'jobs:\n  unit:\n    strategy:\n      matrix:\n        part: [1]\n';
    const regenerated = (0, regen_shared_mjs_1.regenUnitCiMatrix)(workflow, next);
    strict_1.default.deepEqual((0, unit_parts_mjs_1.ciPartNumbers)(regenerated), [1, 2]);
    strict_1.default.equal((0, regen_shared_mjs_1.regenUnitCiMatrix)(regenerated, next), regenerated);
});
(0, node_test_1.default)('the generic unit-part step expands to one step per matrix part', () => {
    const workflow = '        part: [1, 2]\n' +
        '        run: corepack pnpm test:unit:core:${{ matrix.part }}\n';
    strict_1.default.equal((0, unit_parts_mjs_1.expandUnitPartStep)(workflow), '        part: [1, 2]\n' +
        '        run: corepack pnpm test:unit:core:1\n' +
        '        run: corepack pnpm test:unit:core:2\n');
    strict_1.default.throws(() => (0, unit_parts_mjs_1.expandUnitPartStep)('        run: corepack pnpm test:unit:core:${{ matrix.part }}\n'), /no part matrix/u);
});
(0, node_test_1.default)('an unknown argument is refused and writes nothing', async () => {
    strict_1.default.equal(await (0, unit_parts_mjs_1.main)(['--chek']), 2);
});
