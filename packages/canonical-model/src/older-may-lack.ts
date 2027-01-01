/**
 * CHANGE-MUST: a field or a link that records in use may have nothing in, and
 * that is a must from today on. It stays one that MAY be empty (`presence:
 * 'optional'`, `required: false`), so whoever reads "required" as "every record
 * has it" is right without knowing of this. Only who ASKS a new record for
 * something has one more question, `mustBeGiven`, and asks it here.
 */
import { z } from 'zod';

/** What is asked of a record that was there before: nothing, or the value as
 * soon as somebody edits it (an action or an archive is no edit). */
export const OLDER_RECORDS = ['newOnly', 'whenEdited'] as const;
export type OlderRecords = (typeof OLDER_RECORDS)[number];

/** The mark in the design. */
export const olderMayLack = {
  olderMayLack: z.enum(OLDER_RECORDS).optional(),
};
/** The same said by a person, beside `required: true` on a box or a link. */
export const olderRecords = {
  olderRecords: z
    .enum(OLDER_RECORDS)
    .optional()
    .describe(
      'Only with required true, on a box or link of records that are there already and may lack it: newOnly asks new records only, whenEdited asks an older one too when somebody next edits it. Leave out on a new record type.',
    ),
};
/** A runtime below this rung would let a new record go without what is asked.
 * Provisional: renumbered at merge. */
export const OLDER_MAY_LACK_OPERATION_READER = 428;

/** A field or a link of a design, as far as this asks it. */
export interface Asked {
  readonly presence?: unknown;
  readonly required?: unknown;
  readonly olderMayLack?: unknown;
}

/** Whether a new record is asked for it. For "does every record have it" ask
 * `presence` or `required` itself: with the mark the answer is no. */
export const mustBeGiven = (one: Asked | null | undefined): boolean =>
  one?.presence === 'required' ||
  one?.required === true ||
  one?.olderMayLack !== undefined;

/** Whether the design has the mark anywhere. */
export const declaresOlderMayLack = (revision: unknown): boolean => {
  const design = revision as {
    readonly fields?: readonly Asked[];
    readonly relations?: readonly Asked[];
  } | null;
  return [...(design?.fields ?? []), ...(design?.relations ?? [])].some(
    (one) => one.olderMayLack !== undefined,
  );
};

/** What something else fills in from today is asked of nobody. */
export function askedOfNobody(one: Record<string, unknown>): void {
  if (one.presence === 'required') one.presence = 'optional';
  if (one.required === true) one.required = false;
  delete one.olderMayLack;
}

/** Whether the design says "every record has it" of a box or a link. */
export const everyHas = (one: Asked): boolean =>
  one.presence === 'required' || one.required === true;
const TABLES = [
  ['fields', 'fieldId'],
  ['relations', 'relationId'],
] as const;
type Rows = Record<string, unknown>[];
function mark(one: Record<string, unknown>, answer: unknown): void {
  if (one.presence === undefined) one.required = false;
  else
    Object.assign(one, { presence: 'optional', defaultSemantics: 'nullable' });
  one.olderMayLack = answer;
}
/**
 * CHANGE-JOIN-1: what was said about the records of before stands on the box or
 * the link of the live design. The recorded change may say only that it is a
 * must, so wherever a design is made again the answer is carried over, for as
 * long as the change is a must there. One that says its own answer keeps it.
 */
export function carryOlder(
  design: Record<string, unknown>,
  live: Record<string, unknown>,
): void {
  for (const [table, key] of TABLES) {
    const marked = new Map(
      ((live[table] ?? []) as Rows).flatMap((one) =>
        one.olderMayLack === undefined ? [] : [[one[key], one.olderMayLack]],
      ),
    );
    if (marked.size)
      for (const one of (design[table] ?? []) as Rows)
        if (everyHas(one) && marked.has(one[key]))
          mark(one, marked.get(one[key]));
  }
}

/** What a person said, as the design says it: a must with the word is one that
 * older records may lack, and stays one that may be empty. */
export const asDeclared = (said: {
  readonly required?: boolean | undefined;
  readonly olderRecords?: OlderRecords | undefined;
}): {
  readonly required: boolean;
  readonly mark: { readonly olderMayLack?: OlderRecords };
} =>
  said.required && said.olderRecords
    ? { required: false, mark: { olderMayLack: said.olderRecords } }
    : { required: said.required === true, mark: {} };

/**
 * What holds for the records that are there, of these boxes and links, by their
 * IDs, written into a design: they may lack it, or every one of them has it,
 * which the go-live counts.
 */
export function answerOlder(
  design: Record<string, unknown>,
  answer: OlderRecords | 'every',
  ids: ReadonlySet<string>,
): void {
  for (const [table, key] of TABLES)
    for (const one of (design[table] ?? []) as Rows) {
      if (!ids.has(String(one[key]))) continue;
      if (answer !== 'every') {
        mark(one, answer);
        continue;
      }
      if (one.presence === undefined) one.required = true;
      else
        Object.assign(one, { presence: 'required', defaultSemantics: 'none' });
      delete one.olderMayLack;
    }
}

/** What does not hold together, in words, or null. */
export function olderMayLackProblem(
  revision: unknown,
): { readonly id: string; readonly message: string } | null {
  const design = revision as {
    readonly fields?: readonly (Asked & Record<string, unknown>)[];
    readonly relations?: readonly (Asked & Record<string, unknown>)[];
  };
  for (const one of design.fields ?? []) {
    if (one.olderMayLack === undefined) continue;
    const id = String(one.fieldId);
    if (one.presence === 'required')
      return { id, message: 'A box that older records may lack may be empty.' };
    if (one.numbering !== undefined || one.defaultValue !== undefined)
      return {
        id,
        message: 'A box that is filled in by itself is asked of nobody.',
      };
  }
  for (const one of design.relations ?? [])
    if (one.olderMayLack !== undefined && one.required === true)
      return {
        id: String(one.relationId),
        message: 'A link that older records may lack may be empty.',
      };
  return null;
}
