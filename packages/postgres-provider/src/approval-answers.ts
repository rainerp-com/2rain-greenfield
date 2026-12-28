/**
 * SOURCES-MORE-1: "Approve" and "Send back" behind the catalogue, for a request
 * on a record and for the plan of an automation. Nothing is decided here: who may
 * answer, who asked and what the answer covers is the approval engine's own, read
 * and asked again with the yes. What a person reads first is the whole card a
 * record shows (`approval-card.ts`), never less, and the yes covers it.
 */
import type { Pool } from 'pg';

import {
  approvalFactRows,
  approvalFieldLabels,
  approvalFieldWords,
  approvalLabel,
  approvalRefusal,
  approvalStepLines,
  approvalTargetRows,
  nameApprovalSteps,
  proposedRows,
  recordApprovalWarnings,
  recordTypeWords,
  type ApprovalRow,
} from '../../runtime/src/approval-card.js';
import {
  approvalDeciderSentence,
  approvalFormOffered,
  APPROVAL_AMOUNT_HIDDEN_SENTENCE,
  APPROVAL_AMOUNT_MISSING_SENTENCE,
  APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE,
  APPROVAL_DECIDED_BEFORE_SENTENCE,
  APPROVAL_READ_UNAVAILABLE_SENTENCE,
  APPROVAL_READ_UNDECLARED_SENTENCE,
  APPROVAL_VALUE_HIDDEN_SENTENCE,
  type RecordApprovalGateway,
  type RecordApprovalRequest,
} from '../../runtime/src/record-approvals.js';
import { APPROVAL_STEP_READ_REQUIRED_SENTENCE } from '../../runtime/src/approval-linked-step.js';
import { personFacingRefusal } from '../../runtime/src/refusal-sentences.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  planAsRead,
  WORKFLOW_READ_REFUSALS,
  workflowStepReadState,
  type ApprovalPlan,
  type WorkflowApprovalsService,
} from '../../runtime/src/workflow-plans.js';
import { listWholeness } from '../../customization/src/step-list-words.js';
import { approvalBindings } from './move-approval-service.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readRecordLabels } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
import type {
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
  StepValue,
} from './step-engines.js';

type View = Parameters<typeof readRecordLabels>[1];
type Landing = (
  view: RequestRuntimeView,
  documents: readonly {
    readonly entityId: string;
    readonly recordId: string;
    readonly company: string | null;
  }[],
) => Promise<ReadonlyMap<string, readonly { from: string; into: string }[]>>;
interface Options {
  readonly pool: Pool;
  readonly approvals: RecordApprovalGateway;
  readonly queryGateway: Pick<
    SemanticQueryGateway,
    'invoke' | 'previewEligibility'
  >;
  readonly operationGateway: Pick<
    SemanticOperationGateway,
    'previewMoveWarnings' | 'previewMoveStop'
  >;
  readonly landing: Landing;
}

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});
const operationsOf = (view: RequestRuntimeView) =>
  parsePinnedOperationCatalog(view.projections.operation.payload);
const facts = (
  rows: readonly { readonly label: string; readonly value: StepValue }[],
): StepPart[] =>
  rows.length
    ? [
        {
          kind: 'facts',
          rows: rows.map(({ label, value }) => ({ label, value })),
        },
      ]
    : [];
const follows = (sentences: readonly string[]): StepPart[] =>
  sentences.length ? [{ kind: 'follows', sentences }] : [];

const COULD_NOT_BE_READ = APPROVAL_READ_UNAVAILABLE_SENTENCE;
/** An answer of the engine that is no decision, as the catalogue names it. */
const OUTCOMES: Readonly<
  Record<
    Exclude<
      Awaited<ReturnType<RecordApprovalGateway['decide']>>,
      'decided' | 'nextStep'
    >,
    StepRefused
  >
