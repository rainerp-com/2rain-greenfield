// P2P-2 PROGRESS-CHAIN: binder, rung and the unchanged X31 catalog.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  bindProgress,
  canonicalize,
  normalizeApplicationPackage,
  progressReaderProblem,
  PROGRESS_OPERATION_READER,
} from '../../packages/canonical-model/src/index.js';
import {
  declaresProgressChain,
  PROGRESS_CHAIN_OPERATION_READER,
} from '../../packages/canonical-model/src/progress.js';
import { OPERATION_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  customPermissionBindings,
} from '../../packages/customization/src/index.js';
import { withoutStatedTotal } from '../helpers/without-stated-total.js';
import { withoutCapabilityMoves } from '../helpers/without-capability-moves.js';
import {
  compileRental,
  type Authored,
} from '../helpers/line-totals-fixture.js';
import { progressFixture } from '../fixtures/progress-quantity.js';
import {
  FABRICATOR_CHAIN,
  local,
  progressChainFixture,
  SALES_CHAIN,
} from '../fixtures/progress-chain.js';

const refusal = (authored: Authored) => {
  const bound = bindProgress(normalizeApplicationPackage(authored));
  return bound.status === 'refused' ? bound.message : 'bound';
};

test('a chained cap and a reduce link bind on two unrelated declared chains', () => {
  for (const names of [SALES_CHAIN, FABRICATOR_CHAIN]) {
    const authored = progressChainFixture(names);
    assert.equal(declaresProgressChain(authored), true);
    const revision = normalizeApplicationPackage(authored);
    assert.equal(progressReaderProblem(revision), undefined);
    const bound = bindProgress(revision);
    assert.ok(bound.status === 'bound', JSON.stringify(bound));
    const applied = [...bound.operations.values()].flatMap((b) =>
      b.action === 'apply' ? b.links : [],
    );
    assert.deepEqual(
      applied
        .map(({ link, measure }) => [link.kind ?? 'consume', measure.cap.kind])
        .sort(),
      [
        ['consume', 'link'],
        ['consume', 'link'],
        ['consume', 'storedField'],
        ['reduce', 'link'],
        ['reduce', 'storedField'],
      ],
    );
    // Every source line writer is fenced by all three measures.
    for (const block of bound.operations.values())
      if (block.action === 'floor') assert.equal(block.measures.length, 3);
  }
});

