import { z } from 'zod';
import { receiptComparisonSchema } from './receipt-comparison.js';
import { COST_HOLDING_ROLES } from './recognition.js';
import { dueTermsSchema } from './due-terms.js';
import { returnedGoodsDeclaration } from './open-item-returned-goods.js';
/** SHOP-RESULT-1A: which links of a paper give each declared kind. */
export function dimensionLinks(id) {
    return z
        .array(z
        .strictObject({
        dimensionId: z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/u),
        lineRelationId: id.optional(),
        headerRelationId: id.optional(),
    })
        .refine((link) => link.lineRelationId !== undefined ||
        link.headerRelationId !== undefined, 'Name a link of the lines, of the item, or both.'))
        .min(1)
        .max(3);
}
export function postingCounterRole(id) {
    return z.strictObject({
        defaultRoleId: id,
        allowedRoleIds: z.array(id).min(1).max(32),
        lineRoleFieldId: id.optional(),
        /**
         * BILL-ACCOUNT-1 (opt-in): a text of the item's own lines that holds the
         * number of the account the line goes to, one of its kind in the document's
         * company. A line that says none posts as without this.
         */
        lineAccountFieldId: id.optional(),
        /**
         * ACCT-DOC-CORE (opt-in): a yes/no line field that declares the line
         * stock-moving. In a company enrolled in stock accounting such a line
         * refuses every expense counter by name.
         */
        stockLineFieldId: id.optional(),
        /**
         * ACCT-DOC-CORE (BILL-CLAIM amendment 1, opt-in): the line's item and
         * receipt links and its quantity. In a company enrolled in stock
         * accounting a line is stock if its flag is true, its receipt link is
         * set, or it names an item (one shared SQL function decides it, for this
         * refusal and for the bill's claim admission). `itemFieldId` and
         * `receiptLink` name the line's own reference relations.
         */
        stockLines: z
            .strictObject({
            itemFieldId: id,
            quantityFieldId: id,
            receiptLink: id,
        })
            .optional(),
        /**
         * JOB-PROFITABILITY-2 (opt-in): the item's lines' own to-one reference
         * link to a record of a declared cost-object type (a job, project or
         * work order: examples only). Each revenue or expense counter line then
         * stores that record on the journal line at posting, immutable after;
         * a line naming a record on any other counter role is refused.
         */
        costObjectLink: id.optional(),
        /**
         * SHOP-RESULT-1A (opt-in): the declared kinds an income or cost line is
         * booked for: the link of the line that names it, else the link of the
         * item itself. One entry for each kind, sorted by dimension ID.
         */
        dimensionLinks: dimensionLinks(id).optional(),
        /**
         * DEFERRED-REVENUE-1 (opt-in): the line dates that recognize a line over
         * time. A line whose start date is set posts to deferred revenue at issue
         * and is recognized month by month, over its end date's month or over
         * its stored number of periods (exactly one of the two).
         */
        recognition: z
            .union([
            z
                .strictObject({
                startFieldId: id,
                endFieldId: id.optional(),
                periodsFieldId: id.optional(),
            })
                .refine((value) => (value.endFieldId === undefined) !==
                (value.periodsFieldId === undefined), 'Declare an end date or a number of periods, not both.'),
            /**
             * A credit note (a lined receivable credit) whose stored header
             * link names the deferred invoice it credits: the first recognition
             * run on or after it reduces that invoice's unrecognized periods.
             */
            z.strictObject({ creditsRelationId: id }),
            /**
             * PREPAID-SPREAD-1 (opt-in): a bill whose line paid for several
             * months. A line whose start date is set posts to this asset role at
             * issue and moves to its own expense role in equal monthly shares.
             */
            z.strictObject({
                startFieldId: id,
                periodsFieldId: id,
                holdingRoleId: z.enum(COST_HOLDING_ROLES),
            }),
        ])
            .optional(),
    });
}
export function openItemSchemas(canonicalId) {
    const declaration = z.strictObject({
        schemaVersion: z.literal('v6'),
        entityId: canonicalId,
        direction: z.enum(['receivable', 'payable']),
        side: z.enum(['debit', 'credit']),
        counterpartyRelationId: canonicalId,
        currencyFieldId: canonicalId,
        numberFieldId: canonicalId,
        documentDateFieldId: canonicalId.optional(),
        dueDateFieldId: canonicalId.optional(),
        subtotalFieldId: canonicalId,
        totalFieldId: canonicalId,
        appliedFieldId: canonicalId,
        balanceFieldId: canonicalId,
        lines: z
            .strictObject({ relationId: canonicalId, amountFieldId: canonicalId })
            .optional(),
        amountFieldId: canonicalId.optional(),
        credits: z
            .strictObject({
            invoiceRelationId: canonicalId,
            lineRelationId: canonicalId,
            quantityFieldId: canonicalId.optional(),
        })
            .optional(),
        returned: returnedGoodsDeclaration(canonicalId).optional(),
        states: z.strictObject({
            machineId: canonicalId,
            draft: canonicalId,
            open: canonicalId,
            partiallySettled: canonicalId,
            settled: canonicalId,
            void: canonicalId,
        }),
        issue: z.strictObject({
            operationId: canonicalId,
            transitionId: canonicalId,
        }),
        void: z
            .strictObject({ operationId: canonicalId, transitionId: canonicalId })
            .optional(),
        carryIn: z
            .strictObject({
            operationId: canonicalId,
            legacyGrossFieldId: canonicalId.optional(),
        })
            .optional(),
        sending: z.enum(['marked', 'notMarked']).optional(),
        heldAs: z.literal('partOfPrice').optional(),
        dueTerms: dueTermsSchema(canonicalId).optional(),
    });
    const application = z.strictObject({
        schemaVersion: z.literal('v6'),
        entityId: canonicalId,
        sourceRelationId: canonicalId,
        targetRelationId: canonicalId,
        amountFieldId: canonicalId,
        applyOperationId: canonicalId,
        unapplyOperationId: canonicalId.optional(),
        issueWithApplication: z
            .strictObject({ operationId: canonicalId })
            .optional(),
        targetIssue: z.strictObject({ operationId: canonicalId }).optional(),
    });
    return {
        cardCollections: z
            .array(z.strictObject({
            schemaVersion: z.literal('v6'),
            receiptEntityId: canonicalId,
            applicationEntityId: canonicalId,
            channels: z.tuple([z.literal('payLink')]),
        }))
            .min(1)
            .max(64)
            .optional(),
        openItemPostings: z
            .array(z.strictObject({
            id: canonicalId,
            version: z.int().positive().max(2147483647),
            openItemEntityId: canonicalId,
            counterRole: postingCounterRole(canonicalId),
            // Optional comparison inputs in the verified definition only.
            // These roles never authorize issue or change journal routing.
            receiptComparison: receiptComparisonSchema(canonicalId).optional(),
        }))
            .min(1)
            .max(64)
            .optional(),
        openItems: z.array(declaration).min(1).max(64).optional(),
        openItemApplications: z.array(application).min(1).max(64).optional(),
    };
}