> = {
  notDecidable: refused('notFound'),
  selfRefused: refused('selfRefused'),
  alreadyDecided: refused('alreadyDecided'),
  stale: refused('stale'),
  earlierStep: refused('earlierStep'),
  sameDecider: refused('sameDecider', APPROVAL_DECIDED_BEFORE_SENTENCE),
  readRequired: refused(
    'notReadable',
    'You may not read this record, so you cannot approve this request. Someone who may read the record approves it.',
  ),
  readUnavailable: refused('notReadable', COULD_NOT_BE_READ),
  readUndeclared: refused('notReadable', APPROVAL_READ_UNDECLARED_SENTENCE),
  linkedReadRequired: refused(
    'notReadable',
    APPROVAL_STEP_READ_REQUIRED_SENTENCE,
  ),
  amountReadRequired: refused('notReadable', APPROVAL_AMOUNT_HIDDEN_SENTENCE),
  amountMissing: refused('notReadable', APPROVAL_AMOUNT_MISSING_SENTENCE),
  amountUnavailable: refused(
    'notReadable',
    APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE,
  ),
  valueHidden: refused('notReadable', APPROVAL_VALUE_HIDDEN_SENTENCE),
};

/** Whether a request waits for an answer at all, whoever gives it. */
const waits = ({ status, lapsed }: RecordApprovalRequest) =>
  status === 'PENDING' || (status === 'APPROVED' && lapsed !== undefined);

