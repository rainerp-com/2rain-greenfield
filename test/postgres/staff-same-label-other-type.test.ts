// postgres-suite: postgres-173 (estimate 420 s)
// FIELD-ID-CHOICE-1, through the staff path (the owner's Builder preview, the
// review request, the staff worker's preparation, approval and go-live). The
// staff review admits one added field at a time (a new record type or a
// decimal is not reviewable there yet), so the record type and the decimal
// are shown on the storage harness (field-id-choice-shared.test.ts).
//  1. "Amount" as text on Item is prepared and its review lapses. "Amount" is
//     sent again as a number: it is stored with the key amount_2 (the label
//     stays "Amount"), a replayed draft stores the same bytes, and it goes
//     live. The text column is untouched. A third "Amount" on Item is refused
//     with today's sentence.
//  2. "Count" as text on Location is prepared and withdrawn; sent again as a
//     number it takes count_2, goes live and holds a value.
//  3. A choice "Dock state" (Open, On hold) lapses; sent again with one more
//     option it keeps its identity (same shape: its column is reused) and the
//     first option is still held.
import assert from 'node:assert/strict';
import test from 'node:test';

import pg from 'pg';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/index.js';
import type { DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const item = `${ns}entity.item`;
const location = `${ns}entity.location`;
const field = (entity: string, label: string, rest: object) => ({
  kind: 'addField',
  entity,
  field: { label, ...rest },
  screens: 'record',
});

test('the same label with another type goes live under a numbered identity after a lapsed or withdrawn review', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const draftOf = async (change: unknown) =>
        review.drafting.draftStaffPreview(change, owner, await base());
      const drafted = async (change: unknown) => {
        const outcome = await draftOf(change);
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return outcome as Extract<DraftOutcome, { status: 'drafted' }>;
      };
      /** The change as stored: what replay, the worker and upgrades read. */
      const stored = async (patch: string) =>
        JSON.parse(
          (
            await pool.query<{ payload: Buffer }>(
              'SELECT payload FROM platform.customization_patches WHERE patch_id=$1',
              [patch],
            )
          ).rows[0]!.payload.toString('utf8'),
        ) as { key?: string; field: { label: string } };
      const request = async (patch: string) =>
        review.drafting.requestStaffReview(patch, owner, await base());
      const pass = async () =>
        (await review.prepareRequested()).map((outcome) =>
          outcome.status === 'REFUSED' ? outcome.code : outcome.status,
        );
      const requestRow = async (patch: string) =>
        (
          await pool.query<{
            request_id: string;
            generation_id: string | null;
            preparation_id: string | null;
          }>(
            `SELECT request_id, generation_id, preparation_id
               FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`,
            [patch],
          )
        ).rows[0]!;
      const prepared = async (patch: string) => {
        await request(patch);
        assert.deepEqual(await pass(), ['PREPARED'], 'not prepared');
      };
      const goesLive = async (patch: string) => {
        await prepared(patch);
        const row = await requestRow(patch);
        assert.ok(row.preparation_id, 'no review was prepared');
        await review.approve(row.preparation_id as never, owner.principalId);
        assert.deepEqual(
          (await review.activations()).map((outcome) => outcome.status),
          ['SWAPPED_VERIFIED'],
          'the change did not go live',
        );
      };
      const lapse = async (patch: string) => {
        const row = await requestRow(patch);
        await pool.query(
          `UPDATE platform.staff_customize_review_requests
              SET updated_at = clock_timestamp() - interval '24 hours'
            WHERE request_id = $1`,
          [row.request_id],
        );
        await pool.query(
          `UPDATE north_star_internal.module_storage_generations
              SET created_at = clock_timestamp() - interval '25 hours',
                  expires_at = clock_timestamp() - interval '1 hour'
            WHERE generation_id = $1`,
          [row.generation_id],
        );
        // The next pass releases its storage (the generation is EXPIRED).
        assert.deepEqual(await pass(), []);
      };
      const columnType = async (entity: string, fieldId: string) =>
        (
          await pool.query<{ type: string }>(
            `SELECT format_type(a.atttypid, a.atttypmod) AS type
               FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
               JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = 'north_star_module' AND c.relname = $1
                AND a.attname = $2 AND NOT a.attisdropped`,
            [
              physicalNameFor('table', entity),
              physicalNameFor('column', fieldId),
            ],
          )
        ).rows[0]?.type;
      /** Writes `value` into `fieldId` on every location, on the module
       *  runtime login, reads the distinct values back, and leaves nothing
       *  behind. */
      const holds = async (fieldId: string, value: string) => {
        const writer = new pg.Pool({
          connectionString: review.databaseUrl('north_star_module_runtime'),
          max: 1,
        });
        const table = physicalNameFor('table', location);
        const column = physicalNameFor('column', fieldId);
        try {
          const client = await writer.connect();
          try {
            await client.query('BEGIN');
            await client.query(
              `SELECT set_config('north_star.tenant_id', $1, true),
                      set_config('north_star.environment_id', $2, true)`,
              [tenantId, environmentId],
            );
            const updated = await client.query<{ value: string }>(
              `UPDATE north_star_module."${table}" SET "${column}" = $1
                WHERE tenant_id = $2 AND environment_id = $3
                RETURNING "${column}"::text AS value`,
              [value, tenantId, environmentId],
            );
            await client.query('ROLLBACK');
            return [...new Set(updated.rows.map((row) => row.value))];
          } finally {
            client.release();
          }
        } finally {
          await writer.end();
        }
      };

      // 1. Lapsed: "Amount" as text, then as a number.
      const amountText = await drafted(field(item, 'Amount', { type: 'text' }));
      assert.equal((await stored(amountText.patchId)).key, undefined);
      await prepared(amountText.patchId);
      await lapse(amountText.patchId);
      const amountId = `${ns}field.custom_item_amount`;
      assert.equal(await columnType(item, amountId), 'character varying(240)');

      const amountNumber = field(item, 'Amount', { type: 'number' });
      const revised = await drafted(amountNumber);
      const revisedBytes = await stored(revised.patchId);
      assert.equal(revisedBytes.key, 'amount_2');
      assert.equal(revisedBytes.field.label, 'Amount');
      // A replayed draft (the same request again) stores the same bytes.
      const replay = await drafted(amountNumber);
      assert.equal(replay.patchId, revised.patchId);
      assert.equal(replay.reused, true);
      await goesLive(revised.patchId);
      assert.equal(await columnType(item, `${amountId}_2`), 'numeric');
      assert.equal(
        await columnType(item, amountId),
        'character varying(240)',
        'the abandoned column is never retyped, dropped or renamed',
      );
      // A third "Amount" on the same record is refused, plainly.
      const again = await draftOf(field(item, 'Amount', { type: 'date' }));
      assert.equal(again.status, 'refused', JSON.stringify(again));
      assert.equal(
        (again as { message: string }).message,
        'Item already has a field called "Amount".',
      );

      // 2. Withdrawn: "Count" as text on Location, then as a number.
      const countText = await drafted(
        field(location, 'Count', { type: 'text' }),
      );
      await prepared(countText.patchId);
      assert.equal(
        await review.drafting.withdrawStaffReview(countText.patchId, owner),
        true,
      );
      assert.deepEqual(await pass(), []);
      const countNumber = await drafted(
        field(location, 'Count', { type: 'number' }),
      );
      assert.equal((await stored(countNumber.patchId)).key, 'count_2');
      await goesLive(countNumber.patchId);
      const countId = `${ns}field.custom_location_count`;
      assert.equal(await columnType(location, `${countId}_2`), 'numeric');
      assert.equal(
        await columnType(location, countId),
        'character varying(240)',
      );
      assert.deepEqual(
        await holds(`${countId}_2`, '1250'),
        ['1250'],
        'the numbered field holds a value',
      );

      // 3. A choice option: same shape, identity kept, its column reused.
      const dock = (options: string[]) =>
        field(location, 'Dock state', { type: 'choice', options });
      const dockFirst = await drafted(dock(['Open', 'On hold']));
      await prepared(dockFirst.patchId);
      await lapse(dockFirst.patchId);
      const dockAgain = await drafted(dock(['Open', 'On hold', 'Closed']));
      assert.equal((await stored(dockAgain.patchId)).key, undefined);
      await goesLive(dockAgain.patchId);
      const onHold = `${ns}option.custom_location_dock_state_on_hold`;
      assert.deepEqual(
        await holds(`${ns}field.custom_location_dock_state`, onHold),
        [onHold],
      );
    },
    { drafts: true },
  );
});
