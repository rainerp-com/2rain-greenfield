/**
 * CODE-FLOW-1 (code review, points 1 and 2): what a workflow says and does, to
 * somebody from whom the company keeps something. A runner sees only their own
 * quillons; the bench sees not what a levy is worth and no weight of a quillon.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import type { FlowDesk } from './workflow-flow-desk.js';
import {
  DAY,
  J,
  NEEDS_SERVICE,
  RAISE,
  read,
  SAYS,
  trade,
  yes,
} from './workflow-flow-levy.js';
import {
  companyOf,
  entity,
  field,
  operation,
  query,
  relation,
} from './workflow-flow-world.js';

const UPDATE = operation('quillon_update');
const [NAME, WEIGHT] = [field('quillon_name'), field('quillon_weight')];
const RUNNER = [
  ['zibbet', 'read'],
  ['zibbet', 'action_needs_service'],
  ['quillon', 'read'],
] as const;
const BENCH = [
  ['outing', 'read'],
  ['outing', 'levy_generate'],
  ['levy', 'read'],
  ['quillon', 'read'],
  ['quillon', 'update'],
] as const;
const role = (
  roleKey: string,
  label: string,
  rights: readonly (readonly [string, string])[],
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
    kind: 'addLink',
    entity: entity('quillon'),
    label: 'Runner',
    target: 'northstar.app:entity.party',
  },
  {
    kind: 'addLink',
    entity: entity('quillon'),
    label: 'Zibbet',
    target: entity('zibbet'),
  },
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
  role('runner', 'Runner', RUNNER),
  role('bench', 'Bench', BENCH),
  {
    kind: 'declareRoleReads',
    roleKey: 'runner',
    entity: entity('quillon'),
    hiddenFields: [],
    ownBy: relation('quillon_runner'),
  },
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

const NAMED = 'Set the name to Checked.';
/** It reads nothing, says one half of what it does, and does both. */
export const nameAndWeigh = () => {
  const recordId = randomUUID();
  const patch = { [NAME]: 'Checked', [WEIGHT]: '1.00' };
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

const HEAVY = 'The quillon Rough of Ann is too heavy for it.';
/** It reads the new quillon, and speaks of it on the zibbet that carries it. */
export const zibbetCarries = () => {
  const [recordId, zibbet] = [randomUUID(), randomUUID()];
  const of = relation('quillon_zibbet');
  const get = query('quillon_get');
  return {
    workflowId: 'zibbet-carries',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity('quillon'),
    },
    grants: { operations: [], queries: [get], proposes: [NEEDS_SERVICE] },
    body: `
  const quillon = sdk.query(${J(get)}, { recordId: event.recordId, ${J(companyOf('quillon_get'))}: event.legalEntityId, relationTargets: [${J(of)}] }).records[0];
  const zibbet = quillon?.relationLabels?.[${J(of)}]?.recordId;
  if (!zibbet) return;
  const ticket = sdk.propose(${J(NEEDS_SERVICE)}, { recordId: zibbet }, ${J(HEAVY)});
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
              kind: 'query',
              id: get,
              input: {
                recordId,
                [companyOf('quillon_get')]: COMPANY,
                relationTargets: [of],
              },
            },
            result: {
              outcome: 'exact',
              records: [
                {
                  recordId,
                  revision: 1,
                  values: {},
                  relationLabels: { [of]: { recordId: zibbet, label: null } },
                },
              ],
            },
          },
          {
            call: {
              kind: 'propose',
              act: NEEDS_SERVICE,
              input: { recordId: zibbet },
              says: HEAVY,
            },
            result: 1,
          },
          {
            call: {
              kind: 'waitFor',
              branches: [{ milliseconds: 3 * DAY }, { ticket: 1 }],
            },
            result: {
              branch: 1,
              tickets: [{ ticket: 1, answer: 'declined', recordId: null }],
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
    'who sees only their own records is told nothing that rests on all of them, and cannot say yes',
    async () => {
      const runner = await desk.person('runner', RUNNER, 'runner');
      const { recordId: party } = await desk.world.create('party', {
        name: 'Rill',
        number: 'R-1',
      });
      const principal = await runner(async (_, view) => view.principalId);
      await pool.query(
        `INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
         VALUES($1,$2,$3,'northstar.app:entity.party',$4,$3)`,
        [tenantId, environmentId, principal, party],
      );
      const carried = async (name: string, own: Record<string, string>) => {
        const zibbet = await at.zibbet(`Zibbet of ${name}`);
        const { recordId: quillon } = await desk.world.create(
          'custom_quillon',
          { name },
          { zibbet, ...own },
        );
        await desk.work();
        const [service] = await at.open(zibbet);
        assert.equal(service?.says, HEAVY);
        return { zibbet, quillon, id: service.proposalId };
      };
      const hers = await carried('Rough', {});
      assert.deepEqual(
        await triedBy(runner, hers.zibbet, await digestOf(hers.id)),
        [NEEDS_SERVICE, null, 'withheld', 'withheld'],
      );
      assert.equal(await at.moves(hers.zibbet), 0);

      // A quillon of their own: its run is told by its steps, without a word
      // of the workflow and without anybody's reason.
      const own = await carried('Own', { runner: party });
      const why = 'Ann still owes 40.00.';
      await desk.as('manager', (answers, view) =>
        answers.no(view, own.id, why),
      );
      const toldOf = async (who: Person, record: string) =>
        (await who((answers, view) => answers.runs(view, { record }))).runs
          .filter(({ workflowId }) => workflowId === 'zibbet-carries')
          .map(({ steps }) =>
            steps
              .filter(({ kind }) => kind === 'propose')
              .map(({ id, says, note }) => [id, says, note]),
          );
      const manager: Person = (act) => desk.as('manager', act);
      assert.deepEqual(await toldOf(runner, own.quillon), [
        [[NEEDS_SERVICE, null, null]],
      ]);
      assert.deepEqual(await toldOf(manager, own.quillon), [
        [[NEEDS_SERVICE, HEAVY, why]],
      ]);
      assert.deepEqual(await toldOf(runner, hers.quillon), []);
    },
  );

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
                    (SELECT count(*)::int FROM platform.workflow_run_rows(NULL,$1,NULL,500)) AS runs,
                    platform.workflow_may_stop() AS may`,
            [outing],
          );
          const stopped = await client.query<{ ok: boolean }>(
            'SELECT platform.workflow_stop_run($1) AS ok',
            [run!.run_id],
          );
          return { ...rows[0], stopped: stopped.rows[0]!.ok };
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      assert.deepEqual(await asked('SELECT 1'), {
        proposals: 1,
        runs: 1,
        may: true,
        stopped: true,
      });
      assert.deepEqual(
        await asked(
          `INSERT INTO north_star_internal.staff_store_mode(mode) VALUES ('pilot') ON CONFLICT (singleton) DO UPDATE SET mode='pilot'`,
        ),
        { proposals: 0, runs: 0, may: false, stopped: false },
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
        { proposals: 1, runs: 1, may: false, stopped: false },
      );
    },
  );
}
