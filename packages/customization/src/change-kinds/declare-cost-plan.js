import { z } from 'zod';
import { BroughtButtonSchema } from '../../../canonical-model/src/popup-actions.js';
import { applyCostPlan, costPlanHosts, costPlanMover, } from '../apply/declare-cost-plan.js';
import { defineChangeKind } from './descriptor.js';
import { draftId } from './draft-ids.js';
/** The persisted member; the drafter input is all of it but the buttons. */
export const CostPlanPatch = z.strictObject({
    kind: z.literal('declareCostPlan'),
    entity: draftId,
    keeping: z.enum(['whenOpened', 'no', 'byLine']),
    stage: draftId.optional(),
    /** PARTS-BY-SECTION-1: a listed way a line says what its parts are for. */
    countsFor: z.string().min(1).max(600).optional(),
    /** Written when the change is drafted, never by its author: the buttons it
     * brings (BUTTON-ACTS-1). None stored, none written. */
    buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
const CostPlanDraft = CostPlanPatch.omit({ buttons: true });
export const costPlanOffers = (definition) => costPlanHosts(definition)
    .filter((h) => h.stages.length > 0 || h.countsFor.length > 0)
    .sort((left, right) => left.label.localeCompare(right.label));
/** MADE-PLAN-1 descriptor: one schema for the form and the drafter. */
export const costPlanKind = defineChangeKind({
    kind: 'declareCostPlan',
    upgrade: true,
    refusal: {
        code: 'CUSTOMIZE_COST_PLAN_INVALID',
        repairable: false,
        rules: [
            'Choose a listed record type: one you built whose lines take stock and put its cost on the record. Name one of its listed stages, never the one a new record starts in. For byLine name one of its listed ways a line says what its parts are for; it is chosen once. It is refused when nothing would change.',
        ],
    },
    replayEntity: (patch) => patch.entity,
    targets: { key: 'costPlanOffers', offers: costPlanOffers },
    brings: (patch, design) => {
        const mover = costPlanMover(design, patch.entity);
        return (mover && {
            entityId: mover.lineEntity,
            acts: [{ action: 'moveLine', label: mover.label }],
        });
    },
    apply: applyCostPlan,
    drafter: {
        input: CostPlanDraft,
        guidance: 'Use declareCostPlan when an owner wants to compare what a job, a work order or another record that takes parts from stock was planned to cost with what it did cost. keeping whenOpened with stage, the listed stage in which the record counts as opened, keeps what its lines need and what each part costs at that moment; the record page then shows planned, actual and the difference, only to people who may see what items cost. keeping no takes it off. Use keeping byLine with countsFor, one of the listed ways, when one work order holds parts for several sections, machines or places and the cost of each is wanted: every line then names the one its parts are for, a line of another job is refused, and moving a line moves its cost once, on that day. When no way is listed, the lines need a link to that record type first (addLink), and it needs a link to the record or to the one both belong to. It does not count hours or overhead, posts nothing and adds no permission.',
        examples: [
            {
                kind: 'declareCostPlan',
                entity: 'northstar.app:entity.custom_example',
                keeping: 'whenOpened',
                stage: 'northstar.app:state.custom_example_open',
            },
            {
                kind: 'declareCostPlan',
                entity: 'northstar.app:entity.custom_example',
                keeping: 'byLine',
                countsFor: 'northstar.app:relation.custom_example_lines_section northstar.app:relation.custom_section_project northstar.app:relation.custom_example_project',
            },
        ],
    },
    builder: {
        reviewLabel: (label) => `Planned cost of “${label}”`,
        fields: [
            {
                name: 'keeping',
                label: 'Planned and actual cost',
                control: 'select',
                required: true,
                options: (offer) => [
                    ...(offer.stages.length === 0
                        ? []
                        : [
                            {
                                value: 'whenOpened',
                                label: 'Keep the planned cost when it is opened',
                            },
                        ]),
                    ...(offer.countsFor.length === 0
                        ? []
                        : [
                            {
                                value: 'byLine',
                                label: 'Count the parts of each line for what it names',
                            },
                        ]),
                    ...(offer.opened === null
                        ? []
                        : [{ value: 'no', label: 'No longer keep it' }]),
                ],
            },
            {
                name: 'stage',
                label: 'It is opened when it moves to',
                control: 'select',
                options: (offer) => offer.stages,
            },
            {
                name: 'countsFor',
                label: 'Its parts count for',
                control: 'select',
                options: (offer) => offer.countsFor,
            },
        ],
        offerInput: (offer) => ({ entity: offer.entityId }),
        offerLabel: (offer) => {
            const { label, opened } = offer;
            return `${label}${opened === null ? '' : ' (kept now)'}`;
        },
        listed: true,
    },
});
