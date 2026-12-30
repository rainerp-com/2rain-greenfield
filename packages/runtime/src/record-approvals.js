/**
 * OWNER-APPROVER-1 (D5, D6): what a request's place in the record's history
 * says about who decides or decided it, or null when there is nothing to add.
 */
export function approvalDeciderSentence(request) {
    const given = [
        soleOwnerSentence(request),
        request.gaveMoreSteps
            ? `One person gave more than one step of this approval: ${request.decidedByName ?? 'the same person'}. Nobody else could give them then.`
            : null,
    ]
        .filter((said) => said !== null)
        .join(' ') || null;
    if (request.lapsed) {
        const why = {
            release: 'the application changed after it was given, so it must be asked for again.',
            // An empty role holds nobody: someone holds the right another way.
            another: request.approver?.nobody && request.approver.nobody.because !== 'empty'
                ? 'someone else is in the role that approves now, so the owner alone is not enough.'
                : 'someone else holds the right to approve now, so the owner alone is not enough.',
            decider: `${request.decidedByName ?? 'the person who approved it'} may no longer approve it.`,
            step: `one person gives one step, and only ${request.decidedByName ?? 'the person who gave it'} can give another step of this.`,
        }[request.lapsed];
        const next = whoDecides(request, 'replace it');
        return `${given ? `${given} ` : ''}This approval no longer counts: ${why}${next ? ` ${next}` : ''}`;
    }
    if (given)
        return given;
    return request.status === 'PENDING' ? whoDecides(request, 'decide') : null;
}
/** How the owner decided alone, and who lost the right before that. */
function soleOwnerSentence(request) {
    if (!request.soleOwnerDecision)
        return null;
    const gone = request.soleOwnerDecision.departures;
    const left = gone.length
        ? ` Lost the right to approve in the last 30 days: ${gone
            .map((one) => `${one.name} (${one.how}${one.byName ? ` by ${one.byName}` : ''}, ${one.at.slice(0, 10)})`)
            .join('; ')}.`
        : '';
    const verb = request.status === 'DECLINED' ? 'Declined' : 'Approved';
    return `${request.decidedBy === request.requestedBy
        ? `${verb} by the person who asked; nobody else checked it.`
        : `${verb} by the owner; nobody else could decide it.`}${left}`;
}
/** Who can decide a request now, or what to change when nobody can. */
function whoDecides(request, what) {
    if (!request.approver)
        return null;
    const { label, deciders, nobody } = request.approver;
    const role = label ? `“${label}”` : 'the named role';
    const company = request.companyName ?? 'this company';
    if (nobody) {
        const names = nobody.names ?? [];
        const cause = {
            earlier: `: ${names.join(' and ')} ${names.length > 1 ? 'hold' : 'holds'} ${role} from before it could approve this. Give it to them again. Or name another role as the approver in Customize.`,
            asker: `: the only person in ${company} who holds ${role} is the one who asked. Give ${role} to someone else.`,
            empty: `: no one in ${company} holds ${role}. Give it to someone other than the person who asked.`,
            other: '. Name another role as the approver in Customize.',
        }[nobody.because];
        return `Nobody can approve this now${cause}`;
    }
    if (request.viewerMayDecide || deciders.length === 0)
        return null;
    return `Waiting for ${deciders.join(' or ')} to ${what}.`;
}
/**
 * What decides whether an action still waits for a yes: the newest request that
 * is open, of one action's requests for a record, oldest first. A yes to one
 * step is not the yes to the action once that step, asked again, or any later one
 * was declined.
 */
export function openApproval(own) {
    return own.findLast(({ status, amountStep }, at) => status === 'PENDING' ||
        (status === 'APPROVED' &&
            // A step asked again and declined since: this yes was for an earlier
            // version, or for one step of several.
            !(amountStep &&
                own
                    .slice(at + 1)
                    .some((later) => later.status === 'DECLINED' &&
                    (later.amountStep?.step ?? 0) >= amountStep.step))));
}
/**
 * OWNER-APPROVER-1 (B1): whether the record page offers this viewer the
 * decision form: a waiting request, or an approval that no longer counts and
 * can be replaced. Never an approval that stands.
 */
