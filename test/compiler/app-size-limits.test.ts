/**
 * APP-SIZE-1, cure 4: 150 record types of a company's own in one application,
 * and the byte limit as high as the cap on compiled output (16,777,216, in
 * every release's digest) allows for what an owner can build.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  parseNormalizedApplicationPackageJson,
  STRUCTURAL_LIMITS_V0,
} from '../../packages/canonical-model/src/index.js';
import { DEFAULT_COMPILER_LIMITS } from '../../packages/compiler/src/index.js';
import {
  compileCustomizationCandidate,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { acknowledgement, base, tip } from '../helpers/combined-business.js';
import { DENSE, EVERYDAY, largeCompany } from '../helpers/large-company.js';

/** The design made live by its last change, as the isolated worker compiles it. */
function live(chain: readonly CustomizationPatch[]) {
  const compile = (upTo: number, parent: typeof tip) => {
    const made = compileCustomizationCandidate({
      acknowledgement,
      base,
      chain: chain.slice(0, upTo),
      parent,
      sandbox: {
        kind: 'processIsolatedCompile',
        heapLimitBytes: 2 * 1024 * 1024 * 1024,
        wallClockLimitMilliseconds: 120_000,
      },
    });
    assert.ok(
      made.status === 'compiled',
      `not compiled: ${'message' in made ? made.message : made.status}`,
    );
    return made;
  };
  const made = compile(
    chain.length,
    chain.length > 1 ? compile(chain.length - 1, tip) : tip,
  );
  return {
    design: made.normalizedDefinitionBytes,
    output: made.compiled.bundle.artifacts.reduce(
      (sum, { canonicalBytes }) => sum + canonicalBytes.byteLength,
      0,
    ),
  };
}

test('150 record types of its own, in the everyday mix, fit in one application', () => {
  const { changes } = largeCompany(150, EVERYDAY);
  const { design, output } = live(changes.map(({ patch }) => patch));
  const definition = parseNormalizedApplicationPackageJson(design);
  assert.equal(
    definition.entities.filter(({ entityId }) =>
      entityId.includes(':entity.custom_'),
    ).length,
    150,
  );
  console.log(
    `app-size-limits: design=${String(design.byteLength)} output=${String(output)} actions=${String(definition.operations.length)} pages=${String(definition.surfaces.length)}`,
  );
  // As large as the company it stands for: 7.6 MB, 1,157 actions, 576 pages.
  assert.ok(design.byteLength > 7_500_000, String(design.byteLength));
  assert.ok(definition.operations.length >= 1_100);
  assert.ok(definition.surfaces.length >= 570);
  assert.ok(output < DEFAULT_COMPILER_LIMITS.maximumOutputBytes);
});

test('the largest design an owner’s densest record types make compiles within the cap on output', () => {
  const maximum = STRUCTURAL_LIMITS_V0.maximumNormalizedBytes;
  assert.equal(maximum, 7_667_712);
  assert.equal(DEFAULT_COMPILER_LIMITS.maximumOutputBytes, 16_777_216);
  const { changes } = largeCompany(89, DENSE);
  const { design, output } = live(changes.map(({ patch }) => patch));
  console.log(
    `app-size-limits: design=${String(design.byteLength)} output=${String(output)}`,
  );
  // One more of these types would not fit any more.
  assert.ok(design.byteLength > maximum - 70_000, String(design.byteLength));
  assert.ok(output <= DEFAULT_COMPILER_LIMITS.maximumOutputBytes);
});
