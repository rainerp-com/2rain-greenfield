/**
 * STANDING-YES-1, slice 5: what the author of a program would like it to do by
 * itself, in their words and with the numbers they think it needs. It gives
 * nothing: an owner reads it beside the form, changes what they like and signs, or
 * does not. So it is no grant and stands beside them, and a program whose wish is
 * put in other words is the same program.
 */
import { z } from 'zod';

import { CLOSES_A_QUOTATION } from './company-code.js';

/** Its author's words stand between our quotation marks: they never close those, and
 * never turn the direction of what is read after them. */
const staysInside = (said: string) =>
  !CLOSES_A_QUOTATION.test(said) && !/\p{Cf}/u.test(said);
export const WISH_CURRENCIES = ['CAD', 'USD', 'EUR'] as const;
const amount = z.string().regex(/^\d{1,13}(?:\.\d{1,6})?$/u);
const fieldNamed = z
  .string()
  .min(1)
  .max(200)
  .refine(staysInside, 'The id of a field');
export const StandingWishSchema = z.strictObject({
  /** An act that the program may already prepare (`grants.proposes`). */
  act: z.string().min(1).max(200),
  /** Why nobody would have to read each one. */
  because: z
    .string()
    .min(1)
    .max(400)
    // No pattern: an assistant gets this as a tool, and not every service reads one.
    .refine((said) => said.trim() === said, 'One line of words')
    .refine(staysInside, 'Words without quotation marks'),
  aDay: z.int().min(1).max(10_000),
  /** The field by which each one is counted, where the act has an amount. */
  amountFieldId: fieldNamed.optional(),
  currency: z.enum(WISH_CURRENCIES).optional(),
  /** Of goods: the unit in which they are counted. */
  unit: z
    .string()
    .min(1)
    .max(32)
    .refine(staysInside, 'The name of a unit')
    .optional(),
  mostOne: amount.optional(),
  mostDay: amount.optional(),
  /** Of a change: the fields that the program fills in. */
  fills: z.array(fieldNamed).min(1).max(64).optional(),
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

/** The numbers of a wish, in words. A unit is told only where there are goods in it:
 * any other word is its author's alone. */
export const wishUpTo = (
  wish: StandingWish,
  units: readonly string[] = [],
): string =>
  [
    `Up to ${String(wish.aDay)} a day`,
    ...(wish.mostOne ? [`${wish.mostOne} each`] : []),
    ...(wish.mostDay ? [`${wish.mostDay} a day in all`] : []),
  ].join(', ') +
  (wish.currency
    ? ` (${wish.currency})`
    : wish.unit
      ? units.includes(wish.unit)
        ? ` (${wish.unit})`
        : ' (in a unit that no goods here are counted in)'
      : '');

/** Ours, and on a line of its own: nothing that its author wrote stands beside it. */
export const WISH_ALLOWS_NOTHING =
  'This allows nothing. An owner signs it under “Let a program do something by itself”, with numbers of their own, or does not.';

/** A wish in words. What its author wrote stands in quotation marks: it is theirs.
 * A field that is not there is told in our words, never by what its author wrote. */
export const standingWishWords = (
  wish: StandingWish,
  called: (fieldId: string) => string | undefined,
  units?: readonly string[],
): string => {
  const named = (id: string) =>
    called(id) ?? 'a field that this application does not have';
  return [
    `${wishUpTo({ ...wish, unit: units ? wish.unit : undefined }, units)}.`,
    // Where nobody knows yet which units there are, it is quoted like all its words.
    ...(wish.unit && !units ? [`Its unit: “${wish.unit}”.`] : []),
    ...(wish.amountFieldId ? [`Counted by ${named(wish.amountFieldId)}.`] : []),
    ...(wish.fills?.length
      ? [`It fills in: ${wish.fills.map(named).join(', ')}.`]
      : []),
    `Its reason: “${wish.because}”.`,
  ].join(' ');
};

/** The workflow as it runs. */
export const withoutWishes = <T extends { readonly wishes?: unknown }>(
  workflow: T,
): Omit<T, 'wishes'> => {
  const { wishes, ...runs } = workflow;
  void wishes;
  return runs;
};
