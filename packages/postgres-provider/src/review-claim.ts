/**
 * APP-SIZE-1, cure 3: a worker's hold on one review request while it prepares
 * it. The claim lapses after five minutes, so it is renewed every minute; an
 * answer of "no" (withdrawn, lapsed, taken over) is final, and the work stops
 * before its next step that would leave something behind.
 */
export const REVIEW_CLAIM_RENEWAL_MILLISECONDS = 60_000;

export interface HeldReviewClaim {
  /** Asks now: whether the claim is still this worker's. */
  held(): Promise<boolean>;
  /** No renewal runs, and none starts, once this has answered. */
  release(): Promise<void>;
}

export function holdReviewClaim(
  renew: () => Promise<boolean>,
  /** Test seam: starts a repeating timer and gives back what stops it. */
  repeat: (run: () => void) => () => void = (run) => {
    const timer = setInterval(run, REVIEW_CLAIM_RENEWAL_MILLISECONDS);
    timer.unref();
    return () => {
      clearInterval(timer);
    };
  },
): HeldReviewClaim {
  let lost = false;
  let last: Promise<unknown> = Promise.resolve();
  /** One at a time, in order. A renewal that could not be asked says nothing:
   * the next one, or the next step, asks again. */
  const ask = (): Promise<boolean> => {
    const asked = last.then(async () => {
      if (!lost && !(await renew())) lost = true;
      return !lost;
    });
    last = asked.catch(() => undefined);
    return asked;
  };
  const stop = repeat(() => {
    ask().catch(() => undefined);
  });
  return {
    held: ask,
    async release() {
      stop();
      await last;
    },
  };
}
