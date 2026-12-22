/**
 * SIGN-SLOT-CUSTOMIZE S2, design note section 4.3: the next free consent
 * revision. The form and the drafter never ask for a number; the Customize
 * server proposes max(current slot revision, highest stored revision) + 1.
 * Gaps are allowed (a receipt may say revision 5 after revision 2); reusing a
 * number with other words is the harm.
 */

/** C17: an amend rises by at most this much (apply/document.ts). */
export const CONSENT_REVISION_MAX_RISE = 1000;

/**
 * PUBLISH-SET-1 review M2 (orchestrator ruling 1): a re-baseline steps a
 * consent up by at most this many amend members, so one release raises a
 * consent revision by at most 16 x 1,000 = 16,000. Its own limit: it does not
 * follow the change-set cap (`MAX_CUSTOMIZATION_CHANGE_PATCHES`).
 */
export const CONSENT_PLAN_MAX_STEPS = 16;

/** ConsentRevisionSchema's maximum. */
const CONSENT_REVISION_CEILING = 1_000_000;

/** C10, shown by the S3 form when the stored maximum cannot be read. */
export const CONSENT_REVISION_UNREAD =
  'The next consent revision could not be checked, so nothing was drafted; try again.';

export interface ConsentRevisionPlan {
  /** The revision the change publishes. */
  readonly next: number;
  /**
   * K11: the revisions each amend member lands on, ascending, the last being
   * `next`. One entry unless the stored maximum is more than 1,000 above the
   * slot (a re-baseline); a change set is one release, so the intermediate
   * revisions are never published. An add (current 0) is always one step.
   */
  readonly steps: readonly number[];
}

/**
 * The plan, or null when it cannot be proposed honestly: the stored maximum
 * is unknown (no identity, K10) or the step-up needs more members than one
 * change set holds (C10 then).
 */
export function consentRevisionPlan(
  current: number,
  storedMaximum: number | null,
): ConsentRevisionPlan | null {
  if (
    storedMaximum === null ||
    !Number.isSafeInteger(current) ||
    !Number.isSafeInteger(storedMaximum) ||
    current < 0 ||
    storedMaximum < 0
  )
    return null;
  const next = Math.max(current, storedMaximum) + 1;
  // Fix round 1 P10: past the schema's ceiling the form shows C10, not the
  // schema's sentence.
  if (next > CONSENT_REVISION_CEILING) return null;
  if (current === 0) return { next, steps: [next] };
  const steps: number[] = [];
  for (let from = current; from < next;) {
    from = Math.min(from + CONSENT_REVISION_MAX_RISE, next);
    steps.push(from);
  }
  return steps.length > CONSENT_PLAN_MAX_STEPS ? null : { next, steps };
}

export interface ConsentWords {
  readonly locale: string;
  readonly title: string;
  readonly text: string;
}

/**
 * The amend members of a plan: each rises by at most 1,000 and carries the
 * new words, so no step is refused by C17 and each later step is a K11
 * continuation of the one before it.
 */
export function consentAmendMembers(
  fieldId: string,
  current: number,
  plan: ConsentRevisionPlan,
  words: ConsentWords,
) {
  let from = current;
  return plan.steps.map((revision) => {
    const member = {
      kind: 'amendSignatureConsent' as const,
      schemaVersion: 'northstar.signature-consent-amend/v1' as const,
      fieldId,
      fromRevision: from,
      revision,
      locale: words.locale,
      title: words.title,
      text: words.text,
    };
    from = revision;
    return member;
  });
}
