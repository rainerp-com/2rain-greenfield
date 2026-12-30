import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { booksRefused } from './books-refused.js';
import { postOf } from './journal-turn-back.js';
import { insidePress, withRecordRead } from './record-writer-transaction.js';
export const LINE_DOUBTS = {
    unknown: (code) => `there is no account ${code} in this company. Add it first, or correct the code.`,
    inactive: (code) => `account ${code} is switched off. Switch it on, or use another one.`,
    papers: (code) => `account ${code} is written by invoices, bills and payments only. Bring those in, or use another account.`,
    engine: (code) => `account ${code} is written by stock only, so that the books and the goods agree. Use another account.`,
    notPositive: () => 'the amount has to be more than 0.',
    decimals: (_, amount) => `${amount} has more decimals than its currency.`,
    // The ledger's own names for a line on the account of a sales tax (0317).
    handTaxNoPlace: (code) => `account ${code} is the account of a sales tax, and these lines have no place to say which tax. Add “Tax on journal lines” in Customize first, or use another account.`,
    handTaxMissing: (code) => `account ${code} is the account of a sales tax. Say on this line which tax, and whether it was claimed back or is a payment.`,
    handTaxUnknown: (code) => `account ${code} is not the account of the tax this line names. Write the tax by its name, or use the account of that tax.`,
    handTaxAmbiguous: (code) => `two taxes of this name use account ${code}, so the line cannot say which one it means. Give one of them an account of its own first.`,
    handTaxElsewhere: (code) => `the line names a sales tax, and account ${code} is no tax account. Leave the tax out, or use the account of that tax.`,
};
export const refusedAs = (reason, sentence) => ({
    kind: 'refused',
    reason,
    sentence,
});
/** Exact, from the ledger's own text: 1010.5 and 990.50. */
const tenThousandths = (text) => {
    const [whole = '0', part = ''] = text.replace('-', '').split('.');
    return (BigInt(whole + part.padEnd(4, '0').slice(0, 4)) *
        (text.startsWith('-') ? -1n : 1n));
};
const plain = (amount, places) => {
    const digits = String(amount < 0n ? -amount : amount).padStart(5, '0');
    const part = digits.slice(-4).replace(/0+$/u, '').padEnd(places, '0');
    return digits.slice(0, -4) + (part ? `.${part}` : '');
};
function problemOf(found) {
    const { currency, day, booksStart, closedThrough, count } = found;
    if (booksStart === null)
        return refusedAs('closed', 'The books of this company have not started yet. Set the day they start first.');
    if (found.places === null)
        return refusedAs('refused', `The books do not know the currency “${currency}”. Use its three capital letters, for example CAD.`);
    if (closedThrough !== null && day <= closedThrough)
        return refusedAs('closed', `The books are closed through ${closedThrough}, and this is dated ${day}.`);
    if (day < booksStart)
        return refusedAs('closed', `The books start on ${booksStart}, and this is dated ${day}.`);
    if (found.lines.length)
        return {
            kind: 'refused',
            reason: 'refused',
            sentence: 'Some of its lines cannot be posted.',
            lines: [...found.lines]
                .sort((a, b) => a.line - b.line)
                .map(({ line, account, amount, doubt }) => ({
                line,
                says: LINE_DOUBTS[doubt](account, amount),
                ...(doubt === 'unknown' && { missing: account }),
            })),
        };
    const [debit, credit] = [found.debit, found.credit].map(tenThousandths);
    if (debit !== credit) {
        const say = (amount) => `${plain(amount, found.places)} ${currency}`;
        return refusedAs('refused', `Debit is ${say(debit)} and credit is ${say(credit)}: ${say(debit - credit)} ${debit > credit ? 'of credit' : 'of debit'} is missing.`);
    }
    return count < 2 || count > 200
        ? refusedAs('refused', count < 2
            ? 'An entry needs at least two lines, one debit and one credit.'
            : `An entry holds at most 200 lines, and this one has ${String(count)}. Split it into several.`)
        : null;
}
/** A type's own “ready” move and its own Post, and how a step presses them: for
 * every step that makes an entry of a journal and its lines. */
