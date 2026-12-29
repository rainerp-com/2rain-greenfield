/**
 * COMPILE-PERF-3: the combined rental + repair + distribution application
 * (the rental discovery chain followed by the distribution discovery chain,
 * 63 changes, `test/fixtures/compile-perf/combined-rental-distribution.chain.json`)
 * on the shipped base: 71 record types, 431 fields, 218 screens, 389
 * operations, 323 queries, 433 permissions.
 *
 * - Cold, the whole chain compiles in ONE isolated request, inside the
 *   worker's unchanged 90 s wall clock and 1 GB heap.
 * - Every step's release, diff and rendering are the reference path's bytes.
 * - An added change goes to the worker alone: the step cache answers every
 *   recorded step by the digest of its inputs, and the worker compiles only
 *   the new one from the last recorded release.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { serialize } from 'node:v8';

import { assertEveryStepSameAsReferencePath } from '../helpers/compile-step-identity.js';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  applyCustomizationPatches,
  compileInSandbox,
  compileInSandboxWithStepCache,
  createSandboxStepCache,
  CustomizationPatchSchema,
  serializeRelease,
  type SandboxRequest,
  type SandboxStep,
} from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
  string,
  unknown
>;
const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
const chain = (
  JSON.parse(
    readFileSync(
      resolve(
        'test/fixtures/compile-perf/combined-rental-distribution.chain.json',
      ),
      'utf8',
    ),
  ) as { chain: unknown[] }
).chain.map((change) => CustomizationPatchSchema.parse(change));
const request: SandboxRequest = {
  acknowledgement,
  base,
  chain,
  tip: serializeRelease(tip),
};

test('COMPILE-PERF-3: the combined rental, repair and distribution application', async (t) => {
  await t.test('the chain builds the 71-record-type application', () => {
    const applied = applyCustomizationPatches(base, chain, undefined, true);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    if (applied.status !== 'applied') return;
    const count = (key: string) =>
      (applied.authored[key] as unknown[] | undefined)?.length;
    assert.deepEqual(
      [
        'entities',
        'fields',
        'surfaces',
        'operations',
        'queries',
        'permissions',
      ].map(count),
      // FIXED-ASSETS-WIRING-1: four Tasks and three permissions in the base.
      // SUPPLIER-RETURN-1: goods_receipt_return and its own permission.
      // LOT-SERIAL-2: Tracking on Item, the number on the movement, on four
      // supplied stock lines and on a hold, and on the chain's own slip line.
      [71, 441, 218, 389, 323, 433],
    );
  });

  const cache = createSandboxStepCache(256);
  let steps: readonly SandboxStep[] = [];
  await t.test(
    'cold, every step compiles in one isolated request within the unchanged product limits',
    async () => {
      const started = performance.now();
      const response = await compileInSandboxWithStepCache(request, cache);
      t.diagnostic(
        `cold whole chain: ${((performance.now() - started) / 1000).toFixed(1)} s`,
      );
      assert.equal(
        response.status,
        'compiled',
        response.status === 'compiled'
          ? ''
          : JSON.stringify(response).slice(0, 2000),
      );
      if (response.status === 'compiled') steps = response.steps;
      assert.equal(steps.length, chain.length);
    },
  );

  await t.test(
    'every step gives the same bytes on the reference path',
    async () => {
      assert.equal(steps.length, chain.length);
      await assertEveryStepSameAsReferencePath(request, steps);
    },
  );

  await t.test(
    'an added change compiles only itself, from the last recorded release',
    async () => {
      assert.equal(steps.length, chain.length);
      const added = CustomizationPatchSchema.parse({
        kind: 'addField',
        entity: 'northstar.app:entity.custom_equipment',
        field: { label: 'Added remark', type: 'text' },
        screens: 'record',
      });
      const sent: SandboxRequest[] = [];
      const started = performance.now();
      const response = await compileInSandboxWithStepCache(
        { ...request, chain: [...chain, added] },
        cache,
        {},
        (forwarded, options) => {
          sent.push(forwarded);
          return compileInSandbox(forwarded, options);
        },
      );
      t.diagnostic(
        `added change: ${((performance.now() - started) / 1000).toFixed(1)} s`,
      );
      assert.equal(
        response.status,
        'compiled',
        response.status === 'compiled'
          ? ''
          : JSON.stringify(response).slice(0, 2000),
      );
      assert.equal(sent.length, 1);
      assert.equal(sent[0]!.startAt, chain.length);
      assert.equal(sent[0]!.tip, steps.at(-1)!.release);
      if (response.status === 'compiled') {
        assert.equal(response.steps.length, chain.length + 1);
        // APP-SIZE-1: steps are kept packed, so one from before is not the
        // same object any more; it is the same to the byte, and the one
        // request above says that none of them was compiled again.
        response.steps
          .slice(0, chain.length)
          .forEach((step, index) =>
            assert.ok(
              serialize(step).equals(serialize(steps[index])),
              `step ${String(index)} is not the one that was kept`,
            ),
          );
      }
    },
  );
});