export function approvalFormOffered(request) {
    // Whoever had a part in another step may still say no to this one.
    if (request.viewerDecidedBefore)
        return request.status === 'PENDING';
    return (request.viewerMayDecide === true &&
        (request.status === 'PENDING' ||
            request.lapsed === 'another' ||
            request.lapsed === 'decider' ||
            request.lapsed === 'step'));
}
/** SOURCES-MORE-1: whether a request of their worklist waits for this reader: to
 * answer it, to give a yes again that no longer counts, or, for the owner, to
 * be told that nobody can answer it now. */
export const waitsForReader = (request, reader) => approvalFormOffered(request) ||
    request.viewerMayDecide === true ||
    (request.requestedBy !== reader && Boolean(request.approver?.nobody));
/** What a list shown to a person carries for a record they may not read. */
export function withoutHiddenValues(asked) {
    // STEPS-2: a reader is told figures only step by step, where they may read
    // what is posted (`approvalLinkedSteps`); never the asker's copy of them.
    const { stepFigures, ...request } = asked;
    void stepFigures;
    if (!request.valuesHidden)
        return request;
    const { reviewedLine, resolvedDateTimes, linkedSteps, ...rest } = request;
    void reviewedLine;
    void linkedSteps;
    void resolvedDateTimes;
    return { ...rest, input: null };
}
/** Said where Approve would stand, and to whoever asks for it all the same. */
export const APPROVAL_VALUE_HIDDEN_SENTENCE = 'This request changes a value that is not shown to you, so you cannot approve it. Somebody who may see that value approves it.';
/** The proposed values of a request, by field. */
export const proposedValues = ({ kind, input, }) => {
    const values = kind === 'change' ? input?.patch : input;
    return values && typeof values === 'object' && !Array.isArray(values)
        ? values
        : {};
};
/** LOOKUP-KEEP-1: the request without `hidden`, and which of them it names. */
export function withoutWithheldValues(request, hidden) {
    const values = proposedValues(request);
    const withheld = Object.keys(values).filter((id) => hidden.has(id));
    if (!withheld.length)
        return request;
    const without = (all) => Object.fromEntries(Object.entries(all).filter(([id]) => !hidden.has(id)));
    const { resolvedDateTimes } = request;
    return {
        ...request,
        input: request.kind === 'change'
            ? { ...request.input, patch: without(values) }
            : without(values),
        ...(resolvedDateTimes
            ? { resolvedDateTimes: without(resolvedDateTimes) }
            : {}),
        withheldFieldIds: withheld,
    };
}
/** APPROVE-BY-AMOUNT-1: said to an approver who may not see the amount. */
export const APPROVAL_AMOUNT_HIDDEN_SENTENCE = 'You may not see the amount of this record, and this approval goes by the amount, so you cannot approve it. You can decline it, or somebody who may see the amount approves it. To change this, the owner adds the permission to read the record and its lines to your staff role in Customize, and then gives you that role again.';
/** The amount was emptied after the request, or can no longer be worked out. */
export const APPROVAL_AMOUNT_MISSING_SENTENCE = 'The amount of this record is missing or cannot be worked out now, so nobody can approve it. Fill in the missing price or amount and ask for the approval again.';
/** Any failure to read it but a policy denial; other requests are not touched. */
export const APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE = 'The amount of this record could not be read just now, so this request cannot be approved. Try again in a moment. A record with more than a thousand lines cannot be read at once: split it into smaller ones and ask again.';
/** Why this person is offered no Approve for the amount, or null. */
export function approvalAmountSentence(request) {
    if (!request.amountHidden)
        return null;
    if (!request.amountUnread)
        return APPROVAL_AMOUNT_HIDDEN_SENTENCE;
    const why = request.amountUnread === 'missing'
        ? APPROVAL_AMOUNT_MISSING_SENTENCE
        : APPROVAL_AMOUNT_UNAVAILABLE_SENTENCE;
    return request.status === 'PENDING' ? `${why} You can decline it.` : why;
}
/** One person gives one step (0300): said after a press that was refused. */
export const APPROVAL_DECIDED_BEFORE_SENTENCE = 'One person gives one step, and you asked for or approved another step of this. Somebody else gives this one, or gives the other step in your place; the request says who can.';
/** Whoever could give it holds the owner back until the owner changes that. */
const OTHER_PERSON_CANNOT = 'If they cannot, because they may not see the amount or cannot sign in now, the owner gives them the right or takes the role away from them.';
/** The same on the request itself, with who can give which step. */
export function approvalOtherStepSentence(request) {
    if (!request.viewerDecidedBefore)
        return null;
    const { step, names } = request.viewerInstead ?? { step: 0, names: [] };
    const who = names.join(' or ');
    if (who && step !== request.amountStep?.step)
        return `One person gives one step, and you already approved step ${String(step)} of this. ${who} can give step ${String(step)} in your place, under Record approvals; then you can approve this one. ${OTHER_PERSON_CANNOT}`;
    return `One person gives one step, and you asked for or approved another step of this. ${who
        ? `${who} can approve this one. ${OTHER_PERSON_CANNOT}`
        : 'Nobody else can approve this one now: the owner gives somebody else the role it needs.'}`;
}
/**
 * BATCH-250A (LABOUR-COST-1 review M2, ruling): whoever may not read a record
 * cannot approve a change to it, staged change or move alike, and since
 * SOURCES-MORE-1 does not decline it either: a list says how many such
 * requests wait. The owner, who may read every record, can approve it only when
 * the request lets its requester decide too or the owner did not ask for it;
 * the page names the owner only where that is true for this request (review
 * fix M2-a). This sentence is that case for a waiting request.
 */
