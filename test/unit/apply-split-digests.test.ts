/**
 * APPLY-SPLIT: packages/customization/src/apply.ts was split into one module
 * per Customize member family (packages/customization/src/apply/) with no
 * behaviour change. This test pins, for every Customize test fixture, the
 * digest of the patched (authored) package and of its compiled release, as
 * measured on the tree BEFORE the split; the split commit passes it unchanged.
 *
 * The pins hold only for the first-party release they were measured on. When
 * apps/web/release/app.authored.json or app.compiled/ changes, the digests
 * legitimately move: the test then only checks that every fixture still
 * applies and compiles, and names the stale pins in a diagnostic. Re-measure
 * with UPDATE_APPLY_DIGESTS=1 to print fresh pins.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { canonicalize } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { inspectionChange } from '../fixtures/inspection-customization.js';
import {
  compileRental,
  patchedAuthored,
  rentalContractAuthored,
} from '../helpers/line-totals-fixture.js';
import {
  compileOpenItems,
  openItemAuthored,
} from '../helpers/open-item-fixture.js';
import {
  compileRoleBinding,
  roleBindingAuthored,
} from '../helpers/role-binding-fixture.js';

const sha = (bytes: string | Buffer): string =>
  createHash('sha256').update(bytes).digest('hex');

/** Exact bytes, in insertion order; binary and collection values spelled out. */
const serialize = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) => {
    if (v instanceof Uint8Array)
      return { bytes: Buffer.from(v).toString('hex') };
    if (v instanceof Map) return { map: [...v.entries()] };
    if (v instanceof Set) return { set: [...v] };
    if (typeof v === 'bigint') return { bigint: v.toString() };
    return v;
  });

/** The first-party release the pins below were measured on. */
const PINNED_RELEASE = {
  authored: '48a6590aa5c7730db252d2cb0ca72aee2f885740cf8b2092e9e299495e78de47',
  compiled: '77a27ee4a0007dd16daa72cdf0f8a77de1039e449ef77bb5d4d40d13722e0a5c',
};

/** fixture -> [authored digest, compiled digest]; one line per fixture. */
const PINS: Record<string, readonly [string, string]> = {
  'cli example equipment': [
    '26c4dd38248c4bbf729627d4a5070cc5a1c654fa2e2d9962bcc6a114cd9e48bd',
    '7b50a2ce154614f3b5626c89986efe3c35da94f506013d0b69805dd6de7e5bc3',
  ],
  'goods receipt inspection': [
    'a9f3d9e9aa87b91169452bbc21ece6d674641aa0da4e301625bf6b49be4f3b7f',
    '5a4066ad8dff3083bdbd3ff732ac314a70cab00f91842d38f1c3dc9c31b02946',
  ],
  'line totals, company owned': [
    '7a03ef6fde9a7b55c7d7029bc877f3afc946dcd6692c9a6e5543ac272e888897',
    '607bec69be5fe5ea5367cb15b4a84ab5b99a1b85730808f06bef2472f1dfb163',
  ],
  'line totals, shared': [
    'c791ed20cc1258e497615853f4806c39958650f64ea821acd58e396fcf973743',
    '09418209576385bf816f8b1f350cface8faabb4cf7c4fd5fa623b87ba09a494b',
  ],
  'open items': [
    '15f2db28395b45b60506333da1c1bf422240ced38f48ed90c03d3a675892add4',
    '53aed3a246575c284b18d8fa1558f43047ba9407453c90032ee2aa1b0c14a8d9',
  ],
  'role binding': [
    'a949a8073a20e6da28163a9f08e908762fae5281c4a19f0d823c78681526b364',
    'a02802d672ca27c50b38cb5fbf06a18f5470d5119667b9bbd265dcadb6739f02',
  ],
};

type Authored = Record<string, unknown>;
type Fixture = () => { authored: Authored; compiled: unknown };

function applied(patches: readonly unknown[]): {
  authored: Authored;
  bindings: readonly unknown[];
} {
  const base = JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Authored;
  const result = customization.applyCustomizationPatches(
    base,
    patches.map((patch) => customization.CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return { authored: result.authored, bindings: result.permissionBindings };
}

function compiledDigest(result: { status: string }): unknown {
  assert.equal(result.status, 'compiled', JSON.stringify(result));
  return result;
}

const FIXTURES: Record<string, Fixture> = {
  'cli example equipment': () => {
    const equipment = JSON.parse(
      readFileSync(resolve('apps/api/scripts/examples/equipment.json'), 'utf8'),
    ) as unknown;
    const { authored, bindings } = applied([equipment]);
    return {
      authored,
      compiled: compiledDigest(compileRoleBinding(authored, bindings)),
    };
  },
  'goods receipt inspection': () => {
    const { authored, bindings } = applied([inspectionChange]);
    return {
      authored,
      compiled: compiledDigest(compileRoleBinding(authored, bindings)),
    };
  },
  'line totals, company owned': () => {
    const authored = rentalContractAuthored();
    return {
      authored: patchedAuthored(),
      compiled: compiledDigest(compileRental(authored)),
    };
  },
  'line totals, shared': () => {
    const authored = rentalContractAuthored({ shared: true });
    return {
      authored: patchedAuthored(true),
      compiled: compiledDigest(compileRental(authored)),
    };
  },
  'open items': () => {
    const { authored, bindings } = openItemAuthored();
    return {
      authored,
      compiled: compiledDigest(compileOpenItems(authored, bindings)),
    };
  },
  'role binding': () => {
    const { authored, bindings } = roleBindingAuthored();
    return {
      authored,
      compiled: compiledDigest(compileRoleBinding(authored, bindings)),
    };
  },
};

test('APPLY-SPLIT: every Customize fixture applies and compiles to its pre-split bytes', (t) => {
  const release = {
    authored: sha(readFileSync(resolve('apps/web/release/app.authored.json'))),
    compiled: sha(
      // The index names every recorded release by the digest of its bytes.
      readFileSync(resolve('apps/web/release/app.compiled/index.json')),
    ),
  };
  const measured: Record<string, readonly [string, string]> = {};
  for (const [name, fixture] of Object.entries(FIXTURES)) {
    const { authored, compiled } = fixture();
    measured[name] = [sha(canonicalize(authored)), sha(serialize(compiled))];
  }
  if (process.env.UPDATE_APPLY_DIGESTS) {
    console.log(JSON.stringify({ release, measured }, null, 2));
    return;
  }
  if (
    release.authored !== PINNED_RELEASE.authored ||
    release.compiled !== PINNED_RELEASE.compiled
  ) {
    t.diagnostic(
      'APPLY-SPLIT pins were measured on another first-party release; only apply and compile were checked',
    );
    return;
  }
  assert.deepEqual(measured, PINS);
});
