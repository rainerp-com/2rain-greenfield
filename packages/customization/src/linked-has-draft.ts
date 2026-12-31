/**
 * OUTSIDE-1-A3: how Customize, the form and the assistant say "it needs a
 * record of that type that names it": a permit of the customer that is accepted
 * and valid until the day the thing comes back. The list of what can be asked
 * is the one of `linked-has.ts`.
 */
import { z } from 'zod';

import {
  linkedHasWords,
  offerOf,
  type LinkedHasAsked,
  type LinkedHasOffer,
} from '../../canonical-model/src/linked-has-schema.js';
import {
  linkedHasOffers,
  linkedHasWrong,
} from '../../canonical-model/src/linked-has.js';
import type { MoveConditionDefinition } from '../../canonical-model/src/move-condition.js';

const id = z.string().min(1).max(180);
const label = z.string().trim().min(1).max(80);
const parts = {
  /** A link of the type itself; absent, the record itself has to be named. */
  link: id.optional(),
  /** The link of the other record type that names it. */
  named: id,
  /** Stage labels of that other type; one of them is enough. */
  states: z.array(label).min(1).max(12),
  /** Its date is not before this date of the record. */
  until: z.strictObject({ theirs: id, own: id }).optional(),
};
/** At least one record of a type names what a link leads to, or the record. */
export const LinkedHasRequirement = z.strictObject({
  kind: z.literal('linkedHas'),
  ...parts,
});
type Requirement = z.infer<typeof LinkedHasRequirement>;
type Definition = Extract<MoveConditionDefinition, { kind: 'linkedHas' }>;

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** What was said by labels, as the design holds it, or why it cannot be. */
export function askedOfRequirement(
  offers: readonly LinkedHasOffer[],
  type: string,
  { link, named, states, until }: Omit<Requirement, 'kind'>,
): LinkedHasAsked | string {
  const at = {
    ...(link !== undefined && { throughRelationId: link }),
    relationId: named,
  };
  const offer = offerOf(offers, at);
  if (!offer)
    return `No record type with stages names ${link === undefined ? `a ${type}` : `what that link of ${type} leads to`} by that link.`;
  const stateIds: string[] = [];
  for (const wanted of states) {
    const state = offer.states.find((one) => same(one.label, wanted));
    if (!state)
      return `${offer.label} has no stage "${wanted}". Its stages are: ${offer.states.map((one) => one.label).join(', ')}.`;
    if (!stateIds.includes(state.id)) stateIds.push(state.id);
  }
  return { ...at, stateIds, ...(until && { until }) };
}

export function linkedHasCondition(
  source: unknown,
  entityId: string,
  type: string,
  requires: Requirement,
  otherwise: 'refuse' | 'warn',
): Definition | string {
  const asked = askedOfRequirement(
    linkedHasOffers(source, entityId),
    type,
    requires,
  );
  if (typeof asked === 'string') return asked;
  return (
    linkedHasWrong(source, entityId, asked) ??
    ({ kind: 'linkedHas', ...asked, otherwise } as Definition)
  );
}

/** What the form, the assistant and the approver read. */
export function linkedHasSentence(
  source: unknown,
  entityId: string,
  type: string,
  moves: string,
  condition: Definition,
): string {
  const offers = linkedHasOffers(source, entityId);
  const offer = offerOf(offers, condition);
  const ends =
    condition.otherwise === 'warn'
      ? 'warns the person, who may still confirm,'
      : 'is refused';
  const until =
    condition.until &&
    `Where that date is empty it does not count, and a ${type} whose own date is empty ${ends} too. `;
  return `${moves} on ${type} ${ends} unless there is a ${linkedHasWords(condition, offers)}. One is enough. ${condition.throughRelationId ? `A ${type} that names no ${offer?.through ?? 'such record'} ${ends} too. ` : ''}${until ?? ''}Only one of the same company counts, never an archived one${offer?.sourceEntityId === entityId ? `, and never the ${type} itself` : ''}. When doubles are merged, a finished one that still names the old record does not count. Everybody reads what is missing; which records there are and how they stand is told only to a person who may read them. It is looked at when the action is made: what happens to that record afterwards changes nothing here.`;
}

/** What the assistant may choose, by listed IDs and stage labels. */
export const drafterLinkedHas = z.strictObject(parts);
export const LINKED_HAS_GUIDANCE =
  "linkedHas makes the action need at least one record of another type that names it (\"Hand over only with an accepted permit of the customer that is valid until the return\"): named, the listed link of that other type; link, the listed link of the record type itself that leads to what is named, left out where the record itself has to be named; states, labels of its listed stages, one of which is enough; until (theirs, own), only when the person speaks of being valid long enough: a listed date of that other record that may not be before a listed date of this one. Unlike linkedHereIn it does not ask every one. The same question stands in askedWhen as the node { kind: 'linkedHas', schemaVersion: 'v6', throughRelationId (that link, or left out), relationId (named), stateIds (stage IDs), until }, never inside someLine; \"has none\" is { kind: 'not', schemaVersion: 'v6', term } around it (\"a photo only when the customer has no valid permit\").";

/** What one record type offers, as a part of the assistant's list: over which
 * of its links, and its own dates. What names those is listed once for all
 * types (`listedNamers`): forty types that name a customer are not told to each
 * of the forty. */
export const offeredLinkedHas = (
  offers: readonly LinkedHasOffer[] | undefined,
): string => {
  if (!offers?.length) return '';
  const own = offers[0]!.ownDays;
  const ways = new Map(
    offers.map((one) => [
      one.throughRelationId,
      `${one.throughRelationId ? `with link ${one.throughRelationId}` : 'with no link'} by what names ${one.namedEntityId}`,
    ]),
  );
  return `. linkedHas is possible ${[...ways.values()].join(', ')}${own.length ? `; its own dates ${own.map((day) => `${day.id} "${day.label}"`).join(', ')}` : ''}`;
};
/** Every record type that names another one, by which link. */
export const listedNamers = (
  targets: readonly { readonly namers?: readonly LinkedHasOffer[] }[],
): string => {
  const all = new Map(
    targets.flatMap(({ namers = [] }) =>
      namers.map((one) => [one.relationId, one] as const),
    ),
  );
  return all.size
    ? `What names a record, for linkedHas (named, stages, dates): ${[
        ...all.values(),
      ]
        .map(
          (one) =>
            `${one.namedEntityId} is named by ${one.relationId} "${one.label}": stages ${one.states.map((state) => `${state.id} "${state.label}"`).join(', ')}${one.theirDays.length ? `, dates ${one.theirDays.map((day) => `${day.id} "${day.label}"`).join(', ')}` : ''}`,
        )
        .join('; ')}`
    : '';
};

export function draftedLinkedHas(
  wanted: unknown,
  offers: readonly LinkedHasOffer[] | undefined,
  alone: boolean,
): Requirement {
  const said = drafterLinkedHas.parse(wanted);
  if (!alone || typeof askedOfRequirement(offers ?? [], '', said) === 'string')
    throw new Error(
      'Choose a listed record type that can have to name it, its listed stages by their labels and listed dates, and nothing else to wait for.',
    );
  return { kind: 'linkedHas', ...said };
}
