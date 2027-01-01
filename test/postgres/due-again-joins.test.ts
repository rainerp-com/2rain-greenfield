// postgres-suite: postgres-153 (estimate 196 s)
/**
 * SERVICE-DUE-1 beside other blocks, on PostgreSQL: a duplicate whose
 * readings, finished follow-ups or first figure would stay behind is not
 * merged away; an automation waits for an open follow-up as the button does;
 * a linked step of an approved action that writes a lower reading refuses
 * both records in the meter's own words.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { placeButtons } from '../helpers/as-saved.js';
import { engineHttp, N, placedButton } from '../helpers/engine-press.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { LogicBlockDefinitionSchema } from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { compileLogicBlock } from '../../packages/postgres-provider/src/logic-block-compile.js';
import type { RecordMergeAnswer } from '../../packages/postgres-provider/src/record-merge.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  DUE,
  DUE_NS,
  checkDue,
  dueAuthored,
  dueChain,
  dueRelease,
} from '../helpers/due-fixture.js';
import { plusDays, withDueWorld, type DueWorld } from '../helpers/due-world.js';
import { automationDesk } from '../helpers/happened-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { visibleText } from '../helpers/visible-text.js';

type Kept = { recordId: string; revision: number };
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
const BUYER = { headers: { cookie: 'northstar-demo-actor=buyer' } };

/** One finished job on a machine, for a plan line when one is named. */
const finish = async (
  w: DueWorld,
  machine: Kept,
  values: Record<string, unknown>,
  plan?: Kept,
) => {
  let job = await w.add('job', values, {
    machine: machine.recordId,
    ...(plan && { plan: plan.recordId }),
  });
  job = await w.press('custom_job_action_start', job);
  return w.press('custom_job_action_finish', job);
};

