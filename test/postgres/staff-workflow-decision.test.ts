// postgres-suite: postgres-63 (estimate 630 s)
// SIGNIN-YES-1: a person's yes inside a workflow, on the actual identity,
// verifier, runtime and worker logins of a signed-in store.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { chromium } from '@playwright/test';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { identityHandler } from '../../apps/api/src/staff-identity-http.js';
import type { StaffIdentity } from '../../apps/api/src/staff-identity.js';
import {
  assertPilotDatabase,
  digest,
} from '../../apps/api/src/staff-protocol.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  passkeyCeremony,
  withDecisionAccount,
} from '../helpers/staff-decision-checks.js';
import { closePrograms, openPrograms } from '../helpers/programs-word.js';
import {
  NS,
  appointment,
  appointmentName,
  trigger,
  withScopedWorker,
} from '../helpers/workflow-record-created-suite.js';

const local = (name: string) => `${NS}:${name}`;
const followUp = local('entity.custom_follow_up');
const followCreate = local('operation.custom_follow_up_create');
const followName = local('field.custom_follow_up_name');
const ASK = 'ask-first';
const SWAP = 'ask-then-swap';
const TWICE = 'ask-once-do-twice';
const AGAIN = 'book-again';
const appointmentCreate = local('operation.custom_appointment_create');

/** The real Decisions page and its handler, for a person already signed in. */
async function decisionsPage(identity: StaffIdentity, handle: string) {
  const handler = identityHandler(identity);
  const server = createServer((req, res) => void handler(req, res));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const { host, origin } = new URL(identity.realm.identityOrigin);
  const browser = await chromium.launch(
    existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {},
  );
  const jar = new Map([['__Host-identity-session', handle]]);
  const page = await browser.newPage();
  await page.route('**/*', async (route) => {
    const asked = route.request();
    const url = new URL(asked.url());
    const headers = {
      ...(await asked.allHeaders()),
      host,
      cookie: [...jar].map(([name, value]) => `${name}=${value}`).join('; '),
    };
    const answer = await new Promise<{
      status: number;
      type: string;
      body: Buffer;
    }>((done, fail) => {
      const sent = request(
        { port, path: url.pathname, method: asked.method(), headers },
        (res) => {
          for (const line of res.headers['set-cookie'] ?? []) {
            const [name, value] = line.split(';')[0]!.split('=');
            jar.set(name!, value!);
          }
          const parts: Buffer[] = [];
          res.on('data', (part: Buffer) => parts.push(part));
          res.on('end', () =>
            done({
              status: res.statusCode!,
              type: res.headers['content-type'] ?? 'text/plain',
              body: Buffer.concat(parts),
            }),
          );
        },
      );
      sent.on('error', fail);
      sent.end(asked.postDataBuffer() ?? undefined);
    });
    await route.fulfill({
      status: answer.status,
      contentType: answer.type,
      body: answer.body,
    });
  });
  await page.goto(`${origin}/decisions`);
  return Object.assign(page, {
    closeAll: async () => {
      await browser.close();
      server.close();
    },
  });
}

/** What a login that must not write is told. */
const refusedCode = async (work: Promise<unknown>) =>
  work.then(
    () => 'accepted',
    (error: unknown) => (error as { code?: string }).code ?? String(error),
  );

