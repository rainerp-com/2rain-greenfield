/**
 * BULK-1: what the AI writes for a change to many records, turned into what a
 * list and the engine take (`bulk-change.ts`), and what it is told of a job.
 *
 * The AI says it once: the operation, which records, what they get. It never
 * lists them, so the model is asked as often for thirty records as for thirty
 * thousand. The shorter words here are spellings of the languages that a list
 * and a calculated field have; they add nothing to them.
 */
import { bulkStays } from '../../canonical-model/src/bulk-change.js';
import type {
  BoundCondition,
  Condition,
  ConditionOperand,
  ConditionOperator,
} from '../../canonical-model/src/condition.js';
import { VALIDATION_NODE_VERSION } from '../../canonical-model/src/formula-validation.js';
import type {
  BulkJob,
  BulkPreview,
  BulkReason,
  BulkRecord,
} from '../../postgres-provider/src/bulk-jobs.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import { localName } from './catalog.js';

type Bag = Record<string, ImmutableJsonValue>;
const isBag = (value: unknown): value is Bag =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What the AI wrote cannot be read; the words say how it is written. */
export class BulkWordsError extends Error {
  override readonly name = 'BulkWordsError';
}

const COMPARES: Readonly<Record<string, ConditionOperator>> = {
  equal: 'equal',
  notEqual: 'notEqual',
  lessThan: 'lessThan',
  atMost: 'lessThanOrEqual',
  moreThan: 'greaterThan',
  atLeast: 'greaterThanOrEqual',
};
const v6 = { schemaVersion: VALIDATION_NODE_VERSION } as const;

/**
 * `[{"fieldId","is","value"}]`, all of them true: the list's own conditions.
 * `kindOf` says what a field is; without it the field is not one of the list.
 */
export function bulkConditions(
  asked: ImmutableJsonValue,
  field: (name: string) => { fieldId: string; fieldKind: string } | undefined,
): BoundCondition {
  if (!Array.isArray(asked) || asked.length === 0)
    throw new BulkWordsError(
      'conditions is a list of {"fieldId","is","value"}',
    );
  const terms = asked.map((one): Condition => {
    const found =
      isBag(one) && typeof one.fieldId === 'string'
        ? field(one.fieldId)
        : undefined;
    if (!isBag(one) || !found)
      throw new BulkWordsError(
        `a condition is asked of a field that the list shows: ${JSON.stringify(one)}`,
      );
    const operand: ConditionOperand = {
      ...v6,
      kind: 'field',
      fieldId: found.fieldId,
      select: 'value',
    };
    const filled: Condition = { ...v6, kind: 'required', operand };
    if (one.is === 'filled') return filled;
    if (one.is === 'empty') return { ...v6, kind: 'not', term: filled };
    const operator =
      typeof one.is === 'string' && Object.hasOwn(COMPARES, one.is)
        ? COMPARES[one.is]
        : undefined;
    if (!operator)
      throw new BulkWordsError(
        `is: one of ${[...Object.keys(COMPARES), 'filled', 'empty'].join(', ')}`,
      );
    return {
      ...v6,
      kind: 'comparison',
      operator,
      left: operand,
      right: comparedWith(one.value, found.fieldKind),
    };
  });
  return {
    where: terms.length === 1 ? terms[0]! : { ...v6, kind: 'all', terms },
  };
}