export function approvalAnswerEngines(options: Options): StepEngine[] {
  const { pool, approvals, queryGateway, operationGateway } = options;

  const asModule = <T extends object>(
    view: RequestRuntimeView,
    sql: string,
    values: readonly unknown[],
  ): Promise<readonly T[]> =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(
          client,
          async () => (await client.query<T>(sql, [...values])).rows,
        ),
    );
  /** The record a request is on, told only to whom the request itself is. */
  const recordOf = async (
    view: RequestRuntimeView,
    { company, entityId, recordId, rowId }: StepThing,
  ): Promise<{ entityId: string; recordId: string } | null> => {
    if (recordId && entityId) return { entityId, recordId };
    const bindings = JSON.stringify(approvalBindings(view));
    // What waits first; then what was answered in the last days, for a form
    // whose answer was lost.
    for (const [zone, since] of [
      [null, null],
      ['UTC', new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10)],
    ]) {
      const [row] = await asModule<{ entityId: string; recordId: string }>(
        view,
        `SELECT a.record_type AS "entityId", a.record_id::text AS "recordId"
           FROM north_star_internal.move_approval_rows($1::jsonb, $2::uuid, $3::uuid, $4::bigint, $5::text, $6::date) a
          WHERE a.approval_id::text = $7`,
        [
          bindings,
          company,
          view.release.releaseId,
          view.pointer.fence,
          zone,
          since,
          rowId,
        ],
      );
      if (row) return row;
    }
    return null;
  };
  /** The request as its record tells it to this person now. */
  const requestOf = async (view: RequestRuntimeView, thing: StepThing) => {
    if (!thing.rowId || !thing.company) return null;
    const record = await recordOf(view, thing);
    if (!record) return null;
    const found = (
      await approvals.history(view, { ...record, companyId: thing.company })
    ).find(({ approvalId }) => approvalId === thing.rowId);
    return found && found.companyId === thing.company ? found : null;
  };

  const labelsOf = (
    view: RequestRuntimeView,
    entityId: string,
    recordId: string,
    company: string,
  ) =>
    readRecordLabels(
      queryGateway,
      view as View,
      entityId,
      [recordId],
      company,
    ).then((labels) => labels.get(recordId) ?? null);

  /** Everything the card of this request says today. */
  const cardOf = async (
    view: RequestRuntimeView,
    asked: RecordApprovalRequest,
  ): Promise<StepPart[]> => {
    const operations = operationsOf(view);
    const [request] = await nameApprovalSteps(
      [asked],
      (entityId, recordId, company) =>
        labelsOf(view, entityId, recordId, company),
    );
    const typeOf = (entityId: string) =>
      recordTypeWords(view, entityId) ?? 'linked record';
    const name = request!.valuesHidden
      ? null
      : await labelsOf(
          view,
          asked.recordType,
          asked.recordId,
          asked.companyId ?? '',
        );
    const word = approvalFieldWords(view);
    const warnings = await recordApprovalWarnings(
      view,
      [asked],
      operationGateway,
    );
    const lands = asked.valuesHidden
      ? undefined
      : (
          await options.landing(view, [
            {
              entityId: asked.recordType,
              recordId: asked.recordId,
              company: asked.companyId,
            },
          ])
        ).get(asked.recordId);
    const steps = approvalStepLines(
      operations,
      request!.linkedSteps ?? [],
      typeOf,
      word,
    );
    const decider = approvalDeciderSentence(request!);
    return [
      ...facts([
        { label: 'What was asked', value: approvalLabel(operations, request!) },
        {
          label: 'Record',
          value: name
            ? {
                entityId: asked.recordType,
                recordId: asked.recordId,
                label: `${typeOf(asked.recordType)} ${name}`,
              }
            : `${typeOf(asked.recordType)}, not shown to you`,
        },
        { label: 'Company', value: asked.companyName ?? asked.companyId ?? '' },
        ...approvalTargetRows(request!),
        ...approvalFactRows(request!, approvalFieldLabels(view)).map((row) =>
          choiceWords(row, word),
        ),
      ]),
      ...steps.flatMap(({ sentence, figures }): StepPart[] => [
        { kind: 'withheld', says: sentence },
        ...(figures?.rows.length
          ? [tableOf(figures.columns, figures.rows)]
          : []),
        ...(figures?.lines?.tables ?? []).flatMap(
          ({ title, columns, rows, more }): StepPart[] => [
            rows.length
              ? tableOf(columns, rows, title)
              : { kind: 'withheld', says: `${title}: no lines.` },
            ...(more
              ? [
                  {
                    kind: 'withheld' as const,
                    says: `And ${String(more)} more lines.`,
                  },
                ]
              : []),
          ],
        ),
      ]),
      ...(steps.length > 1
        ? [
            {
              kind: 'withheld' as const,
              says: `The action and its steps are one confirmation. ${listWholeness(
                request!.linkedSteps!.some(
                  ({ whenRefused }) => whenRefused !== undefined,
                ),
              )}`,
            },
          ]
        : []),
      ...[
        warnings.get(asked.approvalId),
        ...(lands ?? []).map(
          ({ from, into }) =>
            `${from} was merged into ${into} after these goods went out. When they are put back, they come in as ${into}.`,
        ),
        decider,
      ].flatMap((says): StepPart[] =>
        says ? [{ kind: 'withheld', says }] : [],
      ),
    ];
  };

  const engineOf = (decision: 'APPROVED' | 'DECLINED'): StepEngine => ({
    kind: decision === 'APPROVED' ? 'approveRequest' : 'sendBackRequest',
    // Of any row: whether this person approves anything in this company. Of one
    // row: whether they are told of requests here; `read` says why not theirs.
    async may(view, { company, rowId }) {
      const bindings = approvalBindings(view);
      if (!company || !bindings.length) return false;
      const [found] = await asModule<{ told: boolean }>(
        view,
        'SELECT north_star_internal.move_approval_told($1::jsonb, $2::uuid) AS told',
        [
          JSON.stringify(
            rowId
              ? bindings
              : bindings.map((binding) => ({
                  ...binding,
                  requester_permission: null,
                  requester_resource: null,
                })),
          ),
          company,
        ],
      );
      return found?.told === true;
    },
    async read(view, thing, { reason = '' }, { filled }) {
      const request = await requestOf(view, thing);
      if (!request) return refused('notFound');
      if (!waits(request)) return refused('alreadyDecided');
      if (!approvalFormOffered(request)) {
        if (request.requestedBy !== view.principalId)
          return refused('notFound');
        const who = approvalDeciderSentence(request);
        return refused(
          'selfRefused',
          `Another authorized person must decide this request.${who ? ` ${who}` : ''}`,
        );
      }
      const operations = operationsOf(view);
      if (decision === 'APPROVED') {
        const barred = approvalRefusal(operations, request);
        if (barred)
          return refused(
            'notReadable',
            [barred.sentence, barred.change].filter(Boolean).join(' '),
          );
      } else if (request.status !== 'PENDING') return refused('replaced');
      const parts = await cardOf(view, request);
      if (!filled) return { kind: 'ask', parts, starts: {}, problem: null };
      const more =
        request.amountStep && request.amountStep.step < request.amountStep.of;
      return {
        kind: 'review',
        parts: [
          ...parts,
          ...facts([{ label: 'Your reason', value: reason }]),
          ...follows([
            decision === 'DECLINED'
              ? 'Nothing on the record changes. Whoever asked reads your reason and can ask again. Stock that the record held before this approval is free again.'
              : request.kind === 'change'
                ? 'The change is made at once, by your yes.'
                : more
                  ? 'Then the next approver finds this request and gives the next step.'
                  : 'Then the action can be done. Approving does not do it.',
          ]),
        ],
        // The approver's own right, the image of the record and what was asked
        // are compared again behind the record's lock; what is said to them of
        // it is what they said yes to.
        agreed: {
          request: [
            request.approvalId,
            request.status,
            request.lapsed ?? '',
            request.operationId,
            String(request.amountStep?.step ?? 0),
            String(request.amountStep?.of ?? 0),
          ],
          parts: JSON.stringify(parts),
        },
        locks: null,
        run: async () => {
          let outcome: Awaited<ReturnType<typeof approvals.decide>>;
          try {
            outcome = await approvals.decide(
              view,
              request.approvalId,
              decision,
              reason,
            );
          } catch (error) {
            // The change itself is refused as the record is now.
            const said = changeRefusal(error);
            if (!said) throw error;
            return refused('refused', said);
          }
          return outcome === 'nextStep'
            ? {
                kind: 'done',
                says: [
                  'Your approval is saved. This amount also needs the next approver, who finds the request in their own list now.',
                ],
              }
            : outcome === 'decided'
              ? done(decision, request)
              : OUTCOMES[outcome];
        },
      };
    },
    async did(view, thing) {
      const request = await requestOf(view, thing);
      const stands =
        decision === 'APPROVED'
          ? ['APPROVED', 'CONSUMED'].includes(request?.status ?? '') &&
            !request!.lapsed
          : request?.status === 'DECLINED';
      return request && stands && request.decidedBy === view.principalId
        ? done(decision, request)
        : null;
    },
  });
  return [engineOf('APPROVED'), engineOf('DECLINED')];
}

