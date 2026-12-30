import { z } from 'zod';
import { GatheredLines } from './gathered-cost.js';
/**
 * The document-posting block's wire schema (DOCUMENT-POSTING slice 1), apart
 * from its checks so the language schemas can import it without the
 * predicate kernel. See document-posting.ts.
 */
export const DOCUMENT_POSTING_BINDING_VERSION = 'documentPosting/v1';
export const COST_OBJECT_BINDING_VERSION = 'documentPosting/v2';
/** ME-3a: one to four ledger dimension kinds, sorted by dimension ID. */
export const LEDGER_DIMENSION_BINDING_VERSION = 'documentPosting/v3';
export const STOCK_ISSUE_BINDING_VERSION = 'documentStock/v1';
export const STOCK_RETURN_BINDING_VERSION = 'documentStock/v2';
export const STOCK_VALUED_BINDING_VERSION = 'documentStock/v3';
export const STOCK_RECEIVE_BINDING_VERSION = 'documentStock/v4';
export const STOCK_PRICED_RECEIVE_BINDING_VERSION = 'documentStock/v5';
/** UNIT-STOCK-1: a bookable unit's hand-over and return move its stock. */
export const STOCK_TRANSFER_BINDING_VERSION = 'documentStock/v6';
/** RETURN-PART-1: a return with its own lines puts back part of an issue. */
export const STOCK_PART_RETURN_BINDING_VERSION = 'documentStock/v7';
/** SUPPLIER-CREDIT-1: a return sends part of a priced arrival back. */
export const STOCK_SEND_BACK_BINDING_VERSION = 'documentStock/v8';
/** MAKE-STOCK-1: finished goods arrive at what the record they name cost. */
export const STOCK_FINISH_BINDING_VERSION = 'documentStock/v9';
const id = z
    .string()
    .max(180)
    .regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u);
const roleKey = z.string().regex(/^[a-z][A-Za-z0-9]{0,63}$/u);
const roleMap = z
    .record(roleKey, id)
    .refine((value) => Object.keys(value).length <= 64);
const documentPosting = z.strictObject({
    bindingVersion: z.literal(DOCUMENT_POSTING_BINDING_VERSION),
    engine: id,
    header: z.strictObject({ entity: id }),
    lines: z.strictObject({ relation: id }),
    state: z.strictObject({ field: id, from: id, to: id }),
    roles: roleMap.refine((value) => Object.keys(value).length >= 1),
    options: roleMap,
});
/** The ledger's journal, which can name the tax of a line. */
const journalPosting = documentPosting.extend({
    /** SALES-TAX-T7A: which tax a line is about, by
     * its name, and whether it was claimed back or is a payment. */
    handTax: z
        .strictObject({
        taxFieldId: id,
        useFieldId: id,
        claimedBackOptionId: id,
        paymentOptionId: id,
    })
        .optional(),
});
/**
 * UNIT-STOCK-1 (ruling K1): the header is the bookable unit itself. It has no
 * lines and no state: the booking's confirmed hand-over (`out`) or return
 * (`back`) is the transition, and one base unit of `item` moves between the
 * unit's own `location` and `outLocation`. Never pressed on its own.
 */