function comparedWith(
  value: ImmutableJsonValue | undefined,
  kind: string,
): ConditionOperand {
  if (isBag(value) && Number.isInteger(value.today))
    return { ...v6, kind: 'today', of: 'day', add: Number(value.today) };
  const text = typeof value === 'number' ? String(value) : value;
  const literal = (
    scalar: Extract<ConditionOperand, { kind: 'literal' }>['scalar'],
  ): ConditionOperand => ({ ...v6, kind: 'literal', scalar });
  if (typeof text === 'boolean')
    return literal({ kind: 'boolean', value: text });
  if (typeof text !== 'string')
    throw new BulkWordsError(
      'the value of a condition is a text, a number, yes or no, or {"today": days}',
    );
  switch (kind) {
    case 'integerFieldType':
      return literal({ kind: 'integer', value: text });
    case 'exactDecimalFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
      return literal({
        kind: 'decimal',
        value: text.includes('.') ? text.replace(/\.?0+$/u, '') : text,
        precision: 38,
        scale: 18,
        currency: null,
        unit: null,
      });
    case 'dateFieldType':
    case 'dateTimeFieldType':
      return literal({ kind: 'date', value: text.slice(0, 10) });
    default:
      return literal({ kind: 'text', value: text });
  }
}

/** Two conditions that both have to hold. */
export const bothConditions = (
  left: BoundCondition | undefined,
  right: BoundCondition | undefined,
): BoundCondition | undefined =>
  left && right
    ? {
        ...left,
        ...right,
        where: { ...v6, kind: 'all', terms: [left.where, right.where] },
      }
    : (left ?? right);

/**
 * Field ids inside an expression are spelled out, as everywhere else; what
 * stands as a bare number becomes the literal it is.
 */
export function bulkTerm(
  term: ImmutableJsonValue,
  fieldId: (name: string) => string | undefined,
): ImmutableJsonValue {
  if (typeof term === 'number' || typeof term === 'string') {
    const text = String(term);
    const known = typeof term === 'string' ? fieldId(term) : undefined;
    return known
      ? { kind: 'field', fieldId: known }
      : {
          kind: 'decimalLiteral',
          value: text.includes('.') ? text.replace(/\.?0+$/u, '') : text,
        };
  }
  if (Array.isArray(term)) return term.map((one) => bulkTerm(one, fieldId));
  if (!isBag(term)) return term;
  if (term.kind === 'field')
    return {
      ...term,
      fieldId: fieldId(String(term.fieldId)) ?? String(term.fieldId),
    };
  const terms = new Set([
    ...['left', 'right', 'from', 'to', 'amount', 'operand'],
    ...['then', 'else', 'when', 'terms'],
  ]);
  return Object.fromEntries(
    Object.entries(term).map(([key, value]) => [
      key,
      terms.has(key) ? bulkTerm(value, fieldId) : value,
    ]),
  );
}

const shown = (value: ImmutableJsonValue | undefined): string =>
  value === null || value === undefined
    ? 'empty'
    : typeof value === 'object'
      ? 'civil' in value
        ? String(value.civil).slice(0, 16).replace('T', ' ')
        : JSON.stringify(value)
      : /^[a-z][a-z0-9.]*:/u.test(String(value))
        ? localName(String(value)).replaceAll('_', ' ')
        : // An amount keeps its cents; what a wider field adds is left out.
          String(value).replace(/^(-?\d+\.\d\d\d*?)0+$/u, '$1');

/** What a plan keeps of a job. What it is to do stays with the job, where it
 * cannot be changed; ten thousand ticked rows do not go along with a chat. */
export type PlannedBulk = Omit<BulkPreview, 'job'> & {
  readonly job: Omit<BulkJob, 'description'>;
};

/** A few records, each with its old and its new values. */
export const bulkExamples = (
  records: readonly BulkRecord[],
): ImmutableJsonValue =>
  records.map(({ recordId, label, before, after }) => ({
    record: label ?? recordId,
    changes: Object.fromEntries(
      Object.entries(after).map(([fieldId, value]) => [
        localName(fieldId),
        {
          from: Object.hasOwn(before, fieldId)
            ? shown(before[fieldId])
            : 'not shown',
          to: shown(value),
        },
      ]),
    ),
  }));

export const bulkLeft = (left: readonly BulkReason[]): ImmutableJsonValue =>
  left.map(({ count, why, state }) => ({ count, state, why }));

