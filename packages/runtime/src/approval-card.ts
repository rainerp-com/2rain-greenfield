/**
 * SOURCES-MORE-1: what a person is told of a request before they decide it, as
 * plain rows and sentences: the action or the change by name, the line, who
 * asked, the amount, every value, what else the action does, and why Approve is
 * not theirs. The record page and the act beside a row of a list draw the same
 * card from here, so neither can say less than the other (OWNER-APPROVER-1).
 */
import { SavedDateTimeSchema } from '@north-star/canonical-model';
import type { LineOver } from '../../canonical-model/src/approval-lines.js';
import {
  NAME_NOT_SHOWN,
  NOT_SHOWN_FOR_ROLE,
} from '../../canonical-model/src/role-reads.js';
import {
  APPROVAL_AMOUNT_HIDDEN_SENTENCE,
  APPROVAL_AMOUNT_MISSING_SENTENCE,
  APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE,
  APPROVAL_DECIDED_BEFORE_SENTENCE,
  APPROVAL_READ_CHANGE_SENTENCE,
  APPROVAL_READ_UNAVAILABLE_SENTENCE,
  APPROVAL_READ_UNDECLARED_SENTENCE,
  APPROVAL_VALUE_HIDDEN_SENTENCE,
  approvalAmountSentence,
  approvalOtherStepSentence,
  approvalReadSentence,
  type ApprovalStepTold,
  type RecordApprovalGateway,
  type RecordApprovalRequest,
} from './record-approvals.js';
import {
  APPROVAL_STEP_READ_REQUIRED_SENTENCE,
  approvalStepRefusal,
  approvalStepSentence,
  type ApprovalLinkedStep,
} from './approval-linked-step.js';
import { personFacingRefusal } from './refusal-sentences.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import type {
  RegisteredOperationDefinition,
  SemanticOperationGateway,
} from './semantic-operation-gateway.js';

type View = Pick<RequestRuntimeView, 'projections'>;
interface Surface {
  readonly surfaceRole?: string;
  readonly label?: string;
  readonly dataSourceQueryId?: string;
  readonly form?: { readonly fields?: readonly Placed[] };
  readonly fields?: readonly {
    readonly options?: readonly {
      readonly optionId: string;
      readonly label: string;
    }[];
  }[];
  readonly documentEditor?: {
    readonly headerFields?: readonly Placed[];
    readonly lineFields?: readonly { fieldId: string; label: string }[];
  };
  readonly list?: {
    readonly source?: unknown;
    readonly columns?: readonly { field?: unknown; label?: unknown }[];
  };
}
interface Placed {
  readonly fieldId?: unknown;
  readonly label?: unknown;
}
const surfacesOf = (view: View | undefined): readonly Surface[] =>
  (
    view?.projections.surface.payload as
      { readonly surfaces?: readonly Surface[] } | undefined
  )?.surfaces ?? [];

/** The label the application's own screens give each field, by field ID. */
export function approvalFieldLabels(
  view: View | undefined,
): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();
  for (const surface of surfacesOf(view))
    for (const { fieldId, label } of [
      ...(surface.form?.fields ?? []),
      ...(surface.documentEditor?.headerFields ?? []),
      // A list's own column heading is how every page names the field.
      ...(surface.list?.columns ?? []).map(({ field, label }) => ({
        fieldId: field,
        label,
      })),
    ])
      if (typeof fieldId === 'string' && typeof label === 'string')
        labels.set(fieldId, label);
  return labels;
}

/**
 * A state's readable name from its id: the Customize lifecycle member mints
 * `<ns>:state.<entity local>_<state slug>`, so
 * (`…:state.custom_visit_reserved`, `…:entity.custom_visit`) -> "Reserved".
 */
