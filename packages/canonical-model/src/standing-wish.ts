/**
 * STANDING-YES-1, slice 5: what the author of a program would like it to do by
 * itself, in their words and with the numbers they think it needs. It gives
 * nothing: an owner reads it beside the form, changes what they like and signs, or
 * does not. So it is no grant and stands beside them, and a program whose wish is
 * put in other words is the same program.
 */
import { z } from 'zod';

const amount = z.string().regex(/^\d{1,13}(?:\.\d{1,6})?$/u);
export const StandingWishSchema = z.strictObject({
  /** An act that the program may already prepare (`grants.proposes`). */
  act: z.string().min(1).max(200),
  /** Why nobody would have to read each one. */
  because: z
    .string()
    .max(400)
    .regex(/^\S(?:[^\p{Cc}]*\S)?$/u, 'One line of words'),
  aDay: z.int().min(1).max(10_000),
  /** The field by which each one is counted, where the act has an amount. */
  amountFieldId: z.string().min(1).max(200).optional(),
  currency: z.enum(['CAD', 'USD', 'EUR']).optional(),
  /** Of goods: the unit in which they are counted. */
  unit: z.string().min(1).max(32).optional(),
  mostOne: amount.optional(),
  mostDay: amount.optional(),
  /** Of a change: the fields that the program fills in. */
  fills: z.array(z.string().min(1).max(200)).min(1).max(64).optional(),
});
export type StandingWish = z.infer<typeof StandingWishSchema>;
/** All that a program would like; an app that sends none takes back what it said. */
export const StandingWishListSchema = z
  .array(StandingWishSchema)
  .max(32)
  .refine(
    (wishes) => new Set(wishes.map(({ act }) => act)).size === wishes.length,
    'Each act once',
  );
export const StandingWishesSchema = StandingWishListSchema.min(1);

/** The first wish about an act that the program may not even prepare, or null. */
export const wishWithoutAct = (workflow: {
  readonly grants: { readonly proposes?: readonly string[] | undefined };
  readonly wishes?: readonly StandingWish[] | undefined;
}): string | null =>
  workflow.wishes?.find(({ act }) => !workflow.grants.proposes?.includes(act))
    ?.act ?? null;

/** The numbers of a wish, in words. */
export const wishUpTo = (wish: StandingWish): string =>
  [
    `Up to ${String(wish.aDay)} a day`,
    ...(wish.mostOne ? [`${wish.mostOne} each`] : []),
    ...(wish.mostDay ? [`${wish.mostDay} a day in all`] : []),
  ].join(', ') +
  (wish.currency || wish.unit ? ` (${wish.currency ?? wish.unit!})` : '');

/** A wish in words. What its author wrote stands in quotation marks: it is theirs. */
export const standingWishWords = (
  wish: StandingWish,
  called: (fieldId: string) => string,
): string =>
  [
    `${wishUpTo(wish)}.`,
    ...(wish.amountFieldId
      ? [`Counted by ${called(wish.amountFieldId)}.`]
      : []),
    ...(wish.fills?.length
      ? [`It fills in: ${wish.fills.map(called).join(', ')}.`]
      : []),
    `Its reason: “${wish.because}”.`,
  ].join(' ');

/** The workflow as it runs. */
export const withoutWishes = <T extends { readonly wishes?: unknown }>(
  workflow: T,
): Omit<T, 'wishes'> => {
  const { wishes, ...runs } = workflow;
  void wishes;
  return runs;
};