// The chain fixture with customer patches applied (the progress blocks kept).
const patched = (patches: unknown[]) => {
  const result = applyCustomizationPatches(
    progressChainFixture(),
    patches.map((p) => CustomizationPatchSchema.parse(p)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
};
const app = (kind: string, name: string) =>
  'northstar.app:' + kind + '.' + name;

test('a chained cap refuses a link of another source line or unit by name', () => {
  const message =
    'A chained cap requires consuming links of another measure on the same source line and unit.';
  // `returned` moves to a second source line, with its own stored cap; the
  // give-back link reads it. `billed` still names give-back in reduceLinkIds.
  const spare = local('Spare order');
  const giveBack = local(SALES_CHAIN.giveBack);
  const otherLine = patched([
    {
      kind: 'addRecordType',
      label: 'Spare order',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLineTable',
      entity: app('entity', spare),
      label: 'Lines',
      fields: [
        { label: 'Hours', type: 'decimal', scale: 2 },
        { label: 'Unit', type: 'text' },
      ],
    },
    {
      kind: 'addLink',
      entity: app('entity', giveBack + '_lines'),
      target: app('entity', spare + '_lines'),
      label: 'Spare authority',
      required: true,
    },
  ]);
  const returned = otherLine.progressMeasures[1];
  Object.assign(returned, {
    sourceLineType: app('entity', spare + '_lines'),
    sourceParentRelation: app('relation', spare + '_lines_parent'),
    unitField: app('field', spare + '_lines_unit'),
    cap: { kind: 'storedField', fieldId: app('field', spare + '_lines_hours') },
  });
  otherLine.progressLinks[1].sourceRelation = app(
    'relation',
    giveBack + '_lines_spare_authority',
  );
  // Without the cap that names it, the moved measure binds on its own line.
  const alone = structuredClone(otherLine);
  alone.progressMeasures[2].cap.reduceLinkIds = undefined;
  delete alone.progressMeasures[2].cap.reduceLinkIds;
  assert.equal(refusal(alone), 'bound');
  assert.equal(refusal(otherLine), message, 'another source line');
  // `received` keeps its line but reads its unit from another stored field.
  const source = local(SALES_CHAIN.source);
  const otherUnit = patched([
    {
      kind: 'addField',
      entity: app('entity', source + '_lines'),
      field: { label: 'Pack unit', type: 'text' },
    },
  ]);
  otherUnit.progressMeasures[0].unitField = app(
    'field',
    source + '_lines_pack_unit',
  );
  assert.equal(refusal(otherUnit), message, 'another unit');
});

test('a chained cap refuses a reduce link, its own link, an unknown link, a repeat and a cycle by name', () => {
  const variants: [string, (a: Authored) => void, string][] = [
    [
      'reduce link in a cap',
      (a) => {
        a.progressMeasures[2].cap.linkIds = [a.progressLinks[3].id];
      },
      'A chained cap requires consuming links of another measure on the same source line and unit.',
    ],
    [
      'own link',
      (a) => {
        a.progressMeasures[2].cap.linkIds = [a.progressLinks[2].id];
      },
      'A chained cap requires consuming links of another measure on the same source line and unit.',
    ],
    [
      'unknown link',
      (a) => {
        a.progressMeasures[2].cap.linkIds = ['northstar.app:link.nowhere'];
      },
      'A chained cap requires consuming links of another measure on the same source line and unit.',
    ],
    [
      'repeat',
      (a) => {
        a.progressMeasures[2].cap.reduceLinkIds = [
          a.progressMeasures[2].cap.linkIds[0],
        ];
      },
      'A chained cap names each link once.',
    ],
    [
      'cycle',
      (a) => {
        a.progressMeasures[1].cap.linkIds = [a.progressLinks[2].id];
      },
      'A chained cap cannot depend on itself.',
    ],
  ];
  assert.equal(refusal(progressChainFixture()), 'bound');
  for (const [name, mutate, message] of variants) {
    const authored = progressChainFixture();
    mutate(authored);
    assert.equal(refusal(authored), message, name);
  }
});

test('a chain release asks for the chain rung; an X31 release keeps its rung and catalog bytes', () => {
  assert.equal(
    OPERATION_READER_RUNGS.PROGRESS_CHAIN_OPERATION_READER,
    PROGRESS_CHAIN_OPERATION_READER,
  );
  const compile = (authored: Authored) => {
    const trimmed = withoutCapabilityMoves(withoutStatedTotal(authored));
    const result = compileRental(trimmed, customPermissionBindings(trimmed));
    assert.ok(
      result.status === 'compiled',
      JSON.stringify(result.status === 'failed' && result),
    );
    return result.bundle.releaseManifest.projections.find((p) =>
      p.familyId.endsWith('.operation-catalog'),
    )!;
  };
  // An older runtime reads at most the rung below; it refuses this catalog.
  assert.equal(
    compile(progressChainFixture()).requiredRuntimeCapability.minimumVersion,
    PROGRESS_CHAIN_OPERATION_READER,
  );
  const x31 = progressFixture();
  assert.equal(declaresProgressChain(x31), false);
  assert.equal(
    compile(x31).requiredRuntimeCapability.minimumVersion,
    PROGRESS_OPERATION_READER,
  );
  // The X31 binding, byte for byte as on the base (origin/packet/TRAIN-3).
  const bound = bindProgress(normalizeApplicationPackage(x31));
  assert.ok(bound.status === 'bound');
  assert.equal(
    createHash('sha256')
      .update(canonicalize([...bound.operations].sort()))
      .digest('hex'),
    X31_BINDING_DIGEST,
  );
});

// Measured on the base, origin/packet/TRAIN-3 5ea65f0fd, before this packet
// (re-measured there in the P2P-2 fix round).
const X31_BINDING_DIGEST =
  '31046d0b318dadf8ab5793d1c47072b769a7e63d57eb2cb94e1fda4b5fd538c8';