export function stateLabelFromId(
  stateId: string | null | undefined,
  entityId?: string,
): string {
  if (!stateId) return 'unknown';
  let tail = stateId.slice(stateId.lastIndexOf(':') + 1);
  tail = tail.startsWith('state.') ? tail.slice('state.'.length) : tail;
  const entity = entityId?.slice(entityId.lastIndexOf('.') + 1);
  if (entity && tail.startsWith(`${entity}_`))
    tail = tail.slice(entity.length + 1);
  const words = tail.replace(/[._-]+/gu, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** STEPS-2 (a): what the pages call a field, and each choice of one. */
export function approvalFieldWords(
  view: View | undefined,
): (id: string) => string {
  const labels = new Map(approvalFieldLabels(view));
  for (const surface of surfacesOf(view)) {
    for (const { options } of surface.fields ?? [])
      for (const { optionId, label } of options ?? [])
        labels.set(optionId, label);
    // BATCH-272: a field that only the lines of a document's form show.
    for (const { fieldId, label } of surface.documentEditor?.lineFields ?? [])
      if (!labels.has(fieldId)) labels.set(fieldId, label);
  }
  return (id) => labels.get(id) ?? stateLabelFromId(id);
}

/** A record type's name from its record page, or null where it has none. */
export function recordTypeWords(view: View, entityId: string): string | null {
  const queries = new Map(
    (
      (
        view.projections.query.payload as {
          readonly queries?: readonly {
            readonly queryId: string;
            readonly sourceEntityId: string;
          }[];
        }
      ).queries ?? []
    ).map(({ queryId, sourceEntityId }) => [queryId, sourceEntityId]),
  );
  const page = surfacesOf(view).find(
    ({ surfaceRole, dataSourceQueryId }) =>
      surfaceRole === 'record' &&
      queries.get(dataSourceQueryId ?? '') === entityId,
  );
  return page?.label?.replace(/\s+(?:detail|form|list)$/iu, '') ?? null;
}

const operationOf = (
  operations: readonly RegisteredOperationDefinition[],
  request: RecordApprovalRequest,
) => operations.find(({ operationId }) => operationId === request.operationId);

/** The action or the change, by its own name. */
export const approvalLabel = (
  operations: readonly RegisteredOperationDefinition[],
  request: RecordApprovalRequest,
): string =>
  operationOf(operations, request)?.label ??
  (request.kind === 'move' ? 'Action' : 'Record change');

/** One line of the card; `mark` is what a page tells it apart by. */
export interface ApprovalRow {
  readonly label: string;
  readonly value: string;
  readonly mark?: { readonly name: string; readonly value?: string };
}

/** The line a request is about, when it is not the record itself. */
export const approvalTargetRows = (
  request: RecordApprovalRequest,
): readonly ApprovalRow[] =>
  request.reviewedLine
    ? [
        { label: 'Line', value: request.reviewedLine.number },
        ...request.reviewedLine.references.map(({ label, value }) => ({
          label,
          value,
        })),
      ]
    : request.targetRecordId && request.targetRecordId !== request.recordId
      ? [{ label: 'Target record', value: request.targetRecordId }]
      : [];

/** An exact amount with cents and thousands, never through a float. */
export function groupedAmount(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match) return value;
  const fraction = (match[3] ?? '').replace(/0+$/u, '').padEnd(2, '0');
  return `${match[1]!}${match[2]!.replace(/\B(?=(?:\d{3})+$)/gu, ',')}.${fraction}`;
}

/** APPROVAL-STEPS-1: said instead of what a step goes by. */
export const STEP_NOT_SHOWN = 'This step goes by something you may not see.';
/** Of a request that was asked before the approval took another form. */
const STEP_OTHER_FORM =
  'Not shown: the approval goes by something else since this was asked.';
const shownValues = (
  values: readonly { readonly label: string; readonly shown: string }[] = [],
) => values.map(({ label, shown }) => `${label}: ${shown}`).join('; ');

/** Why a step is asked, or why it is not, with what it goes by. */
export function stepBecause({
  hidden,
  because,
  words,
  values,
  unknown,
  only,
}: Pick<
  ApprovalStepTold,
  'because' | 'hidden' | 'only' | 'unknown' | 'values' | 'words'
>): string {
  if (hidden) return STEP_NOT_SHOWN;
  if (because === 'always' || !words) return 'Always';
  const now = shownValues(values);
  const stays = only ? ' This yes stays when something else changes.' : '';
  switch (because) {
    case 'unknown':
      return `When ${words}. That cannot be told, so it is asked: ${(unknown ?? []).join('; ')}.`;
    case 'not':
      return `When ${words}. Now ${now}.`;
    default:
      return `When ${words}. Now ${now}.${stays}`;
  }
}

const day = (at: string | undefined) => (at ? `, ${at.slice(0, 10)}` : '');
/** Where a step stands, in words. */
export function stepStanding(step: ApprovalStepTold): string {
  const by = `${step.by ?? 'somebody'}${day(step.at)}`;
  switch (step.state) {
    case 'yes':
      return `Yes: ${by}`;
    case 'waits':
      return step.nobody
        ? 'Asked now. Nobody can answer it now'
        : `Asked now${step.deciders?.length ? `: ${step.deciders.join(' or ')}` : ''}`;
    case 'sentBack':
      return `Sent back: ${by}${step.reason ? `. ${step.reason}` : ''}`;
    case 'lapsed':
      return `The yes of ${by} no longer counts. Somebody who may approve gives it again`;
    case 'askAgain':
      return 'Has to be asked again: something it covers changed';
    case 'toAsk':
      return 'Not asked yet';
    case 'next':
      return 'Comes after the one before';
    case 'notNeeded':
      return 'Not needed';
    default:
      return '';
  }
}

/** The table of all steps, the same wherever it is told. */
export const approvalStepsTable = (steps: readonly ApprovalStepTold[]) => ({
  columns: ['Step', 'Who says yes', 'When it is asked', 'Now'],
  rows: steps.map((step) => [
    `${String(step.step)}${steps.some((one) => one !== step && one.round === step.round) ? ', at the same time as another' : ''}`,
    step.who ?? 'The owner',
    stepBecause(step),
    stepStanding(step),
  ]),
});

/* BILL-CONTROL-1: the lines of a record that are above their limit, each with
 * both figures, in the same words wherever they are told: on the record, before
 * the action that waits for them, and to whoever lets them through. */
const overFigure = (
  value: string | null,
  currency: string | null,
  unit?: string | null,
) =>
  value === null
    ? 'None'
    : `${currency ? `${currency} ` : ''}${overGrouped(value, currency !== null)}${unit ? ` ${unit.replace(/^.*[.:](?=[a-z])/u, '')}` : ''}`;

/** Exact, with thousands; an amount has its cents. */
function overGrouped(value: string, money: boolean): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!match) return value;
  const part = (match[3] ?? '').replace(/0+$/u, '');
  const cents = money ? part.padEnd(2, '0') : part;
  return `${match[1]!}${match[2]!.replace(/\B(?=(?:\d{3})+$)/gu, ',')}${cents && `.${cents}`}`;
}

