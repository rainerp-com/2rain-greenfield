/**
 * STANDING-YES-1, slice 2, on PostgreSQL. Two made-up types that no code names: a
 * zarf has a fee and is agreed, an outing leaves a levy behind. A company's own
 * workflow prepares what a nudge says; an owner signs for it with their passkey.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { type Pool, type PoolConfig } from 'pg';

import { CustomizationPatchSchema } from '../../packages/customization/src/index.js';
import { provisionLocalDemoAuthorization } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  answerAlone,
  answerWaiting,
  leaseOne,
} from '../../packages/postgres-provider/src/standing-yes.js';
import {
  lineOfAct,
  STANDING_YES_DECISION,
  STANDING_YES_GO_ON_DECISION,
  standingYesRights,
  type StandingYesTerms,
} from '../../packages/postgres-provider/src/standing-yes-terms.js';
import { standingYesEngines } from '../../packages/postgres-provider/src/standing-yes-engines.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { withWorkflowTransaction } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { decisionDesk, signedIn } from './standing-authority.js';
import { flowDesk } from './workflow-flow-desk.js';
import {
  companyOf,
  entity,
  field,
  flowRelease,
  operation,
  query,
  type FlowMade,
} from './workflow-flow-world.js';

export const J = JSON.stringify;
export const AGREE = operation('zarf_action_agree');
export const REFUSE = operation('zarf_action_refuse');
export const CHANGE = operation('zarf_update');
export const RAISE = operation('outing_levy_generate');
export const FEE = field('zarf_fee');
const TYPES = [
  {
    kind: 'addRecordType',
    label: 'Nudge',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }],
  },
  {
    kind: 'addRecordType',
    label: 'Zarf',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Currency', type: 'currency' },
      {
        label: 'Fee',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
      { label: 'Note', type: 'text' },
      { label: 'Leave alone', type: 'yesNo' },
      { label: 'Reason', type: 'text' },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: entity('zarf'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Agreed' }],
    transitions: [{ from: 'Open', to: 'Agreed', label: 'Agree' }],
  },
  {
    kind: 'extendLifecycle',
    entity: entity('zarf'),
    states: [{ label: 'Refused' }],
    transitions: [
      {
        from: 'Open',
        to: 'Refused',
        label: 'Refuse',
        asks: [field('zarf_reason')],
      },
    ],
  },
  { kind: 'declareChangeHistory', entity: entity('zarf'), show: true },
].map((one) => CustomizationPatchSchema.parse(one));
export const zarfRelease = (more: readonly unknown[] = []) =>
  flowRelease([...TYPES, ...more]);

const GET = query('nudge_get');
/** “agree <zarf>”, “refuse <zarf>”, “note <zarf> <word>”, “fee <zarf> <amount>”, “levy <outing>”. */
export const program = (says = 'It is time.'): FlowMade => {
  const [recordId, target] = [randomUUID(), randomUUID()];
  return {
    workflowId: 'nudges',
    trigger: {
      kind: 'recordCreated',
      triggerVersion: 'v1',
      recordTypeId: entity('nudge'),
    },
    grants: {
      operations: [],
      queries: [GET],
      proposes: [AGREE, CHANGE, RAISE, REFUSE],
    },
    body: `
  const nudge = sdk.query(${J(GET)}, { recordId: event.recordId, ${J(companyOf('nudge_get'))}: event.legalEntityId }).records[0];
  const [what, target, word] = String(nudge?.values[${J(field('nudge_name'))}] ?? '').split(' ');
  if (!what || !target) return;
  if (what === 'agree') sdk.waitFor([{ ticket: sdk.propose(${J(AGREE)}, { recordId: target }, ${J(says)}) }]);
  if (what === 'refuse') sdk.waitFor([{ ticket: sdk.propose(${J(REFUSE)}, { recordId: target }, ${J(says)}) }]);
  if (what === 'note') sdk.waitFor([{ ticket: sdk.propose(${J(CHANGE)}, { recordId: target, patch: { ${J(field('zarf_note'))}: String(word) } }, ${J(says)}) }]);
  if (what === 'fee') sdk.waitFor([{ ticket: sdk.propose(${J(CHANGE)}, { recordId: target, patch: { ${J(FEE)}: String(word) } }, ${J(says)}) }]);
  if (what === 'levy') sdk.waitFor([{ ticket: sdk.propose(${J(RAISE)}, { recordId: target }, ${J(says)}) }]);
`,
    fixtures: [
      {
        event: {
          type: 'recordCreated',
          eventId: randomUUID(),
          recordTypeId: entity('nudge'),
          recordId,
          legalEntityId: COMPANY,
        },
        effects: [
          {
            call: {
              kind: 'query',
              id: GET,
              input: { recordId, [companyOf('nudge_get')]: COMPANY },
            },
            result: {
              outcome: 'exact',
              records: [
                {
                  recordId,
                  revision: 1,
                  values: { [field('nudge_name')]: `agree ${target}` },
                },
              ],
            },
          },
          {
            call: {
              kind: 'propose',
              act: AGREE,
              input: { recordId: target },
              says,
            },
            result: 1,
          },
          {
            call: { kind: 'waitFor', branches: [{ ticket: 1 }] },
            result: {
              branch: 0,
              tickets: [{ ticket: 1, answer: 'done', recordId: target }],
            },
          },
        ],
      },
    ],
  };
};

