/**
 * STANDING-YES-1 (docs/execution/packets/STANDING-YES-1-design.md; migration
 * `*_standing_yes.sql`): what a program of the company prepared is done under a yes
 * that an owner signed beforehand. The worker's login leases one open proposal; the
 * same process enters with the pages' login as the robot of that yes and does the
 * act in one transaction: it takes the proposal, does it by the ordinary gateway
 * under the proposal's own key, and the database reads what it came to and counts
 * it. Whatever is not a plain yes undoes all of it, and a person is asked.
 *
 * Which act, record, field, figure and day are allowed is the database's alone.
 */
import { randomUUID } from 'node:crypto';

import {
  AuthenticatedRequestEntryAdapter,
  type StandingAuthorityClaim,
} from '@north-star/runtime';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import type { Pool } from 'pg';

import { canonicalize } from '../../canonical-model/src/index.js';
import { endsOrderedFor } from '../../canonical-model/src/line-stock.js';
import { isEngineAct } from '../../canonical-model/src/prepared-acts.js';
import { sendsWhereLaterIsBooked } from '../../canonical-model/src/record-hold.js';
import { standingActLine } from '../../canonical-model/src/standing-act-line.js';
import { warnsBeforeMove } from '../../operations-agent/src/catalog.js';
import { operationFaultOf } from '../../runtime/src/operation-fault.js';
import { requestDeadline } from '../../runtime/src/request-deadline.js';
import { readByAPerson } from '../../runtime/src/review-warnings.js';
import type { ScheduleScope } from '../../runtime/src/schedule-work.js';
import {
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  takesUpCharged,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { PreparedActGateway } from './prepared-act-gateway.js';
import type { StepAnswers } from './step-engines.js';
import { dailyRefusalWords } from './daily-items.js';
import {
  askWholeAct,
  checkAllConstraintsBut,
  commitConfirmedSteps,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { PostgresRequestRuntimeViewService } from './request-runtime-view-service.js';
import type { ScheduledWorker } from './worker-scheduler.js';
import type { SignableActs } from './standing-yes-terms.js';
import { inputOfProposal } from './workflow-answers.js';
import { workerScopes, withWorkflowTransaction } from './workflow-consumer.js';

type Values = Readonly<Record<string, ImmutableJsonValue>>;
type OwnView = Parameters<SemanticOperationGateway['invoke']>[0];

/** Well inside the lease of a minute. */
const ONE_ACT_MS = 40_000;
/** Of one pass: what is left goes on at the next one, and nobody else waits. */
const ACTS_IN_A_PASS = 50;

export interface StandingYesHost {
  /** The pages' own pool and gateways. */
  readonly pool: Pool;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'invoke' | 'prepareIssueConfirmation' | 'previewMoveWarnings'
  >;
  readonly operationMediation: Pick<
    SemanticOperationMediationAuthority,
    'issueConfirmationGrant' | 'issueInvocation'
  >;
  readonly policy: CurrentPolicyGateway;
  /** What an engine does behind its button, read and pressed as it is there. */
  readonly prepared: Pick<PreparedActGateway, 'read'>;
  /** What an owner may sign for in this release. */
  readonly signable: (releaseId: string) => Promise<SignableActs>;
  /** A fault that says nothing of the act; it is leased again. */
  readonly reportFault?: (error: unknown) => void;
}
export interface LeasedAsk {
  readonly scope: ScheduleScope;
  readonly proposalId: string;
  readonly leaseToken: string;
}
/** How one proposal ended: done, a person is asked and why, or nothing of it was
 * begun or known, and it is leased again. */
export type AloneEnd =
  | { readonly kind: 'done' }
  | {
      readonly kind: 'waits';
      readonly why: string;
      /** The same without a figure of the record; null: `why` names none. */
      readonly plainly: string | null;
      readonly dayFull: boolean;
      /** The yes did not stand at that moment (it was stopped, or ended), so nothing
       * was found out about this one: it waits, and goes on when the yes does. */
      readonly notNow?: true;
    }
  | { readonly kind: 'again' };

const NOT_NOW = 'The standing yes does not stand any more.';
class Waits extends Error {
  override readonly name = 'StandingYesWaits';
  constructor(
    readonly why: string,
    readonly dayFull = false,
    readonly plainly: string | null = null,
  ) {
    super(why);
  }
}

interface AskedRow {
  readonly proposal_id: string;
  readonly company_id: string;
  readonly act: string;
  /** The operation that it runs, where the database says one: itself, or that of an
   * engine's act. */
  readonly runs?: string | null;
  readonly record_type: string;
  readonly record_id: string;
  readonly digest: string;
  readonly plan: {
    readonly input: Values & { readonly answers?: StepAnswers };
  } | null;
  readonly app_input: { readonly values?: Values } | null;
  readonly fixed: Values;
}

const asWorker = <R extends object>(
  workerPool: Pool,
  scope: ScheduleScope,
  sql: string,
  values: readonly unknown[],
) =>
  withWorkflowTransaction(
    workerPool,
    { tenant_id: scope.tenantId, environment_id: scope.environmentId },
    async (client) => (await client.query<R>(sql, [...values])).rows[0],
  );

/**
 * Whether, by its design, a person may have to read something before this act: a
 * warning of the owner's own, or a move that takes up again what is charged, sends
 * out where something later is booked, or ends what is still on order. Where it then
 * has something to say, the act is a person's. What is billed so far and who made
 * the record stop no program.
 */
export const aPersonReadsFirst = (
  view: OwnView,
  catalog: ReturnType<typeof parsePinnedOperationCatalog>,
  definition: ReturnType<typeof parsePinnedOperationCatalog>[number],
): boolean =>
  warnsBeforeMove(catalog, definition) ||
  takesUpCharged(view, catalog, definition) ||
  sendsWhereLaterIsBooked(catalog, definition.effect) ||
  endsOrderedFor(view.projections.operation.payload, definition.operationId);

/** The act, under the robot of the yes that has leased it. */
async function doneAlone(
  host: StandingYesHost,
  view: RequestRuntimeView,
  proposalId: string,
): Promise<void> {
  const context = trustedContextForRequestRuntimeView(view);
  const own = view as OwnView;
  const row = await withTrustedRequestTransaction(
    host.pool,
    context,
    async (client) =>
      (
        await client.query<{ row: AskedRow | null }>(
          'SELECT platform.standing_yes_row($1) AS row',
          [proposalId],
        )
      ).rows[0]!.row,
    'read committed',
  );
  if (!row) throw new Waits(NOT_NOW);
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const definition = catalog.find(
    ({ operationId }) => operationId === (row.runs ?? row.act),
  );
  if (!definition) throw new Waits('The act is not there any more.');
  await commitConfirmedSteps(host.pool, context, randomUUID(), async () => {
    const taken = await withRecordWrite(
      host.pool,
      context,
      async (client) =>
        (
          await client.query<{
            answer: string;
            why: string | null;
            revision: number | null;
          }>(
            'SELECT answer, why, revision::int AS revision FROM platform.standing_yes_take($1,$2,$3)',
            [row.proposal_id, row.digest, standingActLine(definition.effect)],
          )
        ).rows[0]!,
    );
    if (taken.answer !== 'taken')
      throw new Waits(taken.why ?? 'It cannot be answered any more.');
    if (isEngineAct(row.act))
      await pressedAlone(host, view, row, taken.revision);
    else
      await invokedAlone(host, own, catalog, definition, row, taken.revision);
    // Last, after the rules over all of the act and every other check of the commit,
    // which lock records of their own: what it came to is read there, and the day
    // takes it or all goes back.
    await askWholeAct();
    const counted = await withRecordWrite(
      host.pool,
      context,
      async (client) => {
        await checkAllConstraintsBut(client, 'standing_yes_kept');
        return (
          await client.query<{
            counted: boolean;
            why: string | null;
            plainly: string | null;
            day_full: boolean;
          }>('SELECT * FROM platform.standing_yes_count($1)', [row.proposal_id])
        ).rows[0]!;
      },
    );
    if (!counted.counted)
      throw new Waits(counted.why!, counted.day_full, counted.plainly);
  });
}

const READ_FIRST = 'There is a warning that somebody has to read first.';
/** What was taken is what is done: not what somebody saved in between. */
const SAVED_MEANWHILE =
  'Somebody changed its record at the moment the program did it.';
/** Its own words may quote the record, so whoever is asked now reads them there. */
const ACT_REFUSED =
  'The act itself refused when the program tried it. Say yes here to read why.';
/** An act of an engine: read once, as it stands now, and pressed as its button
 * presses it. What it would ask a person nobody answers here. */
async function pressedAlone(
  host: StandingYesHost,
  view: RequestRuntimeView,
  row: AskedRow,
  revision: number | null,
): Promise<void> {
  const seen = await host.prepared.read(
    view,
    row.act,
    {
      entityId: row.record_type,
      recordId: row.record_id,
      company: row.company_id,
      rowId: null,
    },
    row.plan?.input.answers ?? {},
    {},
    { filled: true, search: {}, requestKey: row.proposal_id },
  );
  if (seen.kind === 'ask')
    throw new Waits('It asks something that only a person answers.');
  if (seen.kind !== 'review') throw new Waits(ACT_REFUSED);
  if (seen.revision !== revision) throw new Waits(SAVED_MEANWHILE);
  if (readByAPerson(seen) || seen.dropped.length) throw new Waits(READ_FIRST);
  const agreed = canonicalize({ agreed: seen.agreed } as never);
  const done = await seen.run({
    requestKey: row.proposal_id,
    proof: seen.proof?.() ?? null,
    carry: null,
    stillAgreed: (again) => canonicalize({ agreed: again } as never) === agreed,
  });
  if (done.kind === 'refused') throw new Waits(ACT_REFUSED);
}
/** An act of the design, through the ordinary gateway. */
async function invokedAlone(
  host: StandingYesHost,
  own: OwnView,
  catalog: ReturnType<typeof parsePinnedOperationCatalog>,
  definition: (typeof catalog)[number],
  row: AskedRow,
  revision: number | null,
): Promise<void> {
  if (aPersonReadsFirst(own, catalog, definition)) {
    const words = readByAPerson({
      warnings: await host.operationGateway.previewMoveWarnings(
        own,
        row.act,
        row.record_id,
        row.company_id,
        [],
        undefined,
        true,
      ),
    });
    if (words) throw new Waits(READ_FIRST);
  }
  // What books or moves goods is done as its own review says it now.
  const reviewed = requiresIssueReview(own, row.act)
    ? await host.operationGateway.prepareIssueConfirmation(
        own,
        row.act,
        row.record_id,
        row.company_id,
        undefined,
        undefined,
        'within',
      )
    : null;
  // What a review asks somebody to look at a second time nobody looks at here.
  if (reviewed && (readByAPerson(reviewed.review) || reviewed.review.lookAgain))
    throw new Waits(READ_FIRST);
  if (
    reviewed &&
    (reviewed.review.input as { readonly expectedRevision?: unknown })
      .expectedRevision !== revision
  )
    throw new Waits(SAVED_MEANWHILE);
  const input =
    reviewed?.review.input ??
    inputOfProposal(
      definition,
      {
        plan: row.plan ?? {
          input: {
            recordId: row.record_id,
            ...(row.app_input?.values &&
              Object.keys(row.app_input.values).length && {
                patch: row.app_input.values,
              }),
          },
        },
      },
      revision ?? 0,
      row.fixed,
    );
  const result = await host.operationGateway.invoke(
    own,
    {
      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      operationId: row.act,
      input,
      idempotencyKey: row.proposal_id,
      // Nobody confirmed it: where a person would, it is the proof of this one use.
      confirmationGrant:
        definition.confirmation === 'humanRequired'
          ? (reviewed?.grant ??
            host.operationMediation.issueConfirmationGrant(own, row.act, input))
          : null,
    },
    host.operationMediation.issueInvocation(own, 'SYSTEM', row.company_id),
  );
  if (result.outcome !== 'succeeded')
    throw new Waits('The act was refused. Nothing was done.');
}

/** What the database says of a figure or a record, for whoever is asked now. */
const SAID: Readonly<Record<string, string>> = {
  'standingYes.noFigure': 'It has no amount that can be counted.',
  'standingYes.belowZero': 'Its amount is below nothing.',
  'standingYes.otherUnit': 'It moves goods that are counted in another unit.',
  'standingYes.otherDay':
    'It is dated on another day than the standing yes allows.',
  'standingYes.otherCompany':
    'This approval covers one company. Check that each record belongs to that company.',
  'standingYes.otherCurrency': 'Its amount is in another currency.',
  'standingYes.otherFigure': 'Its amount changed while it was done.',
  'standingYes.notCounted': 'It was not counted, so nothing of it was kept.',
  'standing.otherStep': 'It would also do something that was not signed.',
  'standing.otherRequest': 'It would also do something that was not signed.',
  'standing.otherRecord': 'It would also change another record.',
  'standing.notListed': 'It would also do something that was not signed.',
  'standing.afterTheCount':
    'It would also write something after it was counted.',
  'standing.otherField': 'It would also fill in another field.',
  'standingYes.otherWords':
    'Other words than the signed ones would stand there.',
};

export async function answerAlone(
  host: StandingYesHost,
  workerPool: Pool,
  ask: LeasedAsk,
): Promise<AloneEnd> {
  const entry = new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => {
      const row = await asWorker<{
        authority_id: string;
        executor_principal_id: string;
        executor: StandingAuthorityClaim['executor'];
        holder_principal_id: string;
        company_id: string;
        work: string;
        operations: readonly string[];
      }>(
        workerPool,
        ask.scope,
        'SELECT * FROM platform.standing_yes_identity($1,$2)',
        [ask.proposalId, ask.leaseToken],
      );
      if (!row) throw new Waits(NOT_NOW);
      return {
        ...ask.scope,
        principalId: row.executor_principal_id,
        standing: {
          authorityId: row.authority_id,
          holderId: row.holder_principal_id,
          companyId: row.company_id,
          work: row.work,
          leaseToken: ask.leaseToken,
          executor: row.executor,
          operations: row.operations,
        },
      };
    }),
    new PostgresRequestRuntimeViewService(host.pool),
    host.policy,
  );
  const until = performance.now() + ONE_ACT_MS;
  try {
    await requestDeadline.run(
      () => {
        const left = Math.ceil(until - performance.now());
        if (left <= 0)
          throw Object.assign(new Error('standingYes.deadline'), {
            code: '57014',
          });
        return left;
      },
      () => entry.run({}, (view) => doneAlone(host, view, ask.proposalId)),
    );
    return { kind: 'done' };
  } catch (error) {
    if (error instanceof Waits)
      return {
        kind: 'waits',
        why: error.why,
        plainly: error.plainly,
        dayFull: error.dayFull,
        ...(error.why === NOT_NOW && { notNow: true as const }),
      };
    // A fault says nothing of the act: the lease ends, and it is looked at again.
    // If it was done after all, the proposal is not open any more.
    if (operationFaultOf(error)) {
      host.reportFault?.(error);
      return { kind: 'again' };
    }
    const { detail, message } = error as Error & { readonly detail?: string };
    const known =
      message === 'standingYes.otherUnit' && detail
        ? `It moves goods that are counted ${detail}.`
        : error instanceof Error
          ? SAID[message]
          : undefined;
    // The act's own words may quote the record. Whoever says yes reads them there,
    // as far as they may; an owner's list of today is no place for them.
    if (!known) host.reportFault?.(new Error(dailyRefusalWords(error)));
    return {
      kind: 'waits',
      why: known ?? ACT_REFUSED,
      plainly: null,
      dayFull: false,
    };
  }
}

