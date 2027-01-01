/**
 * PARTS-1, the wall: what a writer does with a value for a box, a link or an
 * answer of a part that the company put away. One rule for every door: whoever
 * sends a record comes through `parseMutationInput`, an engine that stores rows by
 * itself through `absent-row.ts`, and both ask here.
 *
 * On a new record the program fills in the filler of the part. The filler itself
 * may be sent; any other value is refused by name and nothing is saved. On an edit
 * every value is refused, the filler too: what was typed before stays as it is.
 */
import type { AbsentInput } from './parts-away-schema.js';

/** What a person, a file, a workflow or a program is told. */
export const notThere = (name: string, part: string): string =>
  `“${name}” belongs to “${part}”, which this company does not have.`;

/** PARTS-2: this is the one place that says what is not there. What is away in one
 * company or for one item only (`width`) is to be asked here, of `part_state`. */
export const absentIn = (
  contract:
    { readonly absentInputs?: readonly AbsentInput[] | undefined } | undefined,
): readonly AbsentInput[] => contract?.absentInputs ?? [];

export const absentId = (one: AbsentInput): string =>
  'relationId' in one ? one.relationId : one.fieldId;
/** The whole box is away, and not only some of its answers. */
export const boxAway = (one: AbsentInput): boolean => !('options' in one);

/** Whether a value and a filler agree for the kind of box. */
export type Same = (sent: unknown, fill: string | boolean) => boolean;
const DECIMAL = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/u;
/** A number without the zeros that say nothing; any other text as it is. */
export function plainNumber(text: string): string {
  const [, sign, whole, part = ''] = DECIMAL.exec(text) ?? [];
  if (whole === undefined) return text;
  let end = part.length;
  while (end > 0 && part[end - 1] === '0') end -= 1;
  const plain = end ? `${whole}.${part.slice(0, end)}` : whole;
  return plain === '0' ? plain : `${sign!}${plain}`;
}
export const sameValue = (
  one: AbsentInput,
  sent: unknown,
  fill: string | boolean,
): boolean =>
  sent === fill ||
  ('numericKind' in one &&
    one.numericKind !== undefined &&
    typeof fill === 'string' &&
    typeof sent === 'string' &&
    plainNumber(sent) === plainNumber(fill));

export type Judged =
  /** What is written: the filler, or nothing at all. */
  | { readonly write: string | boolean | undefined }
  /** It is no matter of what is away. */
  | 'asSent'
  | { readonly refused: string };

/** What becomes of what was sent for one thing that is not there. `undefined`,
 * null and an empty text say nothing on a new record; an edit that names the box
 * at all is refused. */
export function judgeAbsent(
  one: AbsentInput,
  sent: unknown,
  writes: 'new' | 'edit',
  same: Same = (given, fill) => sameValue(one, given, fill),
): Judged {
  if ('options' in one) {
    const answer = one.options.find(({ optionId }) => optionId === sent);
    return answer ? { refused: notThere(answer.label, one.part) } : 'asSent';
  }
  const refused = { refused: notThere(one.label, one.part) };
  if (writes === 'edit') return sent === undefined ? 'asSent' : refused;
  const fill = 'fill' in one ? one.fill?.value : undefined;
  return sent === undefined ||
    sent === null ||
    sent === '' ||
    (fill !== undefined && same(sent, fill))
    ? { write: fill }
    : refused;
}

/** What a page of before posts for such a box: a yes or a no is no text. */
export const absentTyped = (
  one: AbsentInput,
  text: string,
): string | boolean => {
  const fill = 'fill' in one ? one.fill?.value : undefined;
  return typeof fill === 'boolean' && /^(?:true|false)$/u.test(text)
    ? text === 'true'
    : text;
};

const folded = (text: string) => text.trim().toLocaleLowerCase('en');
/** What somebody calls by this name that is not there: a box or a link, by its ID
 * or its name; the heading of a column in a file, the key of a given record. */
export const absentNamed = (
  absent: readonly AbsentInput[],
  name: string,
): AbsentInput | undefined =>
  absent.find((one) => boxAway(one) && absentId(one) === name) ??
  absent.find((one) => boxAway(one) && folded(one.label) === folded(name));
/** An answer of this box that is not there, said as it is, or undefined. */
export function absentAnswer(
  absent: readonly AbsentInput[],
  fieldId: string,
  text: string,
): string | undefined {
  for (const one of absent)
    if ('options' in one && one.fieldId === fieldId)
      for (const { optionId, label } of one.options)
        if (optionId === text || folded(label) === folded(text))
          return notThere(label, one.part);
  return undefined;
}
