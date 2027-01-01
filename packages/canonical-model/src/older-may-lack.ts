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
export const OLDER_MAY_LACK_OPERATION_READER = 423;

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
 * A must that a change brings to records that are there, or brings back to them
 * by an ending, with the answer that was chosen. What was marked in `design`
 * stays as it was marked. Gives the IDs of what it marked, and writes into
 * `design`. `live` is the design before: what is no must there becomes one.
 */
export function markOlder(
  design: Record<string, unknown>,
  live: Record<string, unknown>,
  answer: OlderRecords,
): readonly string[] {
  const marked: string[] = [];
  for (const [table, key] of [
    ['fields', 'fieldId'],
    ['relations', 'relationId'],
  ] as const) {
    const was = new Map(
      ((live[table] ?? []) as Record<string, unknown>[]).map((one) => [
        one[key],
        one,
      ]),
    );
    for (const one of (design[table] ?? []) as Record<string, unknown>[]) {
      const before = was.get(one[key]);
      const full = (row: Asked) =>
        row.presence === 'required' || row.required === true;
      if (!before || !full(one) || full(before)) continue;
      if (table === 'fields')
        Object.assign(one, {
          presence: 'optional',
          defaultSemantics: 'nullable',
        });
      else one.required = false;
      one.olderMayLack = answer;
      marked.push(String(one[key]));
    }
  }
  return marked;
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