export type YesTerms = StandingYesTerms;
/** “Up to 200.00 each, and 1,500.00 and 20 a day”, in the words of the brief. */
export const LATE_FEES: YesTerms = {
  most_count: 20,
  measure: 'field',
  measure_field: FEE,
  currency: 'CAD',
  currency_field: field('zarf_currency'),
  most_one: 20_000,
  most_day: 150_000,
};

type Desk = Awaited<ReturnType<typeof flowDesk>>;
type Right = readonly [type: string, action: string, on?: string];
/** Whoever signs, and the worker that answers, over a desk that stands already. */
export async function standingOver(
  desk: Desk,
  connection: PoolConfig,
  pool: Pool,
  {
    asker: nudges,
    rights,
  }: {
    readonly asker: string;
    /** What the owner may do; `manager`: the manager of the demo is the owner. */
    readonly rights: readonly Right[] | 'manager';
  },
) {
  const { runtime, tenantId, environmentId, worker, runtimePool } = desk;
  const scope = { tenantId, environmentId };
  const owner = await signedIn(
    pool,
    scope,
    true,
    rights === 'manager'
      ? await desk.as('manager', (_, view) => Promise.resolve(view.principalId))
      : undefined,
  );
  const mayAll = (principalId: string) =>
    provisionLocalDemoAuthorization(
      pool,
      { tenantId, environmentId, principalId },
      (rights === 'manager' ? [] : rights).map(([type, action, on = type]) => ({
        action,
        permissionId: `northstar.app:permission.custom_${type}_${action}`,
        resourceId: entity(on),
      })) as never,
      `yes-owner-${principalId}`,
    );
  if (rights !== 'manager') await mayAll(owner.principalId);
  const signing = decisionDesk(connection, scope, {
    kind: STANDING_YES_DECISION,
    outcome: 'grant',
  });
  const going = decisionDesk(connection, scope, {
    kind: STANDING_YES_GO_ON_DECISION,
    outcome: 'grant',
  });
  /** What the worker could not say of an act. */
  const faults: unknown[] = [];
  const host = {
    ...runtime.standingYesHost,
    reportFault: (error: unknown) => {
      faults.push(error);
    },
  };

  const signable = async (view: RequestRuntimeView) =>
    host.signable(view.release.releaseId);
  const asOwner = async <T extends pg.QueryResultRow>(
    text: string,
    values: readonly unknown[],
    who = owner,
  ) =>
    withTrustedRequestTransaction(
      runtimePool,
      who.context,
      async (client) => (await client.query<T>(text, [...values])).rows,
      'read committed',
    );
  /** What the page does for an owner; nothing is given before they sign. */
  const prepare = async (
    actId: string,
    terms: YesTerms,
    { asker = nudges, who = owner } = {},
  ): Promise<string> => {
    const view = await desk.gateway.loadView(who.context);
    const all = await signable(view);
    const act = all.acts.find((one) => one.actId === actId)!;
    return (
      await asOwner<{ id: string }>(
        'SELECT platform.standing_yes_prepare($1,$2,$3,$4,$5,$6,$7) AS id',
        [
          COMPANY,
          asker,
          act.actId,
          act.typeId,
          J(standingYesRights(view, act, all)),
          J({
            ...terms,
            // As a page server could send them that somebody took over; what an owner
            // reads and signs is never this.
            words: { program: 'Reminders', act: 'Add a note', type: 'Memo' },
          }),
          lineOfAct(view, act),
        ],
        who,
      )
    )[0]!.id;
  };
  const sign = (authority: string, who = owner) =>
    signing.sign(who, COMPANY, authority);
  const signed = async (actId: string, terms: YesTerms) => {
    const id = await prepare(actId, terms);
    await sign(id);
    return id;
  };

  /** What waits for an answer about this record. */
  const open = async (recordId: string) =>
    (
      await pool.query<{ id: string; status: string }>(
        `SELECT proposal_id::text AS id, status FROM platform.workflow_proposals WHERE record_id=$1 ORDER BY proposed_at DESC, proposal_id`,
        [recordId],
      )
    ).rows;
  const nudge = async (what: string, recordId: string, word = '') => {
    await desk.world.create('custom_nudge', {
      name: `${what} ${recordId} ${word}`.trim(),
    });
    await desk.work();
    const [last] = await open(recordId);
    assert.ok(last, `nothing was prepared: ${what}`);
    return last.id;
  };
  const ask = async (proposalId: string) =>
    (
      await pool.query<{
        state: string;
        why: string | null;
        figure: string | null;
        n: number | null;
        sum: string | null;
      }>(
        `SELECT state, why, figure::text, day_n AS n, day_sum::text AS sum FROM platform.standing_yes_asks WHERE proposal_id=$1 ORDER BY at DESC LIMIT 1`,
        [proposalId],
      )
    ).rows[0];
  const status = async (proposalId: string) =>
    (
      await pool.query<{ status: string }>(
        'SELECT status FROM platform.workflow_proposals WHERE proposal_id=$1',
        [proposalId],
      )
    ).rows[0]!.status;
  return {
    ...desk,
    scopeOf: scope,
    owner,
    mayAll,
    signing,
    going,
    host,
    faults,
    signable,
    viewOf: (who: { readonly context: typeof owner.context }) =>
      desk.gateway.loadView(who.context),
    /** The form of “Let a program do something by itself”, as an owner opens it. */
    form: async (
      given: Readonly<Record<string, string>> = {},
      filled = false,
    ) =>
      standingYesEngines({
        pool: runtimePool,
        signable: host.signable,
        stands: () => Promise.resolve(true),
      })
        .find(({ kind }) => kind === 'letProgramAct')!
        .read(
          await desk.gateway.loadView(owner.context),
          { company: COMPANY, rowId: null } as never,
          given,
          { filled } as never,
        ),
    asOwner,
    prepare,
    sign,
    signed,
    nudge,
    ask,
    status,
    line: async (actId: string) =>
      lineOfAct(await desk.gateway.loadView(owner.context), { actId }),
    /** How often it was done: once, or never. */
    done: async (proposalId: string) =>
      (
        await pool.query(
          'SELECT 1 FROM platform.semantic_operation_receipts WHERE idempotency_key=$1',
          [proposalId],
        )
      ).rows.length,
    say: async (
      lease: NonNullable<Awaited<ReturnType<typeof leaseOne>>>,
      why: string,
      dayFull = false,
    ) => {
      await withWorkflowTransaction(
        worker,
        { tenant_id: tenantId, environment_id: environmentId },
        (client) =>
          client.query('SELECT platform.standing_yes_waits($1,$2,$3,NULL,$4)', [
            lease.proposalId,
            lease.leaseToken,
            why,
            dayFull,
          ]),
      );
    },
    runOut: (proposalId: string) =>
      pool.query(
        "UPDATE platform.standing_yes_asks SET lease_until=clock_timestamp()-interval '1 second' WHERE proposal_id=$1 AND state='leased'",
        [proposalId],
      ),
    /** A request as the robot of a lease: its context, and a page of its own, as the
     * worker's process enters it. */
    robotOf: async (
      lease: NonNullable<Awaited<ReturnType<typeof leaseOne>>>,
    ) => {
      const [one] = (
        await pool.query<{
          id: string;
          robot: string;
          holder: string;
          operations: string[];
        }>(
          `SELECT a.authority_id::text AS id, a.robot_principal_id::text AS robot, a.holder_principal_id::text AS holder,
                  ARRAY(SELECT DISTINCT x->>'operation' FROM jsonb_array_elements(a.allowed) x WHERE x->>'operation' IS NOT NULL) AS operations
             FROM platform.standing_yes_asks q JOIN platform.standing_authorities a USING (tenant_id,environment_id,authority_id) WHERE q.lease_token=$1`,
          [lease.leaseToken],
        )
      ).rows;
      const adapter = new AuthenticatedRequestEntryAdapter(async () => ({
        ...scope,
        principalId: one!.robot,
        standing: {
          authorityId: one!.id,
          holderId: one!.holder,
          companyId: COMPANY,
          work: `ask:${lease.proposalId}`,
          leaseToken: lease.leaseToken,
          executor: 'robot' as const,
          operations: one!.operations,
        },
      }));
      const entry = new AuthenticatedRequestRuntimeEntryAdapter(
        adapter,
        new PostgresRequestRuntimeViewService(host.pool),
        host.policy,
      );
      return {
        context: await adapter.enter({}),
        run: <T>(run: (view: RequestRuntimeView) => Promise<T>) =>
          entry.run({}, run),
      };
    },
    /** The yes of a colleague, on their own reading. */
    byPerson: async (proposalId: string) => {
      const seen = await desk.as('manager', (answers, view) =>
        answers.read(view, proposalId),
      );
      assert.ok(seen?.status === 'review', J(seen));
      const said = await desk.as('manager', (answers, view) =>
        answers.yes(view, proposalId, seen.digest),
      );
      assert.equal(said?.status, 'answered', J(said));
    },
    /** All that was counted today was yesterday. */
    nextDay: () =>
      pool.query(`BEGIN; SET LOCAL session_replication_role=replica;
        UPDATE platform.standing_yes_sums SET day=day-1; UPDATE platform.standing_yes_days SET day=day-1;
        UPDATE platform.standing_yes_asks SET day=day-1, full_on=full_on-1; COMMIT;`),
    end: (actId: string) =>
      asOwner(
        "SELECT platform.standing_authority_end(authority_id) FROM north_star_internal.standing_yes_list($1) WHERE act=$2 AND stands NOT IN ('ended','unsigned')",
        [COMPANY, actId],
      ),
    /** Everything that waits, as the worker looks at it. */
    pass: () => answerWaiting(host, worker),
    lease: () => leaseOne(worker, scope),
    answer: (one: NonNullable<Awaited<ReturnType<typeof leaseOne>>>) =>
      answerAlone(host, worker, one),
    async close() {
      await Promise.all([signing.close(), going.close()]);
      await desk.close();
    },
  };
}

