// postgres-suite: postgres-167 (estimate 600 s)
/**
 * PUBLISH-RETRY-1, second review round (H3), on the combined rental, repair
 * and distribution business (its whole chain installed) with one more change
 * through Customize: a record type with a line table and a total over its
 * lines (a count). The combined chain itself has no stored total over lines;
 * this change gives it one. The check of that change is killed after its
 * scenarios: its probe header's stored total was refreshed by its probe
 * line's write, filed in the line's change document, so the header's row
 * revision is ahead of its own last change document though nobody touched it
 * (the recovery's archive of the line does the same to the header before the
 * header's turn). The retry of the same change archives every leftover and is
 * approved; nothing is left live.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  combinedBatches,
  withCombinedBusiness,
} from '../helpers/combined-business-world.js';
import {
  archivedAheadOfChangeDocuments,
  archivedOlder,
  killChild,
  liveSince,
  now,
  revisionAheadOfChangeDocuments,
  totalledOrderChange,
} from '../helpers/verification-retry.js';

async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await run());
  } catch (error) {
    return `threw: ${String((error as Error)?.message ?? error)}`;
  }
}

test(
  'a killed check on the combined business, whose probe header carries a total over its lines, is approved on the retry',
  { timeout: 1_200_000 },
  async () => {
    const label = 'retry-totalled';
    const installed = combinedBatches().length;
    const { order, change: totalled } = totalledOrderChange();
    await withCombinedBusiness(
      label,
      { from: installed, to: installed },
      async (w) => {
        const { pool } = w.database;
        const opened = await openCustomizeService({
          databaseUrl: w.databaseUrl,
          tenantSlug: label,
          compiledApplication: installableRelease(
            combinedBatches().slice(0, installed),
          ),
        });
        const draft = async (change: unknown, how: 'declarativeEditor') => {
          const drafted = await opened.service.draft(
            change as Parameters<typeof opened.service.draft>[0],
            how,
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          return (drafted as { patchId: string }).patchId;
        };
        try {
          // The totalled record type goes live first (checked, approved and
          // activated on empty tables).
          const live = await draft(totalled, 'declarativeEditor');
          await opened.service.approve(live);
          const activated = await opened.service.activate(live);
          assert.equal(
            activated.status,
            'activated',
            JSON.stringify(activated).slice(0, 800),
          );
          // The check of the next change (it probes every record type,
          // the totalled one too) is killed after its scenarios.
          const patchId = await draft(
            {
              kind: 'arrangeLayout',
              surface: 'northstar.app:surface.item_list',
              relabel: [
                { field: 'northstar.app:field.item_name', label: 'Name H3' },
              ],
            },
            'declarativeEditor',
          );
          const from = await now(pool);
          const killed = await killChild({
            run: 'approve',
            databaseUrl: w.databaseUrl,
            slug: label,
            patchId,
            killAt: 'beforeCleanup',
            combined: installed,
          });
          assert.equal(
            killed.signal,
            'SIGKILL',
            `the child was not killed: ${killed.output.slice(-800)}`,
          );
          const leftovers = await liveSince(pool, from);
          const ahead = await revisionAheadOfChangeDocuments(pool, leftovers);
          console.log(
            `${label} killed ${JSON.stringify({ leftovers: leftovers.length, ahead: ahead.slice(0, 10), aheadCount: ahead.length })}`,
          );
          assert.ok(leftovers.length > 100, 'the kill left too little live');
          assert.ok(
            leftovers.some((key) => key.endsWith(` of ${order}`)),
            'precondition: no probe header of the totalled record type was left live',
          );
          const retryAt = await now(pool);
          const retried = await outcome(() => opened.service.approve(patchId));
          console.log(
            `${label} retried ${retried.slice(0, 600)} ${retried.slice(-300)}`,
          );
          assert.match(
            retried,
            /"status":"approved"/u,
            `a killed check whose probe header carries a total over its lines is not approved on the retry: ${retried.slice(0, 800)}`,
          );
          assert.deepEqual(
            await liveSince(pool, from),
            [],
            'probe records were left live after the retry',
          );
          assert.deepEqual(
            await archivedOlder(pool, retryAt, from),
            [],
            'the retry archived a record that existed before the killed attempt',
          );
          // The case under test happened: a leftover header was archived at a
          // row revision ahead of its own last change document (a line write,
          // before the kill or the archive of its line in the recovery,
          // refreshed its stored total with no change document of its own).
          const recovered = await archivedAheadOfChangeDocuments(
            pool,
            retryAt,
            from,
          );
          console.log(
            `${label} recovered ${JSON.stringify({ count: recovered.length, sample: recovered.slice(0, 5) })}`,
          );
          assert.ok(
            ahead.length > 0 || recovered.length > 0,
            'precondition: no leftover header whose row revision a line write moved past its own change documents',
          );
        } finally {
          await opened.close();
        }
      },
    );
  },
);
