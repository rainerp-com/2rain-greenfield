// postgres-suite: postgres-190 (estimate 268 s)
/**
 * LINK-SET-LATER S2 (docs/design-notes/LINK-SET-LATER.md §3.5, §4, P5, A1b;
 * migration 0140): the count of open customer links a set would stop. It is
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
        options: {
          tenant?: string;
          /** As the owner, inside the rolled-back transaction, first. */
          prepare?: (client: pg.PoolClient) => Promise<unknown>;
        } = {},
      ): Promise<T> => {
        const client = await f.pool.connect();
        try {
          await client.query('BEGIN');
          await options.prepare?.(client);
          await client.query(
            `SELECT set_config('north_star.tenant_id',$1,true),
                    set_config('north_star.environment_id',$2,true),
                    set_config('north_star.principal_id',$3,true)`,
            [options.tenant ?? tenantId, environmentId, principal],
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
        options: {
          principal?: string;
          record?: string;
          role?: string;
          tenant?: string;
          prepare?: (client: pg.PoolClient) => Promise<unknown>;
        } = {},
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
          options,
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
        'a member of another company, another tenant or an expired link sees nothing; other roles cannot call it (G3)',
        async () => {
          assert.equal(await count(contact, { principal: randomUUID() }), 0);
          // A real member, but of another company only.
          const elsewhere = randomUUID();
          const member = (legalEntity: string) => (client: pg.PoolClient) =>
            client.query(
              `INSERT INTO platform.current_policy_memberships
                 (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,$4::uuid
                 FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$5) AND revoked_at IS NULL
                LIMIT 1`,
              [tenantId, environmentId, elsewhere, legalEntity, f.principalId],
            );
          assert.equal(
            await count(contact, {
              principal: elsewhere,
              prepare: member(company),
            }),
            1,
            'a member of the record company sees the count',
          );
          assert.equal(
            await count(contact, {
              principal: elsewhere,
              prepare: member(randomUUID()),
            }),
            0,
            'G3 crossed company: a member of another company read the count',
          );
          assert.equal(
            await count(contact, { tenant: randomUUID() }),
            0,
            'G3 crossed tenant: another tenant read the count',
          );
          assert.equal(
            await count(contact, {
              prepare: (client) =>
                client.query(
                  `UPDATE platform.contact_grants SET expires_at=issued_at+interval '1 millisecond'
                    WHERE company_id=$1 AND record_id=$2`,
                  [company, f.job.recordId],
                ),
            }),
            0,
            'G3: an expired link was counted as open',
          );
          for (const role of ['north_star_identity', 'north_star_contact'])
            await assert.rejects(count(contact, { role }), {
              code: '42501',
            });
        },
      );

      await t.test(
        'it takes no lock: a held decide lock order and the clock lock do not block it (G6)',
        async () => {
          // Decide locks the contact account, then the grant, then the record
          // (0127). Hold all three, and the staff clock's advisory lock
          // (staff_observed_time, 0047); the count must still answer at once.
          const physical = (
            await f.pool.query<{ tab: string; id: string; co: string }>(
              `SELECT ent->>'physicalTableName' AS tab, ent #>> '{recordIdentity,column}' AS id,
                      ent #>> '{legalEntity,column}' AS co
                 FROM platform.document_storage($1,$2) storage,
                      jsonb_array_elements(storage->'entities') ent
                WHERE ent->>'entityId'=$3`,
              [tenantId, environmentId, entity],
            )
          ).rows[0]!;
          for (const identifier of Object.values(physical))
            assert.match(identifier, /^[a-z][a-z0-9_]+$/u);
          const holder = await f.pool.connect();
          try {
            await holder.query('BEGIN');
            await holder.query(
              `SELECT pg_advisory_xact_lock(hashtextextended('staff-clock-v1', 0))`,
            );
            await holder.query(
              `SELECT 1 FROM north_star_module."${physical.tab}"
                WHERE "${physical.id}"=$1 AND "${physical.co}"=$2 FOR UPDATE`,
              [f.job.recordId, company],
            );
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
            }).catch((error: unknown) =>
              assert.fail(`G6: the count waited on a lock: ${String(error)}`),
            );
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
