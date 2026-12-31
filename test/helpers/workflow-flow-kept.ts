/**
 * CODE-FLOW-1 (code review, point 2): somebody from whom the company keeps a
 * value that a workflow's act writes. The bench sees no weight of a quillon and
 * not what a levy is worth.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import type { FlowDesk } from './workflow-flow-desk.js';
import { DAY, J, RAISE, read, SAYS, trade, yes } from './workflow-flow-levy.js';
import { entity, field, operation } from './workflow-flow-world.js';

const SPARE = 'northstar.app:permission.held_by_a_robot';
const UPDATE = operation('quillon_update');
const [NAME, WEIGHT] = [field('quillon_name'), field('quillon_weight')];
const BENCH = [
  ['outing', 'read'],
  ['outing', 'levy_generate', 'levy'],
  ['levy', 'read'],
  ['quillon', 'read'],
  ['quillon', 'update'],
] as const;
const role = (
  roleKey: string,
  label: string,
  rights: readonly (readonly [string, string, string?])[],
) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey,
    label,
    applicationPermissions: rights
      .map(([type, act]) => `northstar.app:permission.custom_${type}_${act}`)
      .sort(),
  },
});

/** The company's own roles, as its owner makes them in Customize. */
export const KEPT_ROLES: readonly unknown[] = [
  {
    kind: 'addField',
    entity: entity('levy'),
    field: { label: 'Worth', type: 'decimal', scale: 2 },
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity('levy'),
    value: {
      kind: 'derived',
      fieldId: field('levy_worth'),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'field', fieldId: field('levy_quantity') },
        right: { kind: 'field', fieldId: field('levy_price') },
      },
    },
  },
  role('bench', 'Bench', BENCH),
  {
    kind: 'declareRoleReads',
    roleKey: 'bench',
    entity: entity('levy'),
    hiddenFields: [field('levy_worth')],
  },
  {
    kind: 'declareRoleReads',
    roleKey: 'bench',
    entity: entity('quillon'),
    hiddenFields: [WEIGHT],
  },
];

const NAMED = 'Set the name to Checked and the weight to 1.00.';
/** It reads nothing, says what it does, and does it. */
export const nameAndWeigh = () => {
  const recordId = randomUUID();
  const patch = { [NAME]: 'Checked', [WEIGHT]: '1' };
  return {
    workflowId: 'name-and-weigh',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity('quillon'),
    },
    grants: { operations: [], queries: [], proposes: [UPDATE] },
    body: `
  const ticket = sdk.propose(${J(UPDATE)}, { recordId: event.recordId, patch: ${J(patch)} }, ${J(NAMED)});
  if (sdk.waitFor([{ milliseconds: ${String(3 * DAY)} }, { ticket }]).branch === 0) sdk.withdraw(ticket);
`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('quillon'),
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'propose',
              act: UPDATE,
              input: { recordId, patch },
              says: NAMED,
            },
            result: 0,
          },
          {
            call: {
              kind: 'waitFor',
              branches: [{ milliseconds: 3 * DAY }, { ticket: 0 }],
            },
            result: {
              branch: 1,
              tickets: [{ ticket: 0, answer: 'done', recordId }],
            },
          },
        ],
      },
    ],
  };
};

