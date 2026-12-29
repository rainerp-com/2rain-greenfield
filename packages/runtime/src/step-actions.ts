/**
 * STEPS-1 (c): the engine actions of a list. Each runs through the ordinary
 * door of the operation its own button starts -- its permission decision, its
 * checks, its receipt -- inside the one transaction of the action that
 * carries the list, so all of it is committed or none. This file says what
 * such a step sends, how its refusal is told, and how its words join.
 */
import { createHash } from 'node:crypto';

import type {
  CompiledLinkedStep,
  IssuedPart,
  LinkedStepRefusal,
  ReviewedLinkedAction,
} from '../../canonical-model/src/linked-step.js';
import {
  ISSUED_PARTS,
  linkableAction,
} from '../../canonical-model/src/linked-step.js';
import type { StepActionKind } from '../../canonical-model/src/step-catalog.js';
import { sayFor, storedPressNotes, type PressSentence } from './press-notes.js';
import {
  operationFaultOf,
  passingCauseOf,
  type PassingCause,
} from './operation-fault.js';
import type { ImmutableJsonValue } from './request-runtime-view.js';

/** The refusal of a list, whichever step raised it: everything is undone. */
export class StepActionRefusal extends Error {
  override readonly name = 'LinkedStepRefusalError';
  readonly code = 'MODULE_LINKED_STEP_REFUSED' as const;
  readonly details: Readonly<Record<string, string>>;
  /** LOST-UNIT-2: every action an undo would do, once they are known. */
  needs?: readonly string[];
  constructor(
    readonly reason: LinkedStepRefusal,
    step: Pick<CompiledLinkedStep, 'stepId' | 'operationId'>,
    /** The engine's own error, for the page to put in its words. */
    override readonly cause?: unknown,
  ) {
    super(`linkedStep.${reason}`);
    const passing = reason === 'tryAgain' ? passingCauseOf(cause) : null;
    this.details = Object.freeze({
      reason,
      stepId: step.stepId,
      operationId: step.operationId,
      ...(cause instanceof StepOutcomeChanged
        ? { message: cause.message }
        : {}),
      ...(passing ? { passing } : {}),
    });
  }
}

/**
 * LOST-SAYS-1: the true reason why a list stopped that may be tried again, or
 * null where something changed: that keeps the words of its page. The list is
 * one commit, so nothing of it was done.
 */
export const passingWords = (
  cause: PassingCause | null | undefined,
): string | null =>
  cause === 'time'
    ? 'This took too long, so nothing was done; try again.'
    : cause === 'busy'
      ? 'Somebody else is working on the same records at this moment, so nothing was done; try again.'
      : cause === 'other'
        ? 'This could not be finished just now, so nothing was done; try again.'
        : null;
/** What a refused list says of that, whichever side raised it. */
export const refusedPassing = (error: unknown): PassingCause | null => {
  const { passing } =
    (error as { details?: { passing?: unknown } } | null)?.details ?? {};
  return passing === 'time' || passing === 'busy' || passing === 'other'
    ? passing
    : null;
};

/** STEPS-2: what a step drafts or posts is no longer what the person read. */
export class StepOutcomeChanged extends Error {
  override readonly name = 'StepOutcomeChanged';
  constructor(
    label: string,
    figures?: StepFigures,
    /** Which part of an issued invoice moved, when the review can tell. */
    moved: readonly IssuedPart[] = [],
  ) {
    super(
      figures
        ? `What “${label}” would post changed since you read it, so nothing was done. ${moved.length ? `${movedParts(moved, figures.issued?.supplier)} ` : ''}Now: ${[figures.summary, issuedWords(figures)].filter(Boolean).join(' ')} Read it again below and confirm again.`
        : `What “${label}” would draft changed since you read it, so nothing was done. Read it again below and confirm again.`,
    );
  }
}

export const actionSteps = (
  steps: readonly CompiledLinkedStep[],
): readonly CompiledLinkedStep[] =>
  steps.filter(({ operationKind }) => operationKind === 'action');

/**
 * The request one step of a list writes under: the same press and step give
 * the same one, two steps never do. An automation then hears each of two
 * steps that do one action, and the list's own request stays the press's.
 */
