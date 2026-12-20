// postgres-suite: postgres-135 (estimate 420 s)
// STORAGE-RETIRE-2 (review M2): the cost of accounting abandoned changes,
// measured on the REAL first-party application, inside the storage lock.
// A `prepare` holds the one storage advisory lock from its first statement to
// its commit, so its wall time is the time the lock is held.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import { provisionInventoryScope } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { RECEIVING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/receiving-capability-executor.js';
import { PostgresReleaseVerificationService } from '../../packages/postgres-provider/src/release-verification-service.js';
import {
  type Harness,
  type Staged,
  emptyModuleDefinition,
  expire,
  goLive,
  prepare,
  stage,
  withHarness,
} from '../helpers/module-storage-retire-harness.js';

/** The first-party application with one more optional text field, the way
 *  Customize adds one, on the record type of its first optional text field. */
function withExtraField(
  base: Record<string, unknown>,
  index: number,
): Record<string, unknown> {
  const definition = structuredClone(base) as {
    fields: Array<Record<string, unknown>>;
  } & Record<string, unknown>;
  const model = definition.fields.find(
    (field) =>
      (field.fieldType as { kind: string }).kind === 'textFieldType' &&
      field.presence === 'optional',
  )!;
  definition.fields.push({
    ...structuredClone(model),
    fieldId: `${String(model.fieldId)}_abandoned_${String(index)}`,
    label: `Abandoned ${String(index)}`,
    orderKey: 10_000 + index,
  });
  return definition;
}

async function timed(body: () => Promise<unknown>): Promise<number> {
  const started = performance.now();
  await body();
  return performance.now() - started;
}

test('abandoned changes on the first-party application cost each check a near-constant amount', async () => {
  await withHarness('retired-cost-first-party', async (harness: Harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);
    // The first-party application seeds its company from the inventory
    // scope; the activation reconciles the recorded root.
    await provisionInventoryScope(
      harness.admin,
      {
        environmentId: harness.context.environmentId,
        principalId: harness.context.principalId,
        tenantId: harness.context.tenantId,
      } as Parameters<typeof provisionInventoryScope>[1],
      '0'.repeat(64),
      COMPOSED_APPLICATION_INVENTORY_SCOPE,
    );
    const base = composedApplicationDefinition();
    const live = await stage(harness, base, empty.compiled);
    await prepare(harness, live);
    await goLive(
      harness,
      live,
      new PostgresReleaseVerificationService(
        harness.runtime,
        INVENTORY_PROVIDER_ERROR_MAPPINGS,
        [
          INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
          RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
        ],
      ),
    );

    let abandoned = 0;
    const abandon = async (count: number) => {
      for (let step = 0; step < count; step += 1) {
        const staged = await stage(
          harness,
          withExtraField(base, abandoned),
          live.compiled,
        );
        const generation = await prepare(harness, staged);
        if (abandoned % 2 === 0) await expire(harness, generation);
        abandoned += 1;
      }
    };
    // One candidate per measurement point: a prepare (lock held throughout)
    // and the live check, each the best of two to drop warm-up noise.
    const measure = async (label: string) => {
      const candidates: Staged[] = [];
      for (let run = 0; run < 2; run += 1) {
        candidates.push(
          await stage(
            harness,
            withExtraField(base, 100_000 + abandoned * 2 + run),
            live.compiled,
          ),
        );
      }
      const prepares: number[] = [];
      for (const candidate of candidates) {
        let generation = '';
        prepares.push(
          await timed(async () => {
            generation = await prepare(harness, candidate);
          }),
        );
        await expire(harness, generation);
        abandoned += 1;
      }
      const checks: number[] = [];
      for (let run = 0; run < 2; run += 1) {
        checks.push(
          await timed(async () => {
            assert.deepEqual(
              (await harness.materializer.verifyLiveCatalog(harness.context))
                .drift,
              [],
            );
          }),
        );
      }
      const result = {
        abandoned: abandoned - 2,
        check: Math.min(...checks),
        label,
        prepare: Math.min(...prepares),
      };
      console.log(
        `STORAGE-RETIRE-2 first-party cost (${label}): ${String(result.abandoned)} abandoned, prepare ${result.prepare.toFixed(0)} ms (storage lock held), live check ${result.check.toFixed(0)} ms`,
      );
      return result;
    };
    const none = await measure('baseline');
    await abandon(10 - abandoned);
    const ten = await measure('ten');
    await abandon(100 - abandoned);
    const hundred = await measure('hundred');
    // Near constant: one hundred abandoned changes add a bounded share of the
    // baseline, not a multiple of it. A typical-run guard, not a benchmark.
    assert.ok(
      hundred.prepare < none.prepare * 3 + 2_000,
      JSON.stringify({ hundred, none, ten }),
    );
    // The lock budget a writer can wait (5 s x 5 retries) is never in reach.
    assert.ok(hundred.prepare < 10_000, JSON.stringify(hundred));
  });
});