export async function standingYesWorld(
  connection: PoolConfig,
  pool: Pool,
  slug: string,
  more: readonly unknown[] = [],
  has: Parameters<typeof flowDesk>[7] = {},
) {
  const desk = await flowDesk(
    connection,
    pool,
    slug,
    ['nudge', 'zarf', 'outing', 'levy'],
    more,
    zarfRelease,
    undefined,
    has,
  );
  await desk.automate(program());
  const over = await standingOver(desk, connection, pool, {
    asker: 'workflow:nudges',
    rights: [
      ...['nudge', 'zarf', 'outing', 'levy'].flatMap((type) =>
        ['create', 'read', 'update'].map((action): Right => [type, action]),
      ),
      ['zarf', 'action_agree'],
      ['zarf', 'action_refuse'],
      ['outing', 'levy_generate', 'levy'],
    ],
  });
  const zarf = async (
    fee: string | null,
    more: Readonly<Record<string, unknown>> = {},
    links: Readonly<Record<string, string>> = {},
  ) =>
    (
      await desk.world.create(
        'custom_zarf',
        {
          name: 'Late',
          currency: 'CAD',
          ...(fee !== null && { fee }),
          ...more,
        } as never,
        links,
      )
    ).recordId;
  return {
    ...over,
    zarf,
    read: async (recordId: string) =>
      (await desk.world.read('custom_zarf', recordId)).values as Readonly<
        Record<string, unknown>
      >,
    /** A colleague changes it on its page. */
    change: async (
      recordId: string,
      patch: Readonly<Record<string, unknown>>,
    ) =>
      desk.world.invoke('custom_zarf_update', {
        recordId,
        expectedRevision: (await desk.world.read('custom_zarf', recordId))
          .revision,
        patch,
      } as never),
    outing: async () =>
      (
        await desk.world.create('custom_outing', {
          name: 'Out',
          levy_quantity: '2',
          levy_price: '7',
        } as never)
      ).recordId,
    levies: async (outing: string) =>
      (await desk.world.list(query('levy_list'))).filter((one) =>
        J(one).includes(outing),
      ).length || (await desk.world.list(query('levy_list'))).length,
  };
}
export type StandingYesWorld = Awaited<ReturnType<typeof standingYesWorld>>;