/** The table on the card that asks for the one yes. */
export function bulkReview({ examples }: Pick<BulkPreview, 'examples'>): {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
} {
  return {
    columns: ['For example', 'Now', 'Then'],
    rows: examples.map(({ recordId, label, before, after }) => {
      const each = (bag: BulkRecord['after']) =>
        Object.keys(after)
          .map(
            (fieldId) =>
              `${localName(fieldId).replaceAll('_', ' ')}: ${shown(bag[fieldId])}`,
          )
          .join(', ');
      return [label ?? recordId, each(before), each(after)];
    }),
  };
}

const count = (n: number) => n.toLocaleString('en-US');

/** What the one yes covers, in a sentence. */
export function bulkSentence(
  { job, left, amounts, stays }: PlannedBulk,
  noun: string,
): string {
  const change = job.total - job.skipped;
  const moves = Object.entries(amounts ?? {})
    .map(([currency, total]) => `${currency} ${total}`)
    .join(' and ');
  return [
    `${job.undoOf ? 'puts back' : job.restOf ? 'goes on with what an earlier job did not do, as a job of its own that counts again where your company adds amounts up, and changes' : 'changes'} ${count(change)} of ${count(job.total)}: ${noun}${moves ? `, together ${moves}` : ''}`,
    ...(left.length > 0
      ? [
          `Left out: ${left.map(({ count: n, why }) => `${count(n)} (${why ?? 'no reason given'})`).join(' ')}`,
        ]
      : []),
    ...(stays > 0 ? [`Of the job before, ${bulkStays(stays)}`] : []),
  ].join('. ');
}

/** How far a job is, for the AI and for whoever reads its answer. */
export function bulkStanding(
  job: BulkJob,
  left: readonly BulkReason[],
  notDone: readonly BulkRecord[],
): ImmutableJsonValue {
  const over = job.done + job.skipped + job.failed;
  return {
    job: job.jobId,
    state: job.state,
    progress: `${count(over)} of ${count(job.total)}`,
    done: job.done,
    leftAsTheyAre: job.skipped,
    failed: job.failed,
    ...(job.why
      ? {
          waitsBecause:
            job.why === 'noRight'
              ? 'the person no longer had the right to do this'
              : job.why === 'changed'
                ? 'the system was changed since the preview, so it cannot go on as it is'
                : job.why === 'limit'
                  ? 'the company has set the AI a limit since; do not try another way round: an owner lifts it and it goes on, or the person says yes to the rest'
                  : job.why === 'owner'
                    ? 'an owner of the business stopped it'
                    : job.why === 'waited'
                      ? 'it was paused for 90 days, so it was stopped'
                      : job.why === 'left'
                        ? 'for a time the person did not work in this company'
                        : job.why,
        }
      : {}),
    // What was done matches the same words as before.
    ...((job.state === 'stopped' && job.rest > 0) ||
    (job.state === 'paused' && job.why !== null)
      ? {
          notDoneYet: job.total - job.done - job.skipped,
          ways: `Two ways on, and the person chooses: {"job": "${job.jobId}", "turn": "rest"} plans the records whose turn did not come or that could not be changed, with a preview and a yes of its own${job.skipped > 0 ? ` (${bulkStays(job.skipped)} Say so)` : ''}; {"job": "${job.jobId}", "turn": "undo"} plans to put back what it did. Never select its records again: what was done would be changed a second time.`,
        }
      : {}),
    ...(left.length > 0 ? { reasons: bulkLeft(left) } : {}),
    ...(notDone.length > 0
      ? {
          notDone: notDone.map(({ label, recordId, why }) => ({
            record: label ?? recordId,
            why,
          })),
        }
      : {}),
    ...(job.state === 'running'
      ? {
          next: `It runs on by itself. Tell the person how far it is, and that it can be paused, stopped or undone. Only if something else has to wait for its end, call erp_verify with verificationScope "finished".`,
        }
      : {}),
  };
}