/** Why a line that cannot be compared stands in the list. */
function overBecause(one: LineOver): string {
  if (one.value === null) return 'This line has no such figure yet.';
  if (one.limit === null)
    return 'It names no such record, or that record has no such figure.';
  if (one.currency !== one.theirCurrency)
    return 'The currencies differ, so they are not compared.';
  if (one.unit === undefined) return '';
  if (one.unit === null || !one.theirUnit)
    return 'A unit is missing on one side, so they are not compared.';
  return one.unit.toLowerCase() !== one.theirUnit.toLowerCase()
    ? 'Different units, so they are not compared.'
    : '';
}

export const linesNotShown = (count: number): string =>
  `You may not read what these lines are compared with, so the figures are not shown to you: ${String(count)}.`;
export const linesOverTable = (over: readonly LineOver[]) => ({
  columns: ['Line', 'What', 'Here', 'Compared with', 'There'],
  rows: over.map((one) => {
    const why = overBecause(one);
    return [
      one.line,
      `${one.what}${one.together ? ' (all lines that name the same record)' : ''}`,
      overFigure(one.value, one.currency, one.unit),
      `${one.against}${why ? `. ${why}` : ''}`,
      overFigure(one.limit, one.theirCurrency, one.theirUnit),
    ];
  }),
});
/** What a yes to this request lets through, or null where no line is over. */
export function approvalLinesOver({ amountStep }: RecordApprovalRequest): {
  readonly lead: string;
  readonly count: number;
  readonly rows?: readonly LineOver[];
} | null {
  if (amountStep?.over)
    return {
      lead: 'These lines are above what they may be. A yes lets them through as they are now:',
      count: amountStep.over.length,
      rows: amountStep.over,
    };
  return amountStep?.overCount
    ? {
        lead: 'Lines of this record are above what they may be.',
        count: amountStep.overCount,
      }
    : null;
}

