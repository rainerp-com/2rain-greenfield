// postgres-suite: postgres-681 (estimate 118 s)
/**
 * PROGRAMS-ROLE-1: a list that all companies share is read by a workflow only by
 * the mark for exactly that list on its role for programs, beside the read, and
 * only as far as whoever approved it reads that list whole. On a made-up type.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { APP_ROLE_GRANT } from '../../packages/canonical-model/src/program-rights.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { workflowRoleNeeds } from '../../packages/postgres-provider/src/workflow-role-needs.js';
import { authorizeCurrentPolicy } from '../../packages/runtime/src/request-runtime-view.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { flowDesk, type FlowMade } from '../helpers/workflow-flow-desk.js';
import { DAY, J, levyOver250, RAISE } from '../helpers/workflow-flow-text.js';
import {
  companyOf,
  entity,
  field,
  query,
  relation,
} from '../helpers/workflow-flow-world.js';

const DEPOT = [
  {
    kind: 'addRecordType',
    label: 'Depot',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: entity('outing'),
    label: 'Depot',
    target: entity('depot'),
  },
];
const read = (type: string) =>
  [`northstar.app:permission.custom_${type}_read`, entity(type)] as const;
const MARK = [
  'northstar.programs:permission.shared_read_custom_depot',
  entity('depot'),
] as const;
const BOUNDARY = [
  'northstar.runtime:permission.semantic-query-boundary',
  'northstar.runtime:gateway.semantic-query',
] as const;
/** With the one above, what every role of a company has. */
const REFUSED = 'SUSPENDED current-policy-refused';
const SCOPE = [
  'northstar.runtime:permission.legal-entity-read-scope',
  'northstar.runtime:scope.legal-entity',
] as const;
const NAME = field('depot_name');
const LINK = relation('outing_depot');

/** It says where an outing was brought back to, if it finds that. */
function saysWhere(): FlowMade {
  const { trigger, fixtures } = levyOver250();
  const { event } = fixtures[0]!;
  const input = {
    recordId: event.recordId,
    [companyOf('outing_get')]: event.legalEntityId,
    relationTargets: [LINK],
  };
  const says = 'Back at Harbour';
  const depot = randomUUID();
  return {
    workflowId: 'back-at-depot',
    trigger,
    grants: {
      operations: [],
      queries: [query('depot_get'), query('outing_get')],
      proposes: [RAISE],
    },
    body: `
  const outing = sdk.query(${J(query('outing_get'))}, { recordId: event.recordId, ${J(companyOf('outing_get'))}: event.legalEntityId, relationTargets: [${J(LINK)}] }).records[0];
  const linked = outing?.relationLabels?.[${J(LINK)}]?.recordId;
  if (!linked) return;
  const depot = sdk.query(${J(query('depot_get'))}, { recordId: linked }).records[0]?.values[${J(NAME)}];
  if (!depot) return;
  const ticket = sdk.propose(${J(RAISE)}, { recordId: outing.recordId }, 'Back at ' + depot);
  if (sdk.waitFor([{ milliseconds: ${String(DAY)} }, { ticket }]).branch === 0) sdk.withdraw(ticket);
`,
    fixtures: [
      {
        event,
        effects: [
          {
            call: { kind: 'query', id: query('outing_get'), input },
            result: {
              outcome: 'exact',
              records: [
                {
                  recordId: event.recordId,
                  revision: 2,
                  values: {},
                  relationLabels: {
                    [LINK]: { recordId: depot, label: null },
                  },
                },
              ],
            },
          },
          {
            call: {
              kind: 'query',
              id: query('depot_get'),
              input: { recordId: depot },
            },
            result: {
              outcome: 'exact',
              records: [
                { recordId: depot, revision: 1, values: { [NAME]: 'Harbour' } },
              ],
            },
          },
          {
            call: {
              kind: 'propose',
              act: RAISE,
              input: { recordId: event.recordId },
              says,
            },
            result: 2,
          },
          {
            call: {
              kind: 'waitFor',
              branches: [{ milliseconds: DAY }, { ticket: 2 }],
            },
            result: {
              branch: 1,
              tickets: [{ ticket: 2, answer: 'declined', recordId: null }],
            },
          },
        ],
      },
    ],
  };
}

