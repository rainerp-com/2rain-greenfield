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
 * 4. the act's own receipt marks it done in the database (0394). Nothing here
 *    can say so.
 *
 * It knows no act, no engine and no record type by name.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { canonicalizeAndHash } from '@north-star/canonical-model';
import { RULE_WORTH_SEEN } from '../../canonical-model/src/currency-words.js';
import {
  flowSame,
  type FlowBranch,
} from '../../canonical-model/src/workflow-flow.js';
import { fieldsNamingRecords } from '../../canonical-model/src/named-records.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  cancelledStagesOf,
  stageFieldOf,
} from '../../runtime/src/bill-stages.js';
import {
  type CashAccountChoice,
  CashAccountChoiceNeeded,
  askedLinksOf,
  parsePinnedOperationCatalog,
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationPolicyDeniedError,
  type RegisteredOperationDefinition,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import { readByAPerson } from '../../runtime/src/review-warnings.js';
import {
  MAXIMUM_RELATION_TARGETS,
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { isEngineAct } from '../../canonical-model/src/prepared-acts.js';
import { actedElsewhere } from '../../canonical-model/src/workflow-sources.js';
import { withoutBookDigests } from '../../runtime/src/paired-press.js';
import { actAsks, askedFields, type ActAsk } from './act-asks.js';
import { storageOf } from './charge-so-far.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  readRecordLabels,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from './record-labels.js';
import {
  commitConfirmedSteps,
  rehearseConfirmedSteps,
  withRecordWrite,
} from './record-writer-transaction.js';
import { programsHereOf } from './programs-here.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { MOST_LINES, recordLines } from './record-lines-read.js';
import { readsCounted } from './standing-yes-told.js';
import { readStepDraft } from './step-draft.js';
import { billingPlansIn } from './billing-quote.js';
import type {
  StepAnswers,
  StepDone,
  StepRefused,
  StepThing,
} from './step-engines.js';
import {
  createAsked,
  isAsked,
  mayBeTold,
  workflowStepReadState,
  type AskedHost,
  type ToldHost,
  type ToldRow,
} from './workflow-asked.js';

type Operations = Pick<
  SemanticOperationGateway,
  | 'invoke'
  | 'previewRuleWorth'
  | 'previewTaskEligibility'
  | 'mayByRight'
  | 'mayTouchRecord'
  | 'prepareIssueConfirmation'
  | 'previewMoveWarnings'
>;
type Queries = Pick<
  SemanticQueryGateway,
  | 'invoke'
  | 'previewEligibility'
  | 'previewOwnRecordsOnly'
  | 'previewWithheldFields'
  | 'previewWithheldTotals'
>;
type Mediation = Pick<
  SemanticOperationMediationAuthority,
  'issueInvocation' | 'issueConfirmationGrant'
>;
type OwnView = Parameters<Operations['invoke']>[0];
type Values = Readonly<Record<string, ImmutableJsonValue>>;
/** Rows or figures of an engine (`workflow-engine-reads.ts`): whether this
 * person may be told all of it; null: it is a read of records. */
type MayReadEngine = (
  view: RequestRuntimeView,
  id: string,
  company: string,
) => Promise<boolean | null>;
/** And whether they may be told all that it rested on in the release of the
 * run (`workflow-read-then.ts`). */
type MayReadThen = (
  view: RequestRuntimeView,
  id: string,
  company: string,
  releaseId: string | null,
) => Promise<boolean>;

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
  /** Null: a clock began the run for no record, and it asks. */
  readonly record: FlowRecordNamed | null;
  readonly company: string;
  readonly proposedAt: string;
  /** The workflow's own words; null: they rest on something this person may
   * not see, and then they cannot say yes either. */
  readonly says: string | null;
  /** The workflow makes it itself after the yes (`requestApproval`); else the
   * yes is the person's own press. */
  readonly asked?: true;
  /** Nobody of the company may do it: told, without its words, to who may stop
   * a run, who may answer it with no. */
  readonly nobody?: true;
  /** DOOR-2: an app of the company asks it, not a workflow. */
  readonly app?: FlowApp;
  /** The record is one that the yes would make. */
  readonly isNew?: true;
}
export interface FlowApp {
  readonly name: string;
  readonly madeBy: string;
  /** Its own words: none, or they may not be told to this person. */
  readonly words: 'none' | 'told' | 'withheld';
}
/** A record that a field or a link names, by what this person reads there. */
export interface FlowNamed extends FlowRecordNamed {
  /** Null: they may not open it. */
  readonly label: string | null;
}
/** By the field or the link, then by the ID that stands in it. */
export type FlowNames = Readonly<
  Record<string, Readonly<Record<string, FlowNamed>>>
>;
/** What the act does, as the person may read it. */
export interface FlowDoes {
  /** CURRENCY-1: what a posting rule books at home on it, with the rate; bound by the yes. */
  readonly worth?: string;
  /** AI-WARNS-1: what the company wants read before this act. */
  readonly warnings?: readonly string[];
  /** The record itself, its links too: what it is now and what it becomes. */
  readonly changes: readonly FlowFieldChange[];
  /** What the act makes, with its values and the records it is linked to. */
  readonly makes: readonly {
    readonly recordTypeId: string;
    /** Null: it does not stand yet, and nothing began it. */
    readonly recordId: string | null;
    readonly values: Values;
    readonly links?: Values;
    /** Its lines, as it would stand: also those that were on it before. */
    readonly lines?: readonly FlowLines[];
  }[];
  /** What every link, and every field that holds another record's ID, names. */
  readonly names?: FlowNames;
  /** STANDING-YES-1: the act's own review, where it writes the books or the
   * stock: what a person reads before its own button does it. */
  readonly figures?: {
    readonly title: string;
    readonly columns: readonly string[];
    readonly rows: readonly (readonly string[])[];
  };
}
/** The lines of one kind of a record that an act makes. */
export interface FlowLines {
  readonly recordTypeId: string;
  /** The link by which a line belongs to its record. */
  readonly relationId: string;
  /** There are more than these. */
  readonly more?: true;
  /** What each holds and what it is linked to. */
  readonly rows: readonly Values[];
}
/** An act of an engine: its own reading is asked by who draws it. */
export interface FlowEngineAct {
  readonly status: 'engine';
  readonly proposal: FlowProposalShown;
  readonly answers: Readonly<Record<string, string>>;
  readonly moved: readonly FlowMoved[];
  /** What is prepared, and how the records it rests on stand. */
  readonly digest: string;
}
/** What an act that drafts makes, by what the act is and not by its name. */
const draftsAs = (
  view: RequestRuntimeView,
  definition: RegisteredOperationDefinition,
): {
  readonly kind: 'billTime' | 'makeRecord' | 'makeSlip';
  makes?: string;
} => {
  const plan = billingPlansIn(view.projections.surface.payload).find(
    ({ bindings }) =>
      bindings?.drafts?.generateOperationId === definition.operationId,
  )?.bindings?.drafts;
  if (plan) return { kind: 'billTime', makes: plan.documentEntityId };
  // A bill and a made record are both told by their own button.
  return {
    kind:
      'lineStock' in definition && definition.lineStock
        ? 'makeSlip'
        : 'makeRecord',
  };
};
/** The one ask that is no field of the record: an account of the books. */
export const CASH_ASK = 'cashAccount';
/** What came of a press of one. */
export type FlowEngineDone =
  | { readonly status: 'pressed'; readonly done: StepDone }
  | { readonly status: 'refusedByAct'; readonly refused: StepRefused }
  | Exclude<FlowOutcome, { readonly status: 'refused' }>;
/** A record the proposal rests on that was saved since it was made. */
export interface FlowMoved {
  readonly record: FlowRecordNamed;
  /** What of it this person may read; none: it changed, and no more is said. */
  readonly changes: readonly FlowFieldChange[];
  readonly names?: FlowNames;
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
      /** The version of the record it was read on; null: it makes it. */
      readonly revision: number | null;
    }
  /** The act refuses, in its own words. */
  | {
      readonly status: 'refused';
      readonly proposal: FlowProposalShown;
      readonly error: unknown;
    }
  /** It rests on something not shown to this person: no figures and no yes. */
  | {
      readonly status: 'withheld';
      readonly proposal: FlowProposalShown;
      /** The fields and links that name a record this person may not open. */
      readonly unopenable?: readonly string[];
    }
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
    readonly release: string;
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
  readonly app?: { readonly name: string; readonly madeBy: string };
  readonly isNew?: true;
}
/** What an app asks, as the database gives it. */
interface AskRow extends Omit<
  Row,
  'run_id' | 'workflow_id' | 'record_id' | 'plan' | 'reads' | 'app'
