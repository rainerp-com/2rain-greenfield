/**
 * CODE-FLOW-1: how a person answers what a workflow proposes. A proposal is a
 * PREPARED PRESS: what they read is the act's own run, undone at its end
 * (`rehearseConfirmedSteps`), and the yes is that very run again, committed. The
 * act goes through the ordinary door with the person's own rights; the robot
 * has no part in it, and nothing here gives a right.
 *
 * A yes, in this order:
 * 1. the act's right, the record's own read, and everything the run had read
 *    before it proposed (`rests`): else the row is not told of, or not answered;
 * 2. one transaction, which first takes the run and the proposal
 *    (`workflow_take_proposal`) and says how it stands if it was answered;
 * 3. the act, under the proposal's one request key, and everything read worked
 *    out again and compared with what was shown;
 * 4. the act's own receipt marks it done in the database (0381). Nothing here
 *    can say so.
 *
 * It knows no act, no engine and no record type by name.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { canonicalizeAndHash } from '@north-star/canonical-model';
import {
  flowSame,
  type FlowBranch,
} from '../../canonical-model/src/workflow-flow.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type RegisteredOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { recordReadState } from '../../runtime/src/record-read-state.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withRecordWrite,
} from './record-writer-transaction.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { readStepDraft } from './step-draft.js';

type Operations = Pick<
  SemanticOperationGateway,
  'invoke' | 'previewTaskEligibility' | 'mayTouchRecord'
>;
type Queries = Pick<
  SemanticQueryGateway,
  'invoke' | 'previewEligibility' | 'previewWithheldFields'
>;
type Mediation = Pick<
  SemanticOperationMediationAuthority,
  'issueInvocation' | 'issueConfirmationGrant'
>;
type OwnView = Parameters<Operations['invoke']>[0];
type Values = Readonly<Record<string, ImmutableJsonValue>>;

export interface FlowRecordNamed {
  readonly recordTypeId: string;
  readonly recordId: string;
}
/** A field as it was and as it is or becomes. */
export interface FlowFieldChange {
  readonly fieldId: string;
  readonly was: ImmutableJsonValue;
  readonly becomes: ImmutableJsonValue;
}
/** A proposal as this person may be told of it. */
export interface FlowProposalShown {
  readonly proposalId: string;
  readonly workflowId: string;
  readonly runId: string;
  readonly act: string;
  readonly record: FlowRecordNamed;
  readonly company: string;
  readonly proposedAt: string;
  /** The workflow's own words; null: they rest on something this person may
   * not see, and then they cannot say yes either. */
  readonly says: string | null;
  /** The workflow makes it itself after the yes (`requestApproval`); else the
   * yes is the person's own press. */
  readonly asked?: true;
}
/** What the act does, as the person may read it. */
export interface FlowDoes {
  /** The record itself: what it is now and what it becomes. */
  readonly changes: readonly FlowFieldChange[];
  /** What the act makes, with its values. */
  readonly makes: readonly (FlowRecordNamed & { readonly values: Values })[];
}
/** A record the proposal rests on that was saved since it was made. */
export interface FlowMoved {
  readonly record: FlowRecordNamed;
  /** What of it this person may read; none: it changed, and no more is said. */
  readonly changes: readonly FlowFieldChange[];
}
export type FlowStands =
  | 'done'
  /** A yes to what the workflow then does itself. */
  | 'agreed'
  | 'declined'
  | 'withdrawn'
  | 'lapsed';
export type FlowReview =
  | {
      readonly status: 'review';
      readonly proposal: FlowProposalShown;
      readonly does: FlowDoes;
      readonly moved: readonly FlowMoved[];
      readonly digest: string;
    }
  /** The act refuses, in its own words. */
  | {
      readonly status: 'refused';
      readonly proposal: FlowProposalShown;
      readonly error: unknown;
    }
  /** It rests on something not shown to this person: no figures and no yes. */
  | { readonly status: 'withheld'; readonly proposal: FlowProposalShown }
  /** A record it rests on is archived or gone. */
  | {
      readonly status: 'gone';
      readonly proposal: FlowProposalShown;
      readonly record: FlowRecordNamed;
    }
  | FlowAnswered;
export interface FlowAnswered {
  readonly status: 'answered';
  readonly proposal: FlowProposalShown;
  readonly answer: FlowStands;
  readonly made: FlowRecordNamed | null;
}
export type FlowOutcome =
  | (FlowAnswered & {
      /** Answered by this very press. */
      readonly now: true;
      readonly does?: FlowDoes;
    })
  /** What was read is no longer so. Nothing was done; it is read again. */
  | { readonly status: 'changed'; readonly proposal: FlowProposalShown }
  /** In a signed-in store no one answers a workflow yet. */
  | { readonly status: 'closed'; readonly proposal: FlowProposalShown }
  | Exclude<FlowReview, { readonly status: 'review' }>;