export function stepRequestId(pressKey: string, stepId: string): string {
  const hex = createHash('sha256')
    .update(`northstar.step-request/v1:${pressKey}:${stepId}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** The key of a commit a person confirmed at once, or of one step of it. */
export function attemptIdOf(keys: readonly string[]): string {
  const hex = createHash('sha256')
    .update(`northstar.confirmed-steps/v1:${keys.join(':')}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** The key under which a step's own receipt stands, from the press's. */
export const stepRequestKey = (pressKey: string, stepId: string): string =>
  attemptIdOf([pressKey, stepId]);

/** Which entry of the catalogue a pinned action step is. */
export function actionKind(
  step: CompiledLinkedStep,
  operations: readonly unknown[],
  documentGenerations: unknown,
): StepActionKind | null {
  return (
    step.acts ??
    linkableAction(
      { operations, documentGenerations } as unknown as Parameters<
        typeof linkableAction
      >[0],
      step.operationId,
      step.targetEntityId,
    )?.kind ??
    null
  );
}

/**
 * What the step's button would send: the record, never a value of the
 * person's. A question the button asks is answered as when it is left empty,
 * which the review says before the yes.
 */
export function actionInput(
  kind: StepActionKind,
  reviewed: ReviewedLinkedAction,
  revision: number | null,
  step: Pick<CompiledLinkedStep, 'setField'> = {},
): Record<string, ImmutableJsonValue> | null {
  const recordId = reviewed.targetRecordId;
  switch (kind) {
    case 'setField':
      // The value is the one the person read, bound by the reviewed token.
      return revision === null || !step.setField || reviewed.value === undefined
        ? null
        : {
            recordId,
            expectedRevision: revision,
            patch: { [step.setField.fieldId]: reviewed.value },
          };
    case 'makeSlip':
    case 'clockIn':
      return { recordId };
    case 'clockOut':
      // Not clocked in here: the engine is asked with an entry that is not
      // there, so its own words would be "not yours"; the step says so first.
      return reviewed.entryId && reviewed.entryRevision
        ? {
            recordId,
            arguments: {
              entryId: reviewed.entryId,
              entryRevision: reviewed.entryRevision,
            },
          }
        : null;
    case 'takeStock':
    case 'issueBill':
    case 'moveGoods':
      // Its input is its button's own review, of the record a step made.
      return null;
    case 'endLost':
    case 'collect':
    case 'moveBooked':
    case 'addLine':
    case 'takeBack':
    case 'copyDay':
      // LOST-UNIT-1B: worked out in the list's own transaction (`pressStep`).
      return null;
    case 'makeRecord':
    case 'billLines':
    case 'billTime':
    case 'moveMade':
      return revision === null
        ? null
        : { recordId, expectedRevision: revision };
  }
}

/** STEPS-2 (a): whether what a person read is still what the design says. A day
 * was fixed when they read it; a value the owner chose is that value. */
export const reviewedValueStands = (
  step: Pick<CompiledLinkedStep, 'setField' | 'acts'>,
  value: string | boolean | undefined,
): boolean =>
  step.setField === undefined
    ? // LOST-UNIT-1B: the moment a booking ends, as the person read it.
      step.acts === 'endLost'
      ? typeof value === 'string' && value.length > 0
      : value === undefined
    : // BILL-FIRST-1: worked out again at the yes, and bound by its digest.
      step.setField.value.kind === 'field'
      ? value === undefined || typeof value === 'string'
      : step.setField.value.kind === 'today'
        ? typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value)
        : value === step.setField.value.value;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const sentencesOf = (
  result: ImmutableJsonValue | undefined,
): readonly PressSentence[] => {
  if (!isRecord(result) || !Array.isArray(result.notes)) return [];
  const reads = Array.isArray(result.noteReads) ? result.noteReads : [];
  return result.notes.flatMap((text, at) =>
    typeof text === 'string'
      ? [
          {
            text,
            plain: String((reads[at] as { plain?: unknown })?.plain ?? text),
            about: ((reads[at] as { about?: readonly string[] })?.about ??
              []) as readonly string[],
          },
        ]
      : [],
  );
};

/** LOST-SAYS-1: the record types that stored notes tell about, and those notes
 * as one who may read these types reads them; anybody else reads the plain ones. */
export const notesAbout = (result: ImmutableJsonValue | undefined) =>
  sentencesOf(result).flatMap(({ about }) => about);
export const notesFor = (
  result: ImmutableJsonValue,
  readable: ReadonlySet<string>,
): ImmutableJsonValue =>
  isRecord(result) && notesAbout(result).length
    ? ({
        ...result,
        ...storedPressNotes(sayFor(sentencesOf(result), readable)),
      } as unknown as ImmutableJsonValue)
    : result;
/** A press that was sent again and no longer stands: that is said first. */
export const withTakenBack = (
  result: ImmutableJsonValue,
  takenBack: string | undefined,
): ImmutableJsonValue =>
  takenBack === undefined
    ? result
    : ({
        ...storedPressNotes([
          { text: takenBack, plain: takenBack, about: [] },
          ...sentencesOf(result),
        ]),
        takenBack: true,
      } as unknown as ImmutableJsonValue);

/** What the page says after the list: each action by name, then its notes. */
export function joinedStepNotes(
  own: ImmutableJsonValue | undefined,
  actions: readonly {
    readonly label: string;
    readonly result: ImmutableJsonValue | undefined;
  }[],
): ImmutableJsonValue {
  return storedPressNotes([
    ...sentencesOf(own),
    ...actions.flatMap(({ label, result }) => {
      const text =
        isRecord(result) && result.drafted === 0
          ? `“${label}” was done with it: nothing new was drafted.`
          : `“${label}” was done with it.`;
      return [{ text, plain: text, about: [] }, ...sentencesOf(result)];
    }),
  ]) as unknown as ImmutableJsonValue;
}

/** STEPS-2 (c): what the person may read of the invoice a list issues, beside
 * its figures, as it stands just before Issue. Absent: the type has none. */
export interface IssuedInvoice {
  /** Its name under the reader's own right, or that they cannot open it. */
  readonly customer: string;
  readonly customerRecord: {
    readonly entityId: string;
    readonly recordId: string;
  };
  readonly documentDate?: string | null;
  readonly dueDate?: string | null;
  /** BILL-FIRST-1: a supplier's bill: the money goes the other way. */
  readonly supplier?: true;
}

/** The lines of a draft as the asker's own page drew them, for the approver. */
export interface StepDraftLines {
  readonly tables: readonly {
    readonly title: string;
    readonly columns: readonly string[];
    readonly rows: readonly (readonly string[])[];
    /** Lines that are not shown because there are too many. */
    readonly more?: number;
  }[];
  /** The reads they were drawn with; the approver needs the same. */
  readonly queryIds: readonly string[];
}

/** STEPS-2 (b), (c): what the button of a posting step shows before its yes. */
export interface StepFigures {
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
  /** STEPS-2 (c): only of an issued invoice. */
  readonly issued?: IssuedInvoice;
  readonly lines?: StepDraftLines;
  /** The company's day they were worked out on; they hold for that day. */
  readonly day?: string | null;
  /** LOST-SAYS-1: `OperationReview.lineCells`. */
  readonly lineCells?: {
    readonly fieldId: string;
    readonly values: Readonly<Record<string, string>>;
  };
}

/** STEPS-2 (c): a date the person's own read withholds from them. */
export const DATE_NOT_SHOWN = 'not shown to you';

/** CUSTOMER-TERMS-1: the draft has no due date yet where Issue works it out:
 * then the one it is about to store, as its own review has it. */
export function withDueDate(
  issued: IssuedInvoice,
  input: unknown,
): IssuedInvoice {
  const given = (input as { arguments?: { dueDate?: unknown } } | undefined)
    ?.arguments?.dueDate;
  return typeof given === 'string' && issued.dueDate !== DATE_NOT_SHOWN
    ? { ...issued, dueDate: given }
    : issued;
}

/**
 * STEPS-2 (c): for whom, dated when and due when: the same words for the
 * person who confirms and the one who approves. A total alone does not say
 * into which month it is posted.
 */
export function issuedWords({
  issued,
  day,
}: Pick<StepFigures, 'issued' | 'day'>): string {
  if (!issued) return '';
  const { customer, documentDate, dueDate, supplier } = issued;
  const iso = (value: string | null | undefined): value is string =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value);
  const said = [`${supplier ? 'Supplier' : 'Customer'}: ${customer}.`];
  if (documentDate !== undefined)
    said.push(
      documentDate === null
        ? 'It has no document date.'
        : `Document date: ${documentDate}.`,
    );
  // A type without a due date says so too: nobody then expects one.
  said.push(dueDate ? `Due date: ${dueDate}.` : 'No due date.');
  if (day && iso(documentDate) && documentDate !== day)
    said.push(
      documentDate.slice(0, 7) === day.slice(0, 7)
        ? `Its document date is ${documentDate < day ? 'before' : 'after'} ${day}, the day this was worked out.`
        : `Its document date is ${documentDate < day ? 'before' : 'after'} ${day}, the day this was worked out, and in another month: it counts in ${documentDate.slice(0, 7)}, not in ${day.slice(0, 7)}.`,
    );
  if (day && iso(dueDate) && dueDate < day)
    said.push('It is already overdue: that due date has passed.');
  return said.join(' ');
}