export async function leaseOne(
  workerPool: Pool,
  scope: ScheduleScope,
): Promise<LeasedAsk | null> {
  const row = await asWorker<{ proposal_id: string; lease_token: string }>(
    workerPool,
    scope,
    'SELECT proposal_id, lease_token FROM platform.standing_yes_claim()',
    [],
  );
  return row
    ? { scope, proposalId: row.proposal_id, leaseToken: row.lease_token }
    : null;
}

/** One proposal after the other, of every company; ends at once where no yes lives. */
export async function answerWaiting(
  host: StandingYesHost,
  workerPool: Pool,
): Promise<number> {
  let looked = 0;
  for (const { tenant_id, environment_id } of await workerScopes(workerPool)) {
    const scope = { tenantId: tenant_id, environmentId: environment_id };
    while (looked < ACTS_IN_A_PASS) {
      const ask = await leaseOne(workerPool, scope);
      if (!ask) break;
      looked += 1;
      const end = await answerAlone(host, workerPool, ask);
      if (end.kind === 'waits')
        await asWorker(
          workerPool,
          scope,
          'SELECT platform.standing_yes_waits($1,$2,$3,$4,$5)',
          [
            ask.proposalId,
            ask.leaseToken,
            end.notNow ? null : end.why,
            end.plainly,
            end.dayFull,
          ],
        );
    }
  }
  return looked;
}

/** For `superviseWorkerPolls`, beside the workflows of the same host. */
export const standingYesWork =
  (host: StandingYesHost) =>
  (workerPool: Pool): ScheduledWorker => ({
    async poll() {
      await answerWaiting(host, workerPool);
    },
  });