interface Row {
  readonly proposal_id: string;
  readonly run_id: string;
  readonly workflow_id: string;
  readonly company_id: string;
  readonly act: string;
  readonly record_type: string;
  readonly record_id: string;
  readonly plan: {
    readonly input: Values;
    readonly says: string;
    readonly seen: readonly (FlowRecordNamed & { readonly revision: number })[];
  };
  readonly digest: string;
  readonly status: 'open' | FlowStands;
  readonly proposed_at: Date;
  readonly answered_by: string | null;
  readonly made_type: string | null;
  readonly made_id: string | null;
  readonly seen_now:
    | readonly (FlowRecordNamed & {
        readonly revision: number | null;
        readonly archived: boolean;
      })[]
    | null;
  readonly reads: readonly {
    readonly call: { readonly id: string };
    readonly result: {
      readonly records?: readonly {
        readonly recordId: string;
        readonly revision: number;
        readonly values: Values;
      }[];
    } | null;
  }[];
}

/** One step of a run as this person may be told of it. */
export interface FlowStep {
  readonly cursor: number;
  readonly at: string;
  readonly kind: string;
  /** The act, the made record's act, or the read, by its ID. */
  readonly id: string | null;
  /** The workflow's own words; null where they rest on something not shown. */
  readonly says: string | null;
  readonly about: FlowRecordNamed | null;
  readonly answer: 'open' | FlowStands | null;
  readonly by: string | null;
  /** What whoever answered is called, where they have a name here. */
  readonly byName: string | null;
  readonly note: string | null;
  readonly made: FlowRecordNamed | null;
  readonly branches: readonly FlowBranch[] | null;
  readonly milliseconds: number | null;
  readonly ticket: number | null;
  readonly met: number | null;
  readonly finished: boolean;
}
export interface FlowRunTold {
  readonly runId: string;
  readonly workflowId: string;
  readonly company: string;
  readonly record: FlowRecordNamed;
  readonly status: string;
  readonly reason: string | null;
  readonly beganAt: string;
  readonly waitsUntil: string | null;
  readonly waitsDay: string | null;
  readonly steps: readonly FlowStep[];
  /** This person may stop it. */
  readonly mayStop: boolean;
  /** One of its proposals waits and nobody of the company can answer it. */
  readonly nobody: boolean;
}
/** What a run asked a yes for, to do it itself. */
interface AskedRow {
  readonly run_id: string;
  readonly cursor: number;
  readonly fence: string;
  readonly digest: string;
  readonly workflow_id: string;
  readonly company_id: string;
  readonly act: string;
  readonly record_type: string;
  readonly record_id: string;
  readonly input: ImmutableJsonValue;
  readonly says: string | null;
  readonly status: 'open' | 'agreed' | 'declined';
  readonly asked_at: Date;
  readonly reads: readonly { readonly call: { readonly id: string } }[];
}
/** A start that waits its turn, or that no longer fits. */
export interface FlowWaitingStart {
  readonly instanceId: string;
  readonly workflowId: string;
  readonly company: string;
  readonly record: FlowRecordNamed;
  readonly dropped: boolean;
  readonly notBefore: string;
}
interface RunRow {
  readonly run_id: string;
  readonly workflow_id: string;
  readonly company_id: string;
  readonly status: string;
  readonly reason: string | null;
  readonly began_at: Date;
  readonly record_type: string;
  readonly record_id: string;
  readonly waits_until: Date | null;
  readonly waits_day: string | null;
  readonly steps: readonly (Partial<
    Pick<
      FlowStep,
      | 'id'
      | 'says'
      | 'about'
      | 'answer'
      | 'by'
      | 'byName'
      | 'note'
      | 'made'
      | 'branches'
      | 'milliseconds'
      | 'ticket'
      | 'met'
    >
  > &
    Pick<FlowStep, 'cursor' | 'at' | 'kind' | 'finished'> & {
      readonly proposal?: string;
    })[];
}

/** The press found the proposal otherwise than open and unchanged. */
class Standing extends Error {
  constructor(readonly answer: string) {
    super(`workflow proposal ${answer}`);
  }
}
class FiguresChanged extends Error {}

/** A step the workflow does itself is named by its run and its place there. */
const isAsked = (key: string) => /^[0-9a-f-]{36}\.\d{1,2}$/u.test(key);
/** The values of an input, wherever its operation takes them. */
function plainValues(input: unknown, depth = 0): Values {
  return Object.fromEntries(
    Object.entries((input ?? {}) as Values).flatMap(([key, value]) =>
      /:(?:field|relation)\./u.test(key)
        ? [[key, value]]
        : depth < 2 && value && typeof value === 'object'
          ? Object.entries(plainValues(value, depth + 1))
          : [],
    ),
  );
}

