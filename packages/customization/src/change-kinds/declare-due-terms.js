import { z } from 'zod';
import { DUE_ORDERS_LIMIT } from '../../../canonical-model/src/due-terms.js';
import { applyDueTerms } from '../apply/declare-due-terms.js';
import { DAYS_FIELD, dueTermsOffers, } from '../due-terms-offers.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';
/**
 * The persisted member, and the drafter input. An invoice or bill has one such
 * rule: naming it again changes it, `remove` takes it off.
 */
export const DueTermsPatch = z.strictObject({
    kind: z.literal('declareDueTerms'),
    entity: draftId,
    companyDays: z
        .string()
        .regex(/^\d{1,4}$/u)
        .optional(),
    companyEnd: z.literal('yes').optional(),
    dueDateField: draftId.optional(),
    partyDays: draftId.optional(),
    /** "record type or link, field or new", as it is listed. */
    orders: z
        .array(z
        .string()
        .max(364)
        .regex(/^\S+ \S+$/u)
        .meta({ description: 'A listed value, exactly as it is listed' }))
        .max(DUE_ORDERS_LIMIT)
        .optional(),
    remove: z.literal('yes').optional(),
});
const offered = (offer) => offer;
/** CUSTOMER-TERMS-1 descriptor: one schema for the form and the drafter. */
export const dueTermsKind = defineChangeKind({
    kind: 'declareDueTerms',
    upgrade: true,
    refusal: {
        code: 'CUSTOMIZE_DUE_TERMS_INVALID',
        repairable: true,
        rules: [
            'declareDueTerms names a listed invoice or bill, and what the company gives: companyDays (a whole number from 0 to 3650, as text) or companyEnd "yes" (the last day of the next month), one of the two. partyDays and dueDateField are listed fields; orders are listed values, one for each record, and at most one link up from each record it is made from. It is refused when it changes nothing, and where a calculation or a starting value already fills in the due date.',
        ],
    },
    replayEntity: (patch) => patch.entity,
    targets: { key: 'dueTermsOffers', offers: dueTermsOffers },
    apply: (authored, patch, context) => applyDueTerms(authored, patch, (into, entity, field) => context.addField(into, { kind: 'addField', entity, field }, context.previous)),
    drafter: {
        input: DueTermsPatch,
        guidance: 'Use declareDueTerms for when an invoice or bill is due. For example "30 days, but one customer has 14, and this order 45", or "due at the end of the next month". When it is issued its due date is worked out from its document date. Asked in this order: a date typed on the draft, the listed `orders` (what it is made from, then what that belongs to: the order of a delivery, the job of a section), the customer or supplier, the company. `companyDays` or `companyEnd` is the company’s own answer and always needed. Leave `partyDays` out for a field “Days to pay” on the customer or supplier, made if it is not there; a yes/no “Due at the end of the next month” stands beside each. Give `orders` only when days are agreed on single orders. Naming the same record type again replaces the whole rule; `remove: "yes"` takes it off and keeps all dates. A changed number of days never moves an issued invoice. Publishing adds no permissions and issues nothing. It works out no interest and no discount.',
        examples: [
            {
                kind: 'declareDueTerms',
                entity: 'northstar.app:entity.custom_example_invoice',
                companyDays: '30',
                orders: ['northstar.app:entity.custom_example_order new'],
            },
        ],
    },
    builder: {
        listed: true,
        reviewLabel: (label) => `When it is due: “${label}”`,
        fields: [
            {
                name: 'companyDays',
                label: 'Days to pay when nobody else says it, for every company here (a number)',
                control: 'text',
                maxLength: 4,
            },
            {
                name: 'companyEnd',
                label: 'or',
                control: 'select',
                options: () => [
                    { value: 'yes', label: 'On the last day of the next month' },
                ],
            },
            {
                name: 'partyDays',
                label: `On the customer or supplier (asked first) the days stand in (empty: “${DAYS_FIELD}”, made if it is not there)`,
                control: 'select',
                options: (offer) => offered(offer).partyDays,
            },
            {
                name: 'orders',
                label: 'Also agreed on these, asked before the customer or supplier',
                control: 'checkboxes',
                options: (offer) => offered(offer).orders,
            },
            {
                name: 'dueDateField',
                label: 'The date it is due (empty: the one it has, or the field “Due date”, made if it is not there)',
                control: 'select',
                options: (offer) => offered(offer).dates,
            },
            {
                name: 'remove',
                label: 'Take it off instead (all dates stay)',
                control: 'select',
                options: () => [{ value: 'yes', label: 'Yes, take it off' }],
            },
        ],
        offerInput: (offer) => ({ entity: offered(offer).entityId }),
        offerLabel: (offer) => {
            const { label, now } = offered(offer);
            return now ? `${label} (now: ${now})` : label;
        },
    },
});