test(
  'a workflow reads a list that all companies share by its mark alone',
  { timeout: 600_000 },
  (t) =>
    withEphemeralPostgres(
      'programs-role-shared',
      async ({ connection, pool }) => {
        const desk = await flowDesk(
          connection,
          pool,
          'shared',
          ['outing', 'depot'],
          DEPOT,
        );
        try {
          const { tenantId, environmentId } = desk;
          const scope = [tenantId, environmentId];
          const made = saysWhere();
          const robot = workflowAutomationPrincipal(
            tenantId,
            environmentId,
            made.workflowId,
          );
          await desk.automate(made);
          const company = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
          /** What an owner signed is another test's; here the robot has these roles. */
          const holds = async (
            ...roles: (readonly (readonly [string, string])[])[]
          ) => {
            await pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL',
              [robot],
            );
            const client = await pool.connect();
            try {
              await client.query("SET session_replication_role='replica'");
              for (const grants of roles) {
                const id = randomUUID();
                await client.query(
                  'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version) VALUES($1,$2,$3::uuid,$4,true)',
                  [...scope, id, `staff-business:made:${id}`],
                );
                for (const pair of [APP_ROLE_GRANT, BOUNDARY, SCOPE, ...grants])
                  await client.query(
                    'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
                    [...scope, id, ...pair],
                  );
                await client.query(
                  'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)',
                  [...scope, robot, id, company],
                );
              }
            } finally {
              await client.query("SET session_replication_role='origin'");
              client.release();
            }
          };
          const depot = randomUUID();
          await desk.world.invoke('custom_depot_create', {
            recordId: depot,
            values: { [field('depot_name')]: 'Harbour' },
            relations: {},
          });
          const says = async (name: string) => {
            const { recordId } = await desk.world.create(
              'custom_outing',
              { name },
              { depot } as never,
            );
            await desk.world.invoke('custom_outing_action_came_back', {
              recordId,
              expectedRevision: 1,
            });
            await desk.work();
            const { rows } = await pool.query<{ says: string }>(
              `SELECT convert_from(plan,'UTF8')::jsonb->>'says' AS says FROM platform.workflow_proposals WHERE record_id=$1`,
              [recordId],
            );
            const [run] = await desk.runs(recordId, made.workflowId);
            return rows[0]?.says ?? `${run?.status} ${run?.reason}`;
          };
          const outing = read('outing');

          await t.test('its role needs the read and the mark', async () => {
            const view = await desk.gateway.loadView({
              tenantId,
              environmentId,
              principalId: robot,
            });
            const { needs } = workflowRoleNeeds(view, made as never);
            assert.deepEqual(
              needs.map(({ permissionId }) => permissionId),
              [read('depot')[0], outing[0], MARK[0]],
            );
          });
          await t.test(
            'with both it finds what the link leads to',
            async () => {
              await holds([outing, read('depot'), MARK]);
              assert.equal(await says('Marked'), 'Back at Harbour');
            },
          );
          await t.test('without the mark it finds nothing', async () => {
            await holds([outing, read('depot')]);
            assert.equal(await says('Unmarked'), REFUSED);
          });
          await t.test(
            'the mark in one role and the read in another do not add up',
            async () => {
              await holds([outing, read('depot')], [MARK]);
              assert.equal(await says('Apart'), REFUSED);
            },
          );
          await t.test('the mark opens no act', async () => {
            const create = 'northstar.app:permission.custom_depot_create';
            await holds([
              outing,
              read('depot'),
              MARK,
              [create, entity('depot')],
            ]);
            const policy = new PostgresCurrentPolicyGateway(
              desk.runtimePool,
              [
                {
                  action: 'create',
                  permissionId: create,
                  resourceId: entity('depot'),
                },
              ],
              [],
              undefined,
              undefined,
              { companyId: company },
            );
            const { decision } = await authorizeCurrentPolicy(
              policy,
              await desk.gateway.loadView({
                tenantId,
                environmentId,
                principalId: robot,
              }),
              create,
              { kind: 'registeredSemanticQueryPolicyInput' },
            );
            assert.equal(decision, 'DENY');
          });
          await t.test(
            'nor what whoever approved it may not read',
            async () => {
              await pool.query(
                `UPDATE platform.current_policy_permission_grants g SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL
             AND NOT EXISTS (SELECT FROM platform.current_policy_memberships m WHERE m.role_id=g.role_id AND m.principal_id=$2)`,
                [read('depot')[0], robot],
              );
              await holds([outing, read('depot'), MARK]);
              assert.equal(await says('Not theirs'), REFUSED);
            },
          );
        } finally {
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
