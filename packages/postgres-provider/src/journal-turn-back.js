import { JOURNAL_ENGINE } from '../../canonical-model/src/monthly-books.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { booksRefused } from './books-refused.js';
import { storageOf } from './charge-so-far.js';
import { ledgerDimensionColumns } from './ledger-capability-executor.js';
import { queryOf } from './line-stock-position-read.js';
import { withRecordRead } from './record-writer-transaction.js';
import { hasValue } from './row-matches.js';
const entry = (one) => `Journal entry ${String(one)}`;
const refused = (reason, sentence) => ({
    kind: 'refused',
    reason,
    ...(sentence && { sentence }),
});
/** What it is when nothing is left to turn back. */
const settledAs = (found) => found.state === 'posted'
    ? refused('already', `${entry(found.entryNumber)} was turned back on ${found.reverseOn} by journal entry ${String(found.reversalEntryNumber)}. That happens once.`)
    : refused('named', `${entry(found.entryNumber)} says itself that it is reversed on ${found.reverseOn}. It is turned back on that day, on the journal's page, and not on another one.`);
const closedWords = (through) => `The books are closed through ${through}. Name a later day, or ask who may to open that month again.`;
const beforeWords = (posted) => `The journal is dated ${posted}. It cannot be turned back before that day.`;
/** The ledger's own refusal at the press, in words. */
const lastWord = (error) => {
    const message = error instanceof Error ? error.message : '';
    const day = /: (\d{4}-\d{2}-\d{2})$/u.exec(message)?.[1];
    if (message === 'ledger.reversalPosted')
        return refused('already');
    if (message.startsWith('ledger.reversalNamed'))
        return refused('named');
    if (message.startsWith('ledger.closedBooks'))
        return refused('closed', day && closedWords(day));
    if (message.startsWith('ledger.reversalBeforeEntry'))
        return refused('day', day && beforeWords(day));
    if (message === 'ledger.reversalNotDue')
        return refused('day');
    if (message === 'ledger.previewChanged' ||
        message === 'ledger.staleRevision' ||
        message === 'ledger.reversalUnscheduled')
        return refused('changed');
    if (message === 'ledger.unavailable')
        return refused('notAllowed');
    const books = booksRefused(error);
    if (books)
        return refused('refused', books);
    throw error;
};
/** The Post of a journal type. */
export function postOf(view, entityId) {
    const post = parsePinnedOperationCatalog(view.projections.operation.payload).find((op) => {
        const { documentPosting } = op;
        return (op.lifecycle === 'active' &&
            documentPosting?.engine === JOURNAL_ENGINE &&
            documentPosting.header?.entity === entityId);
    });
    return post;
}
export function turnBackEngine(options) {
    const read = async (view, thing, day) => {
        const found = postOf(view, thing.entityId);
        if (!found || !thing.recordId || !thing.company)
            return null;
        const { rows } = await withRecordRead(options.pool, trustedContextForRequestRuntimeView(view), (client) => client.query('SELECT platform.ledger_turn_back_review($1,$2,$3,$4,$5::date) AS told', [
            view.release.releaseId,
            found.operationId,
            thing.company,
            thing.recordId,
            day,
        ])).catch((error) => {
            if (error.message === 'ledger.unavailable')
                return { rows: ['withheld'] };
            throw error;
        });
        const [row] = rows;
        return row === 'withheld' ? row : (row?.told ?? null);
    };
    /** Whether the journal itself names the day it is reversed on. A person who
     * turns one back writes nothing on it. */
    const saysItself = async (view, thing) => {
        const { roles } = postOf(view, thing.entityId).documentPosting;
        if (roles.reverseOn === undefined)
            return false;
        const storage = await storageOf(options.pool, view);
        return withRecordRead(options.pool, trustedContextForRequestRuntimeView(view), (client) => hasValue(client, storage, thing.entityId, thing.recordId, roles.reverseOn));
    };
    /** Its lines are on the review, so it is shown to who reads every journal and
     * every line of one: a person kept to their own is not told a part. */
    const may = async (view, thing) => {
        const found = postOf(view, thing.entityId);
        if (!found || !thing.company)
            return false;
        const { lines } = found.documentPosting;
        const line = (await storageOf(options.pool, view)).relations.find(({ relationId }) => relationId === lines.relation).sourceEntityId;
        return ((await options.operationGateway.previewTaskEligibility(view, [found.operationId], thing.company)) === 'eligible' &&
            (await options.queryGateway.authorizeWholeTypes(view, [thing.entityId, line].map((entityId) => ({
                entityId,
                queryId: queryOf(entityId),
            })), thing.company)) !== null);
    };
    return Object.freeze({
        kind: 'turnBack',
        may,
        /** Only on a journal that stands: not on a draft, nor on one taken back. */
        there: async (view, thing) => {
            const found = await read(view, thing, null);
            return found && found !== 'withheld' && found.state === 'open'
                ? {}
                : null;
        },
        async read(view, thing, answers, { filled }) {
            let { day } = answers;
            // BOOKS-IN-1: a whole list goes back with each journal on its own day, so
            // that every month is as it was. No person types this answer.
            if (filled && answers.onItsOwnDay === 'yes') {
                const stands = await read(view, thing, null);
                // Inside a transaction nothing can be asked after a refusal.
                if (stands === 'withheld')
                    return refused('notAllowed');
                if (stands)
                    day = stands.postedOn;
            }
            const found = await read(view, thing, filled ? (day ?? null) : null);
            if (found === 'withheld')
                return refused('notAllowed');
            if (!found)
                return refused('notPosted');
            if (found.state === 'posted' && (await saysItself(view, thing)))
                return { ...settledAs(found), planned: true };
            if (found.state !== 'open')
                return settledAs(found);
            const { entryNumber, postedOn, today, closedThrough } = found;
            if (!filled || !day)
                return {
                    kind: 'ask',
                    parts: [],
                    starts: { day: today },
                    hints: [
                        `${entry(entryNumber)} is dated ${postedOn}.${closedThrough ? ` The books are closed through ${closedThrough}.` : ''}`,
                    ],
                    problem: null,
                };
            if (closedThrough !== null && day <= closedThrough)
                return refused('closed', closedWords(closedThrough));
            if (day < postedOn)
                return refused('day', beforeWords(postedOn));
            if (day > today)
                return refused('day', `Today is ${today}. Name that day or an earlier one.`);
            const post = postOf(view, thing.entityId);
            const input = {
                recordId: thing.recordId,
                expectedRevision: found.revision,
                arguments: { reversalDigest: found.digest, reverseOn: day },
            };
            return {
                kind: 'review',
                parts: [
                    {
                        kind: 'facts',
                        rows: [
                            {
                                label: 'Turns back',
                                value: `${entry(entryNumber)}, dated ${postedOn}`,
                            },
                            { label: 'On', value: day },
                        ],
                    },
                    {
                        kind: 'table',
                        title: 'What is posted',
                        columns: [
                            { label: 'Account' },
                            { label: `Debit ${found.currency}`, figures: true },
                            { label: `Credit ${found.currency}`, figures: true },
                            ...ledgerDimensionColumns(view, found.kinds).map((label) => ({
                                label,
                            })),
                        ],
                        rows: found.rows,
                    },
                    {
                        kind: 'follows',
                        sentences: [
                            `It is the exact opposite of ${entry(entryNumber).toLowerCase()}. Both stay in the books, and each names the other.`,
                            'It happens once. If it was wrong, write the journal again.',
                        ],
                    },
                ],
                agreed: input,
                // The journal, the books and its accounts, found under the first lock.
                locks: null,
                run: async ({ requestKey }) => {
                    try {
                        const done = await options.operationGateway.invoke(view, {
                            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId: post.operationId,
                            input,
                            idempotencyKey: requestKey,
                            // The person's one yes covers what `agreed` holds.
                            confirmationGrant: options.mediation.issueTurnBackGrant(view, post.operationId, input),
                        }, options.mediation.issueInvocation(view, 'UI', thing.company ?? undefined));
                        if (done.outcome !== 'succeeded')
                            return refused('unavailable');
                    }
                    catch (error) {
                        return lastWord(error);
                    }
                    const now = await read(view, thing, null);
                    return {
                        kind: 'done',
                        says: [
                            now && now !== 'withheld' && now.state === 'posted'
                                ? `${entry(entryNumber)} was turned back on ${day} by journal entry ${String(now.reversalEntryNumber)}.`
                                : `${entry(entryNumber)} was turned back on ${day}.`,
                        ],
                    };
                },
            };
        },
    });
}
