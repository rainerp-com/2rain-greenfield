// postgres-suite: postgres-1 (estimate 150 s)
/**
 * BATCH-267: "What it makes goes into stock" stands on the form "Add to a
 * record type", whose shapes a staff review admits without the list of kinds.
 * The owner opens money, stock and bookings one by one, so this part waits for
 * a row of its own: without it the worker and the database refuse the change in
 * words, with it neither does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { runStaffKindsCommand } from '../../apps/api/src/staff-open-kinds.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  canonicalAuthoredProjection,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { finishBase } from '../helpers/finish-designs.js';
import {
  entity,
  JOB,
  ns,
  relation,
} from '../helpers/part-for-record-designs.js';
import { shipped } from '../helpers/part-pairs-company.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

test('finished goods are refused in words until the installer opens them by name, with a ruling', async () => {
  const authored = { ...finishBase(), package: shipped().package };
  // As the form and the worker read it: the live definition's own projection.
  const served = canonicalAuthoredProjection(
    normalizeApplicationPackage(authored as never),
  );
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { realm, pool } = f;
      const { tenantId, environmentId } = realm;
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const live = await readVerifiedServing(review.runtime, owner);
      assert.ok(live);
      const base = {
        pointerId: live.pointerId,
        releaseId: live.releaseId,
        fence: live.fence,
      };
      const command = (mode: 'open-kinds' | 'close-kinds') =>
        runStaffKindsCommand(
          mode,
          realm,
          ['--ruling', 'test ruling: finished goods', 'finishedGoods'],
          () => Promise.resolve(review.databaseUrl('postgres')),
          () => undefined,
        );
      const drafted = async (label: string) => {
        const outcome = await review.drafting.draftStaffPreview(
          draftRecordAdditions(served, entity(JOB), {
            finishedGoods: {
              label,
              undoLabel: `${label} undone`,
              makes: {
                item: relation(`${JOB}_makes`),
                quantity: `${ns}field.${JOB}_how_many`,
              },
            },
          }),
          owner,
          base,
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return (outcome as { patchId: string }).patchId;
      };
      const wall = async (patch: string) =>
        (
          await pool.query<{ admitted: boolean }>(
            `SELECT north_star_internal.staff_change_admitted($1,$2,k.channel,convert_from(k.payload,'UTF8')::jsonb) AS admitted
               FROM platform.customization_patches k WHERE k.patch_id=$3`,
            [tenantId, environmentId, patch],
          )
        ).rows[0]!.admitted;

      const closed = await drafted('Frames');
      assert.equal(
        await wall(closed),
        false,
        'the database admits finished goods that nobody opened',
      );
      await review.drafting.requestStaffReview(closed, owner, base);
      assert.deepEqual(
        (await review.prepareRequested()).map(({ code }) => code),
        ['KIND_NOT_ADMITTED'],
        'the worker prepared finished goods that nobody opened',
      );
      const line = (
        (await review.drafting.staffReviewRequestLines(owner)) ?? []
      ).find(({ patchId }) => patchId === closed);
      assert.match(
        String(line?.sentence),
        /this kind of change cannot be reviewed this way yet/u,
      );

      await command('open-kinds');
      const open = await drafted('Gates');
      assert.equal(await wall(open), true);
      // This finished app was installed in one go, on which no storage can be
      // prepared; `owner-clicks-finish` takes such a change live, and closes
      // the part while it waits. Here: the kind is no longer what refuses it.
      await review.drafting.requestStaffReview(open, owner, base);
      assert.deepEqual(
        (await review.prepareRequested()).map(({ code }) => code),
        ['STORAGE_REFUSED'],
      );
      await command('close-kinds');
      assert.equal(await wall(open), false);
    },
    {
      drafts: true,
      initial: {
        authored,
        compiled: nextPlatformRelease(
          readCompiledRelease('apps/web/release/app.compiled'),
          authored,
          customPermissionBindings(authored),
        ),
      },
    },
  );
});