const done = (
  decision: 'APPROVED' | 'DECLINED',
  { kind }: Pick<RecordApprovalRequest, 'kind'>,
): StepDone => ({
  kind: 'done',
  says: [
    decision === 'DECLINED'
      ? 'It is sent back, with your reason.'
      : kind === 'change'
        ? 'It is approved, and the change is made.'
        : 'It is approved.',
  ],
});
const tableOf = (
  columns: readonly string[],
  rows: readonly (readonly string[])[],
  title?: string,
): StepPart => ({
  kind: 'table',
  ...(title && { title }),
  columns: columns.map((label) => ({ label })),
  rows,
});
/** A choice or a stage by its name; anything else as it stands. */
const choiceWords = (
  row: ApprovalRow,
  word: (id: string) => string,
): ApprovalRow =>
  /:(?:option|state)\./u.test(row.value)
    ? { ...row, value: word(row.value) }
    : row;
function changeRefusal(error: unknown): string | null {
  const { details, code } = (error ?? {}) as {
    readonly code?: unknown;
    readonly details?: { readonly receivedBefore?: unknown };
  };
  return code === 'RECEIPT_QUANTITY_OUT_OF_BOUNDS' &&
    typeof details?.receivedBefore === 'string'
    ? `This line has already received ${details.receivedBefore}. The ordered quantity cannot be lower. Send this request back to clear it.`
    : (personFacingRefusal(error)?.sentence ?? null);
}