test(
  'a duplicate whose history would stay behind is not merged',
  { timeout: 600_000 },
  async (t) => {
    await withDueWorld(
      'due-merge',
      async (w) => {
        const ago = (n: number) => plusDays(w.today, -n);
        const pair = (type: string, duplicate: Kept, keep: Kept) => ({
          entityId: type,
          duplicateId: duplicate.recordId,
          keepId: keep.recordId,
        });
        const merges = w.app.runtime.recordMerges;
        type Pair = ReturnType<typeof pair>;
        const look = (p: Pair): Promise<RecordMergeAnswer> =>
          w.app.runtime.entry.run(MANAGER, (view) => merges.preview(view, p));
        /** What stands in the way: the guards, and each reason by its record. */
        const blocked = async (p: Pair) => {
          const answer = await look(p);
          assert.ok(answer.kind === 'preview', JSON.stringify(answer));
          return {
            free: answer.confirmation !== null,
            guards: answer.guards,
            due: answer.blockers
              .flatMap(({ shown }) => shown)
              .flatMap(({ label, why }) =>
                (why ?? [])
                  .filter(({ kind }) => kind === 'due')
                  .map(({ say }) => `${String(say)}: ${label}`),
              )
              .sort(),
          };
        };
        const merge = async (p: Pair) => {
          const seen = await look(p);
          assert.ok(
            seen.kind === 'preview' && seen.confirmation,
            JSON.stringify(seen),
          );
          const { confirmation } = seen;
          const done = await w.app.runtime.entry.run(MANAGER, (view) =>
            merges.confirm(view, {
              ...p,
              ...confirmation,
              requestKey: randomUUID(),
            }),
          );
          assert.equal(done.kind, 'merged', JSON.stringify(done));
        };
        /** What the button of the duplicate's page answers. */
        const page = async (p: Pair) => {
          const type = p.entityId.split(':entity.')[1]!;
          const { html } = await engineHttp(
            w.app.baseUrl,
            MANAGER.headers,
          ).review(
            `/?${new URLSearchParams({
              surface: `${N}surface.${type}_detail`,
              record: p.duplicateId,
              [`${N}parameter.${type}_get_legal_entity_scope`]: COMPANY,
            }).toString()}`,
            placedButton('mergeDuplicate', type, 'detail'),
            { other: p.keepId, stays: 'other' },
          );
          return visibleText(html).replace(/\s+/gu, ' ');
        };
        const useOf = async (p: Kept) => {
          const { rows } = await w.list({
            record: { entityId: DUE.plan, id: p.recordId },
          });
          return [rows[0]?.status, rows[0]?.use?.used ?? null];
        };

        await t.test('100 on the kept, 500 on the duplicate', async () => {
          const keep = await w.add('machine', { name: 'Loader' });
          const line = await w.add(
            'plan',
            {
              name: 'Oil',
              every_hours: '250',
              last_done: ago(60),
              last_hours: '100',
            },
            { machine: keep.recordId },
          );
          const duplicate = await w.add('machine', { name: 'Loader 1' });
          await finish(w, duplicate, {
            name: 'June',
            done_on: ago(10),
            hours: '500',
          });
          const p = pair(DUE.machine, duplicate, keep);
          const before = await blocked(p);
          assert.deepEqual(
            before,
            {
              free: false,
              guards: ['dueHistory'],
              due: ['Hours: June', 'Service: June', 'Yearly check: June'],
            },
            'the 400 hours of the duplicate were lost',
          );
          const words = await page(p);
          assert.match(words, /June.*“Service” counts on it/u);
          assert.match(words, /Do that work first on the one that stays/u);
          // The way out: the service, on the one that stays, at 510.
          await finish(
            w,
            keep,
            { name: 'July', done_on: ago(1), hours: '510' },
            line,
          );
          assert.deepEqual(await useOf(line), ['later', '0']);
          assert.deepEqual(await blocked(p), {
            free: true,
            guards: [],
            due: [],
          });
          await merge(p);
          assert.deepEqual(await useOf(line), ['later', '0']);
        });

        await t.test('finished work without a reading', async () => {
          // The yearly check of the machine itself: any finished job counts.
          const keep = await w.add('machine', {
            name: 'Lift',
            last_checked: ago(300),
          });
          const duplicate = await w.add('machine', { name: 'Lift 1' });
          await finish(w, duplicate, { name: 'Check', done_on: ago(20) });
          const p = pair(DUE.machine, duplicate, keep);
          assert.deepEqual((await blocked(p)).due, ['Yearly check: Check']);
          // The other way round nothing newer is left behind.
          const other = await blocked(pair(DUE.machine, keep, duplicate));
          assert.deepEqual([other.free, other.due], [true, []]);
        });

        await t.test('a first figure on a plan line', async () => {
          const machine = await w.add('machine', { name: 'Saw' });
          const make = (name: string, day: string, hours: string) =>
            w.add(
              'plan',
              { name, every_hours: '250', last_done: day, last_hours: hours },
              { machine: machine.recordId },
            );
          const older = await make('Blade', ago(90), '10');
          const newer = await make('Blade 1', ago(5), '700');
          assert.deepEqual(await blocked(pair(DUE.plan, newer, older)), {
            free: false,
            guards: ['dueHistory'],
            due: ['Service: Blade 1'],
          });
          // The older one's day is before the other's: nothing is lost.
          await merge(pair(DUE.plan, older, newer));
          // Its machine as a duplicate: the plan line is named too.
          const keep = await w.add('machine', { name: 'Saw 2' });
          const whole = await blocked(pair(DUE.machine, machine, keep));
          assert.equal(whole.free, false);
          assert.ok(whole.due.includes('Hours: Blade 1'), String(whole.due));
        });

        await t.test('no history, no question', async () => {
          const keep = await w.add('machine', { name: 'Pump' });
          const duplicate = await w.add('machine', { name: 'Pump 1' });
          await merge(pair(DUE.machine, duplicate, keep));
        });
      },
      dueRelease(
        [...dueChain(), checkDue()],
        placeButtons(['custom_machine', 'mergeDuplicate']),
      ),
    );
  },
);

