import {
  amountMatchingIn,
  type AmountMatching,
  MATCHING_PAPER_DAYS_AFTER,
  MATCHING_PAPER_DAYS_BEFORE,
  MOST_MATCHING_DAYS,
  MOST_MATCHING_PAPER_DAYS,
} from '../../../canonical-model/src/amount-matching.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

const same = (a: AmountMatching | undefined, b: AmountMatching | undefined) =>
  JSON.stringify(a) === JSON.stringify(b);

/** BANK-MATCH-1: one entry of `amountMatching`, said, changed or taken off. No permission,
 * action, field or stored value is written. Whether an account of that number is in use,
 * and is one a difference may go to, each company's own books say at the match. */
export function applyMatching(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareMatching' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_MATCHING_INVALID', sentence);
  const account = patch.account ?? null;
  const who = account === null ? 'Every account' : `Account ${account}`;
  const all = amountMatchingIn(authored);
  const now = all.find((one) => one.account === account);
  if ((patch.most === undefined) !== (patch.differenceAccount === undefined))
    return refuse(
      'Say both, the largest difference and the number of the account it goes to, or neither.',
    );
  if (
    patch.days === undefined &&
    [
      patch.most,
      patch.daysBefore,
      patch.paperDaysBefore,
      patch.paperDaysAfter,
      patch.byItself,
      patch.upTo,
    ].some((said) => said !== undefined)
  )
    return refuse(
      'Say too how many days later than the bank an entry may be dated.',
    );
  if (
    [patch.days, patch.daysBefore].some(
      (days) => Number(days ?? 0) > MOST_MATCHING_DAYS,
    )
  )
    return refuse(`Name at most ${String(MOST_MATCHING_DAYS)} days.`);
  if (
    [patch.paperDaysBefore, patch.paperDaysAfter].some(
      (days) => Number(days ?? 0) > MOST_MATCHING_PAPER_DAYS,
    )
  )
    return refuse(
      `Name at most ${String(MOST_MATCHING_PAPER_DAYS)} days for an open paper.`,
    );
  if (patch.upTo !== undefined && patch.byItself === undefined)
    return refuse(
      'An amount up to which it books by itself needs a yes to booking by itself.',
    );
  if (patch.upTo !== undefined && Number(patch.upTo) === 0)
    return refuse('Leave that amount empty where there is no limit.');
  if (patch.byItself === 'exactOrDifference' && patch.most === undefined)
    return refuse(
      'Say first which difference may be booked, and on which account.',
    );
  if (patch.most !== undefined && Number(patch.most) === 0)
    return refuse('Leave the difference empty where none may be booked.');
  if (account !== null && account === patch.differenceAccount)
    return refuse(
      'A difference goes to another account than the one that is matched.',
    );
  const next: AmountMatching | undefined =
    patch.days === undefined
      ? undefined
      : {
          account,
          after: Number(patch.days),
          ...(patch.daysBefore !== undefined && {
            before: Number(patch.daysBefore),
          }),
          ...((patch.paperDaysBefore ?? patch.paperDaysAfter) !== undefined && {
            papers: {
              before: Number(
                patch.paperDaysBefore ?? MATCHING_PAPER_DAYS_BEFORE,
              ),
              after: Number(patch.paperDaysAfter ?? MATCHING_PAPER_DAYS_AFTER),
            },
          }),
          ...(patch.byItself !== undefined && {
            itself: {
              ...(patch.upTo !== undefined && { upTo: patch.upTo }),
              ...(patch.byItself === 'exactOrDifference' && {
                difference: true as const,
              }),
            },
          }),
          ...(patch.most !== undefined && {
            difference: { most: patch.most, account: patch.differenceAccount! },
          }),
        };
  if (same(now, next))
    return refuse(
      next
        ? `${who} says so already.`
        : `${who} has nothing of its own to take off.`,
    );
  const rest = all.filter((one) => one.account !== account);
  if (next || rest.length)
    authored.amountMatching = [...rest, ...(next ? [next] : [])] as never;
  else delete authored.amountMatching;
  return null;
}
