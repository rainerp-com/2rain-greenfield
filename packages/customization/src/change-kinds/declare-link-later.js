import { z } from 'zod';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import { applyLinkLater, linkLaterHosts, } from '../apply/declare-link-later.js';
import { copyEngineButtons } from '../apply/engine-buttons.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';
/** The persisted member. */
export const LinkLaterPatch = z.strictObject({
    kind: z.literal('declareLinkLater'),
    entity: draftId,
    links: z.array(draftId).min(1).max(32),
    change: z.enum(['yes', 'no']),
    /** None: wherever the record may be edited. */
    stages: z.array(draftId).max(64).optional(),
    /** Roles that may edit the record and not change these links. */
    notFor: z.array(z.string().min(1).max(128)).max(64).optional(),
    /** Written when the change is drafted, never by its author: the buttons it
     * brings (BUTTON-ACTS-1). None stored, none written. */
    buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
/** The drafter input: all of it but what is written for it. */
const LinkLaterDraft = LinkLaterPatch.omit({ buttons: true });
export const linkLaterOffers = (definition) => linkLaterHosts(definition).sort((left, right) => left.label.localeCompare(right.label));
const offered = (offer) => offer;
/** One schema for the form and the drafter (CHANGE-KIND-SCAFFOLD-1). */
export const linkLaterKind = defineChangeKind({
    kind: 'declareLinkLater',
    upgrade: true,
    refusal: {
        code: 'CUSTOMIZE_LINK_LATER_INVALID',
        repairable: true,
        rules: [
            'declareLinkLater names a listed record type you built and one or more of its listed links. change yes lets a person change them on a saved record, no takes that off. stages are listed stages of the record; leave them out for wherever it can be edited. notFor are listed roles that may not. Stages and notFor only with yes. A link that is not listed cannot change: a posting, a booking, a stock count or a button rests on it, or it stands on a line. It is refused when nothing would change.',
        ],
    },
    replayEntity: (patch) => patch.entity,
    brings: (patch) => patch.change === 'yes'
        ? { entityId: patch.entity, acts: [{ action: 'changeLink' }] }
        : null,
    targets: { key: 'linkLaterOffers', offers: linkLaterOffers },
    apply: (authored, patch) => {
        const refused = applyLinkLater(authored, patch);
        if (!refused)
            copyEngineButtons(authored, patch.buttons);
        return refused;
    },
    drafter: {
        input: LinkLaterDraft,
        guidance: 'Use declareLinkLater when people must be able to change a link of a saved record, or fill in one that is empty. For example "the order was put on the wrong customer", "a unit gets its home shop later", "another salesperson takes over the job". Name every link that is meant in one change. A person does it on the page of the record, sees before it what changes with it (fields, prices of lines, totals), and says yes; it is refused by itself once something stands on it, such as a bill, a delivery, a booking or a signature. A required link goes to another record and is never left empty. Without stages it holds wherever the record can be edited. It adds no permission: whoever may edit the record may do it, except the roles in notFor. You cannot change a link yourself; tell the person where to press.',
        examples: [
            {
                kind: 'declareLinkLater',
                entity: 'northstar.app:entity.custom_example',
                links: ['northstar.app:relation.custom_example_customer'],
                change: 'yes',
                stages: ['northstar.app:state.custom_example_draft'],
            },
        ],
    },
    builder: {
        reviewLabel: (label) => `May be changed later: “${label}”`,
        fields: [
            {
                name: 'links',
                label: 'These links',
                control: 'checkboxes',
                options: (offer) => offered(offer).links.map(({ value, label, now }) => ({
                    value,
                    label: now ? `${label} (may change now)` : label,
                })),
            },
            {
                name: 'change',
                label: 'on a record that is saved',
                control: 'select',
                required: true,
                options: (offer) => [
                    { value: 'yes', label: 'May be changed later' },
                    ...(offered(offer).links.some(({ now }) => now)
                        ? [{ value: 'no', label: 'Stay as they were chosen' }]
                        : []),
                ],
            },
            {
                name: 'stages',
                label: 'Only while it is (none ticked: wherever it can be edited)',
                control: 'checkboxes',
                options: (offer) => offered(offer).stages,
            },
            {
                name: 'notFor',
                label: 'Not for these roles (none ticked: everybody who may edit the record)',
                control: 'checkboxes',
                options: (offer) => offered(offer).roles,
            },
        ],
        offerInput: (offer) => ({ entity: offered(offer).entityId }),
        offerLabel: (offer) => offered(offer).label,
        listed: true,
    },
});