/** The proposed values by field, in the words of the pages. */
export function proposedRows(
  values: Readonly<Record<string, unknown>>,
  labelOf: (fieldId: string) => string | undefined,
  resolvedDateTimes: Readonly<Record<string, unknown>> = {},
  /** What a choice is called; its ID where nothing says it. */
  wordOf: (value: string) => string = (value) => value,
): readonly ApprovalRow[] {
  return Object.entries(values).map(([field, value]) => {
    const dateTime = SavedDateTimeSchema.safeParse(
      resolvedDateTimes[field],
    ).data;
    return {
      label: labelOf(field) ?? plainField(field),
      value: dateTime
        ? `${dateTime.civil.replace('T', ' ')} ${dateTime.zone} (${dateTime.instant})`
        : typeof value === 'string'
          ? wordOf(value)
          : value === null
            ? '—'
            : JSON.stringify(value),
      mark: { name: 'data-approval-field', value: field },
    };
  });
}
const plainField = (field: string) =>
  field.split(':field.').at(-1)!.replaceAll('_', ' ');

/** Who asked, what is approved and which step it is, and every proposed value,
 * or why none is shown. */
export function approvalFactRows(
  request: RecordApprovalRequest,
  labels: ReadonlyMap<string, string>,
): readonly ApprovalRow[] {
  const values =
    request.kind === 'change' ? request.input?.patch : request.input;
  const labelOf = (field: string) =>
    request.reviewedLine?.fieldLabels?.[field] ?? labels.get(field);
  const inputs: readonly ApprovalRow[] =
    values && typeof values === 'object' && !Array.isArray(values)
      ? [
          ...proposedRows(
            values as Readonly<Record<string, unknown>>,
            labelOf,
            request.resolvedDateTimes,
          ),
          ...(request.withheldFieldIds ?? []).map((field) => ({
            label: labelOf(field) ?? plainField(field),
            value: request.hiddenFromRole?.includes(field)
              ? NOT_SHOWN_FOR_ROLE
              : NAME_NOT_SHOWN,
            mark: { name: 'data-approval-field-withheld' },
          })),
        ]
      : request.valuesHidden
        ? [
            {
              label: 'Proposed values',
              value:
                request.readRefused === 'policy'
                  ? 'Not shown: you may not read this record.'
                  : request.readRefused === 'undeclared'
                    ? 'Not shown: nobody can read this record here.'
                    : 'Not shown: this record could not be read just now.',
              mark: { name: 'data-approval-values-hidden' },
            },
          ]
        : [];
  // APPROVE-BY-AMOUNT-1: what is approved, and which of the steps this is.
  const { amountStep, amountNow } = request;
  const amount: readonly ApprovalRow[] = amountStep
    ? [
        // BILL-CONTROL-1: an approval that goes by the lines alone has none.
        ...(amountStep.amount === undefined
          ? []
          : [
              amountStep.amount === null
                ? {
                    label: 'Amount',
                    value:
                      request.amountUnread === 'missing'
                        ? 'The amount is missing.'
                        : request.amountUnread === 'otherForm'
                          ? STEP_OTHER_FORM
                          : request.amountUnread
                            ? 'Not shown: it could not be read just now.'
                            : 'Not shown: you may not see it.',
                    mark: { name: 'data-approval-amount-hidden' },
                  }
                : {
                    label: 'Amount',
                    value: `${groupedAmount(amountStep.amount)}${amountStep.currency ? ` ${amountStep.currency}` : ''}`,
                    mark: { name: 'data-approval-amount' },
                  },
            ]),
        ...(amountNow
          ? [
              {
                label: 'Changed since',
                value: `Approved at ${groupedAmount(amountStep.amount ?? '')}, now ${amountNow.amount === null ? 'without an amount' : groupedAmount(amountNow.amount)}. Ask for the approval again before a bill or an order is made from this.`,
                mark: { name: 'data-approval-amount-now' },
              },
            ]
          : []),
        // APPROVAL-STEPS-1: why this step is asked, with what it goes by.
        ...(amountStep.inOrder
          ? [
              {
                label: 'Why this is asked',
                value:
                  request.amountUnread === 'otherForm'
                    ? STEP_OTHER_FORM
                    : stepBecause({
                        ...amountStep,
                        ...(request.amountHidden
                          ? { hidden: true as const }
                          : {}),
                      }),
                mark: { name: 'data-approval-step-because' },
              },
            ]
          : []),
        ...(amountStep.of > 1
          ? [
              {
                label: 'Step',
                value: `${String(amountStep.step)} of ${String(amountStep.of)}`,
              },
            ]
          : []),
      ]
    : [];
  return [
    {
      label: 'Requested by',
      value: request.requestedByName ?? request.requestedBy,
    },
    ...amount,
    ...inputs,
  ];
}