test(
  'an automation waits while a follow-up is open',
  { timeout: 600_000 },
  async () => {
    const release = dueRelease();
    await withDueWorld(
      'due-automation',
      async (w) => {
        const customize = await openCustomizeService({
          databaseUrl: w.world.databaseUrl,
          tenantSlug: 'due-automation',
          compiledApplication: release,
        });
        const desk = await automationDesk(
          w.admin,
          w.world.databaseUrl,
          w.app.runtime.identity,
          customize.service,
          [w.company],
          {
            entity: DUE.job,
            name: DUE.field('job_name'),
            link: DUE.relation('job_plan'),
            source: DUE.plan,
          },
        );
        try {
          // Each gives its job an ID of its own, so nothing but the wait keeps
          // the second one from being made.
          for (const [workflowId, key] of [
            ['first-job', 'eventId'],
            ['second-job', 'recordId'],
          ] as const)
            await desk.automate({
              workflowId,
              trigger: {
                kind: 'recordCreated',
                triggerVersion: 'v1',
                recordTypeId: DUE.plan,
              },
              name: 'Made by itself',
              key,
              job: true,
            });
          const jobsOf = async (plan: Kept) => {
            const { table, column } = await w.tables();
            const { rows } = await w.admin.query<{ id: string }>(
              `SELECT record_id AS id FROM ${table(DUE.job)} WHERE "${column(DUE.job, DUE.relation('job_plan'))}" = $1`,
              [plan.recordId],
            );
            return rows.map(({ id }) => id);
          };
          const line = () => w.add('plan', { months: '6', last_done: w.today });
          const settle = async () => {
            await desk.work();
            await desk.work();
          };
          const one = await line();
          await settle();
          assert.equal(
            (await jobsOf(one)).length,
            1,
            'two automations made two follow-ups',
          );
          // A skip: both runs end well, and one says what is open.
          assert.deepEqual(await desk.runs(one.recordId), [
            ['first-job', 'COMPLETED', w.company],
            ['second-job', 'COMPLETED', w.company],
          ]);
          assert.ok(
            (await desk.said(one.recordId)).includes(
              'already open: Made by itself',
            ),
            'the run does not say what is open',
          );
          // A person's press and the automations at the same moment.
          const two = await line();
          const [pressed] = await Promise.allSettled([
            w.press('custom_plan_job_generate', two),
            desk.work(),
          ]);
          await settle();
          assert.equal(
            (await jobsOf(two)).length,
            1,
            `a press (${pressed.status}) and an automation made two`,
          );
        } finally {
          await desk.close();
          await customize.close();
        }
      },
      release,
    );
  },
);

const DISPATCH = `${DUE_NS}:entity.custom_dispatch`;
const GO = `${DUE_NS}:operation.custom_dispatch_action_go`;
/** Customize offers no linked step that writes a value; a calculation on the
 * linked record's own stage is the one way a move can: 500 until the job is
 * started, 3 from then on. Built by hand, as HOLD-WRITERS-1 does. */
const HOURS_AT_START = LogicBlockDefinitionSchema.parse({
  logicBlockId: 'hours-at-start',
  label: 'Hours at start',
  description: 'Sets the hours of a job by its stage.',
  inputs: [{ key: 'step', label: 'Step', type: 'text', optional: true }],
  outputs: [{ key: 'hours', label: 'Hours (tenths)', type: 'integer' }],
  body: `return { hours: input.step === '${DUE.state('job_working')}' ? 30 : 5000 };`,
  examples: [
    { label: 'Not started', input: { step: null }, output: { hours: 5000 } },
    {
      label: 'Started',
      input: { step: DUE.state('job_working') },
      output: { hours: 30 },
    },
  ],
  uses: [
    {
      entityId: DUE.job,
      inputs: [
        {
          port: 'step',
          fieldId: `${DUE_NS}:derived_state_field.machine.custom_job`,
        },
      ],
      sets: [
        {
          port: 'hours',
          fieldId: DUE.field('job_hours'),
          when: 'always',
          decimals: 1,
          minimum: 0,
        },
      ],
      guards: [],
    },
  ],
});
function approvedStepRelease() {
  const authored = {
    ...dueAuthored([
      ...dueChain(),
      {
        kind: 'addRecordType',
        label: 'Dispatch',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: DISPATCH,
        label: 'Job',
        target: DUE.job,
        required: false,
      },
      {
        kind: 'declareLifecycle',
        entity: DISPATCH,
        initial: 'Waiting',
        states: [{ label: 'Waiting' }, { label: 'Gone' }],
        transitions: [{ label: 'Go', from: 'Waiting', to: 'Gone' }],
      },
      {
        kind: 'addLinkedStep',
        entity: DISPATCH,
        action: 'Go',
        link: `${DUE_NS}:relation.custom_dispatch_job`,
        operation: `${DUE_NS}:operation.custom_job_action_start`,
      },
      { kind: 'requireApproval', entity: DISPATCH, action: 'Go' },
    ]),
    logicBlocks: [
      { ...HOURS_AT_START, compiled: compileLogicBlock(HOURS_AT_START) },
    ],
  };
  return rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
}

