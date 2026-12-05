// postgres-suite: postgres-21 (estimate 40 s)
import assert from 'node:assert/strict';
import { changeRecordLink } from '../helpers/staff-link-ceremony.js';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';
import { StaffIdentity } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import { CONTEXT_OPERAND_IDS } from '../../packages/canonical-model/src/index.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  PARTY_IDS,
  partyModuleDefinition,
} from '../fixtures/g2/party/definition.js';
import {
  invokePartyOperation,
  PARTY_TEST_SCOPE,
  viewForPrincipal,
  withRealPartyRuntime,
} from '../fixtures/g2/party/runtime-harness.js';

const ids = PARTY_IDS;
const option = (name: string) => ids.namespace + ':option.' + name;
const holder = ids.fieldIds.defaultSalespersonPartyId;

test('a view bound to the viewer lists each signed-in person their own rows, refuses a client value and tells an unlinked person why it is empty', async () => {
  await withRealPartyRuntime(
    'viewer-filters',
    async (runtime) => {
      const db = runtime.adminPool;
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
          return { principal, token };
        }
        const owner = await account('staff-owner', 'Owner'),
          bea = await account('staff-member', 'Bea'),
          ivo = await account('staff-member', 'Ivo'),
          una = await account('staff-member', 'Una');

        async function party(
          name: string,
          values: Record<string, string> = {},
          kind?: string,
        ) {
          const recordId = randomUUID();
          const created = await invokePartyOperation(
            runtime,
            runtime.views.a,
            'party_create',
            {
              recordId,
              values: {
                [ids.fieldIds.name]: name,
                [ids.fieldIds.number]: recordId,
                ...values,
              },
            },
          );
          assert.equal(created.outcome, 'succeeded');
          if (kind)
            assert.equal(
              (
                await invokePartyOperation(
                  runtime,
                  runtime.views.a,
                  'party_role_create',
                  {
                    recordId: randomUUID(),
                    values: {
                      [ids.fieldIds.roleKind]: option(kind),
                      [ids.fieldIds.roleStatus]: option('active'),
                    },
                    relations: { [ids.relationIds.roleParty]: recordId },
                  },
                )
              ).outcome,
              'succeeded',
            );
          return recordId;
        }
        const workerBea = await party('Bea Worker', {}, 'worker'),
          workerIvo = await party('Ivo Worker', {}, 'worker');
        const mineOfBea = [
          await party('Bea one', { [holder]: workerBea }),
          await party('Bea two', { [holder]: workerBea }),
        ];
        const mineOfIvo = [await party('Ivo one', { [holder]: workerIvo })];
        const nobody = await party('Unassigned');
        await changeRecordLink(
          identity,
          realm,
          owner.token,
          bea.principal,
          workerBea,
          true,
        );
        await changeRecordLink(
          identity,
          realm,
          owner.token,
          ivo.principal,
          workerIvo,
          true,
        );

        const list = async (who: string, extra: Record<string, unknown>) =>
          runtime.queryGateway.invoke(await viewForPrincipal(runtime, who), {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${ids.namespace}:query.party_list`,
            arguments: {
              includeArchived: false,
              list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 50,
                relationLabels: [],
                schemaVersion: SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
                ...extra,
              },
            },
          });
        const mine = [
          { fieldId: holder, operand: CONTEXT_OPERAND_IDS.currentRecord },
        ];
        const rows = (result: Awaited<ReturnType<typeof list>>) =>
          result.records.map((row) => row.recordId).sort();

        // The caller never names the person.
        await assert.rejects(
          list(bea.principal, {
            viewerFilters: [{ ...mine[0], value: workerIvo }],
          }),
          /./,
          'a client value was accepted for a viewer-bound field',
        );
        await assert.rejects(
          list(bea.principal, {
            viewerFilters: mine,
            fieldFilters: [{ fieldId: holder, value: workerIvo }],
          }),
          /./,
          'a literal was compared on a viewer-bound field',
        );
        await assert.rejects(
          list(bea.principal, {
            fieldFilters: [
              { fieldId: holder, value: CONTEXT_OPERAND_IDS.currentRecord },
            ],
          }),
          /./,
          'a viewer operand was accepted as a literal value',
        );

        const forBea = await list(bea.principal, { viewerFilters: mine });
        assert.deepEqual(
          rows(forBea),
          [...mineOfBea].sort(),
          'Bea saw rows that are not hers',
        );
        // Nothing the viewer resolved to comes back in the answer.
        assert.ok(
          !JSON.stringify(forBea.listCoverage).includes(workerBea) &&
            !JSON.stringify(forBea.listCoverage).includes(bea.principal),
          'the resolved viewer leaked into the list answer',
        );
        assert.deepEqual(forBea.listCoverage?.viewer, { linked: true });
        const forIvo = await list(ivo.principal, { viewerFilters: mine });
        assert.deepEqual(rows(forIvo), [...mineOfIvo].sort());
        // The tab count follows the same binding.
        const counted = await list(bea.principal, {
          viewCounts: [
            {
              viewId: 'northstar.app:view.mine',
              filters: [],
              viewerFilters: mine,
            },
          ],
        });
        assert.equal(
          counted.listCoverage?.viewCounts?.[0]?.totalCount,
          2,
          'a Mine tab counted other people’s rows',
        );

        const forUna = await list(una.principal, { viewerFilters: mine });
        assert.deepEqual(rows(forUna), [], 'an unlinked person was shown rows');
        assert.deepEqual(
          forUna.listCoverage?.viewer,
          { linked: false },
          'an unlinked person was not told they are not linked',
        );
        // Unfiltered access is untouched: the filter only narrows.
        const everyone = await list(una.principal, {});
        assert.ok(rows(everyone).includes(nobody));
        assert.equal(everyone.listCoverage?.viewer, undefined);

        // Relinking re-resolves for the same viewer, never a stale record.
        await changeRecordLink(
          identity,
          realm,
          owner.token,
          bea.principal,
          workerBea,
          false,
        );
        assert.deepEqual(
          rows(await list(bea.principal, { viewerFilters: mine })),
          [],
        );
      } finally {
        await identity.end();
      }
    },
    partyModuleDefinition(ids.namespace, { salesMasterData: true }),
  );
});
