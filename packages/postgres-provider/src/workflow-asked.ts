/**
 * CODE-FLOW-1: what a workflow asks a yes for and then does ITSELF
 * (`requestApproval`), told in the same list and answered by the same buttons
 * as what it proposes. Who may decide is the database's own question
 * (`workflow_asked_rows`, `workflow_decide_approval`); here stands what of it a
 * person may read, by the gateways a page asks: the record that started it, the
 * type it writes, every value and everything the run had read before. Without
 * all of that there is no yes and no words; a no needs none of it.
 */
import {
  recordReadState,
  type RecordReadState,
} from '../../runtime/src/record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type {
  FlowAnswered,
  FlowOutcome,
  FlowProposalShown,
  FlowReview,
} from './workflow-answers.js';

export interface AskedRow {
  readonly run_id: string;
  readonly release_id: string;
  readonly cursor: number;
  readonly fence: string;
  readonly digest: string;
  readonly workflow_id: string;
  readonly company_id: string;
  readonly act: string;
  /** The record that started the run; null: a clock did, for none. */
  readonly record_type: string | null;
  readonly record_id: string | null;
  readonly input: ImmutableJsonValue;
  readonly says: string | null;
  readonly status: 'open' | 'agreed' | 'declined';
  readonly asked_at: Date;
  readonly reads: readonly { readonly call: { readonly id: string } }[];
}
/** What somebody would be told of: what a workflow proposes or asks, one step
 * of its run, or the run as a whole. */
export interface ToldRow {
  readonly company_id: string;
  /** The record it stands on: whoever may not read it is told nothing. Null for
   * a run that a clock began without one: that is told to whose it is (`own`). */
  readonly record_type: string | null;
  readonly record_id: string | null;
  readonly own?: boolean;
  /** What it does, as it would be done; null: it does nothing. */
  readonly act: string | null;
  readonly input: ImmutableJsonValue;
  /** The release the run is pinned to: its reads are judged by it too. Where it
   * is not known, no word of what they gave is told. */
  readonly release_id?: string;
  /** All that the run had read by then. */
  readonly reads: readonly { readonly call: { readonly id: string } }[];
  /** The record is one that the act made: the types of its lines. */
  readonly madeLines?: readonly string[];
  /** It would make this record, so nothing is there yet. */
  readonly isNew?: true;
}
export interface ToldHost<View> {
  readonly mayRead: (view: View, row: ToldRow) => Promise<boolean>;
  /** What this person may read of its input; null: somebody else's record. */
  readonly readStep: (
    view: View,
    step: {
      readonly operationId: string;
      readonly companyId: string;
      readonly input: ImmutableJsonValue;
    },
  ) => Promise<{
    readonly input: unknown;
    readonly withheldFieldIds?: readonly string[];
  } | null>;
  /** How the record page's own read answers for what the step writes; null:
   * the act asks no such question. */
  readonly written: (
    view: View,
    row: ToldRow & { readonly act: string },
  ) => Promise<RecordReadState | null>;
  /** Whether nothing of what it rests on, or made, is kept from them. */
  readonly mayReadRests: (view: View, row: ToldRow) => Promise<boolean>;
}

/**
 * THE one place that says what a person may be told of a workflow, and whether
 * their yes is possible. The open list, the review, the press, the list of
 * runs, Stop, Let it go on and a step the workflow does itself all ask it.
 * Null: nothing is told, not even that it is there. `rests`: its words, its
 * reasons and its figures may be told, and only then is there a yes. Whether
 * they may DO the act is asked beside it, by whoever offers the act.
 */
export async function mayBeTold<View>(
  view: View,
  host: ToldHost<View>,
  row: ToldRow,
): Promise<{ readonly rests: boolean; readonly input: unknown } | null> {
  if (!row.isNew && !(await host.mayRead(view, row))) return null;
  const { act } = row;
  if (act === null)
    return { rests: await host.mayReadRests(view, row), input: null };
  const read = await host.readStep(view, {
    operationId: act,
    companyId: row.company_id,
    input: row.input,
  });
  if (!read) return null;
  const written = await host.written(view, { ...row, act });
  const rests =
    !read.withheldFieldIds?.length &&
    (written === null || written === 'read') &&
    (await host.mayReadRests(view, row));
  return { rests, input: read.input };
}

export interface AskedOnly {
  readonly run?: string;
  readonly company?: string;
  readonly record?: string;
}
export interface AskedHost<View> extends ToldHost<View> {
  readonly rows: (view: View, only: AskedOnly) => Promise<readonly AskedRow[]>;
  readonly decide: (
    view: View,
    row: AskedRow,
    decision: 'APPROVED' | 'DECLINED',
  ) => Promise<boolean>;
  /** The type an act writes, for its words; null: none that is known. */
  readonly writes: (view: View, act: string) => string | null;
}

const ownerBuilt = (id: string | null) =>
  (id?.split(':')[1] ?? '').split('.')[1]?.startsWith('custom_') === true;