/** The same for the plan of an automation, by the workflow engine. */
export function planAnswerEngines(
  options: Pick<Options, 'pool' | 'approvals' | 'queryGateway'> & {
    /** Where no workflow runs, no plan is answered. */
    readonly plans: () =>
      Pick<WorkflowApprovalsService, 'worklist' | 'decide'> | undefined;
  },
): StepEngine[] {
  const { pool, approvals, queryGateway } = options;
  const planOf = async (
    view: RequestRuntimeView,
    { company, rowId }: StepThing,
  ) => {
    const plan = (
      await options.plans()?.worklist(trustedContextForRequestRuntimeView(view))
    )?.approvals.find(
      (one) => one.runId === rowId && one.companyId === company,
    );
    const seen = plan && (await planAsRead(view, approvals, plan));
    if (!seen) return null;
    const state = seen.valuesHidden
      ? (seen.readRefused ?? 'policy')
      : await workflowStepReadState(view, queryGateway, plan);
    return {
      plan,
      seen,
      hidden: state === null || state === 'read' ? null : state,
    };
  };
  const partsOf = async (
    view: RequestRuntimeView,
    seen: ApprovalPlan,
    hidden: keyof typeof WORKFLOW_READ_REFUSALS | null,
  ): Promise<StepPart[]> => {
    const operation = operationsOf(view).find(
      ({ operationId }) => operationId === seen.operationId,
    );
    const what = {
      label: 'What it wants to do',
      value: operation?.label ?? seen.operationId,
    };
    if (hidden)
      return [
        ...facts([what]),
        {
          kind: 'withheld',
          says: `${WORKFLOW_READ_REFUSALS[hidden][0]}. Not shown: ${WORKFLOW_READ_REFUSALS[hidden][1]}.`,
        },
      ];
    const labels = approvalFieldLabels(view);
    const word = approvalFieldWords(view);
    const input = (seen.input ?? {}) as Readonly<Record<string, unknown>>;
    const entityId =
      operation && 'entity' in operation.effect
        ? operation.effect.entity.targetId
        : null;
    const record =
      entityId &&
      operation!.effect.kind !== 'createRecordEffect' &&
      typeof input.recordId === 'string'
        ? {
            entityId,
            recordId: input.recordId,
            label:
              (
                await readRecordLabels(
                  queryGateway,
                  view as View,
                  entityId,
                  [input.recordId],
                  seen.companyId ?? '',
                )
              ).get(input.recordId) ?? input.recordId,
          }
        : null;
    // The values stand under `patch`, `values` or `arguments`, or bare.
    const rows = Object.entries(input).flatMap(([key, value]) =>
      key === 'recordId' && record
        ? []
        : value && typeof value === 'object' && !Array.isArray(value)
          ? proposedRows(value as Readonly<Record<string, unknown>>, (field) =>
              labels.get(field),
            )
          : proposedRows({ [key]: value }, (field) => WORDS[field]),
    );
    return [
      ...facts([
        what,
        ...(record ? [{ label: 'Record', value: record }] : []),
        ...(seen.summary
          ? [{ label: 'What it says', value: seen.summary }]
          : []),
        ...rows.map((row) => choiceWords(row, word)),
      ]),
      ...(seen.withheldFieldIds
        ? [
            {
              kind: 'withheld' as const,
              says: APPROVAL_VALUE_HIDDEN_SENTENCE,
            },
          ]
        : []),
    ];
  };

  const engineOf = (decision: 'APPROVED' | 'DECLINED'): StepEngine => ({
    kind: decision === 'APPROVED' ? 'approvePlan' : 'sendBackPlan',
    // Whom the workflow engine tells of a plan, it lets answer it.
    may: (_view, { company }) =>
      Promise.resolve(company !== null && options.plans() !== undefined),
    async read(view, thing) {
      const found = await planOf(view, thing);
      if (!found) return refused('notFound');
      const { plan, seen, hidden } = found;
      if (decision === 'APPROVED' && (hidden || seen.withheldFieldIds))
        return refused(
          'notReadable',
          hidden
            ? WORKFLOW_READ_REFUSALS[hidden][2]
            : APPROVAL_VALUE_HIDDEN_SENTENCE,
        );
      const parts = await partsOf(view, seen, hidden);
      const { runId, cursor, fence, digest } = plan;
      return {
        kind: 'review',
        parts,
        agreed: {
          plan: [runId, String(cursor), fence, digest],
          parts: JSON.stringify(parts),
        },
        locks: null,
        run: async () =>
          (await options
            .plans()
            ?.decide(
              trustedContextForRequestRuntimeView(view),
              { runId, cursor, fence, digest },
              decision,
            ))
            ? answered(decision)
            : refused('changed'),
      };
    },
    async did(view, thing) {
      // One plan of a run may follow another: what waits now has no answer yet.
      if (!thing.rowId || (await planOf(view, thing))) return null;
      const [found] = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) =>
          withModuleRuntimeRole(
            client,
            async () =>
              (
                await client.query<{ answered: string | null }>(
                  'SELECT north_star_internal.workflow_plan_answered($1::uuid) AS answered',
                  [thing.rowId],
                )
              ).rows,
          ),
      );
      return found?.answered === decision ? answered(decision) : null;
    },
  });
  return [engineOf('APPROVED'), engineOf('DECLINED')];
}
const WORDS: Readonly<Record<string, string>> = {
  recordId: 'Record',
  expectedRevision: 'Version of the record',
  legalEntityId: 'Company',
};
const answered = (decision: 'APPROVED' | 'DECLINED'): StepDone => ({
  kind: 'done',
  says: [
    decision === 'APPROVED'
      ? 'It is approved. The automation goes on by itself.'
      : 'It is sent back. Nothing of the plan is done.',
  ],
});