test(
  'an approved action whose linked step writes a lower reading does neither',
  { timeout: 600_000 },
  async () => {
    await withDueWorld(
      'due-linked-step',
      async (w) => {
        const { runtime } = w.app;
        const [tenantId, environmentId, buyerId] = await runtime.entry.run(
          BUYER,
          async (v) => [v.tenantId, v.environmentId, v.principalId],
        );
        const roleId = randomUUID();
        await w.admin.query(
          `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key) VALUES ($1,$2,$3,'due-approver')`,
          [tenantId, environmentId, roleId],
        );
        for (const [permission, resource] of [
          ['dispatch_approve_go', DISPATCH],
          ['dispatch_read', DISPATCH],
          ['job_read', DUE.job],
        ] as const)
          await w.admin.query(
            `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id) VALUES ($1,$2,$3,$4,$5)`,
            [
              tenantId,
              environmentId,
              roleId,
              `${DUE_NS}:permission.custom_${permission}`,
              resource,
            ],
          );
        await w.admin.query(
          `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id) VALUES ($1,$2,$3,$4,$5,$6)`,
          [tenantId, environmentId, randomUUID(), buyerId, roleId, w.company],
        );
        const goes = async (reading: string) => {
          const machine = await w.add('machine', { name: `At ${reading}` });
          await w.add(
            'reading',
            { read_on: plusDays(w.today, -9), hours: reading },
            { machine: machine.recordId },
          );
          const job = await w.add(
            'job',
            { name: 'Swap', done_on: w.today },
            { machine: machine.recordId },
          );
          const dispatch = await w.add(
            'dispatch',
            { name: 'Van' },
            { job: job.recordId },
          );
          const asked = await runtime.entry.run(MANAGER, (view) =>
            runtime.recordApprovals.submit(
              view,
              GO,
              {
                recordId: dispatch.recordId,
                expectedRevision: dispatch.revision,
              },
              w.company,
            ),
          );
          assert.equal(
            await runtime.entry.run(BUYER, (view) =>
              runtime.recordApprovals.decide(view, asked, 'APPROVED', 'Fine'),
            ),
            'decided',
          );
          const outcome = await runtime.entry
            .run(MANAGER, async (view) => {
              const prepared =
                (await runtime.operationGateway.prepareMoveReview(
                  view,
                  runtime.operationMediation.issueInvocation(view, 'UI'),
                  GO,
                  dispatch.recordId,
                  w.company,
                )) as { input?: unknown; grant?: string };
              return runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: GO,
                  input: (prepared.input ?? null) as never,
                  idempotencyKey: randomUUID(),
                  confirmationGrant: prepared.grant ?? null,
                },
                runtime.operationMediation.issueInvocation(view, 'UI'),
              );
            })
            .then(
              () => 'done',
              (
                error: Error & {
                  code?: string;
                  details?: { reason?: string; message?: string };
                },
              ) =>
                `${String(error.code)}:${String(error.details?.reason)} ${error.details?.message ?? error.message}`,
            );
          const stage = async (type: string, record: Kept) =>
            String(
              (await w.world.read(`custom_${type}`, record.recordId)).values[
                `${DUE_NS}:derived_state_field.machine.custom_${type}`
              ],
            )
              .split('_')
              .at(-1);
          const { rows } = await w.admin.query<{ status: string }>(
            'SELECT status FROM platform.record_move_approvals WHERE approval_id=$1',
            [asked],
          );
          return {
            stages: [
              await stage('dispatch', dispatch),
              await stage('job', job),
            ],
            approval: rows[0]?.status,
            outcome,
          };
        };
        const refused = await goes('100');
        assert.deepEqual(
          [refused.stages, refused.approval],
          [['waiting', 'open'], 'APPROVED'],
          'one half was done, or the approval was used up',
        );
        assert.match(
          refused.outcome,
          /^MODULE_LINKED_STEP_REFUSED:rule The last reading of Hours is higher than this one/u,
          'the refusal is not in the words of the meter',
        );
        // From 2 up to 3 nothing goes backwards: both are done.
        const done = await goes('2');
        assert.deepEqual(
          [done.outcome, done.stages],
          ['done', ['gone', 'working']],
        );
      },
      approvedStepRelease(),
    );
  },
);