> {
  readonly record_id: string | null;
  readonly app_input: {
    readonly values: Values;
    readonly links: Readonly<Record<string, string>>;
  };
  readonly app_says: string | null;
  readonly app_seen: Row['plan']['seen'];
  readonly release_id: string;
  readonly app: string;
  readonly made_by: string;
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
  /** The version it runs in. */
  readonly releaseId: string;
  readonly company: string;
  /** Null: a clock began it, and no record. */
  readonly record: FlowRecordNamed | null;
  /** For a run by the clock: the moment it was for, and whether it came late. */
  readonly clock: { readonly plannedAt: string; readonly late: boolean } | null;
  /** MAIL-2: an email began it. Which one is told only where it stands. */
  readonly byMail: boolean;
  /** BILL-IN-1: a file that was handed in on its record began it. */
  readonly byFile: boolean;
  /** A record began it that this person may not open: it is said, not named. */
  readonly kept: boolean;
  /** It is this person's to look after. */
  readonly mine: boolean;
  readonly ownerName: string | null;
  /** It failed at a step that can be tried again. */
  readonly mayGoOn: boolean;
  /** It may, and that takes a passkey on Decisions. */
  readonly goesOnSigned: boolean;
  /** Whose rights it has, when they are no part of the company: it cannot go on,
   * whoever presses. An empty name: it is not known. */
  readonly gone: string | null;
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
/** A start that waits its turn, or that no longer fits. */
export interface FlowWaitingStart {
  readonly instanceId: string;
  readonly workflowId: string;
  readonly company: string;
  readonly record: FlowRecordNamed | null;
  readonly dropped: boolean;
  readonly notBefore: string;
}
interface RunRow {
  readonly run_id: string;
  readonly release_id: string;
  readonly workflow_id: string;
  readonly company_id: string;
  readonly status: string;
  readonly reason: string | null;
  readonly began_at: Date;
  readonly record_type: string | null;
  readonly record_id: string | null;
  readonly clock_id: string | null;
  readonly planned_at: Date | null;
  readonly late: boolean | null;
  readonly mine: boolean | null;
  readonly owner_name: string | null;
  readonly may_go_on: boolean | null;
  readonly gone: boolean | null;
  readonly gone_name: string | null;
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
      /** What it does, or asks to do, as the workflow wrote it. */
      readonly input: ImmutableJsonValue;
    })[];
}
const namedOf = ({
  record_type,
  record_id,
}: Pick<RunRow, 'record_type' | 'record_id'>): FlowRecordNamed | null =>
  record_type === null || record_id === null
    ? null
    : { recordTypeId: record_type, recordId: record_id };
/** An email or a file: the moment it came, and no lateness as a clock has. */
const beganByWhatCame = ({
  planned_at,
  late,
}: Pick<RunRow, 'planned_at' | 'late'>) => planned_at !== null && late === null;
/** A file stands on a record; an email on none. */
const beganByFile = (
  row: Pick<RunRow, 'planned_at' | 'late' | 'record_type'>,
) => beganByWhatCame(row) && row.record_type !== null;
/** The steps that say more than what kind they are: words, a reason, a time. */
const SAYS_MORE: ReadonlySet<string> = new Set([
  'propose',
  'requestApproval',
  'waitFor',
  'sleep',
]);

/** The press found the proposal otherwise than open and unchanged. */
class Standing extends Error {
  constructor(readonly answer: string) {
    super(`workflow proposal ${answer}`);
  }
}
class FiguresChanged extends Error {}
/** An engine refused inside the transaction: nothing of the press stays. */
class ActRefused extends Error {
  constructor(readonly refused: StepRefused) {
    super(refused.reason);
  }
}
/** The act wrote something that whoever presses may not read. */
class Unseen extends Error {
  /** These fields and links name a record that they may not open. */
  constructor(readonly names: readonly string[] = []) {
    super('something that is not shown');
  }
}
const withheld = (
  proposal: FlowProposalShown,
  { names }: Unseen,
): Extract<FlowReview, { status: 'withheld' }> => ({
  status: 'withheld',
  proposal,
  ...(names.length && { unopenable: names }),
});

/** The most rows one look goes over; more is told as more, never as all. */
export const FLOW_ROWS = 500;

/** The types of the records that an app named in what it asks. */
const typesNamed = (row: Row): readonly string[] => [
  ...new Set([
    row.record_type,
    ...row.plan.seen.map(({ recordTypeId }) => recordTypeId),
  ]),
];
/** What a yes to a new record is bound to: every value but its number and a
 * moment that nobody asked for, which come out anew at each press. */
function sameAgain(
  { inputContract }: RegisteredOperationDefinition,
  row: Row,
  values: Values,
): Values {
  const given = row.plan.input.values as Values;
  const anew = new Set([
    ...(inputContract?.assignedFields ?? []).map(({ fieldId }) => fieldId),
    ...(inputContract?.fields ?? []).flatMap(({ fieldId, fieldKind }) =>
      fieldKind === 'dateTimeFieldType' && !Object.hasOwn(given, fieldId)
        ? [fieldId]
        : [],
    ),
  ]);
  return Object.fromEntries(
    Object.entries(values).filter(([fieldId]) => !anew.has(fieldId)),
  );
}

const thingOf = (row: Row): StepThing => ({
  entityId: row.record_type,
  company: row.company_id,
  recordId: row.record_id,
  rowId: null,
});
/** What the code answered of what an act of an engine asks. */
const answersOf = (row: Row): StepAnswers =>
  (row.plan.input.answers ?? {}) as unknown as StepAnswers;

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
/** Stands for the ID of a linked record that is kept from the person. */
const HIDDEN = 'hidden';

const definitionOf = (view: RequestRuntimeView, act: string) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (one) => one.operationId === act && one.lifecycle === 'active',
  );

/** As `standing_yes_count` says that a day would be too full. */
const OF_A_DAY = ' that day would be above ';

/** What one look has asked already: each question once. */
type Looked = Map<string, Promise<boolean>>;
interface FlowReadOptions {
  readonly queries: Queries;
  /** What this person may read of what a step writes. */
  readonly readStep: ToldHost<RequestRuntimeView>['readStep'];
  readonly mayReadEngine: MayReadEngine;
  readonly mayReadThen: MayReadThen;
}

