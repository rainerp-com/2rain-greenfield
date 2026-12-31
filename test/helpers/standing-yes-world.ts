/**
 * STANDING-YES-1, slice 2, on PostgreSQL. Two made-up types that no code names: a
 * zarf has a fee and is agreed, an outing leaves a levy behind. A company's own
 * workflow prepares what a nudge says; an owner signs for it with their passkey.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg, { type Pool, type PoolConfig } from 'pg';

import { standingActs } from '../../packages/canonical-model/src/standing-acts.js';
import { CustomizationPatchSchema } from '../../packages/customization/src/index.js';
import { provisionLocalDemoAuthorization } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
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
import { COMPANY } from '../agent/agent-world.js';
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
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: entity('zarf'),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Agreed' }],
    transitions: [{ from: 'Open', to: 'Agreed', label: 'Agree' }],
  },
].map((one) => CustomizationPatchSchema.parse(one));
export const zarfRelease = (more: readonly unknown[] = []) =>
  flowRelease([...TYPES, ...more]);

const GET = query('nudge_get');
/** “agree <zarf>”, “note <zarf> <word>”, “fee <zarf> <amount>”, “levy <outing>”. */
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
      proposes: [AGREE, CHANGE, RAISE],
    },
    body: `
  const nudge = sdk.query(${J(GET)}, { recordId: event.recordId, ${J(companyOf('nudge_get'))}: event.legalEntityId }).records[0];
  const [what, target, word] = String(nudge?.values[${J(field('nudge_name'))}] ?? '').split(' ');
  if (!what || !target) return;
  if (what === 'agree') sdk.waitFor([{ ticket: sdk.propose(${J(AGREE)}, { recordId: target }, ${J(says)}) }]);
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

export type YesTerms = Omit<StandingYesTerms, 'words'>;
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

export async function standingYesWorld(
  connection: PoolConfig,
  pool: Pool,
  slug: string,
  more: readonly unknown[] = [],
) {
  const desk = await flowDesk(
    connection,
    pool,
    slug,
    ['nudge', 'zarf', 'outing', 'levy'],
    more,
    zarfRelease,
  );
  const { runtime, tenantId, environmentId, worker, runtimePool } = desk;
  const scope = { tenantId, environmentId };
  await desk.automate(program());
  const owner = await signedIn(pool, scope);
  const mayAll = (principalId: string) =>
    provisionLocalDemoAuthorization(
      pool,
      { tenantId, environmentId, principalId },
      [
        ...['nudge', 'zarf', 'outing', 'levy'].flatMap((type) =>
          ['create', 'read', 'update'].map((action) => [type, action] as const),
        ),
        ['zarf', 'action_agree'] as const,
        ['outing', 'levy_generate'] as const,
      ].map(([type, action]) => ({
        action,
        permissionId: `northstar.app:permission.custom_${type}_${action}`,
        resourceId: entity(type),
      })) as never,
      `yes-owner-${principalId}`,
    );
  await mayAll(owner.principalId);
  const signing = decisionDesk(connection, scope, {
    kind: STANDING_YES_DECISION,
    outcome: 'grant',
  });
  const going = decisionDesk(connection, scope, {
    kind: STANDING_YES_GO_ON_DECISION,
    outcome: 'grant',
  });
  const host = {
    pool: runtimePool,
    operationGateway: runtime.operationGateway,
    operationMediation: runtime.operationMediation,
    policy: new PostgresCurrentPolicyGateway(runtimePool, []),
  };
  const acts = () => standingActs(zarfRelease(more).authored);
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
    { asker = 'workflow:nudges', who = owner } = {},
  ): Promise<string> => {
    const act = acts().find((one) => one.actId === actId)!;
    const view = await desk.gateway.loadView(who.context);
    return (
      await asOwner<{ id: string }>(
        'SELECT platform.standing_yes_prepare($1,$2,$3,$4,$5,$6,$7) AS id',
        [
          COMPANY,
          asker,
          act.actId,
          act.typeId,
          J(standingYesRights(view, act)),
          J({
            ...terms,
            words: {
              program: 'Late fees',
              act: act.label,
              type: act.typeLabel,
            },
          }),
          lineOfAct(view, act.actId),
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

  const zarf = async (
    fee: string | null,
    more: Readonly<Record<string, unknown>> = {},
  ) =>
    (
      await desk.world.create('custom_zarf', {
        name: 'Late',
        currency: 'CAD',
        ...(fee !== null && { fee }),
        ...more,
      } as never)
    ).recordId;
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
    acts,
    asOwner,
    prepare,
    sign,
    signed,
    zarf,
    nudge,
    ask,
    status,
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
export type StandingYesWorld = Awaited<ReturnType<typeof standingYesWorld>>;