/** The most rows one look goes over; more is told as more, never as all. */
export const FLOW_ROWS = 500;

export function createWorkflowAnswers(options: {
  readonly pool: Pool;
  readonly operations: Operations;
  readonly queries: Queries;
  readonly mediation: Mediation;
  /** What this person may read of a step a workflow does itself: its input
   * without the fields kept from them; null: it is somebody else's record. */
  readonly readStep: (
    view: RequestRuntimeView,
    step: {
      readonly operationId: string;
      readonly companyId: string;
      readonly input: ImmutableJsonValue;
    },
  ) => Promise<{
    readonly input: unknown;
    readonly withheldFieldIds?: readonly string[];
  } | null>;
}) {
  const { pool, operations, queries, mediation } = options;

  const rowsOf = (
    view: RequestRuntimeView,
    only: {
      readonly proposal?: string;
      readonly company?: string;
      readonly record?: string;
    },
    most: number,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<Row>(
            'SELECT * FROM platform.workflow_proposal_rows($1,$2,$3,$4)',
            [
              only.proposal ?? null,
              only.company ?? null,
              only.record ?? null,
              most,
            ],
          )
        ).rows,
    );

  const recordQuery = (view: RequestRuntimeView, recordTypeId: string) => {
    const { queries: listed } = view.projections.query.payload as unknown as {
      readonly queries: readonly {
        readonly queryId: string;
        readonly queryType: string;
        readonly lifecycle: string;
        readonly sourceEntityId: string;
        readonly readModel?: unknown;
      }[];
    };
    const found = listed.find(
      (one) =>
        one.queryType === 'get' &&
        one.lifecycle === 'active' &&
        !one.readModel &&
        one.sourceEntityId === recordTypeId,
    );
    return found && registeredSemanticQueryFromPinnedView(view, found.queryId);
  };
  /** One record as this person reads it; null: not there for them. */
  const recordFor = async (
    view: RequestRuntimeView,
    { recordTypeId, recordId }: FlowRecordNamed,
    company: string,
  ) => {
    const query = recordQuery(view, recordTypeId);
    if (!query) return null;
    const scope = query.legalEntityScope;
    const result = await queries
      .invoke(
        view as never,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId,
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
          },
        } as never,
      )
      .catch(() => null);
    return result?.outcome === 'exact' ? (result.records[0] ?? null) : null;
  };

  /** By the field the type's own list names its rows by. */
  const titleOf = (
    view: RequestRuntimeView,
    recordTypeId: string,
    values: Values,
  ): string | null => {
    const lists = (
      view.projections.surface.payload as unknown as {
        readonly surfaces: readonly {
          readonly surfaceId: string;
          readonly list?: {
            readonly columns?: readonly {
              readonly field: string;
              readonly role?: string;
            }[];
          };
        }[];
      }
    ).surfaces.filter(
      ({ surfaceId, list }) =>
        list &&
        surfaceId.startsWith(
          `${recordTypeId.replace(':entity.', ':surface.')}_`,
        ),
    );
    for (const { list } of lists) {
      const field = list!.columns?.find(({ role }) => role === 'title')?.field;
      const value = field && values[field];
      if (typeof value === 'string' && value) return value;
    }
    return null;
  };

  /** Whether the person may read all that the run had read: each read's own
   * right in this company, with no field of it kept from them. */
  const restsShown = async (
    view: RequestRuntimeView,
    row: {
      readonly company_id: string;
      readonly reads: readonly { readonly call: { readonly id: string } }[];
    },
    known: Map<string, Promise<boolean>>,
  ) => {
    for (const { call } of row.reads) {
      const key = `${call.id} ${row.company_id}`;
      let shown = known.get(key);
      if (!shown) {
        shown = (async () =>
          (await queries.previewEligibility(
            view as never,
            call.id,
            row.company_id,
          )) === 'eligible' &&
          (
            await queries.previewWithheldFields(view as never, call.id, [
              row.company_id,
            ])
          ).size === 0)();
        known.set(key, shown);
      }
      if (!(await shown)) return false;
    }
    return true;
  };

  const definitionOf = (view: RequestRuntimeView, act: string) =>
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (one) => one.operationId === act && one.lifecycle === 'active',
    );

  /** Null: nothing is told of it, not even that it is there. */
  const toldOf = async (
    view: RequestRuntimeView,
    row: Row,
    known = new Map<string, Promise<boolean>>(),
  ): Promise<{ shown: FlowProposalShown; rests: boolean } | null> => {
    const own = view as OwnView;
    if (
      !definitionOf(view, row.act) ||
      (await operations.previewTaskEligibility(
        own,
        [row.act],
        row.company_id,
      )) !== 'eligible' ||
      !(await operations.mayTouchRecord(own, row.record_type, row.record_id)) ||
      !(await recordFor(
        view,
        { recordTypeId: row.record_type, recordId: row.record_id },
        row.company_id,
      ))
    )
      return null;
    const rests = await restsShown(view, row, known);
    return {
      rests,
      shown: {
        proposalId: row.proposal_id,
        workflowId: row.workflow_id,
        runId: row.run_id,
        act: row.act,
        record: { recordTypeId: row.record_type, recordId: row.record_id },
        company: row.company_id,
        proposedAt: row.proposed_at.toISOString(),
        says: rests ? row.plan.says : null,
      },
    };
  };

  const changesOf = (was: Values, becomes: Values): FlowFieldChange[] =>
    Object.keys(becomes)
      .filter(
        (fieldId) =>
          Object.hasOwn(was, fieldId) &&
          JSON.stringify(was[fieldId]) !== JSON.stringify(becomes[fieldId]),
      )
      .sort()
      .map((fieldId) => ({
        fieldId,
        was: was[fieldId]!,
        becomes: becomes[fieldId]!,
      }));

  /** The input the act's own button sends, for the record as it stands now. */
  const inputOf = (
    definition: RegisteredOperationDefinition,
    row: Row,
    revision: number,
  ): Values => ({
    ...row.plan.input,
    ...(definition.inputContract?.closedArgumentKeys.includes(
      'expectedRevision',
    ) && { expectedRevision: revision }),
  });

  /** The act once, inside the transaction of its caller; what it does is read
   * in there, through the person's own reads. */
  const pressed = async (view: RequestRuntimeView, row: Row) => {
    const own = view as OwnView;
    const definition = definitionOf(view, row.act);
    const at = { recordTypeId: row.record_type, recordId: row.record_id };
    const before = await recordFor(view, at, row.company_id);
    if (!definition || !before)
      throw new SemanticOperationPolicyDeniedError(row.act, own);
    const input = inputOf(definition, row, before.revision);
    const result = await operations.invoke(
      own,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: row.act,
        input,
        idempotencyKey: row.proposal_id,
        confirmationGrant:
          definition.confirmation === 'humanRequired'
            ? mediation.issueConfirmationGrant(own, row.act, input)
            : null,
      },
      mediation.issueInvocation(own, 'UI', row.company_id),
    );
    if (result.outcome !== 'succeeded')
      throw new SemanticOperationPolicyDeniedError(row.act, own);
    const after = await recordFor(view, at, row.company_id);
    const storage = await storageOf(pool, view);
    const drafted =
      definition.effect.kind === 'registeredCapabilityEffect'
        ? await withRecordWrite(
            pool,
            trustedContextForRequestRuntimeView(view),
            (client) =>
              readStepDraft(
                client,
                storage,
                view,
                {
                  stepId: row.act,
                  operationId: row.act,
                  kind: 'makeRecord',
                  requestKey: row.proposal_id,
                  // No list carries it: the press is the act itself.
                  press: { key: randomUUID(), operationId: row.act },
                  result,
                  entityId: row.record_type,
                },
                (run) => withModuleRuntimeRole(client, run),
              ),
          )
        : null;
    const makes: (FlowRecordNamed & { values: Values })[] = [];
    for (const recordId of drafted?.recordIds ?? []) {
      const made = { recordTypeId: drafted!.entityId!, recordId };
      const values = (await recordFor(view, made, row.company_id))?.values;
      makes.push({ ...made, values: (values ?? {}) as Values });
    }
    const does: FlowDoes = {
      changes: changesOf(
        before.values as Values,
        (after?.values ?? {}) as Values,
      ),
      makes,
    };
    return {
      does,
      // The digest of what is made is told to nobody: it holds all of it, also
      // what the person may not read, but no new ID, number or moment.
      agreed: [
        before.revision,
        does.changes,
        drafted?.entityId ?? null,
        drafted?.digest ?? null,
      ],
    };
  };

  const digestOf = (
    view: RequestRuntimeView,
    row: Row,
    seen: Row['seen_now'],
    agreed: unknown,
  ) =>
    canonicalizeAndHash({
      schema: 'northstar.workflow-answer/v1',
      releaseId: view.release.releaseId,
      proposal: [row.proposal_id, row.digest],
      same: flowSame({ act: row.act, input: row.plan.input }),
      seen: (seen ?? []).map((one) => [
        one.recordTypeId,
        one.recordId,
        one.revision,
        one.archived,
      ]),
      agreed,
    } as never).contentHash;

  /** What changed since it was proposed, in the values the run had read. */
  const movedOf = async (
    view: RequestRuntimeView,
    row: Row,
  ): Promise<readonly FlowMoved[]> => {
    const moved: FlowMoved[] = [];
    for (const { recordTypeId, recordId, revision } of row.plan.seen) {
      const now = row.seen_now?.find(
        (one) => one.recordTypeId === recordTypeId && one.recordId === recordId,
      );
      if (now?.revision === revision) continue;
      const record = { recordTypeId, recordId };
      const was = row.reads
        .flatMap(({ result }) => result?.records ?? [])
        .findLast((one) => one.recordId === recordId)?.values;
      const is = await recordFor(view, record, row.company_id);
      moved.push({
        record,
        changes: was && is ? changesOf(was, is.values as Values) : [],
      });
    }
    return moved;
  };

  const answered = (shown: FlowProposalShown, row: Row): FlowAnswered => ({
    status: 'answered',
    proposal: shown,
    answer: row.status as FlowStands,
    made:
      row.status === 'done' && row.made_type && row.made_id
        ? { recordTypeId: row.made_type, recordId: row.made_id }
        : null,
  });

  const one = async (view: RequestRuntimeView, proposalId: string) => {
    const [row] = await rowsOf(view, { proposal: proposalId }, 1);
    const told = row && (await toldOf(view, row));
    return told ? { row, ...told } : null;
  };

  /** What stands before any reading of the act, or null: it may be read. */
  const stopped = (
    row: Row,
    shown: FlowProposalShown,
    rests: boolean,
  ): Exclude<FlowReview, { status: 'review' }> | null => {
    if (row.status !== 'open') return answered(shown, row);
    if (!rests) return { status: 'withheld', proposal: shown };
    const gone = row.seen_now?.find(({ archived }) => archived);
    return gone
      ? {
          status: 'gone',
          proposal: shown,
          record: { recordTypeId: gone.recordTypeId, recordId: gone.recordId },
        }
      : null;
  };

  /** One call of the database as this person. */
  const call = <T extends object>(
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
  ): Promise<readonly T[]> =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => (await client.query<T>(text, [...values])).rows,
      'read committed',
    );

  // What a workflow asks a yes for and then does itself. Who may decide is the
  // database's own question (`workflow_approval_worklist`); here, what of it
  // they may read: the record that started it, the type it makes, every value.
  const askedRows = (
    view: RequestRuntimeView,
    only: {
      readonly run?: string;
      readonly company?: string;
      readonly record?: string;
    },
  ) =>
    call<AskedRow>(
      view,
      'SELECT *, fence::text AS fence FROM platform.workflow_asked_rows($1,$2,$3)',
      [only.run ?? null, only.company ?? null, only.record ?? null],
    );
  const askedToldOf = async (
    view: RequestRuntimeView,
    row: AskedRow,
    known = new Map<string, Promise<boolean>>(),
  ) => {
    const record = { recordTypeId: row.record_type, recordId: row.record_id };
    const definition = definitionOf(view, row.act);
    if (!definition || !(await recordFor(view, record, row.company_id)))
      return null;
    const read = await options.readStep(view, {
      operationId: row.act,
      companyId: row.company_id,
      input: row.input,
    });
    if (!read) return null;
    const { effect } = definition;
    const makes =
      'entity' in effect
        ? (effect.entity as { readonly targetId: string }).targetId
        : null;
    // Whoever may not read what it makes cannot say yes to it.
    const rests =
      !read.withheldFieldIds?.length &&
      (makes === null ||
        (await recordReadState(queries as never, view, {
          recordType: makes,
          recordId: null,
          companyId: row.company_id,
        })) === 'read') &&
      (await restsShown(view, row, known));
    const shown: FlowProposalShown = {
      proposalId: `${row.run_id}.${String(row.cursor)}`,
      workflowId: row.workflow_id,
      runId: row.run_id,
      act: row.act,
      record,
      company: row.company_id,
      proposedAt: row.asked_at.toISOString(),
      says: rests ? row.says : null,
      asked: true,
    };
    return { row, shown, rests, makes, input: read.input };
  };
  const oneAsked = async (view: RequestRuntimeView, key: string) => {
    const [run, cursor] = key.split('.');
    const row = (await askedRows(view, { run: run! })).find(
      (one) => String(one.cursor) === cursor,
    );
    return row ? askedToldOf(view, row) : null;
  };
  const askedAnswer = ({
    row,
    shown,
  }: NonNullable<Awaited<ReturnType<typeof oneAsked>>>): FlowAnswered => ({
    status: 'answered',
    proposal: shown,
    answer: row.status as 'agreed' | 'declined',
    made: null,
  });
  const readAsked = async (
    view: RequestRuntimeView,
    key: string,
  ): Promise<FlowReview | null> => {
    const found = await oneAsked(view, key);
    if (!found) return null;
    const { row, shown, rests, makes } = found;
    if (row.status !== 'open') return askedAnswer(found);
    if (!rests) return { status: 'withheld', proposal: shown };
    return {
      status: 'review',
      proposal: shown,
      does: {
        changes: [],
        makes: [
          {
            recordTypeId: makes ?? row.act,
            recordId: row.record_id,
            values: plainValues(found.input),
          },
        ],
      },
      moved: [],
      digest: row.digest,
    };
  };
  const decideAsked = async (
    view: RequestRuntimeView,
    key: string,
    decision: 'APPROVED' | 'DECLINED',
    digest?: string,
  ): Promise<FlowOutcome | null> => {
    const found = await oneAsked(view, key);
    if (!found) return null;
    const { row, shown, rests } = found;
    if (row.status !== 'open') return askedAnswer(found);
    if (decision === 'APPROVED' && !rests)
      return { status: 'withheld', proposal: shown };
    if (digest !== undefined && digest !== row.digest)
      return { status: 'changed', proposal: shown };
    const [said] = await call<{ decided: boolean }>(
      view,
      'SELECT platform.workflow_decide_approval($1,$2,$3,$4,$5) AS decided',
      [row.run_id, row.cursor, row.fence, row.digest, decision],
    );
    const after = await oneAsked(view, key);
    if (after && after.row.status !== 'open')
      return said!.decided
        ? { ...askedAnswer(after), now: true }
        : askedAnswer(after);
    return { status: 'changed', proposal: shown };
  };

  const answers = Object.freeze({
    /** The open proposals this person may be told of, oldest first. `more`: the
     * look ended at its limit; nothing is ever said of the ones left out. */
    async open(
      view: RequestRuntimeView,
      only: { readonly company?: string; readonly record?: string } = {},
    ): Promise<{
      readonly rows: readonly FlowProposalShown[];
      readonly more: boolean;
    }> {
      const found = await rowsOf(view, only, FLOW_ROWS + 1);
      const known = new Map<string, Promise<boolean>>();
      const rows: FlowProposalShown[] = [];
      for (const row of found.slice(0, FLOW_ROWS)) {
        const told = await toldOf(view, row, known);
        if (told) rows.push(told.shown);
      }
      for (const row of await askedRows(view, only)) {
        const told = await askedToldOf(view, row, known);
        if (told) rows.push(told.shown);
      }
      return {
        rows: rows.sort((a, b) => (a.proposedAt < b.proposedAt ? -1 : 1)),
        more: found.length > FLOW_ROWS,
      };
    },

    /** One proposal as this person may be told of it, answered or not; null:
     * there is none for them. `mine`: they gave the answer themselves. */
    async told(
      view: RequestRuntimeView,
      proposalId: string,
    ): Promise<{
      readonly shown: FlowProposalShown;
      readonly answered: FlowAnswered | null;
      readonly mine: boolean;
    } | null> {
      if (isAsked(proposalId)) {
        const asked = await oneAsked(view, proposalId);
        if (!asked) return null;
        const open = asked.row.status === 'open';
        // An answered one is given back to who answered it, and to no other.
        return {
          shown: asked.shown,
          answered: open ? null : askedAnswer(asked),
          mine: !open,
        };
      }
      const found = await one(view, proposalId);
      return (
        found && {
          shown: found.shown,
          answered:
            found.row.status === 'open'
              ? null
              : answered(found.shown, found.row),
          mine: found.row.answered_by === view.principalId,
        }
      );
    },

    /** Null: there is no such proposal for this person. */
    async read(
      view: RequestRuntimeView,
      proposalId: string,
    ): Promise<FlowReview | null> {
      if (isAsked(proposalId)) return readAsked(view, proposalId);
      const found = await one(view, proposalId);
      if (!found) return null;
      const { row, shown, rests } = found;
      const stop = stopped(row, shown, rests);
      if (stop) return stop;
      const moved = await movedOf(view, row);
      try {
        const { does, agreed } = await rehearseConfirmedSteps(
          pool,
          trustedContextForRequestRuntimeView(view),
          randomUUID(),
          () => pressed(view, row),
        );
        return {
          status: 'review',
          proposal: shown,
          does,
          moved,
          digest: digestOf(view, row, row.seen_now, agreed),
        };
      } catch (error) {
        return { status: 'refused', proposal: shown, error };
      }
    },

    async yes(
      view: RequestRuntimeView,
      proposalId: string,
      digest: string,
    ): Promise<FlowOutcome | null> {
      if (isAsked(proposalId))
        return decideAsked(view, proposalId, 'APPROVED', digest);
      const found = await one(view, proposalId);
      if (!found) return null;
      const { row, shown, rests } = found;
      const stop = stopped(row, shown, rests);
      if (stop) return stop;
      const context = trustedContextForRequestRuntimeView(view);
      try {
        const does = await commitConfirmedSteps(
          pool,
          context,
          randomUUID(),
          async () => {
            const taken = await withRecordWrite(
              pool,
              context,
              async (client) =>
                (
                  await client.query<{
                    answer: string;
                    seen: Row['seen_now'];
                  }>('SELECT * FROM platform.workflow_take_proposal($1,$2)', [
                    row.proposal_id,
                    row.digest,
                  ])
                ).rows[0]!,
            );
            if (taken.answer !== 'taken') throw new Standing(taken.answer);
            const done = await pressed(view, row);
            if (digestOf(view, row, taken.seen, done.agreed) !== digest)
              throw new FiguresChanged();
            return done.does;
          },
        );
        const after = await one(view, proposalId);
        return {
          ...(after
            ? answered(shown, after.row)
            : { ...answered(shown, row), answer: 'done' as const }),
          now: true,
          does,
        };
      } catch (error) {
        // Whoever came first is told of, and nothing is done a second time.
        const after = await one(view, proposalId);
        if (after && after.row.status !== 'open')
          return answered(shown, after.row);
        if (
          error instanceof FiguresChanged ||
          (error instanceof Standing &&
            (error.answer === 'changed' || error.answer === 'lapsed')) ||
          saysChanged(error)
        )
          return { status: 'changed', proposal: shown };
        if (error instanceof Standing && error.answer === 'closed')
          return { status: 'closed', proposal: shown };
        return { status: 'refused', proposal: shown, error };
      }
    },

    async no(
      view: RequestRuntimeView,
      proposalId: string,
      why: string,
    ): Promise<FlowOutcome | null> {
      if (isAsked(proposalId)) return decideAsked(view, proposalId, 'DECLINED');
      const found = await one(view, proposalId);
      if (!found) return null;
      const { row, shown } = found;
      if (row.status !== 'open') return answered(shown, row);
      const said = await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ answer: string }>(
              'SELECT platform.workflow_decline_proposal($1,$2,$3) AS answer',
              [row.proposal_id, row.digest, why.slice(0, 500)],
            )
          ).rows[0]!.answer,
        'read committed',
      );
      if (said === 'closed') return { status: 'closed', proposal: shown };
      const after = await one(view, proposalId);
      if (after && after.row.status !== 'open')
        return said === 'declined'
          ? { ...answered(shown, after.row), now: true }
          : answered(shown, after.row);
      return { status: 'changed', proposal: shown };
    },

    /**
     * The runs this person may be told of, newest first: those of a record they
     * may read, and to who may stop a run all of them. A read is told by its
     * name, never with a value or a count of what it gave.
     */
    async runs(
      view: RequestRuntimeView,
      only: {
        readonly company?: string;
        readonly record?: string;
        readonly run?: string;
      } = {},
    ): Promise<{
      readonly runs: readonly FlowRunTold[];
      readonly more: boolean;
    }> {
      const { rows, mayStop, nobody } = await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => ({
          rows: (
            await client.query<RunRow>(
              'SELECT *, waits_day::text AS waits_day FROM platform.workflow_run_rows($1,$2,$3,$4)',
              [
                only.company ?? null,
                only.record ?? null,
                only.run ?? null,
                FLOW_ROWS + 1,
              ],
            )
          ).rows,
          mayStop: (
            await client.query<{ may: boolean }>(
              'SELECT platform.workflow_may_stop() AS may',
            )
          ).rows[0]!.may,
          nobody: new Set(
            (
              await client.query<{ proposal_id: string }>(
                'SELECT proposal_id FROM platform.workflow_unanswerable($1)',
                [only.company ?? null],
              )
            ).rows.map((row) => row.proposal_id),
          ),
        }),
      );
      const known = new Map<string, Promise<boolean>>();
      const runs: FlowRunTold[] = [];
      for (const row of rows.slice(0, FLOW_ROWS)) {
        const record = {
          recordTypeId: row.record_type,
          recordId: row.record_id,
        };
        if (!(await recordFor(view, record, row.company_id))) continue;
        const reads: { call: { id: string } }[] = [];
        const steps: FlowStep[] = [];
        for (const step of row.steps) {
          const shown =
            (step.says === undefined && step.note === undefined) ||
            (await restsShown(
              view,
              { company_id: row.company_id, reads: [...reads] },
              known,
            ));
          if (step.kind === 'query' && step.id)
            reads.push({ call: { id: step.id } });
          steps.push({
            cursor: step.cursor,
            at: step.at,
            kind: step.kind,
            id: step.id ?? null,
            says: shown ? (step.says ?? null) : null,
            about: step.about ?? null,
            answer: step.answer ?? null,
            by: step.by ?? null,
            byName: step.byName ?? null,
            note: shown ? (step.note ?? null) : null,
            made: step.made ?? null,
            branches: step.branches ?? null,
            milliseconds: step.milliseconds ?? null,
            ticket: step.ticket ?? null,
            met: step.met ?? null,
            finished: step.finished,
          });
        }
        runs.push({
          runId: row.run_id,
          workflowId: row.workflow_id,
          company: row.company_id,
          record,
          status: row.status,
          reason: row.reason,
          beganAt: row.began_at.toISOString(),
          waitsUntil: row.waits_until?.toISOString() ?? null,
          waitsDay: row.waits_day,
          steps,
          mayStop,
          nobody: row.steps.some(
            ({ proposal }) => proposal !== undefined && nobody.has(proposal),
          ),
        });
      }
      return { runs, more: rows.length > FLOW_ROWS };
    },

    /** The starts that wait their turn or no longer fit, to who may stop a run
     * and may read the record that started them. */
    async waiting(
      view: RequestRuntimeView,
      only: { readonly company?: string; readonly record?: string } = {},
    ): Promise<readonly FlowWaitingStart[]> {
      const rows = await call<{
        instance_id: string;
        workflow_id: string;
        company_id: string;
        record_type: string;
        record_id: string;
        dropped: boolean;
        not_before: Date;
      }>(view, 'SELECT * FROM platform.workflow_waiting_rows($1,$2)', [
        only.company ?? null,
        only.record ?? null,
      ]);
      const told: FlowWaitingStart[] = [];
      for (const row of rows) {
        const record = {
          recordTypeId: row.record_type,
          recordId: row.record_id,
        };
        if (await recordFor(view, record, row.company_id))
          told.push({
            instanceId: row.instance_id,
            workflowId: row.workflow_id,
            company: row.company_id,
            record,
            dropped: row.dropped,
            notBefore: row.not_before.toISOString(),
          });
      }
      return told;
    },

    /** A run that a changed design suspended goes on, once that design is live
     * again: the same pins, journal and keys. */
    tryAgain: (view: RequestRuntimeView, runId: string): Promise<boolean> =>
      withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ again: boolean }>(
              'SELECT platform.workflow_try_again($1) AS again',
              [runId],
            )
          ).rows[0]!.again,
        'read committed',
      ),

    /** What a record is called, as this person reads it; null: not there. */
    title: async (
      view: RequestRuntimeView,
      record: FlowRecordNamed,
      company: string,
    ): Promise<string | null> => {
      const found = await recordFor(view, record, company);
      return (
        found && titleOf(view, record.recordTypeId, found.values as Values)
      );
    },

    /** Whether this person may stop a run and let one go on. */
    mayStop: async (view: RequestRuntimeView): Promise<boolean> =>
      (
        await call<{ may: boolean }>(
          view,
          'SELECT platform.workflow_may_stop() AS may',
          [],
        )
      )[0]!.may,

    /** No further step of this run; what was done stays. */
    stop: (view: RequestRuntimeView, runId: string): Promise<boolean> =>
      withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) =>
          (
            await client.query<{ stopped: boolean }>(
              'SELECT platform.workflow_stop_run($1) AS stopped',
              [runId],
            )
          ).rows[0]!.stopped,
        'read committed',
      ),
  });
  byPool.set(pool, answers);
  return answers;
}
export type WorkflowAnswers = ReturnType<typeof createWorkflowAnswers>;

/** The answers of one server, found by its pool: the reading half of the
 * sources is registered once for a process, which may hold several servers. */
const byPool = new WeakMap<Pool, unknown>();
export const workflowAnswersOf = (pool: Pool): WorkflowAnswers | null =>
  (byPool.get(pool) as WorkflowAnswers | undefined) ?? null;

/** The database's own word at the commit that a record it rests on moved. */
function saysChanged(error: unknown): boolean {
  for (
    let at = error, depth = 0;
    at instanceof Error && depth < 6;
    depth += 1
  ) {
    if (at.message.includes('workflow.changedMeanwhile')) return true;
    at = at.cause;
  }
  return false;
}