/** Whether a person may have all that a read of records shows. */
export function readWhole(queries: Omit<Queries, 'invoke'>) {
  /** Asked as the read itself is: a type that all companies share is asked
   * without one, so a role held in one company alone does not open it. */
  const eligible = async (
    view: RequestRuntimeView,
    queryId: string,
    company: string,
  ) =>
    (await queries.previewEligibility(
      view as never,
      queryId,
      registeredSemanticQueryFromPinnedView(view, queryId)?.legalEntityScope
        ? company
        : null,
    )) === 'eligible';
  /** Whether they may ask it, and no field and no total of it is kept back. */
  const nothingKept = async (
    view: RequestRuntimeView,
    queryId: string,
    company: string,
  ) => {
    return (
      (await eligible(view, queryId, company)) &&
      (await queries.previewWithheldFields(view as never, queryId, [company]))
        .size === 0 &&
      (await queries.previewWithheldTotals(view as never, queryId, [company]))
        .size === 0
    );
  };
  const ownOnly = (view: RequestRuntimeView, id: string, company: string) =>
    queries.previewOwnRecordsOnly(view as never, id, [company]);
  return { eligible, nothingKept, ownOnly };
}

/** What one person may read of a workflow's records, and with it what
 * `mayBeTold` asks. */
function flowReads({
  queries,
  readStep,
  mayReadEngine,
  mayReadThen,
}: FlowReadOptions) {
  const recordQuery = (
    view: RequestRuntimeView,
    recordTypeId: string,
    queryType: 'get' | 'list' = 'get',
  ) => {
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
        one.queryType === queryType &&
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
    /** Links of it to state as well. */
    relationTargets: readonly string[] = [],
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
            ...(relationTargets.length && { relationTargets }),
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

  const { nothingKept, ownOnly } = readWhole(queries);

  /** All that a run had read by one of its reads. Whoever is kept to their own
   * records is not told: the run had read other people's too. Of a run of an
   * older release both are asked: what the read rested on then, and what it
   * rests on now, if it is still there. */
  const readShown = async (
    view: RequestRuntimeView,
    id: string,
    company: string,
    release: string | null,
  ) => {
    const now =
      (await mayReadEngine(view, id, company)) ??
      (registeredSemanticQueryFromPinnedView(view, id)
        ? !(await ownOnly(view, id, company)) &&
          (await nothingKept(view, id, company))
        : null);
    if (now === false) return false;
    return release === view.release.releaseId
      ? now === true
      : mayReadThen(view, id, company, release);
  };

  /** All that a record holds that an act made, and its lines: by its type, and
   * as this very record comes back to them. Its lines are theirs as it is. */
  const madeShown = async (
    view: RequestRuntimeView,
    row: ToldRow & {
      readonly record_type: string;
      readonly record_id: string;
    },
    lineTypes: readonly string[],
  ) => {
    const company = row.company_id;
    const record = recordQuery(view, row.record_type);
    if (!record || !(await nothingKept(view, record.queryId, company)))
      return false;
    const found = await recordFor(
      view,
      { recordTypeId: row.record_type, recordId: row.record_id },
      company,
    );
    if (!found || found.withheldFieldIds?.length) return false;
    const cut = await ownOnly(view, record.queryId, company);
    for (const lineType of lineTypes) {
      const lines =
        recordQuery(view, lineType) ?? recordQuery(view, lineType, 'list');
      if (
        !lines ||
        !(await nothingKept(view, lines.queryId, company)) ||
        (!cut && (await ownOnly(view, lines.queryId, company)))
      )
        return false;
    }
    return true;
  };

  /** `known`: what this one look has asked already, of this one person;
   * without it everything is asked anew. */
  const hostOf = (known?: Looked): ToldHost<RequestRuntimeView> => {
    const once = (key: string, ask: () => Promise<boolean>) => {
      if (!known) return ask();
      let said = known.get(key);
      if (!said) known.set(key, (said = ask()));
      return said;
    };
    return {
      mayRead: async (view, row) => {
        const { record_type: recordTypeId, record_id: recordId } = row;
        if (recordTypeId === null || recordId === null) return row.own === true;
        return once(
          `record ${recordTypeId} ${recordId} ${row.company_id}`,
          async () =>
            (await recordFor(
              view,
              { recordTypeId, recordId },
              row.company_id,
            )) !== null,
        );
      },
      readStep,
      written: (view, row) =>
        workflowStepReadState(view, queries as never, {
          operationId: row.act,
          companyId: row.company_id,
          input: row.input,
        }),
      mayReadRests: async (view, row: ToldRow) => {
        for (const { call } of row.reads)
          if (
            !(await once(
              `read ${call.id} ${row.company_id} ${String(row.release_id)}`,
              () =>
                readShown(
                  view,
                  call.id,
                  row.company_id,
                  row.release_id ?? null,
                ),
            ))
          )
            return false;
        const { record_type, record_id, madeLines } = row;
        return (
          !madeLines ||
          (record_type !== null &&
            record_id !== null &&
            madeShown(view, { ...row, record_type, record_id }, madeLines))
        );
      },
    };
  };
  /** The read of one record of a type; '' answers no question with yes. */
  const recordQueryId = (view: RequestRuntimeView, type: string) =>
    recordQuery(view, type)?.queryId ?? '';
  const sharedByAll = (view: RequestRuntimeView, type: string) =>
    !recordQuery(view, type)?.legalEntityScope;
  return { recordFor, hostOf, recordQueryId, sharedByAll };
}

/** The half of a step a workflow does itself that asks what of it a person may
 * read; which steps there are, and the decision, are the database's. */
export function askedReads(
  options: FlowReadOptions,
): Omit<AskedHost<RequestRuntimeView>, 'rows' | 'decide'> {
  const { hostOf } = flowReads(options);
  return {
    writes: (view, act) => {
      const effect = definitionOf(view, act)?.effect;
      return effect && 'entity' in effect
        ? (effect.entity as { readonly targetId: string }).targetId
        : null;
    },
    ...hostOf(),
  };
}

/** The input the act's own button sends, for the record as it stands now.
 * What the act asks of whoever does it is `given`, by the person alone:
 * what an older plan says of it is left out, also where nothing is asked now. */
export const inputOfProposal = (
  definition: RegisteredOperationDefinition,
  row: { readonly plan: { readonly input: Values } },
  revision: number,
  given: Values,
): Values => ({
  ...Object.fromEntries(
    Object.entries(row.plan.input).filter(([key]) => key !== 'arguments'),
  ),
  ...(Object.keys(given).length && { arguments: given }),
  // A slip is made of what is owed at that moment, whatever the version.
  ...(definition.inputContract?.closedArgumentKeys.includes(
    'expectedRevision',
  ) &&
    !actedElsewhere(definition) && { expectedRevision: revision }),
});

export function createWorkflowAnswers(options: {
  readonly pool: Pool;
  readonly operations: Operations;
  readonly queries: Queries;
  readonly mediation: Mediation;
  /** What this person may read of a step a workflow does itself. */
  readonly readStep: AskedHost<RequestRuntimeView>['readStep'];
  readonly mayReadEngine: MayReadEngine;
  readonly mayReadThen: MayReadThen;
  /** STANDING-YES-1: who may do an act of an engine, as its own button asks;
   * absent, there is none here, and nobody is told of one. */
  readonly engineActs?: {
    readonly may: (
      view: RequestRuntimeView,
      actId: string,
      thing: StepThing,
      answers: StepAnswers,
    ) => Promise<boolean>;
  };
}) {
  const { pool, operations, mediation } = options;
  const { recordFor, hostOf, recordQueryId, sharedByAll } = flowReads(options);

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

  /** What an app asks, as a proposal that rests on what it named and on no
   * run. What it would do is the input of the act's own form, for the record that
   * the yes would make or change. An act that is not there any more: none. */
  const askOf = (view: RequestRuntimeView, row: AskRow): Row[] => {
    const definition = definitionOf(view, row.act);
    if (!definition) return [];
    const { kind } = definition.effect;
    const { values, links } = row.app_input;
    const recordId = row.record_id ?? row.proposal_id;
    return [
      {
        ...row,
        run_id: '',
        workflow_id: row.app,
        record_id: recordId,
        reads: [],
        plan: {
          release: row.release_id,
          says: row.app_says ?? '',
          seen: row.app_seen,
          input: {
            recordId,
            ...(kind === 'createRecordEffect' && {
              ...(definition.inputContract?.closedArgumentKeys.includes(
                'legalEntityId',
              ) && { legalEntityId: row.company_id }),
              values: values as ImmutableJsonValue,
              relations: links as ImmutableJsonValue,
            }),
            ...(kind === 'updateRecordEffect' && {
              patch: values as ImmutableJsonValue,
            }),
          },
        },
        app: { name: row.app, madeBy: row.made_by },
        ...(row.record_id === null && { isNew: true as const }),
      },
    ];
  };
  const asksOf = async (
    view: RequestRuntimeView,
    only: Parameters<typeof rowsOf>[1],
    most: number,
  ) =>
    (
      await call<AskRow>(
        view,
        'SELECT * FROM platform.program_ask_rows($1,$2,$3,$4)',
        [
          only.proposal ?? null,
          only.company ?? null,
          only.record ?? null,
          most,
        ],
      )
    ).flatMap((row) => askOf(view, row));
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

  /** What stands on it without a word of what it rests on. */
  const plainly = (row: Row): FlowProposalShown => ({
    proposalId: row.proposal_id,
    workflowId: row.workflow_id,
    runId: row.run_id,
    act: row.act,
    record: { recordTypeId: row.record_type, recordId: row.record_id },
    company: row.company_id,
    proposedAt: row.proposed_at.toISOString(),
    says: null,
    ...(row.app && {
      app: { ...row.app, words: row.plan.says ? 'withheld' : 'none' },
    }),
    ...(row.isNew && { isNew: true as const }),
  });

  /** Null: nothing is told of it, not even that it is there. */
  const toldOf = async (
    view: RequestRuntimeView,
    row: Row,
    known: Looked = new Map(),
  ): Promise<{ shown: FlowProposalShown; rests: boolean } | null> => {
    const own = view as OwnView;
    const engine = isEngineAct(row.act);
    if (
      (engine
        ? !(await options.engineActs?.may(
            view,
            row.act,
            thingOf(row),
            answersOf(row),
          ))
        : !definitionOf(view, row.act) ||
          (await operations.mayByRight(
            own,
            [row.act],
            // Of a list that all companies share: by whoever may change it for all.
            row.app && sharedByAll(view, row.record_type)
              ? null
              : row.company_id,
          )) !== 'eligible') ||
      (!row.isNew &&
        !(await operations.mayTouchRecord(own, row.record_type, row.record_id)))
    )
      return null;
    const host = hostOf(known);
    const asked = {
      ...row,
      input: row.plan.input,
      release_id: row.plan.release,
      // An engine says itself what of its act this person may read.
      ...(engine && { act: null }),
    };
    const told = await mayBeTold(view, host, asked);
    if (!told) return null;
    const plain = plainly(row);
    if (!row.app)
      return {
        rests: told.rests,
        shown: { ...plain, says: told.rests ? row.plan.says : null },
      };
    // The app may have read more of these types than this person may, and could
    // say it: then its words are kept, and the act is judged without them.
    const words =
      told.rests &&
      row.plan.says !== '' &&
      (await host.mayReadRests(view, {
        ...asked,
        reads: typesNamed(row).map((type) => ({
          call: { id: recordQueryId(view, type) },
        })),
      }));
    return {
      rests: told.rests,
      shown: {
        ...plain,
        ...(words && {
          says: row.plan.says,
          app: { ...plain.app!, words: 'told' as const },
        }),
      },
    };
  };

  /** Where each link of a record leads, and what each of its fields that holds
   * another record's ID names: the design says which they are. */
  const namingOf = async (view: RequestRuntimeView, recordTypeId: string) => {
    const { relations } = await storageOf(pool, view);
    const { queries: listed } = view.projections.query.payload as unknown as {
      readonly queries: Parameters<typeof fieldsNamingRecords>[0]['queries'];
    };
    return {
      links: new Map(
        relations
          .filter(
            ({ relationColumn, sourceEntityId }) =>
              sourceEntityId === recordTypeId &&
              !(
                'origin' in relationColumn && relationColumn.origin === 'field'
              ),
          )
          .map((one) => [one.relationId, one.targetEntityId]),
      ),
      fields: fieldsNamingRecords({
        surface: view.projections.surface.payload,
        queries: listed,
        relations,
      }),
    };
  };
  /** The links of a record as they stand, by their IDs. One that leads to a
   * record which is not this person's own is `HIDDEN`. */
  const linksOf = async (
    view: RequestRuntimeView,
    record: FlowRecordNamed,
    company: string,
    given: Values = {},
  ): Promise<Values> => {
    const ids = [...(await namingOf(view, record.recordTypeId)).links.keys()];
    const found: Record<string, ImmutableJsonValue> = {};
    for (let at = 0; at < ids.length; at += MAXIMUM_RELATION_TARGETS) {
      const some = ids.slice(at, at + MAXIMUM_RELATION_TARGETS);
      const read = await recordFor(view, record, company, some);
      for (const id of some) {
        const one = read?.relationLabels?.[id];
        found[id] =
          one?.recordId ?? given[id] ?? (one?.label != null ? HIDDEN : null);
      }
    }
    return found;
  };
  /** What the links and fields in these rows name, as this person reads it. */
  const namesIn = async (
    view: RequestRuntimeView,
    recordTypeId: string,
    company: string,
    rows: readonly Values[],
  ): Promise<FlowNames> => {
    const { links, fields } = await namingOf(view, recordTypeId);
    const names: Record<string, Record<string, FlowNamed>> = {};
    for (const row of rows)
      for (const [id, value] of Object.entries(row)) {
        const type = links.get(id) ?? fields.get(id);
        if (!type || typeof value !== 'string' || value === '') continue;
        (names[id] ??= {})[value] ??= {
          recordTypeId: type,
          recordId: value,
          label: await nameOf(
            view,
            { recordTypeId: type, recordId: value },
            company,
          ),
        };
      }
    return names;
  };
  /** Its title and code, or what its list calls it; null: not there for them. */
  const nameOf = async (
    view: RequestRuntimeView,
    record: FlowRecordNamed,
    company: string,
  ): Promise<string | null> => {
    const { recordId, recordTypeId } = record;
    if (!UUID.test(recordId)) return null;
    const label = (
      await readRecordLabels(
        options.queries,
        view as never,
        recordTypeId,
        [recordId],
        company,
        true,
      )
    ).get(recordId)!;
    if (label === UNOPENABLE_RECORD) return null;
    if (label !== UNTITLED_RECORD) return label;
    const found = await recordFor(view, record, company);
    return (
      found && (titleOf(view, recordTypeId, found.values as Values) ?? label)
    );
  };
  /** The names of several records: one field may stand in more than one. */
  const together = (all: readonly FlowNames[]): FlowNames => {
    const names: Record<string, Record<string, FlowNamed>> = {};
    for (const [id, one] of all.flatMap((some) => Object.entries(some)))
      names[id] = { ...names[id], ...one };
    return names;
  };
  /** An app asks: what its values name is told by us, or there is no yes. */
  const allNamed = (row: Row, all: FlowNames) => {
    const unopenable = Object.entries(all).flatMap(([id, one]) =>
      Object.values(one).some(({ label }) => label === null) ? [id] : [],
    );
    if (row.app && unopenable.length) throw new Unseen(unopenable);
    return all;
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

  /** MONEY-TO-BANK-1: which cash account it moves, where its own page would ask
   * too. None is ever picked for a person. */
  const cashAsk = async (
    view: RequestRuntimeView,
    definition: RegisteredOperationDefinition | undefined,
    { company_id: company, record_id: recordId }: Row,
  ): Promise<ActAsk | null> => {
    if (!definition || !('openItem' in definition) || !definition.openItem)
      return null;
    const [found] = await call<{
      choices:
        readonly (CashAccountChoice & { readonly roleId?: string })[] | null;
    }>(view, 'SELECT platform.open_item_cash_choices($1,$2,$3) AS choices', [
      view.release.releaseId,
      definition.operationId,
      company,
    ]);
    // With a kind of its own it is an account that a line may say, not this one.
    const several = (found?.choices ?? []).filter(
      ({ roleId }) => roleId === undefined,
    );
    if (several.length < 2) return null;
    const choices = await operations
      .prepareIssueConfirmation(
        view as OwnView,
        definition.operationId,
        recordId,
        company,
        undefined,
        undefined,
        'within',
      )
      .then(() => [])
      .catch((error: unknown) =>
        error instanceof CashAccountChoiceNeeded ? error.choices : [],
      );
    return !choices.length
      ? null
      : {
          fieldId: CASH_ASK,
          ask: {
            id: CASH_ASK,
            label: 'Which cash account',
            type: 'choice',
            required: true,
            starts: 'empty',
          },
          choices: choices.map(({ accountId, code, label }) => ({
            id: accountId,
            label: `${code} ${label}`,
          })),
        };
  };

  /** The act once, inside the transaction of its caller; what it does is read
   * in there, through the person's own reads. */
  const pressed = async (
    view: RequestRuntimeView,
    row: Row,
    given: Values,
    /** Which of several cash accounts it moves, as the person picked it. */
    cash?: string,
  ) => {
    const own = view as OwnView;
    const definition = definitionOf(view, row.act);
    const at = { recordTypeId: row.record_type, recordId: row.record_id };
    const before = row.isNew ? null : await recordFor(view, at, row.company_id);
    const linkedBefore = before
      ? await linksOf(view, at, row.company_id)
      : (row.plan.input.relations as Values);
    if (!definition || (!before && !row.isNew))
      throw new SemanticOperationPolicyDeniedError(row.act, own);
    // CURRENCY-1: read in the transaction that books, so the digest of the yes holds it,
    // and of what the person fills in: that is what is written (STANDING-YES-1A).
    const worth =
      before && definition.effect.kind === 'transitionStateEffect'
        ? await operations.previewRuleWorth(
            own,
            row.act,
            row.record_id,
            row.company_id,
            given as never,
          )
        : null;
    // What writes the books or the stock is done as its own review says.
    const { review, grant } =
      before && requiresIssueReview(own, row.act)
        ? await operations.prepareIssueConfirmation(
            own,
            row.act,
            row.record_id,
            row.company_id,
            undefined,
            cash,
            // The person's one yes covers it: no token of its own leaves here.
            'within',
          )
        : { review: null, grant: null };
    const input =
      review?.input ??
      ({
        ...(before
          ? inputOfProposal(definition, row, before.revision, given)
          : row.plan.input),
        ...(worth !== null && { [RULE_WORTH_SEEN]: worth }),
      } as Values);
    const result = await operations.invoke(
      own,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: row.act,
        input,
        idempotencyKey: row.proposal_id,
        confirmationGrant:
          definition.confirmation === 'humanRequired'
            ? (grant ?? mediation.issueConfirmationGrant(own, row.act, input))
            : null,
      },
      mediation.issueInvocation(own, 'UI', row.company_id),
    );
    if (result.outcome !== 'succeeded')
      throw new SemanticOperationPolicyDeniedError(row.act, own);
    const after = await recordFor(view, at, row.company_id);
    if (!before) {
      if (!after) throw new Unseen();
      const values = after.values as Values;
      const links = await linksOf(view, at, row.company_id, linkedBefore);
      const names = allNamed(
        row,
        await namesIn(view, row.record_type, row.company_id, [links, values]),
      );
      return {
        does: {
          changes: [],
          makes: [{ ...at, values, links }],
          names,
        } satisfies FlowDoes,
        agreed: [null, sameAgain(definition, row, values), links, names],
        revision: null,
      };
    }
    const storage = await storageOf(pool, view);
    const drafted =
      definition.effect.kind === 'registeredCapabilityEffect' && !review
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
                  ...draftsAs(view, definition),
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
    const makes: (FlowRecordNamed & FlowDoes['makes'][number])[] = [];
    const madeNames: FlowNames[] = [];
    for (const recordId of drafted?.recordIds ?? []) {
      const recordTypeId = drafted!.entityId!;
      const made = { recordTypeId, recordId };
      const lineTypes = storage.relations.flatMap((one) =>
        one.ownership === 'parentScopedChild' &&
        one.targetEntityId === recordTypeId
          ? [{ entityId: one.sourceEntityId, relationId: one.relationId }]
          : [],
      );
      const told = await mayBeTold(view, hostOf(), {
        company_id: row.company_id,
        record_type: recordTypeId,
        record_id: recordId,
        act: null,
        input: null,
        reads: [],
        madeLines: lineTypes.map(({ entityId }) => entityId),
      });
      const found = told?.rests
        ? await recordFor(view, made, row.company_id)
        : null;
      if (!found) throw new Unseen();
      const values = found.values as Values;
      const links = await linksOf(view, made, row.company_id);
      const lines: FlowLines[] = [];
      for (const kind of lineTypes) {
        const rows = await recordLines(
          options.queries as never,
          view,
          { company: row.company_id, recordId },
          kind,
        );
        if (!rows) throw new Unseen();
        if (!rows.length) continue;
        const held: Values[] = [];
        for (const one of rows.slice(0, MOST_LINES))
          held.push({
            ...(await linksOf(
              view,
              { recordTypeId: kind.entityId, recordId: one.recordId },
              row.company_id,
            )),
            ...(one.values as Values),
          });
        const { entityId, relationId } = kind;
        lines.push({
          recordTypeId: entityId,
          relationId,
          rows: held,
          ...(rows.length > MOST_LINES && { more: true as const }),
        });
        madeNames.push(await namesIn(view, entityId, row.company_id, held));
      }
      makes.push({ ...made, values, links, lines });
      madeNames.push(
        await namesIn(view, recordTypeId, row.company_id, [links, values]),
      );
    }
    const changes = changesOf(
      { ...before.values, ...linkedBefore } as Values,
      {
        ...after?.values,
        ...(after && (await linksOf(view, at, row.company_id))),
      } as Values,
    );
    const names = allNamed(
      row,
      together([
        await namesIn(
          view,
          row.record_type,
          row.company_id,
          changes.flatMap(({ fieldId, was, becomes }) => [
            { [fieldId]: was },
            { [fieldId]: becomes },
          ]),
        ),
        ...madeNames,
      ]),
    );
    // What this very press makes has another ID, and may have another number, at
    // the next one: every other record is a part of what is agreed to.
    const anew = new Set(drafted?.recordIds);
    const stands = Object.entries(names)
      .flatMap(([id, one]) =>
        Object.values(one).flatMap(({ recordId, label }) =>
          anew.has(recordId) ? [] : [[id, recordId, label]],
        ),
      )
      .sort((a, b) => (String(a) < String(b) ? -1 : 1));
    const figures = review && {
      title: review.summary,
      columns: review.columns.map(String),
      rows: review.rows.map((one) => one.map(String)),
    };
    const does: FlowDoes = {
      changes,
      makes,
      names,
      ...(figures && { figures }),
      ...(worth !== null && { worth }),
    };
    return {
      does,
      // The digest of what is made is told to nobody: it holds all of it, also
      // what the person may not read, but no new ID, number or moment.
      agreed: [
        before.revision,
        ...(Object.keys(given).length ? [given] : []),
        does.changes,
        stands,
        drafted?.entityId ?? null,
        drafted?.digest ?? null,
        ...(review
          ? [figures, withoutBookDigests(review.input as Values)]
          : []),
        ...(worth === null ? [] : [worth]),
      ],
      revision: before.revision,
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
      const changes = was && is ? changesOf(was, is.values as Values) : [];
      moved.push({
        record,
        changes,
        names: await namesIn(
          view,
          recordTypeId,
          row.company_id,
          changes.flatMap(({ fieldId, was, becomes }) => [
            { [fieldId]: was },
            { [fieldId]: becomes },
          ]),
        ),
      });
    }
    return moved;
  };

  const answered = (shown: FlowProposalShown, row: Row): FlowAnswered => ({
    status: 'answered',
    proposal: shown,
    answer: row.status as FlowStands,
    made:
      shown.says !== null &&
      row.status === 'done' &&
      row.made_type &&
      row.made_id
        ? { recordTypeId: row.made_type, recordId: row.made_id }
        : null,
  });

  /** The open ones nobody here may do; empty for who may not stop a run. */
  const unanswerable = async (
    view: RequestRuntimeView,
    company: string | undefined,
  ): Promise<ReadonlySet<string>> =>
    new Set(
      (
        await call<{ proposal_id: string }>(
          view,
          'SELECT proposal_id FROM platform.workflow_unanswerable($1)',
          [company ?? null],
        )
      ).map((row) => row.proposal_id),
    );

  const one = async (view: RequestRuntimeView, proposalId: string) => {
    const row =
      (await rowsOf(view, { proposal: proposalId }, 1))[0] ??
      (await asksOf(view, { proposal: proposalId }, 1))[0];
    if (!row) return null;
    const told = await toldOf(view, row);
    if (told) return { row, ...told };
    return row.status === 'open' &&
      !row.app &&
      (await unanswerable(view, row.company_id)).has(row.proposal_id)
      ? { row, rests: false, shown: { ...plainly(row), nobody: true as const } }
      : null;
  };

  /** Whether a record it rests on was called off since: by the marks of its
   * stages, never by a name. One that stood there already is what the body saw. */
  const calledOff = async (
    view: RequestRuntimeView,
    row: Row,
    now: FlowRecordNamed & { readonly revision: number | null },
  ) => {
    const seen = row.plan.seen.find(
      (one) =>
        one.recordTypeId === now.recordTypeId && one.recordId === now.recordId,
    );
    const stage = stageFieldOf(view, now.recordTypeId);
    const over = cancelledStagesOf(view, now.recordTypeId, undefined);
    if (!stage || !over.length || seen?.revision === now.revision) return false;
    const values = (await recordFor(view, now, row.company_id))?.values;
    return over.includes(String(values?.[stage]));
  };

  /** AI-WARNS-1: the company's warnings before this act, read apart from the
   * press: the yes is bound to them. */
  const warnedOf = async (
    view: RequestRuntimeView,
    row: Row,
    given: Values,
  ) => {
    // Of every act on a record: the gateway says more than a condition does (what is billed, what
    // is charged again, which bookings wait), and nothing where there is nothing.
    return definitionOf(view, row.act) && !row.isNew
      ? readByAPerson({
          warnings: await operations.previewMoveWarnings(
            view as OwnView,
            row.act,
            row.record_id,
            row.company_id,
            [],
            given as never,
          ),
        })
      : null;
  };

  /** What stands before any reading of the act, or null: it may be read. */
  const stopped = async (
    view: RequestRuntimeView,
    row: Row,
    shown: FlowProposalShown,
    rests: boolean,
  ): Promise<Exclude<FlowReview, { status: 'review' }> | null> => {
    if (row.status !== 'open') return answered(shown, row);
    if (!rests) return { status: 'withheld', proposal: shown };
    let gone = row.seen_now?.find(({ archived }) => archived);
    for (const one of gone ? [] : (row.seen_now ?? []))
      if (await calledOff(view, row, one)) gone ??= one;
    return gone
      ? {
          status: 'gone',
          proposal: shown,
          record: { recordTypeId: gone.recordTypeId, recordId: gone.recordId },
        }
      : null;
  };

  /** One transaction that first takes the proposal, and then does the act. */
  const taking = <T>(
    view: RequestRuntimeView,
    row: Row,
    work: (seen: Row['seen_now']) => Promise<T>,
  ): Promise<T> => {
    const context = trustedContextForRequestRuntimeView(view);
    return commitConfirmedSteps(pool, context, randomUUID(), async () => {
      const taken = await withRecordWrite(
        pool,
        context,
        async (client) =>
          (
            await client.query<{ answer: string; seen: Row['seen_now'] }>(
              'SELECT * FROM platform.workflow_take_proposal($1,$2)',
              [row.proposal_id, row.digest],
            )
          ).rows[0]!,
      );
      if (taken.answer !== 'taken') throw new Standing(taken.answer);
      return work(taken.seen);
    });
  };
  const doneNow = async (
    view: RequestRuntimeView,
    row: Row,
    shown: FlowProposalShown,
  ) => {
    const after = await one(view, row.proposal_id);
    return {
      ...(after
        ? answered(shown, after.row)
        : { ...answered(shown, row), answer: 'done' as const }),
      now: true as const,
    };
  };
  /** Whoever came first is told of, and nothing is done a second time; null: it
   * is the act itself that refused. */
  const cameBefore = async (
    view: RequestRuntimeView,
    row: Row,
    shown: FlowProposalShown,
    error: unknown,
  ) => {
    const after = await one(view, row.proposal_id);
    if (after && after.row.status !== 'open') return answered(shown, after.row);
    if (
      error instanceof FiguresChanged ||
      (error instanceof Standing &&
        (error.answer === 'changed' || error.answer === 'lapsed')) ||
      saysChanged(error)
    )
      return { status: 'changed' as const, proposal: shown };
    if (error instanceof Unseen) return withheld(shown, error);
    if (error instanceof Standing && error.answer === 'closed')
      return { status: 'closed' as const, proposal: shown };
    return null;
  };

  const asked = createAsked<RequestRuntimeView>({
    ...askedReads(options),
    rows: (view, only) =>
      call(
        view,
        'SELECT *, fence::text AS fence FROM platform.workflow_asked_rows($1,$2,$3)',
        [only.run ?? null, only.company ?? null, only.record ?? null],
      ),
    decide: async (view, row, decision) =>
      (
        await call<{ decided: boolean }>(
          view,
          'SELECT platform.workflow_decide_approval($1,$2,$3,$4,$5) AS decided',
          [row.run_id, row.cursor, row.fence, row.digest, decision],
        )
      )[0]!.decided,
  });

  const here = programsHereOf(pool);
  const answers = Object.freeze({
    /** Whether programs are open in this store, and what takes a passkey. */
    here,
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
      const known: Looked = new Map();
      const rows: FlowProposalShown[] = [];
      const nobody = await unanswerable(view, only.company);
      for (const row of found.slice(0, FLOW_ROWS)) {
        const told = await toldOf(view, row, known);
        if (told) rows.push(told.shown);
        else if (nobody.has(row.proposal_id))
          rows.push({ ...plainly(row), nobody: true });
      }
      const asks = await asksOf(view, only, FLOW_ROWS + 1);
      for (const row of asks.slice(0, FLOW_ROWS)) {
        const told = await toldOf(view, row, known);
        if (told) rows.push(told.shown);
      }
      rows.push(...(await asked.open(view, only)));
      return {
        rows: rows.sort((a, b) => (a.proposedAt < b.proposedAt ? -1 : 1)),
        more: found.length > FLOW_ROWS || asks.length > FLOW_ROWS,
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
      if (isAsked(proposalId)) return asked.told(view, proposalId);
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

    /** What the act asks of whoever says yes to it. Empty: nothing, or there is
     * nothing for this person to say yes to. `null`: a value has no box here. */
    async asks(
      view: RequestRuntimeView,
      proposalId: string,
    ): Promise<readonly ActAsk[] | null> {
      // What a workflow does itself after a yes it says whole itself.
      if (isAsked(proposalId)) return [];
      const only = { proposal: proposalId };
      const row =
        (await rowsOf(view, only, 1))[0] ?? (await asksOf(view, only, 1))[0];
      const definition = row && definitionOf(view, row.act);
      const cash = row ? await cashAsk(view, definition, row) : null;
      if (
        !askedFields(definition).length &&
        !askedLinksOf(definition?.effect).length &&
        !cash
      )
        return [];
      const found = await one(view, proposalId);
      if (!found || (await stopped(view, found.row, found.shown, found.rests)))
        return [];
      const asks = actAsks(view, definition);
      return asks && cash ? [...asks, cash] : asks;
    },

    /** STANDING-YES-1: why a person is asked although an owner signed for such an
     * act; null: nobody did, or it was not looked at yet. For who reads the row. */
    async whyAsked(
      view: RequestRuntimeView,
      proposalId: string,
    ): Promise<string | null> {
      const told = UUID.test(proposalId) ? await one(view, proposalId) : null;
      if (!told?.rests || told.row.status !== 'open') return null;
      const [found] = await call<{
        why: string;
        plainly: string | null;
        counted_type: string | null;
        counted_field: string | null;
      }>(view, 'SELECT * FROM platform.standing_yes_why($1)', [[proposalId]]);
      if (!found?.plainly) return found?.why ?? null;
      // The figure is told only to who reads the field it stands in.
      const { company_id, record_id, record_type } = told.row;
      const record = await recordFor(
        view,
        { recordTypeId: record_type, recordId: record_id },
        company_id,
      );
      // The sum of a day tells of the other records too: only to who reads them all.
      if (await readsCounted(options.queries, view, company_id, found))
        return found.why;
      return found.counted_type === record_type &&
        found.counted_field !== null &&
        !found.why.includes(OF_A_DAY) &&
        Object.hasOwn(record?.values ?? {}, found.counted_field)
        ? found.why
        : found.plainly;
    },

    /** Null: there is no such proposal for this person. */
    async read(
      view: RequestRuntimeView,
      proposalId: string,
      /** What they filled in for the act, by its field. */
      given: Values = {},
      cash?: string,
    ): Promise<FlowReview | FlowEngineAct | null> {
      if (isAsked(proposalId)) return asked.read(view, proposalId);
      const found = await one(view, proposalId);
      if (!found) return null;
      const { row, shown, rests } = found;
      const stop = await stopped(view, row, shown, rests);
      if (stop) return stop;
      const moved = await movedOf(view, row);
      if (isEngineAct(row.act))
        return {
          status: 'engine',
          proposal: shown,
          answers: answersOf(row),
          moved,
          digest: digestOf(view, row, row.seen_now, null),
        };
      try {
        const warnings = await warnedOf(view, row, given);
        const { does, agreed, revision } = await rehearseConfirmedSteps(
          pool,
          trustedContextForRequestRuntimeView(view),
          randomUUID(),
          () => pressed(view, row, given, cash),
        );
        return {
          status: 'review',
          proposal: shown,
          does: warnings ? { ...does, warnings } : does,
          moved,
          digest: digestOf(view, row, row.seen_now, [
            ...agreed,
            ...(warnings ?? []),
          ]),
          revision,
        };
      } catch (error) {
        if (error instanceof Unseen) return withheld(shown, error);
        return { status: 'refused', proposal: shown, error };
      }
    },

    async yes(
      view: RequestRuntimeView,
      proposalId: string,
      digest: string,
      given: Values = {},
      cash?: string,
    ): Promise<FlowOutcome | null> {
      if (isAsked(proposalId))
        return asked.decide(view, proposalId, 'APPROVED', digest);
      const found = await one(view, proposalId);
      if (!found) return null;
      const { row, shown, rests } = found;
      const stop = await stopped(view, row, shown, rests);
      if (stop) return stop;
      try {
        const warnings = await warnedOf(view, row, given);
        const does = await taking(view, row, async (seen) => {
          const done = await pressed(view, row, given, cash);
          const agreed = [...done.agreed, ...(warnings ?? [])];
          if (digestOf(view, row, seen, agreed) !== digest)
            throw new FiguresChanged();
          return done.does;
        });
        return { ...(await doneNow(view, row, shown)), does };
      } catch (error) {
        return (
          (await cameBefore(view, row, shown, error)) ?? {
            status: 'refused',
            proposal: shown,
            error,
          }
        );
      }
    },

    /** STANDING-YES-1: the yes to an act of an engine. `run` is the engine's own,
     * under the key of the proposal; it joins this one transaction, which also
     * takes the proposal, and nothing of it stays where it refuses. */
    async press(
      view: RequestRuntimeView,
      proposalId: string,
      digest: string,
      run: (requestKey: string) => Promise<StepDone | StepRefused>,
    ): Promise<FlowEngineDone | null> {
      const found = isAsked(proposalId) ? null : await one(view, proposalId);
      if (!found || !isEngineAct(found.row.act)) return null;
      const { row, shown, rests } = found;
      const stop = await stopped(view, row, shown, rests);
      if (stop?.status === 'refused') throw stop.error;
      if (stop) return stop;
      try {
        const done = await taking(view, row, async (seen) => {
          if (digestOf(view, row, seen, null) !== digest)
            throw new FiguresChanged();
          const said = await run(row.proposal_id);
          if (said.kind === 'refused') throw new ActRefused(said);
          return said;
        });
        return { status: 'pressed', done };
      } catch (error) {
        const before = await cameBefore(view, row, shown, error);
        if (before) return before;
        if (error instanceof ActRefused)
          return { status: 'refusedByAct', refused: error.refused };
        throw error;
      }
    },

    async no(
      view: RequestRuntimeView,
      proposalId: string,
      why: string,
    ): Promise<FlowOutcome | null> {
      if (isAsked(proposalId))
        return asked.decide(view, proposalId, 'DECLINED');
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
      if (said === 'declined')
        return {
          status: 'answered',
          proposal: shown,
          answer: 'declined',
          made: null,
          now: true,
        };
      const after = await one(view, proposalId);
      if (after && after.row.status !== 'open')
        return answered(shown, after.row);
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
        /** Only those that failed, and where one's own right to read its record
         * is missing by the workflow's name alone. */
        readonly failed?: true;
      } = {},
    ): Promise<{
      readonly runs: readonly FlowRunTold[];
      readonly more: boolean;
    }> {
      const nobody = await unanswerable(view, only.company);
      const { signs } = await here(view);
      const { rows, mayStop } = await withTrustedRequestTransaction(
        pool,
        trustedContextForRequestRuntimeView(view),
        async (client) => ({
          rows: (
            await client.query<RunRow>(
              'SELECT *, waits_day::text AS waits_day FROM platform.workflow_run_rows($1,$2,$3,$4,$5)',
              [
                only.company ?? null,
                only.record ?? null,
                only.run ?? null,
                FLOW_ROWS + 1,
                only.failed === true,
              ],
            )
          ).rows,
          mayStop: (
            await client.query<{ may: boolean }>(
              'SELECT platform.workflow_may_stop() AS may',
            )
          ).rows[0]!.may,
        }),
      );
      // Too many to tell is said at once: nothing of them would be shown.
      if (only.failed && rows.length > FLOW_ROWS)
        return { runs: [], more: true };
      const known: Looked = new Map();
      const host = hostOf(known);
      const runs: FlowRunTold[] = [];
      const headOf = (row: RunRow): FlowRunTold => ({
        runId: row.run_id,
        workflowId: row.workflow_id,
        releaseId: row.release_id,
        company: row.company_id,
        record: namedOf(row),
        kept: false,
        // A run by an email names no lateness: it began when it came (0462).
        clock:
          row.planned_at && row.late !== null
            ? {
                plannedAt: row.planned_at.toISOString(),
                late: row.late,
              }
            : null,
        byMail: beganByWhatCame(row) && row.record_type === null,
        byFile: beganByFile(row),
        mine: row.mine === true,
        ownerName: row.owner_name,
        // PROGRAMS-SIGNED-1: with the real sign-in it goes on by a signed Retry.
        mayGoOn: row.may_go_on === true && !signs,
        goesOnSigned: row.may_go_on === true && signs,
        gone: row.gone ? (row.gone_name ?? '') : null,
        status: row.status,
        reason: row.reason,
        beganAt: row.began_at.toISOString(),
        waitsUntil: null,
        waitsDay: null,
        steps: [],
        mayStop,
        nobody: false,
      });
      for (const row of rows.slice(0, FLOW_ROWS)) {
        const own = mayStop || row.mine === true;
        // Whoever may hand in a file reads its record, and is told nothing of
        // what is made of it: as of a run by an email.
        if (beganByFile(row) && !own) continue;
        const reads: { call: { id: string } }[] = [];
        /** Of the run, or of what a step of it does on its record. */
        const told = (step?: RunRow['steps'][number]) =>
          mayBeTold(view, host, {
            company_id: row.company_id,
            release_id: row.release_id,
            record_type: step?.about?.recordTypeId ?? row.record_type,
            record_id: step?.about?.recordId ?? row.record_id,
            own,
            act: step?.input ? (step.id ?? null) : null,
            input: step?.input ?? null,
            reads: [...reads],
          });
        if (!(await told())) {
          // Whose it is learns that it failed, and nothing of the record.
          if (only.failed && own)
            runs.push({ ...headOf(row), record: null, kept: true, steps: [] });
          continue;
        }
        const steps: FlowStep[] = [];
        for (const step of row.steps) {
          // A read, and the time, say nothing but their own name.
          const toldOfIt = SAYS_MORE.has(step.kind) ? await told(step) : null;
          const shown = toldOfIt?.rests === true;
          if (step.kind === 'query' && step.id)
            reads.push({ call: { id: step.id } });
          steps.push({
            cursor: step.cursor,
            at: step.at,
            kind: step.kind,
            id: step.id ?? null,
            says: shown ? (step.says ?? null) : null,
            about: toldOfIt ? (step.about ?? null) : null,
            answer: step.answer ?? null,
            by: step.by ?? null,
            byName: step.byName ?? null,
            note: shown ? (step.note ?? null) : null,
            made: shown ? (step.made ?? null) : null,
            branches: shown ? (step.branches ?? null) : null,
            milliseconds: shown ? (step.milliseconds ?? null) : null,
            ticket: step.ticket ?? null,
            met: step.met ?? null,
            finished: step.finished,
          });
        }
        const whole = (await told())?.rests === true;
        runs.push({
          ...headOf(row),
          waitsUntil: whole ? (row.waits_until?.toISOString() ?? null) : null,
          waitsDay: whole ? row.waits_day : null,
          steps,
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
        record_type: string | null;
        record_id: string | null;
        dropped: boolean;
        not_before: Date;
      }>(view, 'SELECT * FROM platform.workflow_waiting_rows($1,$2)', [
        only.company ?? null,
        only.record ?? null,
      ]);
      const told: FlowWaitingStart[] = [];
      const host = hostOf();
      for (const row of rows) {
        const record = namedOf(row);
        if (
          await mayBeTold(view, host, {
            ...row,
            // The database gives these to who may stop a run, and to no other.
            own: true,
            act: null,
            input: null,
            reads: [],
          })
        )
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
    tryAgain: async (
      view: RequestRuntimeView,
      runId: string,
    ): Promise<boolean> =>
      (await toldOfRun(view, runId)) &&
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

    /** What was kept of the check of the version a run runs in: names of acts and
     * lists, and no value of anybody's. For who is told of the run. */
    drawn: async (
      view: RequestRuntimeView,
      { workflowId, releaseId }: Pick<FlowRunTold, 'workflowId' | 'releaseId'>,
    ): Promise<unknown> =>
      (
        await call<{ drawn: unknown }>(
          view,
          `SELECT drawn FROM platform.workflow_definitions
            WHERE (tenant_id, environment_id, release_id, workflow_id) = ($1, $2, $3, $4)`,
          [view.tenantId, view.environmentId, releaseId, workflowId],
        )
      )[0]?.drawn ?? null,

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
    stop: async (view: RequestRuntimeView, runId: string): Promise<boolean> =>
      (await toldOfRun(view, runId)) &&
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
  /** Nobody stops a run, or lets one go on, that they are not told of. */
  const toldOfRun = async (
    view: RequestRuntimeView,
    run: string,
  ): Promise<boolean> =>
    (await answers.runs(view, { run })).runs.length > 0 ||
    (await answers.runs(view, { run, failed: true })).runs.length > 0;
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