export const APPROVAL_READ_REQUIRED_SENTENCE = 'You may not read this record, so you cannot answer this request. Someone who may read the record does, and the owner always can.';
/** BATCH-250A fix (review M2-c): any read failure but a policy denial. */
export const APPROVAL_READ_UNAVAILABLE_SENTENCE = 'This record could not be read just now, so this request cannot be approved. Try again in a moment.';
/** READ-RIGHT-1: nothing reads a record of this type, so nobody is guessed to. */
export const APPROVAL_READ_UNDECLARED_SENTENCE = 'This application has nothing that reads a record of this type for a person, so nobody can approve this request. Trying again does not help: the owner can ask the assistant in Customize to take the approval off.';
/**
 * READ-RIGHT-1: who can change it that a person may not read what waits for
 * their approval, and that nothing is lost meanwhile. Shown beside the
 * refusal, on a request that waits.
 */
export const APPROVAL_READ_CHANGE_SENTENCE = 'To change this, the owner adds the permission to read the record to your staff role in Customize, and then gives you that role again. The request waits until somebody decides it.';
/**
 * BATCH-250A fix (review M2-a, M2-c): the one sentence a person who cannot
 * approve a request for want of its read is shown, true for this request.
 * - `requesterMayDecide`: the request's own approval lets its requester
 *   decide (then the owner, who may read every record, always can).
 */
export function approvalReadSentence(request, requesterMayDecide) {
    const waiting = request.status === 'PENDING';
    if (request.readRefused === 'undeclared')
        return APPROVAL_READ_UNDECLARED_SENTENCE;
    if (request.readRefused !== 'policy')
        return waiting
            ? APPROVAL_READ_UNAVAILABLE_SENTENCE
            : 'This record could not be read just now, so this approval cannot be replaced. Try again in a moment.';
    if (waiting)
        return requesterMayDecide
            ? APPROVAL_READ_REQUIRED_SENTENCE
            : 'You may not read this record, so you cannot answer this request. Another person who may read the record, and did not ask for it, must answer it.';
    return requesterMayDecide
        ? 'You may not read this record, so you cannot replace this approval. Someone who may read the record can, and the owner always can.'
        : 'You may not read this record, so you cannot replace this approval. Another person who may read the record, and did not ask for it, can.';
}