export async function keptScenarios(t: TestContext, desk: FlowDesk) {
  const at = trade(desk);
  const { pool, tenantId, environmentId } = desk;
  type Person = Awaited<ReturnType<FlowDesk['person']>>;
  /** What they are told of it, and what a yes with the very digest gives. */
  const triedBy = async (who: Person, record: string, digest: string) => {
    const [told] = (
      await who((answers, view) => answers.open(view, { record }))
    ).rows;
    assert.ok(told, 'they may do the act, so they are told that it waits');
    const review = await who((answers, view) =>
      answers.read(view, told.proposalId),
    );
    const said = await who((answers, view) =>
      answers.yes(view, told.proposalId, digest),
    );
    return [told.act, told.says, review?.status, said?.status];
  };
  const digestOf = async (id: string) => {
    const review = await read(desk, id);
    assert.ok(review?.status === 'review', J(review));
    return review.digest;
  };

  await t.test(
    'a value that the act writes and they may not see: no figures and no yes',
    async () => {
      const bench = await desk.person('bench', BENCH, 'bench');
      const { recordId: quillon } = await desk.world.create('custom_quillon', {
        name: 'Rough',
        weight: '95',
      });
      await desk.work();
      const [change] = await at.open(quillon);
      const whole = await read(desk, change!.proposalId);
      assert.ok(whole?.status === 'review', J(whole));
      assert.deepEqual(
        whole.does.changes.map(({ fieldId, was, becomes }) => [
          fieldId,
          was,
          becomes,
        ]),
        [
          [NAME, 'Rough', 'Checked'],
          [WEIGHT, '95.00', '1.00'],
        ],
      );
      assert.deepEqual(await triedBy(bench, quillon, whole.digest), [
        UPDATE,
        null,
        'withheld',
        'withheld',
      ]);
      const now = async () => {
        const { values } = await desk.world.read('custom_quillon', quillon);
        return [values[NAME], values[WEIGHT]];
      };
      assert.deepEqual(await now(), ['Rough', '95.00']);
      // Who sees all of it may say yes.
      const said = await yes(desk, change!.proposalId);
      assert.ok(said?.status === 'answered' && said.answer === 'done', J(said));
      assert.deepEqual(await now(), ['Checked', '1.00']);
    },
  );

  await t.test(
    'the runs say no more than the open list: neither the words nor the reason of an act that writes such a value',
    async () => {
      const bench = await desk.person('bench', BENCH, 'bench');
      const { recordId: quillon } = await desk.world.create('custom_quillon', {
        name: 'Heavy',
        weight: '95',
      });
      await desk.work();
      const [change] = await at.open(quillon);
      const why = 'It weighs 95.00, leave it.';
      const no = await desk.as('manager', (answers, view) =>
        answers.no(view, change!.proposalId, why),
      );
      assert.ok(no?.status === 'answered' && no.answer === 'declined', J(no));
      const story = async (who: Person) => {
        const { runs } = await who((answers, view) =>
          answers.runs(view, { record: quillon }),
        );
        return runs.map(({ steps }) =>
          steps
            .filter(({ kind }) => kind === 'propose')
            .map(({ id, says, note, answer }) => [id, says, note, answer]),
        );
      };
      assert.deepEqual(await story(bench), [
        [[UPDATE, null, null, 'declined']],
      ]);
      assert.deepEqual(await story((act) => desk.as('manager', act)), [
        [[UPDATE, NAMED, why, 'declined']],
      ]);
    },
  );

  await t.test(
    'a record that the act makes with a value they may not see: no figures and no yes',
    async () => {
      const bench = await desk.person('bench', BENCH, 'bench');
      const { outing } = await at.back('Price kept', '260');
      const [levy] = await at.open(outing);
      const digest = await digestOf(levy!.proposalId);
      // All that the run had read is shown to them; what it makes is worth is not.
      assert.deepEqual(await triedBy(bench, outing, digest), [
        RAISE,
        SAYS,
        'withheld',
        'withheld',
      ]);
      assert.equal(await at.levies(outing), 0);
      const no = await bench((answers, view) =>
        answers.no(view, levy!.proposalId, 'Not mine to say.'),
      );
      assert.ok(no?.status === 'answered' && no.answer === 'declined', J(no));
    },
  );

  await t.test(
    'before the real sign-in opens: its rows are closed, and who only approves designs stops no run',
    async () => {
      const { outing } = await at.back('Signed in', '260');
      const [run] = await desk.runs(outing);
      const approver = await desk.approver(async (_, view) => view.principalId);
      /** As the application asks for the approver, in a store that `first`
       * changed; nothing of it stays. */
      const asked = async (first: string) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role='replica'");
          await client.query(first);
          await client.query("SET LOCAL session_replication_role='origin'");
          await client.query(
            `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                    set_config('north_star.principal_id',$3,true)`,
            [tenantId, environmentId, approver],
          );
          await client.query('SET LOCAL ROLE north_star_runtime');
          const { rows } = await client.query<Record<string, unknown>>(
            `SELECT (SELECT count(*)::int FROM platform.workflow_proposal_rows(NULL,NULL,$1,500)) AS proposals,
                    (SELECT count(*)::int FROM platform.workflow_run_rows(NULL,$1,NULL,500,false)) AS runs,
                    platform.workflow_may_stop() AS may,
                    (SELECT count(*)::int FROM platform.workflow_held_by_nobody(ARRAY[$2])) AS nobody`,
            [outing, SPARE],
          );
          const stopped = await client.query<{ ok: boolean }>(
            'SELECT platform.workflow_stop_run($1) AS ok',
            [run!.run_id],
          );
          return {
            ...(rows[0] as Record<string, unknown>),
            stopped: stopped.rows[0]!.ok,
          } as Record<string, unknown>;
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      assert.deepEqual(await asked('SELECT 1'), {
        proposals: 1,
        runs: 1,
        may: true,
        nobody: 1,
        stopped: true,
      });
      // A right that a robot alone holds is held by nobody; one person is enough.
      const robot = (
        await pool.query<{ id: string }>(
          'SELECT automation_principal_id AS id FROM platform.workflow_definitions WHERE tenant_id=$1 LIMIT 1',
          [tenantId],
        )
      ).rows[0]!.id;
      const holds = (principalId: string) =>
        `WITH held AS (INSERT INTO platform.current_policy_roles (tenant_id,environment_id,role_id,role_key)
             VALUES ('${tenantId}','${environmentId}',gen_random_uuid(),'spare') RETURNING *),
           given AS (INSERT INTO platform.current_policy_permission_grants (tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT tenant_id,environment_id,role_id,'${SPARE}','${SPARE}' FROM held)
         INSERT INTO platform.current_policy_memberships (tenant_id,environment_id,membership_id,principal_id,role_id)
           SELECT tenant_id,environment_id,gen_random_uuid(),'${principalId}',role_id FROM held`;
      assert.equal((await asked(holds(approver))).nobody, 0);
      assert.equal((await asked(holds(robot))).nobody, 1);
      assert.deepEqual(
        await asked(
          `INSERT INTO north_star_internal.staff_store_mode(mode) VALUES ('pilot') ON CONFLICT (singleton) DO UPDATE SET mode='pilot'`,
        ),
        { proposals: 0, runs: 0, may: false, nobody: 0, stopped: false },
      );
      // The very same caller, were they the robot of a workflow and no person.
      assert.deepEqual(
        await asked(
          `UPDATE platform.workflow_definitions SET automation_principal_id='${approver}' WHERE tenant_id='${tenantId}'`,
        ),
        { proposals: 0, runs: 0, may: false, nobody: 0, stopped: false },
      );
      // The latest word on their right came from a decision on designs alone.
      assert.deepEqual(
        await asked(
          `INSERT INTO platform.staff_decision_proofs (tenant_id,environment_id,principal_id,family_id,session_generation,decision_kind,
               outcome,target_ids,terms,decision_digest,method,assurance,authenticated_at,expires_at,proof_id)
             SELECT e.tenant_id,'${environmentId}',e.principal_id,gen_random_uuid(),'\\x00','reviewer','appoint',ARRAY[e.principal_id],'{}',
               decode(repeat('00',32),'hex'),'webauthn','user-verified-passkey',now(),now()+interval '1 minute',e.authority_event_id
               FROM platform.release_approver_eligibility_events e
              WHERE e.tenant_id='${tenantId}' AND e.principal_id='${approver}' ORDER BY e.policy_version DESC LIMIT 1`,
        ),
        { proposals: 1, runs: 1, may: false, nobody: 0, stopped: false },
      );
    },
  );
}
