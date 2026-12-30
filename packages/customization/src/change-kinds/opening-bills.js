import { z } from 'zod';
import { applyOpeningBills, openingBillsOffers, } from '../apply/opening-bills.js';
import { NEW_DUE_DATE } from '../../../canonical-model/src/open-item-row-step.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';
/** MOVE-IN-1 descriptor. The persisted member is OO-2a's
 * (`DeclareOpenItemCarryInSchema`); its field for the old total has no form. */
export const openingBillsKind = defineChangeKind({
    kind: 'declareOpenItemCarryIn',
    upgrade: true,
    refusal: {
        code: 'CUSTOMIZE_OPEN_BILLS_INVALID',
        repairable: false,
        rules: [
            'declareOpenItemCarryIn names a listed record type you built that is an invoice or bill (declareOpenItem, side debit) with a posting rule (declareOpenItemPosting), once. Everything else that must be filled in on it refuses the change.',
        ],
    },
    targets: { key: 'openingBillsOffers', offers: openingBillsOffers },
    apply: (authored, patch, context) => applyOpeningBills(authored, patch, (into, entity, field) => context.addField(into, { kind: 'addField', entity, field }, context.previous)),
    drafter: {
        input: z.strictObject({
            kind: z.literal('declareOpenItemCarryIn'),
            entity: draftId,
            dueDateField: draftId.optional(),
        }),
        // Said in every new change; one that says nothing is an older, recorded one.
        // Its page is written here, whole (`rows-pages.ts`).
        toMembers: ({ req, local }) => {
            const dueDateField = req.dueDateField ?? 'new';
            const page = local().openingBillsOffers?.find(({ entityId }) => entityId === req.entity)?.page;
            return [
                {
                    ...req,
                    dueDateField,
                    ...(page && {
                        writes: {
                            ...page,
                            columns: page.columns.map((one) => one.column === NEW_DUE_DATE && dueDateField !== 'new'
                                ? { ...one, column: String(dueDateField) }
                                : one),
                        },
                    }),
                },
            ];
        },
        guidance: 'Use declareOpenItemCarryIn when a business moves in with invoices still owed to it or bills it still owes. They come from its old system. The list then has the page "Open bills at the start day" for rows from a file, pasted or typed: name, number, date, due date and the amount left; declareFileImport changes its words, columns and total, or takes it off. entity is a listed record type. dueDateField is one of its listed dates when one says when it is due; leave it out for a new date field “Due date”. It adds no permission, posts nothing by itself, and works out no tax inside an old bill.',
        examples: [
            {
                kind: 'declareOpenItemCarryIn',
                entity: 'northstar.app:entity.custom_example',
            },
        ],
    },
    builder: {
        reviewLabel: (label) => `Open bills at the start day of “${label}”`,
        fields: [
            {
                name: 'dueDateField',
                label: 'The date it is due (empty: the one it has, or a new field “Due date”)',
                control: 'select',
                options: (offer) => offer.dates,
            },
        ],
        offerInput: (offer) => ({ entity: offer.entityId }),
        offerLabel: (offer) => `${offer.label}: bring in what was open when the books start`,
        listed: true,
    },
});
