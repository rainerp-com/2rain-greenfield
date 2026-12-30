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
export const CONSENT_REVISION_UNREAD = 'The next consent revision could not be checked, so nothing was drafted; try again.';
/**
 * The plan, or null when it cannot be proposed honestly: the stored maximum
 * is unknown (no identity, K10) or the step-up needs more members than one
 * change set holds (C10 then).
 */
export function consentRevisionPlan(current, storedMaximum) {
    if (storedMaximum === null ||
        !Number.isSafeInteger(current) ||
        !Number.isSafeInteger(storedMaximum) ||
        current < 0 ||
        storedMaximum < 0)
        return null;
    const next = Math.max(current, storedMaximum) + 1;
    // Fix round 1 P10: past the schema's ceiling the form shows C10, not the
    // schema's sentence.
    if (next > CONSENT_REVISION_CEILING)
        return null;
    if (current === 0)
        return { next, steps: [next] };
    const steps = [];
    for (let from = current; from < next;) {
        from = Math.min(from + CONSENT_REVISION_MAX_RISE, next);
        steps.push(from);
    }
    return steps.length > CONSENT_PLAN_MAX_STEPS ? null : { next, steps };
}
/**
 * The amend members of a plan: each rises by at most 1,000 and carries the
 * new words, so no step is refused by C17 and each later step is a K11
 * continuation of the one before it.
 */
export function consentAmendMembers(fieldId, current, plan, words) {
    let from = current;
    return plan.steps.map((revision) => {
        const member = {
            kind: 'amendSignatureConsent',
            schemaVersion: 'northstar.signature-consent-amend/v1',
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
