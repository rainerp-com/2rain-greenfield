/**
 * OUTSIDE-1-A3: "at least one record of that type names it": the record a link
 * leads to, or the record itself, is named by one record of a chosen type that
 * is in one of these stages and, where that is asked, has a day that is not
 * before a day of this record (a paper that is valid long enough, a course a
 * person followed). One shape for an action that needs it and for "asked only
 * when" (`asked-when.ts`), where "has none" is its `not`.
 *
 * Here is what needs no design: the shapes, why one cannot be asked, and its
 * words. What a design offers and how it is compiled is `linked-has.ts`.
 */
import { z } from 'zod';

/** A lower runtime would refuse the catalogue as unknown. Provisional:
 * renumbered at merge. */
export const LINKED_HAS_OPERATION_READER = 412;

const plainId = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

/** What is asked, as a design holds it. */
export const linkedHasParts = <Id extends z.ZodType<string>>(id: Id) => ({
  /** The record's own link; absent: the record itself has to be named. */
  throughRelationId: id.optional(),
  /** The other record type's link that names it. */
  relationId: id,
  /** Stages of that other type; one of them is enough. */
  stateIds: z.array(id).min(1).max(12),
  /** Its day (`theirs`) is on or after this day of the record (`own`); an empty
   * one is no. */
  until: z.strictObject({ theirs: id, own: id }).optional(),
});
export interface LinkedHasAsked {
  readonly throughRelationId?: string | undefined;
  readonly relationId: string;
  readonly stateIds: readonly string[];
  readonly until?:
    { readonly theirs: string; readonly own: string } | undefined;
}

/** The same as a node of a condition; a type, for a condition is plain JSON. */
export type LinkedHasNode = {
  readonly throughRelationId?: string;
  readonly relationId: string;
  readonly stateIds: readonly string[];
  readonly until?: { readonly theirs: string; readonly own: string };
};

/** One link, what it is called, and what names its record: who may read it
 * through `readQueryId` may be told (SMALL-GAPS-275). */
export const LinkedNameSchema = z.strictObject({
  relationId: plainId,
  entityId: plainId,
  words: z.string().min(1).max(200),
  nameFieldId: plainId.optional(),
  readQueryId: plainId,
});
const day = z.strictObject({
  fieldId: plainId,
  label: z.string().min(1).max(200),
});
/** The same as a release carries it. */
export const compiledLinkedHasParts = {
  through: LinkedNameSchema.optional(),
  relationId: plainId,
  sourceEntityId: plainId,
  /** What the other type is called here. */
  label: z.string().min(1).max(400),
  sourceStateFieldId: plainId,
  stateIds: z.array(plainId).min(1).max(12),
  until: z.strictObject({ theirs: day, own: day }).optional(),
  /** The other type's own get: who may read it may be told its names. */
  readQueryId: plainId,
};
const CompiledLinkedHasSchema = z.strictObject(compiledLinkedHasParts);
export type CompiledLinkedHas = z.infer<typeof CompiledLinkedHasSchema>;
/** Beside "asked only when": each question once, under its key. */
export const CompiledLinkedHasAsked = CompiledLinkedHasSchema.extend({
  key: z.string().min(1).max(4_000),
});

/** One spelling of a question: how its answer is looked up. */
export const linkedHasKey = (one: LinkedHasAsked): string =>
  JSON.stringify([
    one.throughRelationId ?? null,
    one.relationId,
    one.stateIds,
    one.until ? [one.until.theirs, one.until.own] : null,
  ]);

interface Named {
  readonly id: string;
  readonly label: string;
}
/** A record type that can be asked for, by which link it names what. */
export interface LinkedHasOffer {
  readonly throughRelationId?: string;
  /** The record's own link, in words. */
  readonly through?: string;
  /** The type whose records it names. */
  readonly namedEntityId: string;
  readonly relationId: string;
  readonly sourceEntityId: string;
  readonly label: string;
  readonly states: readonly Named[];
  /** Days of that type, and days of the record they can be held against. */
  readonly theirDays: readonly Named[];
  readonly ownDays: readonly Named[];
}
export const offerOf = (
  offers: readonly LinkedHasOffer[],
  one: Pick<LinkedHasAsked, 'throughRelationId' | 'relationId'>,
): LinkedHasOffer | undefined =>
  offers.find(
    (offer) =>
      offer.relationId === one.relationId &&
      offer.throughRelationId === one.throughRelationId,
  );

/** Why it cannot be asked of this record type, in the owner's words, or null. */
export function linkedHasProblem(
  one: LinkedHasAsked,
  offers: readonly LinkedHasOffer[],
  rowLabel: string,
): string | null {
  const offer = offerOf(offers, one);
  if (!offer)
    return `No record type with stages that people can read and that belongs to a company names ${one.throughRelationId ? `what that link of ${rowLabel} leads to` : rowLabel} by that link.`;
  if (
    new Set(one.stateIds).size !== one.stateIds.length ||
    !one.stateIds.every((id) => offer.states.some((state) => state.id === id))
  )
    return `${offer.label} has no such stage, or one stands there twice. Its stages are: ${offer.states.map(({ label }) => label).join(', ')}.`;
  const { until } = one;
  if (until && !offer.theirDays.some(({ id }) => id === until.theirs))
    return `${offer.label} has no such date.`;
  if (until && !offer.ownDays.some(({ id }) => id === until.own))
    return `${rowLabel} has no such date.`;
  return null;
}

const either = (labels: readonly string[]) =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;
/** "Permit record that names its Plonk and is Accepted, with ...". */
export const linkedHasPhrase = (of: {
  readonly label: string;
  readonly through?: string | undefined;
  readonly states: readonly string[];
  readonly until?: readonly [theirs: string, own: string] | undefined;
}): string =>
  `${of.label} record that names ${of.through ? `its ${of.through}` : 'it'} and is ${either(of.states)}${of.until ? `, with “${of.until[0]}” not before its “${of.until[1]}”` : ''}`;

/** The same of what a design or a condition asks. */
export function linkedHasWords(
  one: LinkedHasAsked,
  offers: readonly LinkedHasOffer[],
): string {
  const offer = offerOf(offers, one);
  const named = (list: readonly Named[] | undefined, id: string) =>
    list?.find((each) => each.id === id)?.label ?? id;
  return linkedHasPhrase({
    label: offer?.label ?? 'linked',
    through: one.throughRelationId && (offer?.through ?? 'link'),
    states: one.stateIds.map((id) => named(offer?.states, id)),
    until: one.until && [
      named(offer?.theirDays, one.until.theirs),
      named(offer?.ownDays, one.until.own),
    ],
  });
}
