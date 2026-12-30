import { companyAccountHorizon } from './open-item-detail.js';
import { declaresJournalCostObject } from '../../canonical-model/src/ledger-cost-object.js';
import { reversalRefusalKnown, reversalRefusalWords, } from '../../canonical-model/src/reversal-words.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestRead, withTrustedRequestTransaction, } from './request-context.js';
/**
 * SIGNIN-CARE-1: the reversal a posted journal named ("Reverse on"), put in
 * the books by a person. Posted by nobody, it stops the month from closing
 * (`ledger.closeReversalDue`). The journal's own Post operation, permission
 * and single-use confirmation carry it: on a journal that is posted already,
 * its review is the exact mirror, and its confirmation posts that mirror once
 * on the day the journal named, never before it (migration 0278).
 */
export const REVERSAL_DIGEST = 'reversalDigest';
export const APPLY_REVERSAL = 'platform.ledger_apply_reversal_post';
/** BOOKS-GAPS-1: a journal that named no day, on one the person names (0402). */
export const TURNED_BACK_ON = 'reverseOn';
export const APPLY_TURN_BACK = 'platform.ledger_apply_turn_back';
/** The reversal as this person may read it; null when the journal has none. */
const readReversal = async (client, at) => (await client.query('SELECT platform.ledger_reversal_review($1,$2,$3,$4) AS review', [at.releaseId, at.operationId, at.company, at.recordId])).rows[0].review;
/** Who turned a journal back, when and by which entry; null where nobody did,
 * or for a person who may not post journals here. */
const turnedBack = async (client, { releaseId, operationId, company, recordId }) => {
    const { told } = (await client.query('SELECT platform.ledger_turned_back($1,$2,$3,$4) AS told', [releaseId, operationId, company, recordId])).rows[0];
    return told?.state === 'posted' ? told : null;
};
export const reversalReview = (pool, context, at) => withTrustedRequestTransaction(pool, context, (client) => readReversal(client, at));
export const openHousekeeping = async (client) => (await client.query('SELECT platform.staff_housekeeping_open() AS jobs')).rows[0].jobs;
/** Whether reversals are posted here without a press, right now. */
export const reversesByItself = async (client) => (await openHousekeeping(client)).some(({ job }) => job === 'reversals');
export function reviewedReversal(recordId, mirror, kinds) {
    return {
        input: {
            recordId,
            expectedRevision: mirror.revision,
            arguments: { [REVERSAL_DIGEST]: mirror.reversalDigest },
        },
        summary: `Post the reversal of journal entry ${String(mirror.entryNumber)}, dated ${mirror.reverseOn}. It is the exact opposite of that entry and is posted once.`,
        columns: [
            'Account',
            'Debit ' + mirror.currency,
            'Credit ' + mirror.currency,
            ...kinds,
        ],
        rows: mirror.rows,
    };
}
/** A press by hand that the ledger refused for a cause a person can remove. */
export function reversalPressRefused(error) {
    if (error instanceof Error && reversalRefusalKnown(error.message))
        throw Object.assign(new Error(`The reversal was not posted. ${reversalRefusalWords(error.message)}`), { code: 'SEMANTIC_OPERATION_INPUT_INVALID' });
    throw error;
}
/** LOST-SAYS-1: the zone of the journal's company, only where a try is told. */
const tried = async (client, company, row) => row.reason === undefined
    ? {}
    : {
        refused: {
            at: row.triedAt ?? null,
            zone: (await companyAccountHorizon(client, company)).zone,
            why: reversalRefusalWords(row.reason),
        },
    };
async function eachTried(client, journals, company = '') {
    const told = [];
    for (const { reason, triedAt, ...journal } of journals)
        told.push({
            ...journal,
            ...(await tried(client, journal.companyId ?? company, {
                ...(reason !== undefined && { reason, triedAt }),
            })),
        });
    return told;
}
export const waitingReversals = async (client, company = null) => {
    const { waiting } = (await client.query('SELECT platform.ledger_reversals_waiting($1) AS waiting', [company])).rows[0];
    return {
        total: waiting.total,
        totals: waiting.totals,
        journals: await eachTried(client, waiting.journals),
    };
};
/** What the pages read: one journal's reversal and every one that waits, for a
 * person who may post journals, and the journals that stop a close, for a
 * person who may close. What a page shows joins the page's read snapshot; what
 * stopped a close is read afresh, after the refusal. */
export function journalReversalsRead(pool) {
    const read = (view, run) => withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), run);
    return {
        async ofJournal(view, company, record) {
            const post = parsePinnedOperationCatalog(view.projections.operation.payload).find((operation) => operation.lifecycle === 'active' &&
                operation.documentPosting?.header?.entity === record.entityId);
            if (!post)
                return null;
            const at = {
                releaseId: view.release.releaseId,
                operationId: post.operationId,
                company,
                recordId: record.recordId,
            };
            return read(view, async (client) => {
                // BOOKS-GAPS-1: without a cost column its Post takes no day of its own,
                // so all there can be is that a person turned it back.
                if (!declaresJournalCostObject(post))
                    return turnedBack(client, at);
                const found = await readReversal(client, at);
                if (found?.state !== 'open')
                    return found;
                return {
                    state: 'open',
                    operationId: post.operationId,
                    entryNumber: found.entryNumber,
                    reverseOn: found.reverseOn,
                    due: found.due,
                    byItself: await reversesByItself(client),
                    ...(await tried(client, company, found)),
                };
            });
        },
        waiting: (view, company) => read(view, (client) => waitingReversals(client, company)),
        due: (view, company, through) => withTrustedRequestTransaction(pool, trustedContextForRequestRuntimeView(view), async (client) => {
            const { due } = (await client.query('SELECT platform.ledger_reversals_due($1,$2::date) AS due', [
                company,
                through,
            ])).rows[0];
            return {
                total: due.total,
                journals: await eachTried(client, due.journals, company),
            };
        }),
    };
}
