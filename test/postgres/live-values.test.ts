// postgres-suite: postgres-918 (estimate 240 s)
/** CHANGE-VALUES-1. The only service with the reviewed return of a right
 * is opened explicitly in this disposable tenant. */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import type { Pool } from 'pg';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  box,
  button,
  calculation,
  forms,
  lookup,
  relation,
} from '../helpers/live-values.js';
import { id, type Json } from '../helpers/record-follows-fixture.js';
import { oneCompany } from '../helpers/taken-back-world.js';

async function ownerOf(admin: Pool, patch: string) {
  const {
    rows: [who],
  } = await admin.query<{
    tenant_id: string;
    environment_id: string;
    authored_by: string;
  }>(
    'SELECT tenant_id,environment_id,authored_by FROM platform.customization_patches WHERE patch_id=$1',
    [patch],
  );
  assert.ok(who);
  const scope = [who.tenant_id, who.environment_id, who.authored_by];
  await admin.query(
    `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
    VALUES($1,$2,$3,$4,'Example owner','attended','active') ON CONFLICT DO NOTHING`,
    [...scope, randomBytes(32)],
  );
  await admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
    SELECT $1,$2,gen_random_uuid(),'staff-owner'
    WHERE NOT EXISTS (SELECT FROM platform.current_policy_roles
      WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL)`,
    scope.slice(0, 2),
  );
  await admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
    SELECT $1,$2,gen_random_uuid(),$3,role_id,NULL FROM platform.current_policy_roles
    WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner') AND revoked_at IS NULL
      AND NOT platform.staff_has_role($1,$2,$3,'staff-owner')`,
    scope,
  );
  await admin.query(
    'SELECT north_star_internal.staff_owner_seat_sync($1,$2)',
    scope.slice(0, 2),
  );
}

test(
  'a stopped calculation keeps the last answer and an owner can restore entry',
  { timeout: 1_200_000 },
  () =>
    oneCompany('values-kept', async (a, admin) => {
      const ship = async (p: Json, why: string) => {
        await a.ship(p, why);
        return (await a.service.status()).activeChain.at(-1)!.patchId;
      };
      await a.ship({ kind: 'changeSet', patches: forms }, 'the three types');
      const calculated = await ship(calculation, 'calculate the amount');
      const start = await ship(
        lookup,
        'take the usual number from a linked record',
      );
      const create = await ship(button, 'a button that makes a draft');
      const end = (of: string) => ({ kind: 'declareLiveChange', of });
      const source = await a.add({ name: 'First', normal: '13' }, 'nimble');
      const add = async (name: string) => {
        const recordId = randomUUID();
        assert.equal(
          await a.invoke('custom_zorble_create', {
            recordId,
            legalEntityId: COMPANY,
            relations: { [relation('zorble_nimble')]: source },
            values: {
              [box('zorble_name')]: name,
              [box('zorble_quantity')]: '3',
              [box('zorble_price')]: '8',
            },
          }),
          'saved',
        );
        return recordId;
      };
      const first = await add('A');
      const answer = async (field: string) =>
        (await a.read(first)).values[box('zorble_' + field)];
      assert.equal(Number(await answer('amount')), 24);
      assert.equal(Number(await answer('usual')), 13);
      const press = async (recordId: string) =>
        a.invoke('custom_zorble_wisp_generate', {
          recordId,
          expectedRevision: (await a.read(recordId)).revision,
        });
      assert.equal(await press(first), 'saved');
      const drafts = () => a.world.list(id('query', 'wisp_list'));
      const made = await drafts();
      assert.equal(made.length, 1);
      const draft = made[0]!.recordId;
      const before = await a.read(draft, 'wisp');
      assert.equal(before.values[box('wisp_name')], 'A');
      const { tenantId, environmentId } = a.runtime.identity;
      const table = physicalNameFor('table', id('entity', 'wisp'));
      const column = physicalNameFor(
        'column',
        relation('wisp_zorble') + '/target-record-id',
      );
      const checkLink = async () => {
        const { rows } = await admin.query<{ source: string }>(
          `SELECT "${column}" AS source FROM north_star_module."${table}"
            WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4) AND archived_at IS NULL`,
          [tenantId, environmentId, COMPANY, draft],
        );
        assert.deepEqual(rows, [{ source: first }]);
      };
      await checkLink();
      await a.ship(end(create), 'end the button');
      // The old source would also be refused by the once-only rule.
      const fresh = await add('No draft yet');
      assert.notEqual(
        await press(fresh),
        'saved',
        'a removed button still made a record',
      );
      assert.deepEqual(
        (await drafts()).map((r) => r.recordId),
        [draft],
      );
      await checkLink();
      const kept = await a.read(draft, 'wisp');
      assert.equal(kept.revision, before.revision);
      assert.deepEqual(kept.values, before.values);
      assert.equal(
        await a.edit(draft, { name: 'Still a draft' }, 'wisp'),
        'saved',
      );

      await checkLink();
      await a.ship(end(start), 'end the starting value');
      assert.equal(
        Number(await answer('usual')),
        13,
        'the saved lookup was lost',
      );
      const second = await add('B');
      assert.equal(
        (await a.read(second)).values[box('zorble_usual')] ?? null,
        null,
        'a new record used the ended source',
      );
      assert.equal(await a.edit(first, { quantity: '4' }), 'saved');
      assert.equal(Number(await answer('amount')), 32);
      const version = (await a.read(first)).revision;
      const request = end(calculated);
      assert.match(
        await a.draft(request),
        /by hand again/u,
        'the ordinary service restored manual entry',
      );
      await ownerOf(admin, calculated);
      const [databaseUrl, , tenantSlug] = a.at;
      const { service, close } = await openCustomizeService({
        databaseUrl,
        tenantSlug,
        reviewLiveRights: true,
      });
      try {
        const change = await service.draft(request, 'visualBuilder');
        assert.ok(change.status === 'drafted', JSON.stringify(change));
        await service.approve(change.patchId);
        assert.equal(
          (await service.activate(change.patchId)).status,
          'activated',
        );
      } finally {
        await close();
      }
      assert.equal(
        (await a.read(first)).revision,
        version,
        'ending wrote to an old record',
      );
      assert.equal(
        Number(await answer('amount')),
        32,
        'the last calculation was lost',
      );
      assert.equal(await a.edit(first, { quantity: '5' }), 'saved');
      assert.equal(
        Number(await answer('amount')),
        32,
        'the old calculation still ran',
      );
      assert.equal(await a.edit(first, { amount: '17' }), 'saved');
      assert.equal(Number(await answer('amount')), 17);
      await checkLink();
      assert.equal(Number(await answer('usual')), 13);
      assert.equal(
        Number((await a.read(second)).values[box('zorble_amount')]),
        24,
      );
    }),
);
