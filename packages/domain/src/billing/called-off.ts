import type { BillingQuoteEvidence } from '../../../canonical-model/src/billing-evidence.js';
import type { ServiceUseSnapshot } from '../../../canonical-model/src/service-evidence.js';
import { exclude, instant, iso, type Span } from './calendar.js';

/**
 * CANCELLED-CHARGES-1: the time in which the billed record was cancelled is no
 * time of its service. It is left out of what is billed before anything is
 * counted, so every price, fee and allowance reads the same days. A stretch
 * without an end still stands: the service ended where it begins.
 */
type CalledOff = Pick<BillingQuoteEvidence, 'calledOff'>;

export const calledOffSpans = ({ calledOff }: CalledOff): readonly Span[] =>
  (calledOff ?? []).map(({ start, end }) => ({
    start: instant(start),
    end: end === null ? Infinity : instant(end),
  }));

/** Since when it is cancelled now; null while it stands. */
export const calledOffSince = ({ calledOff }: CalledOff): number | null => {
  const last = calledOff?.at(-1);
  return last && last.end === null ? instant(last.start) : null;
};

/** It was cancelled for a while and opened again. */
export const openedAgain = ({ calledOff }: CalledOff): boolean =>
  calledOff?.some(({ end }) => end !== null) ?? false;

/** Intervals without that time. What is left of one keeps its name; the part
 * after a break has the moment in its own. Done twice it changes nothing. */
function without<
  T extends {
    readonly id: string;
    readonly start: string;
    readonly end: string | null;
  },
>(intervals: readonly T[], off: readonly Span[]): T[] {
  return intervals.flatMap((one) => {
    const whole = {
      start: instant(one.start),
      end: one.end === null ? Infinity : instant(one.end),
    };
    return exclude([whole], off).map((part) => ({
      ...one,
      ...(part.start !== whole.start && {
        id: `${one.id}@${iso(part.start)}`,
        start: iso(part.start),
      }),
      ...(part.end !== whole.end && { end: iso(part.end) }),
    }));
  });
}

export const bandsWithoutCalledOff = (
  bands: BillingQuoteEvidence['bands'],
  off: readonly Span[],
): BillingQuoteEvidence['bands'] =>
  bands.map((band) => ({ ...band, intervals: without(band.intervals, off) }));

export const useWithoutCalledOff = (
  snapshot: ServiceUseSnapshot,
  off: readonly Span[],
): ServiceUseSnapshot =>
  off.length
    ? {
        ...snapshot,
        engagements: snapshot.engagements.map((one) => ({
          ...one,
          legs: without(one.legs, off),
        })),
      }
    : snapshot;