const PART_WORDS: Readonly<Record<IssuedPart, string>> = {
  customer: 'the customer',
  documentDate: 'the document date',
  dueDate: 'the due date',
  total: 'the total',
  accounts: 'the accounts or their amounts',
  day: 'the day in the company',
};
const movedParts = (moved: readonly IssuedPart[], supplier?: true) =>
  `What changed: ${moved.map((part) => (part === 'customer' && supplier ? 'the supplier' : PART_WORDS[part])).join(', ')}.`;

/** STEPS-2 (c): one short digest for each thing told of an issued invoice. */
export function issuedParts(
  figures: StepFigures,
): Partial<Record<IssuedPart, string>> {
  const { issued } = figures;
  if (!issued) return {};
  const told: Record<IssuedPart, unknown> = {
    customer: [issued.customer, issued.customerRecord.recordId],
    documentDate: issued.documentDate ?? null,
    dueDate: issued.dueDate ?? null,
    total: figures.summary,
    accounts: [figures.columns, figures.rows],
    day: figures.day ?? null,
  };
  return Object.fromEntries(
    ISSUED_PARTS.map((part) => [
      part,
      createHash('sha256')
        .update(JSON.stringify([part, told[part]]))
        .digest('hex')
        .slice(0, 12),
    ]),
  );
}

