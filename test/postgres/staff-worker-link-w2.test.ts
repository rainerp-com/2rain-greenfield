// postgres-suite: postgres-132 (estimate 12 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { scoped, StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import { withAccountLinkState } from '../../packages/postgres-provider/src/account-link-read-model.js';
import {
  changeRecordLink,
  ownerCeremony,
} from '../helpers/staff-link-ceremony.js';
import {
  PARTY_IDS,
  partyModuleDefinition,
} from '../fixtures/g2/party/definition.js';
import {
  invokePartyOperation,
  PARTY_TEST_SCOPE,
  withRealPartyRuntime,
} from '../fixtures/g2/party/runtime-harness.js';

const ids = PARTY_IDS;
const option = (name: string) => ids.namespace + ':option.' + name;
const refused = { message: 'staff record link refused', code: 'P0001' };

test('an owner links a worker party written through the real product definition and the page tells eligible from ineligible', async () => {
  await withRealPartyRuntime(
    'staff-worker-link-w2',
    async (runtime) => {
      const db = runtime.adminPool,
        serving = runtime.runtimePool;
      const { tenantId: t, environmentId: e } = PARTY_TEST_SCOPE.a;
      const realm = {
        tenantId: t,
        environmentId: e,
        rpId: 'localhost',
        identityOrigin: 'https://localhost:6100',
        erpOrigin: 'https://erp.localhost:6101',
      };
      const identity = new pg.Pool({
        ...db.options,
        user: 'north_star_identity',
      });
      try {
        const admin = new StaffIdentity(identity, realm, randomBytes(32));
        async function account(role: string, name: string) {
          const principal = randomUUID(),
            token = secret(),
            erp = secret();
          await db.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
          VALUES($1,$2,$3,$4,$5,'attended','active')`,
            [t, e, principal, randomBytes(32), name],
          );
          await db.query(
            'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3) ON CONFLICT DO NOTHING',
            [t, e, role],
          );
          await db.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id)
          SELECT $1,$2,gen_random_uuid(),$3,role_id FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key=$4`,
            [t, e, principal, role],
          );
          await db.query(
            `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,
          identity_digest,application_digest,handoff_deadline,browser_binding)
          VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
            [t, e, principal, digest(token), digest(erp), randomBytes(32)],
          );
          return { principal, token, erp };
        }
        const owner = await account('staff-owner', 'Owner Olive'),
          technician = await account('staff-member', 'Tess Technician'),
          other = await account('staff-member', 'Other Ode');

        // Every row below is written by the real runtime on the product
        // definition, so the stored role choice is what the release compiled.
        async function party(kind: string | null, status = 'active') {
          const recordId = randomUUID();
          const created = await invokePartyOperation(
            runtime,
            runtime.views.a,
            'party_create',
            {
              recordId,
              values: {
                [ids.fieldIds.name]: 'Same name',
                [ids.fieldIds.number]: recordId,
              },
            },
          );
          assert.equal(created.outcome, 'succeeded');
          if (kind) {
            const role = await invokePartyOperation(
              runtime,
              runtime.views.a,
              'party_role_create',
              {
                recordId: randomUUID(),
                values: {
                  [ids.fieldIds.roleKind]: option(kind),
                  [ids.fieldIds.roleStatus]: option(status),
                },
                relations: { [ids.relationIds.roleParty]: recordId },
              },
            );
            assert.equal(role.outcome, 'succeeded');
          }
          return recordId;
        }
        const worker = await party('worker'),
          salesperson = await party('salesperson'),
          bare = await party(null),
          retired = await party('worker', 'inactive');

        const link = (who: string, id: string, assigning = true) =>
          changeRecordLink(identity, realm, owner.token, who, id, assigning);
        const ceremony = async (action: string, who: string, id: string) =>
          (
            await ownerCeremony(db, admin, realm, owner, {
              action,
              subject: who,
              record: id,
            })
          )();

        for (const [name, id] of [
          ['a salesperson', salesperson],
          ['a party with no role', bare],
          ['a worker whose role is inactive', retired],
        ] as const)
          await assert.rejects(
            link(technician.principal, id),
            refused,
            `${name} was linked as a worker`,
          );
        // The ceremony is the only way in: an intent finished with an
        // assertion that no enrolled passkey signed changes no link.
        {
          const flow = secret();
          await admin.begin(
            flow,
            {
              action: 'link-record',
              subject: technician.principal,
              record: worker,
            },
            owner.token,
          );
          await assert.rejects(
            admin.finish(
              flow,
              {
                id: secret(),
                rawId: secret(),
                type: 'public-key',
                clientExtensionResults: {},
                response: {
                  clientDataJSON: secret(),
                  authenticatorData: secret(),
                  signature: secret(),
                },
              } as never,
              owner.token,
            ),
            'a link changed without a passkey ceremony',
          );
          assert.equal(
            (
              await db.query(
                'SELECT 1 FROM platform.staff_record_links WHERE principal_id=$1',
                [technician.principal],
              )
            ).rowCount,
            0,
            'a link row exists without a passkey ceremony',
          );
        }
        await ceremony('link-record', technician.principal, worker);

        const state = (key: string, entity: string = ids.entityIds.party) =>
          scoped(serving, realm, async (c) => {
            await c.query('SET TRANSACTION READ ONLY');
            return (
              await c.query(
                'SELECT * FROM platform.staff_record_link_state($1,$2)',
                [entity, key],
              )
            ).rows;
          });
        assert.deepEqual(await state(worker), [
          { eligible: true, holder: 'Tess Technician' },
        ]);
        assert.deepEqual(
          await state(salesperson),
          [{ eligible: false, holder: null }],
          'an ineligible party read as eligible in the link state',
        );
        assert.deepEqual(await state(retired), [
          { eligible: false, holder: null },
        ]);
        const unlinkedWorker = await party('worker');
        assert.deepEqual(await state(unlinkedWorker), [
          { eligible: true, holder: null },
        ]);
        assert.deepEqual(
          await state(worker, ids.entityIds.role),
          [],
          'a record of an undeclared entity stated a link',
        );

        // The page's "Linked to" fact states the same three cases.
        const fact = 'northstar.app:metric.account_link_status';
        const stated = async (recordId: string) => {
          const run = withAccountLinkState(serving, async (request) => ({
            ...request.result,
          }));
          const result = await run({
            view: runtime.views.a,
            arguments: {},
            gateway: runtime.queryGateway,
            definition: {
              queryId: 'q',
              sourceEntityId: ids.entityIds.party,
              readModel: { resultFields: { account_link_status: fact } },
            },
            result: {
              outcome: 'exact',
              records: [{ recordId, values: {} }],
            },
          } as never);
          return (result.records[0]!.values as Record<string, unknown>)[fact];
        };
        assert.equal(await stated(worker), 'Tess Technician');
        assert.equal(await stated(unlinkedWorker), 'Not linked');
        assert.equal(
          await stated(salesperson),
          'Not eligible',
          'an ineligible party read as eligible on the page',
        );

        // A read-only snapshot resolves without locks; the locking resolver
        // cannot run there at all.
        const snapshot = (who: string) =>
          scoped(serving, realm, async (c) => {
            await c.query('SET TRANSACTION READ ONLY');
            await c.query(
              "SELECT set_config('north_star.principal_id',$1,true)",
              [who],
            );
            return (
              await c.query(
                'SELECT * FROM north_star_internal.staff_linked_record_read()',
              )
            ).rows;
          });
        assert.deepEqual(await snapshot(technician.principal), [
          { entity_id: ids.entityIds.party, record_id: worker },
        ]);
        assert.deepEqual(await snapshot(other.principal), []);
        await assert.rejects(
          scoped(serving, realm, async (c) => {
            await c.query('SET TRANSACTION READ ONLY');
            await c.query(
              "SELECT set_config('north_star.principal_id',$1,true)",
              [technician.principal],
            );
            await c.query('SELECT * FROM platform.staff_linked_record()');
          }),
          { code: '25006' },
        );
        await db.query(
          "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
          [technician.principal],
        );
        assert.deepEqual(
          await snapshot(technician.principal),
          [],
          'a deactivated account still resolved a record in a snapshot',
        );
        await db.query(
          "UPDATE platform.staff_accounts SET status='active' WHERE principal_id=$1",
          [technician.principal],
        );

        // An owner inside recovery cool-off changes no link.
        await db.query(
          "UPDATE platform.staff_accounts SET decisions_after=now()+interval '24 hours' WHERE principal_id=$1",
          [owner.principal],
        );
        await assert.rejects(
          link(technician.principal, worker, false),
          refused,
          'an owner in recovery cool-off changed a link',
        );
        await assert.rejects(
          ceremony('unlink-record', technician.principal, worker),
        );
        await db.query(
          'UPDATE platform.staff_accounts SET decisions_after=NULL WHERE principal_id=$1',
          [owner.principal],
        );

        // An ended assignment is history.
        await link(technician.principal, worker, false);
        await assert.rejects(
          db.query(
            'UPDATE platform.staff_record_links SET unlinked_by=$1 WHERE unlinked_at IS NOT NULL',
            [other.principal],
          ),
          /append-only/,
          'an ended link row was rewritten',
        );
        assert.deepEqual(await snapshot(technician.principal), []);
      } finally {
        await identity.end();
      }
    },
    partyModuleDefinition(ids.namespace, { salesMasterData: true }),
  );
});
