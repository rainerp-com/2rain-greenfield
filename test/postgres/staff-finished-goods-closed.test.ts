// postgres-suite: postgres-418 (estimate 303 s)
/**
 * BATCH-267: "What it makes goes into stock" stands on the form "Add to a
 * record type", whose shapes a staff review admits without the list of kinds.
 * The owner opens money, stock and bookings one by one, so this part waits for
 * a row of its own: without it the worker and the database refuse the change in
 * words, with it neither does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  canonicalAuthoredProjection,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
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
import { setStaffPart } from '../helpers/staff-parts.js';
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
        setStaffPart(f, mode, 'finishedGoods');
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

      // Every stock part by its own name, and by no other.
      const held = {
        finishedGoods: {
          kind: 'declareLifecycle',
          receiveStock: { gathers: {} },
        },
        goodsBack: { kind: 'declareLifecycle', sendStockBack: {} },
        approvalStock: {
          kind: 'extendLifecycle',
          entity: entity(JOB),
          states: [],
          transitions: [],
          stock: { lines: 'lines', takeIn: ['Open'] },
        },
        // BATCH-268: the two money parts of the price rule form.
        pricedBy: { kind: 'bindRatePlan', pricedBy: { item: {} } },
        fillGaps: { kind: 'bindRatePlan', gaps: 'fromList' },
      } as const;
      const waits = async () => {
        const { rows } = await pool.query<{ part: string }>(
          `SELECT part FROM jsonb_each($3::jsonb) held(part,member)
            WHERE north_star_internal.staff_part_waits($1,$2,jsonb_build_object('kind','changeSet','patches',jsonb_build_array(member)))
            ORDER BY part`,
          [tenantId, environmentId, JSON.stringify(held)],
        );
        return rows.map(({ part }) => part);
      };
      const all = [
        'approvalStock',
        'fillGaps',
        'finishedGoods',
        'goodsBack',
        'pricedBy',
      ] as const;
      assert.deepEqual(await waits(), all);
      for (const part of all) {
        const change = { kind: 'changeSet', patches: [held[part]] };
        assert.equal(partWaits(change, openedKinds([])), true, part);
        assert.equal(partWaits(change, openedKinds([part])), false, part);
        await setStaffPart(f, 'open-kinds', part);
        assert.deepEqual(
          await waits(),
          all.filter((one) => one !== part),
        );
        await setStaffPart(f, 'close-kinds', part);
      }

      // What no form writes is opened by no name.
      for (const member of [
        { kind: 'declareDocumentGeneration', target: { perLinked: {} } },
        {
          kind: 'declareDocumentGeneration',
          target: { lines: { share: { describe: 'x' } } },
        },
        { kind: 'declareDocumentGeneration', target: { kind: 'unusedTime' } },
        // SMALL-GAPS-275: the list of what is ready to bill.
        { kind: 'declareDocumentGeneration', target: { kind: 'ready' } },
        // STAGE-BILLS-1: what the lines of a bill button are.
        { kind: 'declareDocumentGeneration', target: { kind: 'rules' } },
        // SEVERAL-UNITS-1: a price on a line, and a later version of it.
        { kind: 'bindRatePlan', within: { record: 'r' } },
        { kind: 'addRatePlanVersion', ratePlan: { drafts: { within: {} } } },
        // RHYTHM-CUSTOMER-1: how often is billed as a customer or a record says,
        // and a month that ends with a day of its own.
        { kind: 'bindRatePlan', rhythm: {} },
        { kind: 'addRatePlanVersion', ratePlan: { bindings: { rhythm: {} } } },
        {
          kind: 'addRatePlanVersion',
          ratePlan: { schedule: { closingDay: 5 } },
        },
        // FEE-AT-28-1: a fee charged once that goes with the first bill of its time.
        {
          kind: 'addRatePlanVersion',
          ratePlan: { schedule: { orWith: 'firstTimeBill' } },
        },
        // CLOCK-FIX-1
        {
          kind: 'declareDocumentGeneration',
          target: { kind: 'correctedTime' },
        },
        { kind: 'addBookingSlotTasks', choices: { stock: {}, downTime: {} } },
        { kind: 'addBookingSlotTasks', choices: { stock: {}, chargeStop: {} } },
        // BATCH-268
        {
          kind: 'addBookingSlotTasks',
          choices: { stock: {}, corrections: {} },
        },
        { kind: 'addBookingSlotTasks', choices: { stock: {}, dates: {} } },
        // MOVE-IN-BOOKS-1
        {
          kind: 'addBookingSlotTasks',
          choices: { stock: { placeChanges: true } },
        },
        { kind: 'addBookingSlotTasks', choices: { stock: {}, byKind: {} } },
        {
          kind: 'addRatePlanVersion',
          ratePlan: { bindings: { drafts: { prepared: 'whenDue' } } },
        },
        // PREPAID-SPREAD-1
        {
          kind: 'declareOpenItemPosting',
          spreadCosts: 'northstar.ledger:role.prepaid_expense',
        },
        // BATCH-272: income over months.
        { kind: 'declareOpenItemPosting', recognizeOverTime: 'periods' },
        { kind: 'declareOpenItemPosting', recognizeOverTime: 'endDate' },
        { kind: 'declareOpenItemPosting', lineAccounts: true },
        // BATCH-276: a credit on the accounts its lines were billed to.
        { kind: 'declareOpenItem', creditsLines: { eachAccount: true } },
        // BANK-MATCH-1: booked by itself, and an action that waits for the bank.
        { kind: 'declareMatching', days: '5', byItself: 'exact' },
        { kind: 'guardMove', requires: { kind: 'bankMatched' } },
        // PAY-FILE-1: the first of these is a kind the ready forms write.
        {
          kind: 'addDocumentTemplateRevision',
          revision: { layout: [{ kind: 'field', words: 'en' }] },
        },
        // YEAR-SLIPS-1: a layout for the rows of a report, and its two blocks.
        {
          kind: 'addDocumentTemplateRevision',
          revision: { documentKind: 'reportRow', layout: [] },
        },
        {
          kind: 'addDocumentTemplateRevision',
          revision: { layout: [{ kind: 'row' }] },
        },
        {
          kind: 'addDocumentTemplateRevision',
          revision: { layout: [{ kind: 'company' }] },
        },
        { kind: 'guardMove', requires: { kind: 'unchangedFor' } },
        { kind: 'saveListView', fileLayout: {} },
        { kind: 'saveListView', fileOnce: 'yes' },
      ]) {
        const change = { kind: 'changeSet', patches: [member] };
        const name = JSON.stringify(member);
        assert.equal(partWaits(change, openedKinds([...all])), true, name);
        const { rows } = await pool.query<{
          admitted: boolean;
          waits: boolean;
        }>(
          `SELECT north_star_internal.staff_change_admitted($1,$2,'visualBuilder',$3::jsonb) AS admitted,
             north_star_internal.staff_part_waits($1,$2,$3::jsonb) AS waits`,
          [tenantId, environmentId, JSON.stringify(change)],
        );
        assert.equal(rows[0]!.admitted, false, name);
        assert.equal(rows[0]!.waits, true, `${name} waits in the database`);
      }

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
      // This app was installed in one go. Its storage once had columns no live
      // design explained, so nothing could be prepared on it; since
      // ROLLBACK-DRIFT-2 a design that was live before explains what it left.
      await review.drafting.requestStaffReview(open, owner, base);
      assert.deepEqual(
        (await review.prepareRequested()).map(({ status }) => status),
        ['PREPARED'],
      );
      const { rows } = await pool.query<{ id: string }>(
        `SELECT preparation_id::text AS id FROM platform.staff_customize_review_requests
          WHERE patch_id=$1 AND preparation_id IS NOT NULL`,
        [open],
      );
      assert.equal(rows.length, 1);
      /** What an approver reads of it; nothing, and nobody can approve it. */
      const terms = async () =>
        (
          await pool.query<{ terms: unknown }>(
            `SELECT to_jsonb(t) AS terms FROM north_star_internal.staff_release_terms($1,$2,$3,'customize') t`,
            [tenantId, environmentId, rows[0]!.id],
          )
        ).rows[0]?.terms ?? null;
      assert.match(JSON.stringify(await terms()), /Gates/u);
      await command('close-kinds');
      assert.equal(await wall(open), false);
      assert.equal(
        await terms(),
        null,
        'finished goods that were closed again can still be approved',
      );
      await assert.rejects(
        review.approve(rows[0]!.id as never, owner.principalId),
        /pending field missing from reviewer choices/u,
      );
      assert.deepEqual(await review.activations(), []);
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