export function journalPresses({ operationGateway, mediation }) {
    const actsOf = (view, thing) => {
        const post = postOf(view, thing.entityId);
        if (!post)
            return null;
        const { state } = post.documentPosting;
        const ready = parsePinnedOperationCatalog(view.projections.operation.payload).find(({ lifecycle, effect }) => lifecycle === 'active' &&
            effect.kind === 'transitionStateEffect' &&
            effect.toStateId === state.from);
        return ready
            ? {
                post: post.operationId,
                ready: ready.operationId,
                reviewed: declaresJournalCostObject(post),
            }
            : null;
    };
    const invoke = (view, thing, operationId, input, idempotencyKey, 
    /** `true`: the yes of whoever runs this; or the grant of its review. */
    confirmed) => operationGateway.invoke(view, {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey,
        // The person's one yes covers what `agreed` holds.
        confirmationGrant: typeof confirmed === 'string'
            ? confirmed
            : confirmed
                ? mediation.issueConfirmationGrant(view, operationId, input)
                : null,
    }, mediation.issueInvocation(view, 'UI', thing.company));
    return { actsOf, invoke };
}
/** What the books say no to, in words; a fault stays one. */
export const said = (error) => {
    if (error instanceof Error && error.message === 'ledger.unavailable')
        return { kind: 'refused', reason: 'notAllowed' };
    const books = booksRefused(error);
    if (books)
        return refusedAs('refused', books);
    throw error;
};
export function postJournalEngine(options) {
    const { pool, operationGateway, mediation } = options;
    const { actsOf, invoke } = journalPresses(options);
    const doubtsOf = async (view, thing, post) => (await withRecordRead(pool, trustedContextForRequestRuntimeView(view), (client) => client.query('SELECT platform.ledger_entry_doubts($1,$2,$3,$4) AS told', [view.release.releaseId, post, thing.company, thing.recordId]))).rows[0].told;
    return Object.freeze({
        kind: 'postJournal',
        async may(view, thing) {
            const acts = actsOf(view, thing);
            return (acts !== null &&
                (await operationGateway.previewTaskEligibility(view, [acts.ready, acts.post], thing.company)) === 'eligible');
        },
        async read(view, thing, answers, { filled }) {
            const acts = actsOf(view, thing);
            if (!acts)
                return { kind: 'refused', reason: 'unavailable' };
            if (!filled || !thing.recordId)
                return {
                    kind: 'ask',
                    parts: [
                        {
                            kind: 'follows',
                            sentences: [
                                'Each is posted to the books with all its lines, or it does not come in.',
                                'Taking them back posts the exact opposite of each, on its own day. Both stay in the books.',
                            ],
                        },
                    ],
                    starts: {},
                    problem: null,
                };
            // Reading it takes the move to “ready”, which stands only with the rest of
            // the transaction that makes the record.
            if (!insidePress(pool, trustedContextForRequestRuntimeView(view)))
                return { kind: 'refused', reason: 'unavailable' };
            const { recordId } = thing;
            try {
                const ready = await invoke(view, thing, acts.ready, { recordId, expectedRevision: Number(answers.revision) }, openedRecordKey(recordId, `${answers.mode ?? ''} journal ready`), false);
                const revision = ready.readBack?.revision;
                if (ready.outcome !== 'succeeded' || !revision)
                    return { kind: 'refused', reason: 'unavailable' };
                const found = await doubtsOf(view, thing, acts.post);
                if (!found)
                    return { kind: 'refused', reason: 'unavailable' };
                const problem = problemOf(found);
                if (problem)
                    return problem;
                // A journal whose lines carry marks (a job, a shop) is posted only with
                // the grant of its own review. The caller's one yes covers it: looking
                // gives none and stores none, and the press below makes its own.
                const prepared = acts.reviewed
                    ? await operationGateway.prepareIssueConfirmation(view, acts.post, recordId, thing.company, undefined, undefined, false)
                    : null;
                const input = prepared?.review.input ?? {
                    recordId,
                    expectedRevision: revision,
                };
                const { day, currency, debit, credit, places } = found;
                const amount = (text) => plain(tenThousandths(text), places);
                return {
                    kind: 'review',
                    parts: [
                        {
                            kind: 'totals',
                            rows: [
                                { label: 'Debit', amount: amount(debit), currency },
                                { label: 'Credit', amount: amount(credit), currency },
                            ],
                        },
                    ],
                    moves: { currency, amount: amount(debit) },
                    agreed: { day, currency, debit, credit, input },
                    locks: null,
                    run: async (yes) => {
                        try {
                            const done = await invoke(view, thing, acts.post, input, yes.requestKey, prepared
                                ? mediation.issueJournalGrant(view, acts.post, input)
                                : true);
                            return done.outcome === 'succeeded'
                                ? {
                                    kind: 'done',
                                    says: [],
                                    ...(done.readBack && { revision: done.readBack.revision }),
                                }
                                : { kind: 'refused', reason: 'unavailable' };
                        }
                        catch (error) {
                            return said(error);
                        }
                    },
                };
            }
            catch (error) {
                return said(error);
            }
        },
    });
}
