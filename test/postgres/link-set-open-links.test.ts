// postgres-suite: postgres-77 (estimate 300 s)
/**
 * LINK-SET-LATER S2 (docs/design-notes/LINK-SET-LATER.md §3.5, §4, P5, A1b;
 * migration 0138): the count of open customer links a set would stop. It is
 * keyed on the record and the link being set, independent of the issue
 * permission (C13), counts a decide or sign link on every set (C19), takes no
 * lock, and runs only for the runtime.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';

import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';

test(
  'the open customer links a set would stop are counted without the issue permission or a lock',
  { timeout: 900000 },
  async (t) => {
    await withCustomerLink('link-set-open-links', async (f) => {
      await f.enroll();
      await f.issue();
      const { tenantId, environmentId } = f.staff;
      const entity = 'northstar.app:entity.' + f.local;
      const contact = f.link.contactRelationId;
      const unrelated = 'northstar.app:relation.' + f.local + '_reviewer';
      /** As the runtime, for a principal, in one rolled-back transaction. */
      const asRuntime = async <T>(
        work: (client: pg.PoolClient) => Promise<T>,
        principal: string = f.principalId,
        role = 'north_star_runtime',
      ): Promise<T> => {
        const client = await f.pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `SELECT set_config('north_star.tenant_id',$1,true),
                    set_config('north_star.environment_id',$2,true),
                    set_config('north_star.principal_id',$3,true)`,
            [tenantId, environmentId, principal],
          );
          await client.query(`SET LOCAL ROLE ${role}`);
          return await work(client);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const count = (
        relation: string,
        options: { principal?: string; record?: string; role?: string } = {},
      ) =>
        asRuntime(
          async (client) =>
            (
              await client.query<{ count: number }>(
                'SELECT platform.contact_open_link_count($1,$2,$3,$4) AS count',
                [company, entity, options.record ?? f.job.recordId, relation],
              )
            ).rows[0]!.count,
          options.principal,
          options.role,
        );

      await t.test(
        'a set of the contact link counts the open view link',
        async () => {
          assert.equal(await count(contact), 1);
          assert.equal(await count(contact, { record: f.other.recordId }), 0);
          // A view link checks only its contact, not the revision: a set of
          // another link of the record leaves it working.
          assert.equal(await count(unrelated), 0);
        },
      );

      await t.test('which purposes stop on which set (C19, A1b)', async () => {
        const stops = async (kind: string, relation: string) =>
          (
            await f.pool.query<{ stops: boolean }>(
              'SELECT platform.contact_link_stops_on_set($1::jsonb,$2) AS stops',
              [
                JSON.stringify({
                  contactRelationId: contact,
                  purpose: { kind },
                }),
                relation,
              ],
            )
          ).rows[0]!.stops;
        // decide re-checks the record revision (0127), so EVERY set stops it.
        assert.equal(
          await stops('decide', unrelated),
          true,
          'C19 customer link fails unnoticed: an open decide link is not counted for a set of an unrelated link',
        );
        assert.equal(await stops('sign', unrelated), true);
        assert.equal(await stops('a-purpose-added-later', unrelated), true);
        for (const kind of ['view', 'submitFiles', 'decide', 'sign'])
          assert.equal(await stops(kind, contact), true, kind);
        assert.equal(await stops('view', unrelated), false);
        assert.equal(await stops('submitFiles', unrelated), false);
      });

      await t.test(
        'a stranger to the company sees nothing; other roles cannot call it',
        async () => {
          assert.equal(await count(contact, { principal: randomUUID() }), 0);
          for (const role of ['north_star_identity', 'north_star_contact'])
            await assert.rejects(count(contact, { role }), {
              code: '42501',
            });
        },
      );

      await t.test(
        'it takes no lock: a held decide lock order does not block it',
        async () => {
          // Decide locks the contact account, then the grant, then the record
          // (0127). Hold all three; the count must still answer at once.
          const holder = await f.pool.connect();
          try {
            await holder.query('BEGIN');
            await holder.query(
              `SELECT 1 FROM platform.contact_accounts WHERE company_id=$1 FOR UPDATE`,
              [company],
            );
            await holder.query(
              `SELECT 1 FROM platform.contact_grants WHERE company_id=$1 AND record_id=$2 FOR UPDATE`,
              [company, f.job.recordId],
            );
            const counted = await asRuntime(async (client) => {
              await client.query(`SET LOCAL lock_timeout = '2s'`);
              return (
                await client.query<{ count: number }>(
                  'SELECT platform.contact_open_link_count($1,$2,$3,$4) AS count',
                  [company, entity, f.job.recordId, contact],
                )
              ).rows[0]!.count;
            });
            assert.equal(counted, 1);
          } finally {
            await holder.query('ROLLBACK');
            holder.release();
          }
        },
      );

      await t.test(
        'a person who may not issue links still sees the count (C13)',
        async () => {
          const revoked = await f.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=transaction_timestamp()
            WHERE (tenant_id,environment_id)=($1,$2) AND permission_id='northstar.contacts:permission.issue'
              AND revoked_at IS NULL`,
            [tenantId, environmentId],
          );
          assert.ok(
            (revoked.rowCount ?? 0) > 0,
            'the issue permission was held',
          );
          // The issuer's own list is now empty for this person ...
          assert.equal(
            await asRuntime(
              async (client) =>
                (
                  await client.query(
                    'SELECT * FROM platform.contact_outstanding_grants($1,$2,$3,$4)',
                    [company, entity, f.job.recordId, f.link.definitionId],
                  )
                ).rowCount,
            ),
            0,
          );
          // ... and the count a set discloses is not.
          assert.equal(
            await count(contact),
            1,
            'C13 customer link fails unnoticed: the count depends on the issue permission',
          );
          await f.pool.query(
            `UPDATE platform.contact_grants SET revoked_at=transaction_timestamp()
            WHERE company_id=$1 AND record_id=$2`,
            [company, f.job.recordId],
          );
          assert.equal(await count(contact), 0, 'a revoked link is not open');
        },
      );
    });
  },
);