const stockTransfer = z.strictObject({
    bindingVersion: z.literal(STOCK_TRANSFER_BINDING_VERSION),
    engine: id,
    effect: z.literal('transfer'),
    costing: z.literal('quantityOnly'),
    header: z.strictObject({ entity: id }),
    roles: z.strictObject({
        item: id,
        location: id,
        outLocation: id,
        /** LOT-SERIAL-2: the unit's own number, a text field of the unit. */
        trackingNumber: id.optional(),
    }),
    options: z.strictObject({}),
    custody: z.strictObject({ slotId: id, out: id, back: id }),
});
export const DocumentPostingBinding = z.union([
    journalPosting,
    stockTransfer,
    journalPosting.extend({
        bindingVersion: z.literal(COST_OBJECT_BINDING_VERSION),
        costObject: z.strictObject({
            scope: z.enum(['header', 'line']),
            relationId: id,
        }),
    }),
    journalPosting.extend({
        bindingVersion: z.literal(LEDGER_DIMENSION_BINDING_VERSION),
        dimensions: z
            .array(z.strictObject({
            dimensionId: roleKey,
            scope: z.enum(['header', 'line']),
            relationId: id,
            /** SHOP-RESULT-1A: the header's own link, for an income or cost
             * line whose link is empty. Only beside a link of the line. */
            otherwise: id.optional(),
        }))
            .min(1)
            .max(4),
    }),
    documentPosting.extend({
        bindingVersion: z.enum([
            STOCK_ISSUE_BINDING_VERSION,
            STOCK_RETURN_BINDING_VERSION,
        ]),
        effect: z.literal('issue'),
        costing: z.literal('quantityOnly'),
    }),
    documentPosting.omit({ lines: true }).extend({
        bindingVersion: z.literal(STOCK_RETURN_BINDING_VERSION),
        effect: z.literal('return'),
        costing: z.literal('quantityOnly'),
        issueOperation: id,
    }),
    documentPosting.extend({
        bindingVersion: z.literal(STOCK_VALUED_BINDING_VERSION),
        effect: z.literal('issue'),
        costing: z.enum(['quantityOnly', 'movingAverage']),
        /** COST-OBJECT-SOURCES-1: the issue's own record link (its `costObject`
         * role), to a declared cost-object type. When present, the stock
         * journal's cost-of-sales line stores that record; a return mirrors it. */
        costObjectLink: id.optional(),
    }),
    documentPosting.omit({ lines: true }).extend({
        bindingVersion: z.literal(STOCK_VALUED_BINDING_VERSION),
        effect: z.literal('return'),
        costing: z.enum(['quantityOnly', 'movingAverage']),
        issueOperation: id,
    }),
    // RETURN-PART-1: a return line is this return, one line of the original
    // issue and a quantity. Item, place, unit, company and cost record always
    // come from the original movement. No lines means everything still out.
    documentPosting.extend({
        bindingVersion: z.literal(STOCK_PART_RETURN_BINDING_VERSION),
        effect: z.literal('return'),
        costing: z.enum(['quantityOnly', 'movingAverage']),
        issueOperation: id,
        lines: z.strictObject({
            entity: id,
            /** The return line's required parent: the return itself. */
            relation: id,
            /** The return line's required link to the line it puts back. */
            originalLine: id,
            quantity: id,
            /** RETURN-PART-2: the return line's optional link to another place, one
             * whose stock is not offered. Empty: where it was taken from. */
            place: id.optional(),
        }),
    }),
    // SUPPLIER-CREDIT-1: goods go back out of a priced arrival, line by line, in
    // the line shape of a part return. Item, place, unit, company, cost record and
    // cost come from the arrival's own movement; the return states no cost.
    documentPosting.extend({
        bindingVersion: z.literal(STOCK_SEND_BACK_BINDING_VERSION),
        effect: z.literal('sendBack'),
        costing: z.literal('actual'),
        receiveOperation: id,
        lines: z.strictObject({
            entity: id,
            relation: id,
            originalLine: id,
            quantity: id,
        }),
    }),
    // Goods of a billed return come in again, in the same shape.
    documentPosting.extend({
        bindingVersion: z.literal(STOCK_SEND_BACK_BINDING_VERSION),
        effect: z.literal('takeBack'),
        costing: z.literal('actual'),
        sendBackOperation: id,
        lines: z.strictObject({
            entity: id,
            relation: id,
            originalLine: id,
            quantity: id,
        }),
    }),
    // A fresh inflow is independent of any prior issue. Quantity-only is
    // explicit and cannot carry a price, a return reference or an issue sign.
    documentPosting.extend({
        bindingVersion: z.literal(STOCK_RECEIVE_BINDING_VERSION),
        effect: z.literal('receive'),
        costing: z.literal('quantityOnly'),
    }),
    // Every line carries an actual price. Zero is a known cost. Unpriced
    // receipts retain their distinct binding and do not default to zero.
    documentPosting.extend({
        bindingVersion: z.literal(STOCK_PRICED_RECEIVE_BINDING_VERSION),
        effect: z.literal('receive'),
        costing: z.literal('actual'),
        roles: roleMap.refine((roles) => 
        // LOT-SERIAL-2: the line's lot or serial number is the one optional role.
        Object.keys(roles).length ===
            (Object.hasOwn(roles, 'trackingNumber') ? 9 : 8) &&
            [
                'effectiveAt',
                'quantity',
                'unit',
                'item',
                'location',
                'costObject',
                'unitCost',
                'currency',
            ].every((key) => Object.hasOwn(roles, key))),
    }),
    // MAKE-STOCK-1: one line of finished goods. It states no price: the ledger
    // works the cost out from what stands on the record `costObject` names.
    documentPosting.extend({
        bindingVersion: z.literal(STOCK_FINISH_BINDING_VERSION),
        effect: z.literal('receive'),
        costing: z.literal('actual'),
        gathers: z.strictObject({
            /** That record's own link to the item it makes. */
            item: id,
            /** Its own number of how many it makes, in the item's stock unit. */
            quantity: id,
            /** This document's optional number: for how many the cost so far was
             * used. Empty: for all that are still to finish. */
            usedFor: id,
            /** "Add cost to stock" of a bill type: a finish asks for its right too. */
            addCost: id,
            /** MADE-COST-1: other costs that go into what it makes. */
            lines: GatheredLines.optional(),
        }),
    }),
]);