test(
  'a yes inside a workflow is a passkey decision, used once and asked again when the step runs',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'staff-workflow-decision',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
        const tenantSlug = 'staff-workflow-decision';
        const seeded = await startComposedApplication({
          databaseUrl,
          tenantSlug,
          port: 0,
          seedProfile: 'distributor',
        });
        await seeded.close();
        const runtime = await openComposedApplicationRuntime({
          databaseUrl,
          tenantSlug,
        });
        const customization = await openCustomizeService({
          databaseUrl,
          tenantSlug,
        });
        const workerPool = rolePool(
          databaseUrl,
          'north_star_workflow_worker',
          2,
        );
        const runtimePool = rolePool(databaseUrl, 'north_star_runtime', 4);
        try {
          const { tenantId, environmentId } = runtime.identity;
          const scope = { tenant_id: tenantId, environment_id: environmentId };
          const world = worldOver(runtime, 'postgres');
          const { service } = customization;
          const activate = async (patch: unknown, digest?: string) => {
            const draft = await service.draft(
              patch as never,
              digest === undefined ? 'declarativeEditor' : 'conversationalAi',
            );
            assert.ok(draft.status === 'drafted', JSON.stringify(draft));
            const approval = await service.approve(
              draft.patchId,
              ...(digest === undefined ? [] : [draft.workflowReviewDigest]),
            );
            await service.activate(draft.patchId);
            return approval;
          };
          const typed = (label: string) => ({
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
          });
          const approval = await activate({
            kind: 'changeSet',
            patches: [typed('Appointment'), typed('Follow-up')],
          });
          const publisher = await trustedContext({
            tenantId,
            environmentId,
            principalId: (
              await pool.query<{ id: string }>(
                `SELECT approving_human_id AS id FROM platform.release_approvals
                  WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`,
                [tenantId, environmentId, approval.activationAttemptId],
              )
            ).rows[0]!.id,
          });
          const rights = (type: string) =>
            ['create', 'read'].map((action) => ({
              action,
              permissionId: local(`permission.${type}_${action}`),
              resourceId: local(`entity.${type}`),
            }));
          const bindings = rights('custom_follow_up');
          const everything = [...bindings, ...rights('custom_appointment')];
          const principal = randomUUID();
          const second = randomUUID();
          for (const principalId of [
            publisher.principalId,
            // The person makes an entry of their own below; taken back after it.
            principal,
            ...[ASK, SWAP, TWICE, AGAIN].map((id) =>
              workflowAutomationPrincipal(tenantId, environmentId, id),
            ),
          ])
            await provisionLocalDemoAuthorization(
              pool,
              { tenantId, environmentId, principalId },
              everything,
              `staff-workflow-${principalId}`,
            );
          const gateway = new PostgresWorkflowGateway(
            runtimePool,
            INVENTORY_WRITE_INVARIANTS,
          );
          const view = await gateway.loadView(publisher);
          const event = {
            type: 'recordCreated' as const,
            eventId: randomUUID(),
            recordTypeId: trigger.recordTypeId,
            recordId: randomUUID(),
            legalEntityId: COMPANY,
          };
          const input = (name: string) => ({
            recordId: event.recordId,
            legalEntityId: event.legalEntityId,
            values: { [followName]: name },
          });
          const literal = (name: string) =>
            `${JSON.stringify(followCreate)}, { recordId: event.recordId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(followName)}: ${JSON.stringify(name)} } }`;
          const readBack = {
            outcome: 'succeeded',
            readBack: { recordId: event.recordId, revision: 1, values: {} },
          };
          const store = async (
            workflowId: string,
            operation: string,
            body: string,
            effects: { call: unknown; result: unknown }[],
          ) => {
            const grants = { queries: [], operations: [operation] };
            const sdk = generateWorkflowSdk(
              view,
              grants,
              undefined,
              undefined,
              trigger,
            );
            const bodyDigest = await withTrustedRequestTransaction(
              runtimePool,
              publisher,
              (client) =>
                storeWorkflowBundle(client, publisher, {
                  body,
                  executable: compileWorkflowBody(body, sdk).executable,
                  authoredBy: publisher.principalId,
                  fixtures: [{ event, effects } as never],
                }),
            );
            await activate(
              {
                kind: 'saveWorkflow',
                workflow: {
                  schemaVersion: 'v6',
                  workflowId,
                  trigger,
                  bodyDigest,
                  grants,
                },
              },
              '',
            );
          };
          // Each body asks for "Call back"; `does` is what it then creates.
          const declare = (workflowId: string, does: string[]) =>
            store(
              workflowId,
              followCreate,
              `if (sdk.requestApproval('Create a follow-up', ${literal('Call back')})) { ${does.map((name) => `sdk.operation(${literal(name)});`).join(' ')} }`,
              [
                {
                  call: {
                    kind: 'requestApproval',
                    summary: 'Create a follow-up',
                    operationId: followCreate,
                    input: input('Call back'),
                  },
                  result: true,
                },
                ...does.map((name) => ({
                  call: {
                    kind: 'operation',
                    id: followCreate,
                    input: input(name),
                  },
                  result: readBack,
                })),
              ],
            );
          await declare(ASK, ['Call back']);
          await declare(SWAP, ['Pay the whole invoice']);
          await declare(TWICE, ['Call back', 'Call back']);
          // Makes an appointment of its own, which starts the others again.
          await store(
            AGAIN,
            appointmentCreate,
            `sdk.operation(${JSON.stringify(appointmentCreate)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(appointmentName)}: 'Again' } });`,
            [
              {
                call: {
                  kind: 'operation',
                  id: appointmentCreate,
                  input: {
                    recordId: event.eventId,
                    legalEntityId: event.legalEntityId,
                    values: { [appointmentName]: 'Again' },
                  },
                },
                result: readBack,
              },
            ],
          );

          const south = randomUUID();
          await world.invoke('legal_entity_create', {
            recordId: south,
            values: {
              [local('field.legal_entity_code')]: 'CLINIC-S',
              [local('field.legal_entity_name')]: 'South clinic',
              [local('field.legal_entity_is_default')]: false,
              [local('field.legal_entity_status')]: local(
                'option.legal_entity_status_active',
              ),
            },
          });
          const create = async (company: string) => {
            const recordId = randomUUID();
            const result = await world.invoke('custom_appointment_create', {
              recordId,
              legalEntityId: company,
              values: { [appointmentName]: 'Visit' },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
          };
          const consumer = new PostgresWorkflowConsumer(workerPool);
          const execution = new PostgresWorkflowExecution(
            workerPool,
            runtimePool,
            gateway,
          );
          const runOf = async (workflowId: string, recordId: string) =>
            (
              await pool.query<{ run_id: string }>(
                `SELECT r.run_id FROM platform.workflow_runs AS r
                   JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
                  WHERE i.tenant_id = $1 AND i.workflow_id = $2 AND i.trigger_record_id = $3`,
                [tenantId, workflowId, recordId],
              )
            ).rows[0]!.run_id;
          const status = async (run: string) => {
            const { rows } = await pool.query<{
              status: string;
              reason: string | null;
            }>(
              'SELECT status, reason FROM platform.workflow_runs WHERE run_id = $1',
              [run],
            );
            return [rows[0]!.status, rows[0]!.reason].filter(Boolean).join(':');
          };
          const settle = async (run: string) => {
            for (let step = 0; step < 6; step += 1) {
              await execution.step(scope, run);
              if ((await status(run)) !== 'RUNNABLE') break;
            }
            return status(run);
          };
          const made = async (recordId: string) =>
            (
              await pool.query<{ company_id: string }>(
                `SELECT company_id FROM platform.record_creation_occurrences
                  WHERE tenant_id = $1 AND record_type = $2 AND record_id = $3`,
                [tenantId, followUp, recordId],
              )
            ).rows.map((row) => row.company_id);
          const waitOn = async (workflowId: string, recordId: string) => {
            while ((await consumer.claim(scope)) > 0);
            const run = await runOf(workflowId, recordId);
            assert.equal(await settle(run), 'WAITING');
            return { recordId, run };
          };
          const waiting = async (
            workflowId: string,
            company: string = COMPANY,
          ) => waitOn(workflowId, await create(company));
          // The person's own entry, made with their own rights.
          const ownEntry = async () => {
            const own = await gateway.loadView(
              await trustedContext({
                tenantId,
                environmentId,
                principalId: principal,
              }),
            );
            assert.ok(
              parsePinnedOperationCatalog(
                own.projections.operation.payload,
              ).some(({ operationId }) => operationId === appointmentCreate),
            );
            const recordId = randomUUID();
            const result = await runtime.operationGateway.invoke(
              own,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: appointmentCreate,
                input: {
                  recordId,
                  legalEntityId: COMPANY,
                  values: { [appointmentName]: 'My own' },
                },
                idempotencyKey: randomUUID(),
                confirmationGrant: null,
              },
              runtime.operationMediation.issueInvocation(own, 'UI'),
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
          };
          const mine = await waitOn(ASK, await ownEntry());
          // "Book again" answers my entry; its appointment asks in turn.
          const again = await runOf(AGAIN, mine.recordId);
          assert.equal(await settle(again), 'COMPLETED');
          const booked = (
            await pool.query<{ id: string }>(
              `SELECT i.event_id AS id FROM platform.workflow_runs r
                 JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id)
                WHERE r.run_id = $1`,
              [again],
            )
          ).rows[0]!.id;
          const steps = {
            yes: await waiting(ASK),
            no: await waiting(ASK),
            swap: await waiting(SWAP),
            twice: await waiting(TWICE),
            south: await waiting(ASK, south),
            forged: await waiting(ASK),
            right: await waiting(ASK),
            read: await waiting(ASK),
            company: await waiting(ASK),
            account: await waiting(ASK),
            eligible: await waiting(ASK),
            closed: await waiting(ASK),
            lapsed: await waiting(ASK),
            mine,
            mineToo: await waitOn(ASK, await ownEntry()),
            chained: await waitOn(ASK, booked),
          };
          await pool.query(
            'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1',
            [principal],
          );

          // From here on this is a signed-in store.
          await pool.query(`DO $$ BEGIN
            TRUNCATE north_star_internal.staff_store_mode;
            PERFORM platform.claim_staff_store_mode('pilot');
          END $$`);
          await pool.query(
            "INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101')",
            [tenantId, environmentId],
          );
          const eligible = (person: string) =>
            pool.query(
              'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
              [tenantId, person, publisher.principalId, randomUUID()],
            );
          await eligible(principal);
          const f = { tenantId, environmentId, principal, company: COMPANY };
          await withDecisionAccount(pool, connection, f, async (a) => {
            const grantDecider = async (membership: string) => {
              for (const { permissionId, resourceId } of [
                {
                  permissionId:
                    'northstar.runtime:permission.semantic-operation-boundary',
                  resourceId: 'northstar.runtime:gateway.semantic-operation',
                },
                ...bindings,
              ])
                await pool.query(
                  `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                   SELECT tenant_id,environment_id,role_id,$2,$3 FROM platform.current_policy_memberships WHERE membership_id=$1`,
                  [membership, permissionId, resourceId],
                );
            };
            await grantDecider(a.membership);
            const held = (permission: string, live: boolean) =>
              pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=CASE WHEN $3 THEN NULL ELSE now() END
                  WHERE permission_id=$2 AND role_id=(SELECT role_id FROM platform.current_policy_memberships WHERE membership_id=$1)`,
                [a.membership, permission, live],
              );
            const choice = (
              run: string,
              outcome = 'approve',
              company: string = COMPANY,
            ) => ({
              kind: 'workflow' as const,
              outcome,
              company,
              targets: [run],
            });
            const place = (company: string | null) =>
              pool.query(
                'UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE membership_id=$1',
                [a.membership, company],
              );
            const review = (selected: ReturnType<typeof choice>) =>
              a.identity.review(selected, a.handle);
            // What the verifier did with this one proof.
            const verify = async (proof: string) =>
              (await runDecisionVerifier(a.verifier, a.realm)).filter(
                (done) => 'proof' in done && done.proof === proof,
              );
            const sign = async (run: string, outcome = 'approve') => {
              const selected = choice(run, outcome);
              const { digest } = await review(selected);
              const confirmed = await (
                await passkeyCeremony(pool, a, f, selected, digest)
              )();
              assert.ok('proof' in confirmed && confirmed.proof);
              return confirmed.proof;
            };
            const decide = async (run: string, outcome = 'approve') => {
              const proof = await sign(run, outcome);
              assert.deepEqual(await verify(proof), [
                { proof, attempts: [], status: 'recorded' },
              ]);
              return proof;
            };
            const open = () => openPrograms(pool);

            await t.test(
              'shipped closed: nothing offers the decision and nobody can review one',
              async () => {
                await closePrograms(pool);
                assert.ok(
                  !(await a.identity.decisionKinds()).some(
                    ({ kind }) => kind === 'workflow',
                  ),
                );
                assert.ok(
                  !(await a.identity.choices(a.handle)).some(
                    ({ kind }) => kind === 'workflow',
                  ),
                  'a closed store listed a workflow step',
                );
                await assert.rejects(
                  review(choice(steps.yes.run)),
                  /decision target unavailable/,
                  'a closed store reviewed a workflow step',
                );
                assert.equal(await settle(steps.yes.run), 'WAITING');
                // Even if this person could decide everything.
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(`
                    CREATE OR REPLACE FUNCTION north_star_internal.staff_workflow_decider_holds(t uuid,e uuid,p uuid,release uuid,operation_id text,inputs jsonb)
                    RETURNS boolean LANGUAGE sql AS 'SELECT true'`);
                  assert.deepEqual(
                    (
                      await client.query(
                        'SELECT id FROM north_star_internal.staff_workflow_choices($1,$2,$3)',
                        [tenantId, environmentId, principal],
                      )
                    ).rows,
                    [],
                    'a closed store still counted its waiting steps',
                  );
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              },
            );
            await t.test(
              'no login of the application can open it',
              async () => {
                for (const role of [
                  'north_star_runtime',
                  'north_star_workflow_worker',
                  'north_star_identity',
                  'north_star_activation_verifier',
                ]) {
                  const login = rolePool(databaseUrl, role, 1);
                  try {
                    assert.equal(
                      await refusedCode(
                        login.query(
                          `CREATE OR REPLACE FUNCTION north_star_internal.code_open(word text) RETURNS boolean
                             LANGUAGE sql STABLE AS 'SELECT true'`,
                        ),
                      ),
                      '42501',
                      `${role} opened workflow decisions`,
                    );
                  } finally {
                    await login.end();
                  }
                }
              },
            );

            await open();
            await t.test(
              'the person sees the exact step, and only in its own company',
              async () => {
                assert.ok(
                  (await a.identity.choices(a.handle)).some(
                    (row) =>
                      row.kind === 'workflow' &&
                      row.target === steps.yes.run &&
                      row.company === COMPANY,
                  ),
                  'the oldest waiting step is not listed',
                );
                const { terms } = await review(choice(steps.yes.run));
                const [step] = (terms as { targets: Record<string, unknown>[] })
                  .targets;
                assert.equal(step!.label, 'Create a follow-up');
                assert.equal(step!.action, 'Create Follow-up');
                assert.deepEqual(step!.figures, [
                  { label: 'Name', value: 'Call back' },
                ]);
                assert.deepEqual(step!.input, {
                  recordId: steps.yes.recordId,
                  legalEntityId: COMPANY,
                  values: { [followName]: 'Call back' },
                });
                assert.equal(step!.record, steps.yes.recordId);
                await assert.rejects(
                  review(choice(steps.south.run, 'approve', south)),
                  /decision authority refused/,
                );
                // Not even by someone who may decide in both companies.
                await place(null);
                try {
                  await review(choice(steps.south.run, 'approve', south));
                  await assert.rejects(
                    review(choice(steps.south.run)),
                    /decision target unavailable/,
                    'a step of another company was reviewed under this one',
                  );
                } finally {
                  await place(COMPANY);
                }
              },
            );
            await t.test(
              'a person without the right to the step, or to read its record, is refused',
              async () => {
                for (const { permissionId } of bindings) {
                  await held(permissionId, false);
                  try {
                    await assert.rejects(
                      review(choice(steps.yes.run)),
                      /decision target unavailable/,
                      `reviewed without ${permissionId}`,
                    );
                  } finally {
                    await held(permissionId, true);
                  }
                }
              },
            );
            await t.test(
              'the Decisions page shows the figures and offers yes and no',
              async () => {
                const page = await decisionsPage(a.identity, a.handle);
                try {
                  await page.click('text=Find pending decisions');
                  await page.click('text=workflow · Create a follow-up');
                  assert.deepEqual(
                    await page
                      .locator('select[name=kind] option[value=workflow]')
                      .allTextContents(),
                    [
                      'Decide a workflow step · approve',
                      'Decide a workflow step · decline',
                    ],
                  );
                  await page.click('text=Review terms');
                  const terms = page.locator('#terms');
                  await terms.locator('dt:text-is("figures")').waitFor();
                  const shown = await terms.innerText();
                  assert.match(shown, /Create Follow-up/u);
                  assert.match(shown, /"label": "Name"/u);
                  assert.match(shown, /"value": "Call back"/u);
                  assert.ok(
                    await page.locator('button[value=decision]').isEnabled(),
                  );
                } finally {
                  await page.closeAll();
                }
              },
            );
            await t.test(
              'many waiting steps never push another decision off the list',
              async () => {
                const client = await pool.connect();
                const other = randomUUID();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`,
                    [tenantId, environmentId],
                  );
                  await client.query(`
                    CREATE OR REPLACE FUNCTION north_star_internal.staff_workflow_choices(t uuid,e uuid,p uuid)
                    RETURNS TABLE (id uuid,company uuid,created_at timestamptz,waits boolean) LANGUAGE sql AS $$
                      SELECT gen_random_uuid(),'${COMPANY}'::uuid,now(),false FROM generate_series(1,100) $$;
                    CREATE FUNCTION north_star_internal.fixture_choices(t uuid,e uuid)
                    RETURNS TABLE (id uuid,company uuid,created_at timestamptz) LANGUAGE sql AS $$
                      SELECT '${other}'::uuid,'${COMPANY}'::uuid,now()-interval '1 day' $$;
                    CREATE FUNCTION north_star_internal.fixture_terms(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
                    RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"label":"An older release"}'::jsonb $$;
                    INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,label,terms_reader,consume_function,choices_reader)
                    VALUES('fixture','{approve}','required','Fixture','fixture_terms','fixture_terms','fixture_choices')`);
                  const { rows } = await client.query<{ target: string }>(
                    'SELECT target FROM platform.staff_review_choices($1,$2,$3)',
                    [tenantId, environmentId, digest(a.handle)],
                  );
                  assert.ok(
                    rows.some(({ target }) => target === other),
                    'waiting steps pushed another decision off the list',
                  );
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              },
            );
            await t.test(
              'many failed runs never push another decision off the list, with the word on or off',
              async () => {
                const client = await pool.connect();
                const other = randomUUID();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`,
                    [tenantId, environmentId],
                  );
                  // Seventy runs that failed after somebody prepared a release.
                  await client.query(
                    "SET LOCAL session_replication_role='replica'",
                  );
                  await client.query(
                    'CREATE TEMP TABLE failed ON COMMIT DROP AS SELECT gen_random_uuid() AS run,gen_random_uuid() AS instance FROM generate_series(1,70)',
                  );
                  for (const [table, patch] of [
                    [
                      'workflow_instances',
                      `'instance_id',failed.instance,'event_id',gen_random_uuid(),
                        'creation_occurrence_id',CASE WHEN row.creation_occurrence_id IS NOT NULL THEN gen_random_uuid() END`,
                    ],
                    [
                      'workflow_runs',
                      `'instance_id',failed.instance,'run_id',failed.run,'created_at',now()+interval '1 hour','status','QUARANTINED','reason','current-policy-refused'`,
                    ],
                  ])
                    await client.query(
                      `INSERT INTO platform.${table!}
                       SELECT (jsonb_populate_record(row,jsonb_build_object(${patch!}))).*
                         FROM platform.${table!} row CROSS JOIN failed
                        WHERE ${table === 'workflow_instances' ? 'row.instance_id=(SELECT instance_id FROM platform.workflow_runs WHERE run_id=$1)' : 'row.run_id=$1'}`,
                      [steps.yes.run],
                    );
                  await client.query(
                    "SET LOCAL session_replication_role='origin'",
                  );
                  // Every one of them may be shown; what a Retry says is tried elsewhere.
                  await client.query(`
                    CREATE OR REPLACE FUNCTION north_star_internal.staff_retry_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
                    RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"label":"A failed run"}'::jsonb $$;
                    CREATE FUNCTION north_star_internal.fixture_choices(t uuid,e uuid)
                    RETURNS TABLE (id uuid,company uuid,created_at timestamptz) LANGUAGE sql AS $$
                      SELECT '${other}'::uuid,'${COMPANY}'::uuid,now()-interval '1 day' $$;
                    CREATE FUNCTION north_star_internal.fixture_terms(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
                    RETURNS jsonb LANGUAGE sql AS $$ SELECT '{"label":"An older release"}'::jsonb $$;
                    INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,label,terms_reader,consume_function,choices_reader)
                    VALUES('fixture','{approve}','required','Fixture','fixture_terms','fixture_terms','fixture_choices')`);
                  const offered = async () => {
                    const { rows } = await client.query<{
                      kind: string;
                      target: string;
                    }>(
                      'SELECT kind,target FROM platform.staff_review_choices($1,$2,$3)',
                      [tenantId, environmentId, digest(a.handle)],
                    );
                    return {
                      older: rows.some(({ target }) => target === other),
                      failed: rows.filter(({ kind }) => kind === 'retry')
                        .length,
                    };
                  };
                  await openPrograms(client);
                  assert.deepEqual(await offered(), {
                    older: true,
                    failed: 16,
                  });
                  await closePrograms(client);
                  assert.deepEqual(await offered(), {
                    older: true,
                    failed: 0,
                  });
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              },
            );
            await t.test(
              'the waiting steps of another company never hide one of mine',
              async () => {
                const client = await pool.connect();
                try {
                  await client.query('BEGIN');
                  await client.query(
                    `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`,
                    [tenantId, environmentId],
                  );
                  // Seventy newer waiting steps of the South clinic.
                  await client.query(
                    "SET LOCAL session_replication_role='replica'",
                  );
                  await client.query(
                    'CREATE TEMP TABLE copied ON COMMIT DROP AS SELECT gen_random_uuid() AS run,gen_random_uuid() AS instance FROM generate_series(1,70)',
                  );
                  for (const [table, patch] of [
                    [
                      'workflow_instances',
                      `'instance_id',copied.instance,'event_id',gen_random_uuid(),
                        'creation_occurrence_id',CASE WHEN row.creation_occurrence_id IS NOT NULL THEN gen_random_uuid() END`,
                    ],
                    [
                      'workflow_runs',
                      `'instance_id',copied.instance,'run_id',copied.run,'created_at',now()+interval '1 hour'`,
                    ],
                    ['workflow_pending_approvals', `'run_id',copied.run`],
                  ])
                    await client.query(
                      `INSERT INTO platform.${table!}
                       SELECT (jsonb_populate_record(row,jsonb_build_object(${patch!}))).*
                         FROM platform.${table!} row CROSS JOIN copied
                        WHERE ${table === 'workflow_instances' ? 'row.instance_id=(SELECT instance_id FROM platform.workflow_runs WHERE run_id=$1)' : 'row.run_id=$1'}`,
                      [steps.south.run],
                    );
                  await client.query(
                    "SET LOCAL session_replication_role='origin'",
                  );
                  assert.equal(
                    (
                      await client.query(
                        "SELECT FROM platform.workflow_runs WHERE status='WAITING' AND created_at>now()",
                      )
                    ).rowCount,
                    70,
                  );
                  const { rows } = await client.query<{ target: string }>(
                    "SELECT target FROM platform.staff_review_choices($1,$2,$3) WHERE kind='workflow'",
                    [tenantId, environmentId, digest(a.handle)],
                  );
                  assert.ok(
                    rows.some(({ target }) => target === steps.yes.run),
                    'the steps of another company hid one of mine',
                  );
                } finally {
                  await client.query('ROLLBACK');
                  client.release();
                }
              },
            );
            await t.test('a robot never decides', async () => {
              const client = await pool.connect();
              const holds = async () =>
                (
                  await client.query<{ holds: boolean }>(
                    `SELECT north_star_internal.staff_workflow_decider_holds($1,$2,$3,r.release_id,$4,$5) AS holds
                       FROM platform.workflow_runs r WHERE r.run_id=$6`,
                    [
                      tenantId,
                      environmentId,
                      principal,
                      followCreate,
                      JSON.stringify({
                        recordId: steps.yes.recordId,
                        legalEntityId: COMPANY,
                        values: { [followName]: 'Call back' },
                      }),
                      steps.yes.run,
                    ],
                  )
                ).rows[0]!.holds;
              try {
                await client.query('BEGIN');
                assert.equal(await holds(), true);
                // The same principal, once a workflow acts as it.
                await client.query(
                  "SET LOCAL session_replication_role='replica'",
                );
                await client.query(
                  `INSERT INTO platform.workflow_definitions
                   SELECT (jsonb_populate_record(d,jsonb_build_object('workflow_id','robot','automation_principal_id',$2::uuid))).*
                     FROM platform.workflow_definitions d JOIN platform.workflow_runs r USING (tenant_id,environment_id,release_id,workflow_id)
                    WHERE r.run_id=$1`,
                  [steps.yes.run, principal],
                );
                assert.equal(
                  await holds(),
                  false,
                  'a robot could decide a step',
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            });
            await t.test(
              'one’s own entry: alone, one may say yes',
              async () => {
                const { terms } = await review(choice(steps.mine.run));
                assert.equal(
                  (terms as { targets: { startedByYou: boolean }[] })
                    .targets[0]!.startedByYou,
                  true,
                );
                await decide(steps.mine.run);
                assert.equal(await settle(steps.mine.run), 'COMPLETED');
                assert.deepEqual(await made(steps.mine.recordId), [COMPANY]);
              },
            );
            await t.test(
              'one’s own entry: as soon as another person can say yes, they must',
              async () => {
                await eligible(second);
                await withDecisionAccount(
                  pool,
                  connection,
                  { ...f, principal: second },
                  async (b) => {
                    // An account without the right changes nothing.
                    await review(choice(steps.mineToo.run));
                    const early = await sign(steps.mineToo.run);
                    await grantDecider(b.membership);
                    // The database asks at the moment of the yes, not before.
                    assert.deepEqual(
                      await verify(early),
                      [{ proof: early, status: 'refused' }],
                      'a person approved their own entry beside a second person',
                    );
                    const refused = (await a.identity.receipt(
                      early,
                      a.handle,
                    )) as { reason?: string };
                    assert.equal(
                      refused.reason,
                      'decision requires a separate approver',
                      'a refused yes left no reason',
                    );
                    // Still on the starter's list, and it says who decides.
                    const told = (await a.identity.choices(a.handle)).filter(
                      ({ target }) =>
                        [steps.mineToo.run, steps.chained.run].includes(target),
                    );
                    assert.deepEqual(
                      told.map(({ label }) => label),
                      Array(2).fill(
                        'Create a follow-up · your own entry started this, so it waits for another approver; you can only decline it',
                      ),
                      'the starter is not told that another person decides',
                    );
                    await review(choice(steps.mineToo.run, 'decline'));
                    for (const step of [steps.mineToo, steps.chained])
                      await assert.rejects(
                        review(choice(step.run)),
                        /decision requires a separate approver/,
                        'a person approved their own entry beside a second person',
                      );
                    // Somebody else's entry stays theirs to decide.
                    await review(choice(steps.no.run));
                    // The second person says yes.
                    const selected = choice(steps.mineToo.run);
                    const { digest: seen } = await b.identity.review(
                      selected,
                      b.handle,
                    );
                    const confirmed = await (
                      await passkeyCeremony(
                        pool,
                        b,
                        { ...f, principal: second },
                        selected,
                        seen,
                      )
                    )();
                    assert.ok('proof' in confirmed && confirmed.proof);
                    assert.deepEqual(await verify(confirmed.proof), [
                      {
                        proof: confirmed.proof,
                        attempts: [],
                        status: 'recorded',
                      },
                    ]);
                    assert.equal(await settle(steps.mineToo.run), 'COMPLETED');
                    // A deactivated second person no longer counts.
                    await pool.query(
                      "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
                      [second],
                    );
                    await review(choice(steps.chained.run));
                    await decide(steps.chained.run);
                    assert.equal(await settle(steps.chained.run), 'COMPLETED');
                    assert.deepEqual(await made(steps.chained.recordId), [
                      COMPANY,
                    ]);
                  },
                );
              },
            );
            await t.test(
              'a yes that no longer applies is recorded as not applied, once',
              async () => {
                const proof = await sign(steps.lapsed.run);
                await held(bindings[0]!.permissionId, false);
                try {
                  assert.deepEqual(await verify(proof), [
                    { proof, status: 'refused' },
                  ]);
                  assert.deepEqual(
                    await verify(proof),
                    [],
                    'a lapsed yes was tried again',
                  );
                  const receipt = (await a.identity.receipt(
                    proof,
                    a.handle,
                  )) as Record<string, unknown>;
                  assert.deepEqual(
                    [receipt.decision, receipt.refusal, receipt.reason],
                    ['workflow', 'not-applied', 'decision target unavailable'],
                  );
                } finally {
                  await held(bindings[0]!.permissionId, true);
                }
                assert.equal(await status(steps.lapsed.run), 'WAITING');
                await decide(steps.lapsed.run);
                assert.equal(await settle(steps.lapsed.run), 'COMPLETED');
              },
            );
            await t.test('no proof, no decision', async () => {
              const plan = (
                await pool.query<{ fence: string; plan_digest: string }>(
                  "SELECT fence,plan_digest FROM platform.workflow_pending_approvals WHERE run_id=$1 AND status='PENDING'",
                  [steps.yes.run],
                )
              ).rows[0]!;
              const call =
                "SELECT platform.workflow_decide_approval($1,0,$2,$3,'APPROVED')";
              const facts = [steps.yes.run, plan.fence, plan.plan_digest];
              for (const login of [runtimePool, workerPool])
                assert.equal(
                  await refusedCode(login.query(call, facts)),
                  '42501',
                  'the old door answered an application login',
                );
              // Even the owner of the tables needs the proof.
              const direct = await pool.connect();
              try {
                await direct.query('BEGIN');
                await direct.query(
                  `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                     set_config('north_star.principal_id',$3,true),set_config('north_star.request_id',$4,true)`,
                  [tenantId, environmentId, principal, randomUUID()],
                );
                await assert.rejects(
                  direct.query(call, facts),
                  /workflow decision requires its current staff proof/,
                  'a workflow step was decided without a proof',
                );
              } finally {
                await direct.query('ROLLBACK');
                direct.release();
              }
            });
            await t.test(
              'a yes runs the step once, and is used once',
              async () => {
                const proof = await decide(steps.yes.run);
                assert.deepEqual(await verify(proof), []);
                await assert.rejects(
                  review(choice(steps.yes.run)),
                  /decision target unavailable/,
                );
                assert.deepEqual(
                  (
                    await pool.query(
                      'SELECT status,decided_by,staff_proof_id FROM platform.workflow_pending_approvals WHERE run_id=$1',
                      [steps.yes.run],
                    )
                  ).rows,
                  [
                    {
                      status: 'APPROVED',
                      decided_by: principal,
                      staff_proof_id: proof,
                    },
                  ],
                );
                assert.equal(await settle(steps.yes.run), 'COMPLETED');
                assert.deepEqual(await made(steps.yes.recordId), [COMPANY]);
                await assert.rejects(
                  pool.query(
                    "UPDATE platform.workflow_pending_approvals SET status='DECLINED' WHERE run_id=$1",
                    [steps.yes.run],
                  ),
                  /a decided workflow step never changes/,
                  'a decided step was changed',
                );
                // A Retry moves the run to a newer fence; the older yes stays behind.
                const stands = async (later: number) =>
                  (
                    await pool.query<{ stands: boolean }>(
                      `SELECT north_star_internal.staff_workflow_step_stands($1,$2,r.run_id,r.release_id,r.execution_fence+$4,x.idempotency_key::uuid) AS stands
                         FROM platform.workflow_runs r JOIN platform.workflow_effect_outbox x USING (tenant_id,environment_id,run_id)
                        WHERE r.run_id=$3`,
                      [tenantId, environmentId, steps.yes.run, later],
                    )
                  ).rows[0]!.stands;
                assert.equal(await stands(0), true);
                assert.equal(
                  await stands(1),
                  false,
                  'a yes from before a retry still counted',
                );
              },
            );
            await t.test(
              'a no is signed too, and nothing is made',
              async () => {
                await decide(steps.no.run, 'decline');
                assert.equal(await settle(steps.no.run), 'COMPLETED');
                assert.deepEqual(await made(steps.no.recordId), []);
              },
            );
            await t.test(
              'a step with other figures than the signed ones does not run',
              async () => {
                await decide(steps.swap.run);
                assert.equal(
                  await settle(steps.swap.run),
                  'SUSPENDED:approval-no-longer-stands',
                  'a step ran with figures nobody signed',
                );
                assert.deepEqual(await made(steps.swap.recordId), []);
              },
            );
            await t.test('one yes covers one step', async () => {
              await decide(steps.twice.run);
              assert.equal(
                await settle(steps.twice.run),
                'SUSPENDED:approval-no-longer-stands',
                'one yes ran two steps',
              );
              assert.deepEqual(await made(steps.twice.recordId), [COMPANY]);
            });
            await t.test(
              'a result the worker writes itself is not a yes',
              async () => {
                await withScopedWorker(workerPool, scope, (client) =>
                  client.query(
                    `INSERT INTO platform.workflow_journal(tenant_id,environment_id,run_id,cursor,kind,canonical_bytes)
                     VALUES($1,$2,$3,0,'RESULT','true')`,
                    [tenantId, environmentId, steps.forged.run],
                  ),
                );
                assert.equal(await settle(steps.forged.run), 'WAITING');
                assert.deepEqual(await made(steps.forged.recordId), []);
              },
            );
            const account = (state: string) =>
              pool.query(
                'UPDATE platform.staff_accounts SET status=$2 WHERE principal_id=$1',
                [principal, state],
              );
            const eligibility = (live: boolean) =>
              pool.query(
                'SELECT platform.set_release_approver_eligibility($1,$2,$3,$4,$5)',
                [
                  tenantId,
                  principal,
                  live,
                  publisher.principalId,
                  randomUUID(),
                ],
              );
            const losses: [
              keyof typeof steps,
              string,
              () => Promise<unknown>,
              () => Promise<unknown>,
            ][] = [
              [
                'right',
                'the right to the step',
                () => held(bindings[0]!.permissionId, false),
                () => held(bindings[0]!.permissionId, true),
              ],
              [
                'read',
                'the right to read the record',
                () => held(bindings[1]!.permissionId, false),
                () => held(bindings[1]!.permissionId, true),
              ],
              [
                'company',
                'their place in the company',
                () => place(south),
                () => place(COMPANY),
              ],
              [
                'account',
                'their account',
                () => account('inactive'),
                () => account('active'),
              ],
              [
                'eligible',
                'the approver role',
                () => eligibility(false),
                () => eligibility(true),
              ],
              [
                'closed',
                'the word of the store',
                () => closePrograms(pool),
                open,
              ],
            ];
            for (const [name, words, lose, restore] of losses)
              await t.test(
                `a yes stops counting when the person loses ${words} before the step runs`,
                async () => {
                  const step = steps[name];
                  await decide(step.run);
                  await lose();
                  try {
                    assert.equal(
                      await settle(step.run),
                      'SUSPENDED:approval-no-longer-stands',
                      `the step ran without ${words}`,
                    );
                    assert.deepEqual(await made(step.recordId), []);
                  } finally {
                    await restore();
                  }
                },
              );

            // ADR-0073, sign-in item 1: the proof run ADR-0081 asks for.
            await t.test(
              'the runtime and the worker cannot make up a release approval or its verification',
              async () => {
                const evidence = [
                  'release_approvals',
                  'release_activation_attempts',
                  'release_activation_swap_receipts',
                  'release_activation_verification_receipts',
                  'staff_decision_proofs',
                  'staff_decision_receipts',
                ];
                // What the server itself checks at start, for both logins.
                await assertPilotDatabase(
                  runtimePool,
                  'north_star_runtime',
                  a.realm,
                );
                // Every request sets its own scope, so a forger would too. The same
                // code (42501) also means "a row rule refused this row", so only the
                // missing right to the table itself is accepted here.
                const scoped = [
                  tenantId,
                  environmentId,
                  publisher.principalId,
                  randomUUID(),
                ];
                for (const [role, login] of [
                  ['north_star_runtime', runtimePool],
                  ['north_star_workflow_worker', workerPool],
                ] as const) {
                  for (const table of evidence) {
                    const real = (
                      await pool.query<{ row: Record<string, unknown> }>(
                        `SELECT to_jsonb(x) AS row FROM platform.${table} x WHERE tenant_id=$1 LIMIT 1`,
                        [tenantId],
                      )
                    ).rows[0];
                    assert.ok(real, `${table} has no genuine row to copy`);
                    const client = await login.connect();
                    try {
                      await client.query('BEGIN');
                      await client.query(
                        `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                           set_config('north_star.principal_id',$3,true),set_config('north_star.request_id',$4,true)`,
                        scoped,
                      );
                      assert.deepEqual(
                        (
                          await client.query(
                            `SELECT has_table_privilege('platform.${table}','INSERT') AS whole,
                               has_any_column_privilege('platform.${table}','INSERT') AS part`,
                          )
                        ).rows,
                        [{ whole: false, part: false }],
                        `${role} may write ${table}`,
                      );
                      await assert.rejects(
                        client.query(
                          `INSERT INTO platform.${table} SELECT (jsonb_populate_record(NULL::platform.${table},$1)).*`,
                          [JSON.stringify(real.row)],
                        ),
                        {
                          code: '42501',
                          message: `permission denied for table ${table}`,
                        },
                        `${role} wrote ${table}`,
                      );
                    } finally {
                      await client.query('ROLLBACK');
                      client.release();
                    }
                  }
                  for (const forged of [
                    'UPDATE platform.active_release_pointers SET fence=fence+1',
                    "UPDATE platform.workflow_pending_approvals SET status='APPROVED'",
                    'SET ROLE north_star_identity',
                    'SET ROLE north_star_activation_verifier',
                  ])
                    assert.equal(
                      await refusedCode(login.query(forged)),
                      '42501',
                      `${role}: ${forged}`,
                    );
                }
                // No function they may call writes that evidence for them.
                // Helpers are followed: a function that calls a writer is a writer.
                // PARTS-2 (0528): one statement alone is no such writing. It counts up a
                // number beside the live version, which keeps a go-live waiting, and can
                // change neither which version is live nor who approved it.
                const doors = async (leftOut = '') =>
                  (
                    await pool.query<{ door: string }>(
                      `WITH RECURSIVE code AS (
                     SELECT p.oid,p.proname,p.prosecdef,p.pronamespace,replace(p.prosrc,$2,'') AS prosrc FROM pg_proc p
                      WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace)
                   ), writer(oid,proname) AS (
                     SELECT oid,proname FROM code WHERE prosrc ~ ('(INSERT INTO|UPDATE) platform[.](' || $1
                       || '|active_release_pointers|workflow_pending_approvals)\\M')
                     UNION
                     SELECT code.oid,code.proname FROM code JOIN writer ON code.prosrc ~ ('\\m' || writer.proname || '\\(')
                   )
                   SELECT DISTINCT code.oid::regprocedure::text AS door FROM code JOIN writer USING (oid)
                     CROSS JOIN unnest(ARRAY['north_star_runtime','north_star_workflow_worker']) role
                    WHERE code.prosecdef AND has_function_privilege(role,code.oid,'EXECUTE')
                      AND has_schema_privilege(role,code.pronamespace,'USAGE') ORDER BY 1`,
                      [evidence.join('|'), leftOut],
                    )
                  ).rows.map(({ door }) => door);
                const counted = `UPDATE platform.active_release_pointers p SET parts_change=p.parts_change+1
      WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AND p.release_id IS NOT NULL;`;
                assert.deepEqual(await doors(), [
                  'platform.part_alone()',
                  'platform.part_row_add(uuid,text,text,uuid,text,date,timestamp with time zone)',
                  'platform.stock_tracking_enable(uuid,text)',
                ]);
                assert.deepEqual(await doors(counted), []);
                // Were the right given back, the row still needs its own proof.
                const copy = (
                  await pool.query<{ row: Record<string, unknown> }>(
                    'SELECT to_jsonb(x) AS row FROM platform.release_approvals x LIMIT 1',
                  )
                ).rows[0]!.row;
                assert.equal(
                  await refusedCode(
                    pool.query(
                      'INSERT INTO platform.release_approvals SELECT (jsonb_populate_record(NULL::platform.release_approvals,$1)).*',
                      [
                        JSON.stringify({
                          ...copy,
                          approval_id: randomUUID(),
                          activation_attempt_id: randomUUID(),
                          staff_proof_id: null,
                        }),
                      ],
                    ),
                  ),
                  'P0002',
                  'a release approval was stored without a proof',
                );
              },
            );
          });
          assert.equal(appointment, trigger.recordTypeId);
        } finally {
          await workerPool.end();
          await runtimePool.end();
          await customization.close();
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