/** STEPS-1: every step the action also does, in the order they run. */
export const approvalStepLines = (
  operations: readonly RegisteredOperationDefinition[],
  steps: readonly ApprovalLinkedStep[],
  /** The record type's name on the application's own pages. */
  typeLabel: (entityId: string) => string,
  /** STEPS-2 (a): what a field, or a choice of it, is called. */
  fieldLabel: (id: string) => string = (id) => stateLabelFromId(id),
): readonly {
  readonly access: ApprovalLinkedStep['access'];
  readonly sentence: string;
  readonly figures?: ApprovalLinkedStep['figures'];
}[] =>
  steps.map((step, at) => ({
    access: step.access,
    sentence: `${steps.length > 1 ? `Step ${String(at + 1)} of ${String(steps.length)}. ` : ''}${approvalStepSentence(
      step,
      operations,
      {
        target: typeLabel(step.targetEntityId),
        state: (stateId) => stateLabelFromId(stateId, step.targetEntityId),
        listed: steps.length > 1,
        field: fieldLabel,
      },
    )}`,
    figures: step.figures,
  }));

/** Each readable linked record's display name, under the reader's own read. */
export async function nameApprovalSteps(
  requests: readonly RecordApprovalRequest[],
  nameOf: (
    entityId: string,
    recordId: string,
    company: string,
  ) => Promise<string | null>,
): Promise<readonly RecordApprovalRequest[]> {
  return Promise.all(
    requests.map(async (request) =>
      request.linkedSteps
        ? {
            ...request,
            linkedSteps: await Promise.all(
              request.linkedSteps.map(async (step) => {
                const name =
                  step.access === 'read' && step.targetRecordId
                    ? await nameOf(
                        step.targetEntityId,
                        step.targetRecordId,
                        request.companyId ?? '',
                      )
                    : null;
                return name ? { ...step, name } : step;
              }),
            ),
          }
        : request,
    ),
  );
}

/**
 * Why this person is offered no Approve, or null. BATCH-250A (review M2): not
 * for a record they may not read; they may still say no, and the sentence says
 * who approves. `change` is what somebody can do about it, where a right is what
 * is missing.
 */
export function approvalRefusal(
  operations: readonly RegisteredOperationDefinition[],
  request: RecordApprovalRequest,
): {
  readonly for: 'amount' | 'read';
  readonly sentence: string;
  readonly change?: string;
} | null {
  type MayDecide = { readonly requesterMayDecide?: boolean };
  const operation = operationOf(operations, request);
  const requesterMayDecide =
    (operation as { readonly changeApproval?: MayDecide } | undefined)
      ?.changeApproval?.requesterMayDecide ??
    (operation?.effect as { readonly approval?: MayDecide } | undefined)
      ?.approval?.requesterMayDecide ??
    false;
  const stepRefusal = approvalStepRefusal(request.linkedSteps);
  const unseen = request.withheldFieldIds?.length
    ? APPROVAL_VALUE_HIDDEN_SENTENCE
    : null;
  // APPROVE-BY-AMOUNT-1: why this person cannot say yes to the amount.
  const amount =
    approvalAmountSentence(request) ?? approvalOtherStepSentence(request);
  // READ-SCOPE-1 with APPROVE-BY-AMOUNT-1: a value this person may not see is
  // said first; the sentence about the amount would tell of it.
  if (amount && !request.valuesHidden && !unseen)
    return { for: 'amount', sentence: amount };
  if (!request.valuesHidden && !stepRefusal && !unseen) return null;
  // READ-RIGHT-1: only where a right is what is missing, on a waiting request.
  const missing =
    request.status === 'PENDING' &&
    (request.valuesHidden
      ? request.readRefused === 'policy'
      : request.linkedSteps?.some(({ access }) => access === 'policy'));
  return {
    for: 'read',
    sentence:
      stepRefusal ??
      unseen ??
      approvalReadSentence(request, requesterMayDecide),
    ...(missing && { change: APPROVAL_READ_CHANGE_SENTENCE }),
  };
}