/** Which of them are no longer what the person read. */
export function issuedPartsMoved(
  read: Partial<Record<IssuedPart, string>> | undefined,
  figures: StepFigures | undefined,
): readonly IssuedPart[] {
  if (!read || !figures) return [];
  const now = issuedParts(figures);
  return ISSUED_PARTS.filter((part) => read[part] !== now[part]);
}

/**
 * STEPS-2 (b), (c): the digest a yes binds of what a step posts: everything the
 * person read -- total, tax, accounts, parts, places, quantities, values -- the
 * company's day, and what then stands in the posted record. Left out is only
 * what no one can know before: the moment, and the number the press gives.
 */
export function figuresDigest(
  figures: StepFigures,
  day: string | null,
  posted: string,
): string {
  const { summary, columns, rows, issued } = figures;
  return createHash('sha256')
    .update(
      JSON.stringify([
        summary.replace(
          /\d{1,2} \p{L}+ \d{4}, \d{2}:\d{2}(?: UTC)?/gu,
          'at the press',
        ),
        columns,
        // The rows of what the list itself made stand in the order of their
        // new record IDs, which is another one at the press.
        rows.map((row) => JSON.stringify(row)).sort(),
        day,
        posted,
        // STEPS-2 (c): the dates and the customer stand in `posted` too; the
        // customer's name, as it was read, only here.
        ...(issued
          ? [[issued.customer, issued.documentDate, issued.dueDate]]
          : []),
      ]),
    )
    .digest('hex');
}

/** STEPS-2: a step has nothing to post, or more than one record: in words. */
export class StepNothingToPost extends Error {
  override readonly name = 'StepNothingToPost';
}

export function nothingToPost(kind: StepActionKind, made: number): Error {
  return new StepNothingToPost(
    kind === 'setField' || kind === 'copyDay'
      ? made
        ? 'More than one record was made, and a step sets a field of only one. Set it by hand on each.'
        : 'There is no record to set a field of: nothing was made.'
      : kind === 'moveGoods' || kind === 'moveMade' || kind === 'makeRecord'
        ? made
          ? 'More than one was made, and a step takes only one. Do them one by one instead.'
          : 'There is nothing to go on with: no record was made.'
        : kind === 'takeStock'
          ? made
            ? 'More than one slip was made, and a step takes only one. Take them one by one instead.'
            : 'There is no slip to take: nothing is left to be taken.'
          : made
            ? 'More than one invoice was drafted, and a step issues only one. Issue them one by one instead.'
            : 'There is no invoice to issue: nothing was billed.',
  );
}

/** A fault that passes (another person's locks, a lost connection): try again. */
export const isPassingFault = (error: unknown): boolean =>
  operationFaultOf(error) === 'passing';