/**
 * BATCH-250A fix (review M2-d, ruling): a waiting workflow step on an
 * owner-built record is shown and approved only if the operator may read that
 * record, asked of the same read gateway as the record page (the record
 * type's get query as this person, narrowed reads included). A step on a
 * record not written yet asks the type's read in the step's company. Null:
 * not a step on an owner-built record (no question asked, as built). An
 * operation the live release no longer has fails closed.
 */
export async function workflowStepReadState(
  view: RequestRuntimeView,
  queries: Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>,
  plan: {
    readonly operationId: string;
    readonly companyId: string | null;
    readonly input: unknown;
  },
): Promise<RecordReadState | null> {
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === plan.operationId);
  if (!operation) return ownerBuilt(plan.operationId) ? 'unavailable' : null;
  if (operation.effect.kind === 'registeredCapabilityEffect') return null;
  const recordType = operation.effect.entity.targetId;
  if (!ownerBuilt(recordType)) return null;
  // A create's input may carry the new record's ID before it exists; the
  // type's read is asked for it, not the record.
  const recordId =
    operation.effect.kind === 'createRecordEffect'
      ? null
      : (plan.input as { recordId?: unknown } | null)?.recordId;
  return recordReadState(queries, view, {
    recordType,
    recordId: typeof recordId === 'string' ? recordId : null,
    companyId: plan.companyId,
  });
}

/** A step is named by its run and its place there. */
export const isAsked = (key: string) => /^[0-9a-f-]{36}\.\d{1,2}$/u.test(key);

type Values = Readonly<Record<string, ImmutableJsonValue>>;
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

export function createAsked<View>(host: AskedHost<View>) {
  const toldOf = async (view: View, row: AskedRow) => {
    // The database gives a row only to who may decide it. Where no record
    // stands behind it, that is whom it is told to.
    const told = await mayBeTold(view, host, {
      ...row,
      own: row.record_id === null,
    });
    if (!told) return null;
    const { rests, input } = told;
    const shown: FlowProposalShown = {
      proposalId: `${row.run_id}.${String(row.cursor)}`,
      workflowId: row.workflow_id,
      runId: row.run_id,
      act: row.act,
      record:
        row.record_type !== null && row.record_id !== null
          ? { recordTypeId: row.record_type, recordId: row.record_id }
          : null,
      company: row.company_id,
      proposedAt: row.asked_at.toISOString(),
      says: rests ? row.says : null,
      asked: true,
    };
    return {
      row,
      shown,
      rests,
      writes: host.writes(view, row.act),
      input,
    };
  };
  const one = async (view: View, key: string) => {
    const [run, cursor] = key.split('.');
    const row = (await host.rows(view, { run: run! })).find(
      (found) => found.run_id === run && String(found.cursor) === cursor,
    );
    return row ? toldOf(view, row) : null;
  };
  const answered = ({
    row,
    shown,
  }: {
    readonly row: AskedRow;
    readonly shown: FlowProposalShown;
  }): FlowAnswered => ({
    status: 'answered',
    proposal: shown,
    answer: row.status as 'agreed' | 'declined',
    made: null,
  });

  return Object.freeze({
    async open(view: View, only: AskedOnly): Promise<FlowProposalShown[]> {
      const told: FlowProposalShown[] = [];
      for (const row of await host.rows(view, only)) {
        const found = row.status === 'open' && (await toldOf(view, row));
        if (found) told.push(found.shown);
      }
      return told;
    },
    async told(view: View, key: string) {
      const found = await one(view, key);
      if (!found) return null;
      const open = found.row.status === 'open';
      // An answered one is given back to who answered it, and to no other.
      return {
        shown: found.shown,
        answered: open ? null : answered(found),
        mine: !open,
      };
    },
    async read(view: View, key: string): Promise<FlowReview | null> {
      const found = await one(view, key);
      if (!found) return null;
      const { row, shown, rests, writes, input } = found;
      if (row.status !== 'open') return answered(found);
      if (!rests) return { status: 'withheld', proposal: shown };
      return {
        status: 'review',
        proposal: shown,
        does: {
          changes: [],
          makes: [
            {
              recordTypeId: writes ?? row.act,
              recordId: row.record_id,
              values: plainValues(input),
            },
          ],
        },
        moved: [],
        digest: row.digest,
        revision: null,
      };
    },
    /** `digest`: what the person read; a no is given without having read it. */
    async decide(
      view: View,
      key: string,
      decision: 'APPROVED' | 'DECLINED',
      digest?: string,
    ): Promise<FlowOutcome | null> {
      const found = await one(view, key);
      if (!found) return null;
      const { row, shown, rests } = found;
      if (row.status !== 'open') return answered(found);
      if (decision === 'APPROVED' && !rests)
        return { status: 'withheld', proposal: shown };
      if (decision === 'APPROVED' && digest !== row.digest)
        return { status: 'changed', proposal: shown };
      const decided = await host.decide(view, row, decision);
      if (decided)
        return {
          ...answered(found),
          answer: decision === 'APPROVED' ? 'agreed' : 'declined',
          now: true,
        };
      const after = await one(view, key);
      return after && after.row.status !== 'open'
        ? answered(after)
        : { status: 'changed', proposal: shown };
    },
  });
}