/** What the engine's answer to a yes or a no says, in words. */
export const APPROVAL_OUTCOMES: Readonly<
  Record<Awaited<ReturnType<RecordApprovalGateway['decide']>>, string>
> = {
  decided: 'Decision recorded.',
  nextStep:
    'Your approval is saved. This amount also needs the next approver, who finds the request in their own list now.',
  stale:
    'The record, or the application itself, changed after the request was made, so it cannot be approved any more. Send it back; whoever asked can ask again.',
  selfRefused: 'Another authorized person must decide this request.',
  alreadyDecided: 'This request already has a decision.',
  notDecidable: 'This request is no longer available to you.',
  readRequired:
    'You may not read this record, so you cannot approve this request. Someone who may read the record approves it.',
  valueHidden: APPROVAL_VALUE_HIDDEN_SENTENCE,
  readUnavailable: APPROVAL_READ_UNAVAILABLE_SENTENCE,
  readUndeclared: APPROVAL_READ_UNDECLARED_SENTENCE,
  linkedReadRequired: APPROVAL_STEP_READ_REQUIRED_SENTENCE,
  earlierStep:
    'An earlier step of this approval no longer counts. It is replaced first, on the record.',
  sameDecider: APPROVAL_DECIDED_BEFORE_SENTENCE,
  amountReadRequired: APPROVAL_AMOUNT_HIDDEN_SENTENCE,
  amountMissing: APPROVAL_AMOUNT_MISSING_SENTENCE,
  amountUnavailable: APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE,
};

/** Why the change itself cannot be made as the record is now. */
export function changeRefusal(error: unknown): string | null {
  const { details, code } = (error ?? {}) as {
    readonly code?: unknown;
    readonly details?: { readonly receivedBefore?: unknown };
  };
  return code === 'RECEIPT_QUANTITY_OUT_OF_BOUNDS' &&
    typeof details?.receivedBefore === 'string'
    ? `This line has already received ${details.receivedBefore}. The ordered quantity cannot be lower. Say no to this request to clear it.`
    : (personFacingRefusal(error)?.sentence ?? null);
}

/**
 * BOOKING-EDGES-1: whoever is asked to approve a move reads the warning the
 * owner put on it, for a record they may read. Nothing said is not a "yes":
 * a warning that could not be worked out is said as that.
 */
export async function recordApprovalWarnings(
  view: RequestRuntimeView,
  requests: readonly RecordApprovalRequest[],
  gateway: Pick<
    SemanticOperationGateway,
    'previewMoveWarnings' | 'previewMoveStop'
  >,
): Promise<ReadonlyMap<string, string>> {
  type OperationView = Parameters<typeof gateway.previewMoveWarnings>[0];
  const found = new Map<string, string>();
  for (const request of requests) {
    if (
      request.kind !== 'move' ||
      request.valuesHidden ||
      request.status !== 'PENDING'
    )
      continue;
    const asked = [
      view as OperationView,
      request.operationId,
      request.recordId,
      request.companyId,
    ] as const;
    // SELL-HOME-1: what a yes could not bring about is said in its place.
    const said = await (
      request.companyId
        ? gateway.previewMoveStop(
            view as OperationView,
            request.operationId,
            request.recordId,
            request.companyId,
            'nobodyHas',
          )
        : Promise.resolve(null)
    )
      .then(async (stop) =>
        stop ? [stop] : gateway.previewMoveWarnings(...asked),
      )
      .catch(() => [
        'What the business wants looked at before this could not be read just now.',
      ]);
    if (said.length) found.set(request.approvalId, said.join(' '));
  }
  return found;
}
