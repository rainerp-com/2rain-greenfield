/**
 * BOOKS-GAPS-1: what is left of an invoice is written off, behind the catalogue:
 * one credit note of the type its company made for that, issued into the books
 * and used on the invoice, in one transaction or not at all. Each step is the
 * operation its own button runs, with that person's rights. What is read before
 * the yes is a rehearsal of the very press, undone at its end.
 */
import { randomUUID } from 'node:crypto';
import { MOVE_APPROVAL_REQUIRED } from '../../canonical-model/src/move-approval.js';
import { isOpenItemIssue, } from '../../canonical-model/src/open-item.js';
import { isWriteOff, WRITE_OFF_LINE, } from '../../canonical-model/src/write-off.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { TickRowsLeft } from '../../runtime/src/tick-engine.js';
import { storageOf } from './charge-so-far.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { fieldOf, queryOf } from './line-stock-position-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { booksRefused } from './books-refused.js';
import { refuseWriteOff, WRITE_OFF_REFUSALS, } from './open-item-capability-executor.js';
import { commitConfirmedSteps, rehearseConfirmedSteps, withConfirmedStepRequest, withRecordWrite, } from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { decimal, holdOpenRows, readOpenRows, units, } from './settle-rows.js';
const refused = (reason, sentence) => ({
    kind: 'refused',
    reason,
    ...(sentence && { sentence }),
});
/** What the engines behind it refuse, in the words of this act. */
const whyNot = (error) => {
    if (error instanceof TickRowsLeft)
        return refused('changed');
    if (error.code === MOVE_APPROVAL_REQUIRED)
        return refused('needsApproval');
    const message = error instanceof Error ? error.message : '';
    if (message === WRITE_OFF_REFUSALS.taxed)
        return refused('taxed');
    if (message === WRITE_OFF_REFUSALS.carries)
        return refused('taxed', WRITE_OFF_REFUSALS.carries);
    if (message === WRITE_OFF_REFUSALS.right)
        return refused('notAllowed');
    if (message.startsWith('ledger.closedBooks'))
        return refused('closed');
    if (/^(?:openItemPost\.forwardDate|ledger\.beforeBooksStart)/u.test(message))
        return refused('day');
    if (/^(?:openItemPost\.lineAccount|ledger\.(?:ambiguousRole|unmappedRole|accountInactive))/u.test(message))
        return refused('account');
    if (/^openItem\.(?:targetNotOpen|exceedsBalance|recordChanged|sourceNotOpen)/u.test(message))
        return refused('changed');
    const books = booksRefused(error);
    if (books)
        return refused('refused', books);
    throw error;
};
export function writeOffEngine(options) {
    const { pool, operationGateway, mediation, queryGateway } = options;
    const inScope = trustedContextForRequestRuntimeView;
    const shapeOf = async (view, entityId) => {
        const catalog = parsePinnedOperationCatalog(view.projections.operation.payload).filter((op) => op.lifecycle === 'active');
        const target = await storageOf(pool, view);
        const createOf = (type) => catalog.find((op) => op.effect.kind === 'createRecordEffect' &&
            op.effect.entity.targetId === type)?.operationId;
        // The first in the same order as the design offers it (`writeOffOffers`).
        for (const op of [...catalog].sort((a, b) => a.operationId < b.operationId ? -1 : 1)) {
            const use = 'openItem' in op ? op.openItem : undefined;
            if (use?.bindingVersion !== 'openItem.apply/v1' ||
                use.target.entityId !== entityId ||
                !isWriteOff(use.source) ||
                !use.source.lines)
                continue;
            const credit = use.source;
            const issueOf = (type) => catalog.flatMap((one) => 'openItem' in one &&
                isOpenItemIssue(one.openItem) &&
                one.openItem.item.entityId === type
                ? [{ operationId: one.operationId, item: one.openItem.item }]
                : [])[0];
            const issue = issueOf(credit.entityId);
            const party = target.relations.find((r) => r.relationId === credit.counterpartyRelationId);
            const create = createOf(credit.entityId);
            const createLine = createOf(credit.lines.entityId);
            if (issue && party && create && createLine && credit.posting)
                return {
                    // As its own Issue has it: with the field of its day.
                    invoice: issueOf(use.target.entityId)?.item ?? use.target,
                    credit,
                    partyEntityId: party.targetEntityId,
                    accountFieldId: credit.posting.counterRole.lineAccountFieldId,
                    create,
                    createLine,
                    issue: issue.operationId,
                    apply: op.operationId,
                };
        }
        return null;
    };
    const eligible = async (view, { create, createLine, issue, apply, invoice, credit }, company) => {
        for (const operationId of [create, createLine, issue, apply])
            if ((await operationGateway.previewTaskEligibility(view, [operationId], company)) !== 'eligible')
                return false;
        // Whole documents only, as they are settled (`settle-rows.ts`).
        if (!(await queryGateway.authorizeWholeTypes(view, [invoice.entityId, credit.entityId].map((entityId) => ({
            entityId,
            queryId: queryOf(entityId),
        })), company)))
            return false;
        return withTrustedRequestRead(pool, inScope(view), (client) => refuseWriteOff(client, view, company, credit.entityId)).then(() => true, (error) => {
            if (error.message === WRITE_OFF_REFUSALS.right)
                return false;
            throw error;
        });
    };
    /** The invoice with something left of it, and today at its company. */
    const standing = async (view, shape, { company, recordId }) => withTrustedRequestRead(pool, inScope(view), async (client) => {
        const target = await storageOf(pool, view);
        return withModuleRuntimeRole(client, async () => ({
            row: (await readOpenRows(client, target, [{ item: shape.invoice }], company, [{ entityId: shape.invoice.entityId, recordId: recordId }], true))[0],
            today: (await readCompanyCivilDays(client, company, new Date(), [0])).get(0).day,
        }));
    });
    /** The accounts of its kind, and the one the company named for it. */
    const accountsOf = async (view, { issue }, company) => (await withTrustedRequestRead(pool, inScope(view), (client) => client.query('SELECT platform.open_item_cash_choices($1,$2,$3) AS choices', [
        view.release.releaseId,
        issue,
        company,
    ]))).rows[0]?.choices ?? [];
    /** The very press: the credit note, its Issue and its use on the invoice. */
    const press = async (view, shape, { company, row, reason, day, code }, key) => {
        const { credit } = shape;
        const { scale } = credit;
        const recordId = openedRecordKey(key, 'write off record');
        const amount = decimal(units(row.balance, scale), scale);
        await withRecordWrite(pool, inScope(view), async (client) => holdOpenRows(client, await storageOf(pool, view), {
            opens: [{ item: shape.invoice }],
            partyEntityId: shape.partyEntityId,
        }, { tenantId: view.tenantId, environmentId: view.environmentId }, company, [row]));
        const step = (part, run) => withConfirmedStepRequest(view, openedRecordKey(key, `write off ${part} request`), (child) => run(async (operationId, input, confirmed) => {
            const done = await operationGateway.invoke(child, {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: openedRecordKey(key, `write off ${part}`),
                // The person's one yes covers every step of it.
                confirmationGrant: confirmed
                    ? mediation.issueConfirmationGrant(child, operationId, input)
                    : null,
            }, mediation.issueInvocation(child, 'UI', company));
            if (done.outcome !== 'succeeded')
                throw new Error(WRITE_OFF_REFUSALS.right);
        }, child));
        await step('create', (invoke) => invoke(shape.create, {
            recordId,
            legalEntityId: company,
            values: {
                [fieldOf(credit.entityId, 'name')]: reason,
                [credit.currencyFieldId]: row.currency,
                [credit.posting.documentDateFieldId]: day,
            },
            relations: { [credit.counterpartyRelationId]: row.partyId },
        }, false));
        const line = credit.lines.entityId.replace(':entity.', ':field.');
        await step('line', (invoke) => invoke(shape.createLine, {
            recordId: openedRecordKey(key, 'write off line record'),
            legalEntityId: company,
            values: {
                [line + WRITE_OFF_LINE.number]: '1',
                [line + WRITE_OFF_LINE.words]: reason,
                [credit.lines.amountFieldId]: amount,
                ...(shape.accountFieldId && { [shape.accountFieldId]: code }),
            },
            relations: { [credit.lines.relationId]: recordId },
        }, false));
        const review = await step('issue', async (invoke, child) => {
            const prepared = await operationGateway.prepareIssueConfirmation(child, shape.issue, recordId, company, undefined, undefined, 
            // The one yes of this press covers it: no token of its own leaves.
            false);
            await invoke(shape.issue, prepared.review.input, true);
            return prepared.review;
        });
        await step('use', (invoke) => invoke(shape.apply, {
            recordId,
            expectedRevision: review.input
                .expectedRevision + 1,
            arguments: {
                lines: [
                    {
                        applicationId: openedRecordKey(key, 'write off use record'),
                        target: row.recordId,
                        amount,
                    },
                ],
            },
        }, true));
        return review;
    };
    const doneAs = ({ credit }, company, key) => ({
        kind: 'done',
        says: [
            'What was left is written off. Nothing is owed on this invoice any more.',
        ],
        made: [
            {
                entityId: credit.entityId,
                recordId: openedRecordKey(key, 'write off record'),
                ...(company && { company }),
                label: 'The credit note that writes it off',
            },
        ],
    });
    return Object.freeze({
        kind: 'writeOff',
        may: async (view, thing) => {
            const shape = await shapeOf(view, thing.entityId);
            return (shape !== null &&
                thing.company !== null &&
                (await eligible(view, shape, thing.company)));
        },
        there: async (view, thing) => {
            const shape = await shapeOf(view, thing.entityId);
            if (!shape || !thing.company || !thing.recordId)
                return null;
            return (await standing(view, shape, thing)).row ? {} : null;
        },
        did: async (view, thing, requestKey) => {
            const shape = await shapeOf(view, thing.entityId);
            return shape &&
                (await options.receipts(view, [shape.apply], openedRecordKey(requestKey, 'write off use')))
                ? doneAs(shape, thing.company, requestKey)
                : null;
        },
        async read(view, thing, { reason = '', day = '', account = '' }, { filled }) {
            const shape = await shapeOf(view, thing.entityId);
            const { company } = thing;
            if (!shape || !company || !thing.recordId)
                return refused('unavailable');
            const { row, today } = await standing(view, shape, thing);
            if (!row)
                return refused('notOpen');
            const accounts = await accountsOf(view, shape, company);
            const left = leftOf(row, shape.credit.scale);
            if (!filled) {
                // Said at once, and not after a person has filled in the form.
                try {
                    await withTrustedRequestRead(pool, inScope(view), (client) => refuseWriteOff(client, view, company, shape.credit.entityId, {
                        entityId: shape.invoice.entityId,
                        recordIds: [row.recordId],
                    }));
                }
                catch (error) {
                    return whyNot(error);
                }
                const usual = accounts.filter((one) => one.usual);
                return {
                    kind: 'ask',
                    parts: [],
                    starts: {
                        day: today,
                        ...(usual.length === 1 && { account: usual[0].accountId }),
                    },
                    choices: {
                        account: accounts.map(({ accountId, code, label }) => ({
                            id: accountId,
                            label: `${code} ${label}`,
                        })),
                    },
                    hints: [
                        `${row.currency} ${left} is left to pay.`,
                        'Sales tax that this application does not know of is not seen here: in an invoice brought in from another system, or in a line that only names a tax. Look at the paper first, and ask your accountant if there is tax in it.',
                    ],
                    problem: null,
                };
            }
            const chosen = accounts.find((one) => one.accountId === account);
            if (!chosen)
                return refused('account');
            if (day > today || (row.day !== null && day < row.day))
                return refused('day', `Name a day ${row.day ? `from ${row.day}, the day of the invoice, ` : ''}up to today, ${today}.`);
            const wanted = {
                company,
                row,
                reason: reason.trim(),
                day,
                code: chosen.code,
            };
            const rehearsal = randomUUID();
            let review;
            try {
                review = await rehearseConfirmedSteps(pool, inScope(view), rehearsal, () => press(view, shape, wanted, rehearsal));
            }
            catch (error) {
                return whyNot(error);
            }
            const agreed = {
                row: { ...row },
                reason: wanted.reason,
                day,
                account: [chosen.accountId, chosen.code, chosen.label],
                columns: review.columns.map(String),
                rows: review.rows.map((cells) => cells.map(String)),
            };
            return {
                kind: 'review',
                parts: [
                    {
                        kind: 'facts',
                        rows: [
                            { label: 'Reason', value: wanted.reason },
                            { label: 'On', value: day },
                            { label: 'Goes to', value: `${chosen.code} ${chosen.label}` },
                        ],
                    },
                    {
                        kind: 'totals',
                        rows: [
                            { label: 'Written off', amount: left, currency: row.currency },
                        ],
                    },
                    {
                        kind: 'table',
                        title: 'What is posted',
                        columns: agreed.columns.map((label) => ({ label })),
                        rows: agreed.rows,
                    },
                    {
                        kind: 'follows',
                        sentences: [
                            'One credit note is made, issued and used on this invoice. The customer’s statement shows it, and nothing is owed on the invoice any more.',
                            'If the customer pays after all: take the credit note off the invoice and void it, use the payment, and write off again what stays unpaid.',
                        ],
                    },
                ],
                agreed,
                locks: null,
                run: async ({ requestKey }) => {
                    try {
                        await commitConfirmedSteps(pool, inScope(view), requestKey, async () => {
                            const now = await press(view, shape, wanted, requestKey);
                            const same = (cells) => JSON.stringify(cells.map((one) => one.map(String)));
                            if (same(now.rows) !== same(agreed.rows))
                                throw new TickRowsLeft([row.recordId]);
                        });
                    }
                    catch (error) {
                        return whyNot(error);
                    }
                    return doneAs(shape, company, requestKey);
                },
            };
        },
    });
}
/** With as many decimals as its currency has, as people read it. */
export function leftOf({ balance, currency }, scale) {
    const [whole = '0', part = ''] = decimal(units(balance, scale), scale).split('.');
    const places = new Intl.NumberFormat('en', {
        style: 'currency',
        currency,
    }).resolvedOptions().maximumFractionDigits;
    const cents = part.padEnd(places, '0');
    return cents ? `${whole}.${cents}` : whole;
}
