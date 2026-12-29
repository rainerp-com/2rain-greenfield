// postgres-suite: postgres-548 (estimate 247 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

// RETURN-PART-2: a new record with lines whose slips can come back in part goes
// live through the staff Builder's own form, review and approval: the choice
// survives the reviewer's rebuild. (Visits are an example only.)
const ns = 'northstar.app:';

test('part returns are published through review with a new type', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, handle, visit, builder } = session;
      const base = async () =>
        field((await visit(builder)).html, 'previewBase');
      const document = async (label: string, more: Record<string, string>) =>
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: await base(),
          previewLabel: label,
          previewLink: ns + 'entity.item',
          previewLinkLabel: 'Product',
          previewLines: 'Work lines',
          previewValue: 'Quantity',
          previewType: 'exactDecimal',
          previewStock: 'demandAndTakeWithCost',
          ...more,
        });
      /** The binding version of the live return of one record type. */
      const returns = async (local: string) =>
        (
          await pool.query<{ version: string }>(
            `SELECT DISTINCT o#>>'{documentPosting,bindingVersion}' AS version
               FROM platform.active_release_pointers p
               JOIN platform.tenant_release_projection_links l USING (tenant_id,environment_id,release_id)
               JOIN platform.tenant_release_chunk_links c USING (tenant_id,environment_id,release_id,projection_instance_id)
               JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk'
              CROSS JOIN LATERAL jsonb_array_elements(convert_from(b.canonical_bytes,'UTF8')::jsonb->'operations') o
              WHERE l.projection_family_id='northstar.compiler:projection-family.operation-catalog'
                AND o->>'operationId'=$1`,
            [`${ns}operation.custom_${local}_lines_stock_return_put_back`],
          )
        ).rows.map((row) => row.version);

      await publishThroughReview(
        session,
        await document('Visits', { previewPartReturns: 'yes' }),
        'a new type with part returns',
      );
      assert.deepEqual(await returns('visits'), ['documentStock/v7']);
    },
    { drafts: true },
  );
});
