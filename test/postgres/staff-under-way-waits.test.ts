// postgres-suite: postgres-974 (estimate 120 s)
/**
 * UPGRADE-REPAIR-1, slice 2, in the real sign-in: an approved change that would
 * leave somebody on a clock waits, however many passes the worker makes; the
 * owner reads who has to do what; and when they have clocked out it goes live by
 * itself, with the same approval. What the two designs can end is set by hand
 * here; that real designs do this is shown in `under-way-kept`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ACTIVATION_RETRY_LIMIT } from '../../apps/api/src/staff-decisions.js';
import { ITEM } from '../helpers/shipped-version.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { previewPaths } from '../helpers/staff-builder-preview.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';
import { firstCompany } from '../helpers/staff-second-company.js';

test('an approved change waits for somebody on the clock and is not given up', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { tenantId, environmentId } = f.realm;
      const company = await firstCompany(f);
      const patch = await company.send({
        kind: 'addField',
        entity: ITEM,
        screens: 'record',
        field: { type: 'text', label: 'Shelf note' },
      });
      assert.deepEqual(await company.pass(), ['PREPARED']);
      await company.approve(patch);

      const { rows } = await f.pool.query<{ next: string }>(
        'SELECT resulting_release_id::text AS next FROM platform.customization_patches WHERE patch_id=$1',
        [patch],
      );
      await f.pool.query(
        `CREATE OR REPLACE FUNCTION north_star_internal.release_ends(t uuid,e uuid,r uuid)
         RETURNS TABLE (sort text,part text) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS
         $$ SELECT 'clock','northstar.app:time.made_up' WHERE r<>'${rows[0]!.next}' $$`,
      );
      const clock = async (sql: string, values: unknown[]) => {
        const client = await f.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(sql, values);
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      await clock(
        `INSERT INTO platform.time_entry_heads(tenant_id,environment_id,entry_id,revision,state,principal_id,block_id,
           entity_id,record_id,started_at)
         VALUES($1,$2,gen_random_uuid(),1,'open',gen_random_uuid(),'northstar.app:time.made_up',$3,gen_random_uuid(),now())`,
        [tenantId, environmentId, ITEM],
      );

      // As one worker: what it counted and how long it has waited stay with it.
      const worker = { failures: new Map(), waits: new Map() };
      const pass = () => review.activations(worker);
      const says =
        '1 person is on the clock now, and could not clock out any more. They clock out first.';
      for (let made = 0; made < ACTIVATION_RETRY_LIMIT + 2; made += 1) {
        const [outcome] = await pass();
        assert.equal(
          outcome?.status,
          'WAITING',
          'a change that waits for somebody was counted as a failure',
        );
        assert.ok('reason' in outcome && outcome.reason.includes(says));
      }
      const visit = transport(f, await ownerSession(f));
      assert.ok(
        (await visit(previewPaths(f).builder)).html.includes(
          `${says} The staff worker keeps trying: it goes live by itself after that, within a day of its approval. Later it has to be sent and approved again.`,
        ),
        'the owner does not read who has to do what',
      );

      await clock(
        `UPDATE platform.time_entry_heads SET state='closed',ended_at=now() WHERE tenant_id=$1 AND state='open'`,
        [tenantId],
      );
      assert.deepEqual(
        (await pass()).map(({ status }) => status),
        ['SWAPPED_VERIFIED'],
      );
    },
    { drafts: true },
  );
});
