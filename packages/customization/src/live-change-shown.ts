/**
 * CHANGE-JOIN-1, slice 4: an earlier change as its page in Customize shows it:
 * the parts of it that stand, and in each the boxes and links that can be made a
 * must, or no must any more. It reads the form of a change, never its kind.
 */
import { changeMemberTitle } from './change-member.js';
import type { Json } from './apply/shared.js';
import { moneyReviewWords } from './live-money.js';
import type { CustomizationPatch } from './patch.js';
import type { UpgradeAnswer } from './upgrade-answers.js';
import { standingMembers } from './what-stands.js';

export interface LiveChangeShown {
  readonly patchId: string;
  readonly parts: readonly {
    readonly member: number;
    readonly title: string;
    /** It is an ending, or another form: what ends it brings back. */
    readonly ending: boolean;
    /** Questions to review before asking for an ending, in the owner's words. */
    readonly beforeEnding: readonly (readonly [string, string])[];
    readonly boxes: readonly LiveBox[];
  }[];
  /** More than one part, and so a way to end them all. */
  readonly whole: boolean;
}
export interface LiveBox {
  /** Where it stands in the form, such as `fields.2`. */
  readonly at: string;
  readonly label: string;
  readonly required: boolean;
  /** The same change, with this one said the other way round. */
  readonly instead: Json;
}

/** The boxes that a form makes, and itself where it makes a link. */
function boxesIn(form: Json): readonly (readonly [string, Json])[] {
  const one = (at: string, value: unknown): readonly [string, Json][] =>
    value !== null &&
    typeof value === 'object' &&
    typeof (value as Json).label === 'string'
      ? [[at, value as Json]]
      : [];
  return [
    ...(typeof form.target === 'string' ? one('', form) : []),
    ...one('field', form.field),
    ...(Array.isArray(form.fields)
      ? form.fields.flatMap((value, index) =>
          one(`fields.${String(index)}`, value),
        )
      : []),
  ];
}
const turned = (form: Json, at: string): Json => {
  const made = structuredClone(form);
  const box = at
    .split('.')
    .filter(Boolean)
    .reduce((value, step) => value[step] as Json, made);
  const must = box.required === true;
  delete box.olderRecords;
  box.required = !must;
  return made;
};

export function liveChangeShown(
  patchId: string,
  chain: readonly CustomizationPatch[],
  patchIds: readonly string[],
  answers: readonly UpgradeAnswer[],
): LiveChangeShown | null {
  const at = patchIds.indexOf(patchId);
  if (at < 0) return null;
  const parts = standingMembers(chain, patchIds, answers)[at]!.flatMap(
    (form, member) => {
      if (!form) return [];
      const ending = form.kind === 'declareLiveChange';
      const plain = form as unknown as Json;
      return [
        {
          member,
          title: ending
            ? (form.names?.of ?? changeMemberTitle(form))
            : changeMemberTitle(form),
          ending,
          beforeEnding: moneyReviewWords(form),
          boxes: ending
            ? []
            : boxesIn(plain).map(([place, box]) => ({
                at: place,
                label: String(box.label),
                required: box.required === true,
                instead: turned(plain, place),
              })),
        },
      ];
    },
  );
  return parts.length ? { patchId, parts, whole: parts.length > 1 } : null;
}
