// postgres-suite: postgres-224 (estimate 170 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { publishThroughReview } from '../helpers/staff-customer-credit.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

// RETURN-PART-2: "Part of a slip can come back" goes live through the staff
// Builder's own form, review and approval, for a new record with lines and for
// one in use. The type in use is untouched by the other type's change, and once
// it can, the box is not offered again. (Jobs and Visits are examples only.)
const ns = 'northstar.app:';
const JOBS = ns + 'entity.custom_jobs';

test('part returns are published through review, on a new type and on one in use', async () => {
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

      const jobs = await publishThroughReview(
        session,
        await document('Jobs', {}),
        'whole returns',
      );
      await planGrant(f, jobs.permissions)(ns + 'permission.custom_jobs_read');
      assert.deepEqual(await returns('jobs'), ['documentStock/v3']);

      await publishThroughReview(
        session,
        await document('Visits', { previewPartReturns: 'yes' }),
        'a new type with part returns',
      );
      assert.deepEqual(await returns('visits'), ['documentStock/v7']);
      assert.deepEqual(
        await returns('jobs'),
        ['documentStock/v3'],
        'a type in use was changed by another change',
      );

      const plain = await visit(builder);
      assert.match(plain.html, /name="previewAddPartReturns" value="yes"/u);
      await publishThroughReview(
        session,
        new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(plain.html, 'previewBase'),
          previewLabel: 'Jobs',
          previewAdd: JOBS,
          previewAddPartReturns: 'yes',
        }),
        'part returns on a type in use',
      );
      assert.deepEqual(await returns('jobs'), ['documentStock/v7']);
      const after = await visit(builder);
      assert.match(after.html, /Jobs already has [^.]*part of a slip/u);
      assert.doesNotMatch(after.html, /name="previewAddPartReturns"/u);
    },
    { drafts: true },
  );
});
