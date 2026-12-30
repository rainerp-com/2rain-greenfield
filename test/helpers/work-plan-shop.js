"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stateOf = exports.local = exports.REPAIR = exports.WORKSHOP = exports.id = exports.NS = void 0;
exports.applied = applied;
exports.shopChain = shopChain;
exports.planInput = planInput;
exports.shopWithPlan = shopWithPlan;
exports.withSecondWork = withSecondWork;
/**
 * SHOP-PLAN-1: two small shops made only of Customize members. A workshop
 * (Job on a Station) and a repair desk (Repair on a Technician) name their
 * records, fields and stages differently and use the same change.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
exports.NS = 'northstar.app';
const id = (kind, local) => `${exports.NS}:${kind}.custom_${local}`;
exports.id = id;
function applied(base, chain) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', result.status === 'applied' ? '' : JSON.stringify(result).slice(0, 900));
    return result.authored;
}
exports.WORKSHOP = {
    work: 'Job',
    resource: 'Station',
    stages: {
        quoted: 'Quote',
        agreed: 'Ordered',
        started: 'In progress',
        done: 'Finished',
        none: 'Cancelled',
    },
};
exports.REPAIR = {
    work: 'Repair',
    resource: 'Technician',
    stages: {
        quoted: 'Estimate',
        agreed: 'Approved',
        started: 'On the bench',
        done: 'Ready',
        none: 'Declined',
    },
};
const local = (label) => label.toLowerCase().replaceAll(' ', '_');
exports.local = local;
const stateOf = (shop, label) => `${exports.NS}:state.custom_${(0, exports.local)(shop.work)}_${(0, exports.local)(label)}`;
exports.stateOf = stateOf;
/** Everything before the plan: types, links, stages, working hours, clock. */
function shopChain(base, shop, options = {}) {
    const work = (0, exports.local)(shop.work);
    const resource = (0, exports.local)(shop.resource);
    const { quoted, agreed, started, done, none } = shop.stages;
    const chain = [
        {
            kind: 'addRecordType',
            label: shop.resource,
            companyOwnership: 'tenantShared',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Hours a day', type: 'decimal', scale: 2 },
                { label: 'Places', type: 'number' },
                {
                    label: 'Status',
                    type: 'choice',
                    required: true,
                    options: ['Ready', 'Down'],
                },
            ],
        },
        {
            kind: 'addRecordType',
            label: shop.resource + ' day off',
            companyOwnership: 'tenantShared',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'From', type: 'date' },
                { label: 'To', type: 'date' },
            ],
        },
        {
            kind: 'addLink',
            label: shop.resource,
            entity: (0, exports.id)('entity', resource + '_day_off'),
            target: (0, exports.id)('entity', resource),
        },
        {
            kind: 'addRecordType',
            label: shop.work,
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Hours needed', type: 'decimal', scale: 2 },
                { label: 'Not before', type: 'date' },
                { label: 'Fixed date', type: 'date' },
                { label: 'Due', type: 'date' },
                { label: 'Priority', type: 'number' },
                { label: 'Ordered on', type: 'date' },
            ],
        },
        {
            kind: 'addLink',
            label: shop.resource,
            entity: (0, exports.id)('entity', work),
            target: (0, exports.id)('entity', resource),
        },
        {
            kind: 'addLink',
            label: 'Waits for',
            entity: (0, exports.id)('entity', work),
            target: (0, exports.id)('entity', work),
        },
        ...(options.together
            ? [
                {
                    kind: 'addLink',
                    label: 'Starts with',
                    entity: (0, exports.id)('entity', work),
                    target: (0, exports.id)('entity', work),
                },
            ]
            : []),
        {
            kind: 'declareLifecycle',
            entity: (0, exports.id)('entity', work),
            initial: quoted,
            states: [quoted, agreed, started, done, none].map((label) => ({ label })),
            transitions: [
                { label: 'Accept', from: quoted, to: agreed },
                { label: 'Start', from: agreed, to: started },
                { label: 'Finish', from: started, to: done },
                { label: 'Give up', from: agreed, to: none },
            ],
        },
    ];
    const typed = applied(base, chain);
    const bookable = (0, index_js_1.draftBookableResource)((0, index_js_1.bookableResourceTargets)(typed), {
        kind: 'declareBookableResource',
        bookableResource: {
            action: 'declare',
            entityId: (0, exports.id)('entity', resource),
        },
    });
    const ready = applied(base, [...chain, bookable]);
    chain.push(bookable, (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(ready), (0, index_js_1.bookingOwnerTargets)(ready), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: (0, exports.id)('entity', work),
            resourceEntityId: (0, exports.id)('entity', resource),
            role: resource,
            roleLabel: shop.resource,
        },
    }, []));
    if (options.clock) {
        // The clock and the business's time rules go live together.
        chain.push({
            kind: 'changeSet',
            patches: [
                ...(0, index_js_1.draftTimeEntries)(applied(base, chain), { entityId: (0, exports.id)('entity', work) }, chain),
            ],
        });
    }
    if (options.plan === false)
        return chain;
    const offers = (0, index_js_1.customizationTargets)(applied(base, chain)).bookingRules;
    const block = offers.blocks.find((b) => b.resourceEntity === (0, exports.id)('entity', resource));
    const off = block.timeOffSources.find((t) => t.entityId === (0, exports.id)('entity', resource + '_day_off'));
    const status = block.fields.find((f) => f.label === 'Status');
    chain.push((0, index_js_1.draftResourceBlock)(offers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: (0, exports.id)('entity', resource),
            fieldId: status.fieldId,
            values: [status.values.find((v) => v.label === 'Down').valueId],
            plan: {
                calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '16:00' },
                timeOff: {
                    entityId: off.entityId,
                    relationId: off.relationId,
                    fromFieldId: off.dates.find((d) => d.label === 'From').fieldId,
                    toFieldId: off.dates.find((d) => d.label === 'To').fieldId,
                },
                capacityFieldId: block.capacityFields.find((f) => f.label === 'Places').fieldId,
                ...(options.overbook ? { overbook: true } : {}),
            },
        },
    }));
    return chain;
}
/** Every choice of the plan, as the form or the drafter submits them. */
function planInput(shop, label = shop.work + ' plan') {
    const work = (0, exports.local)(shop.work);
    const resource = (0, exports.local)(shop.resource);
    const field = (name) => (0, exports.id)('field', `${work}_${name}`);
    const { quoted, agreed, started, done } = shop.stages;
    return {
        kind: 'addWorkPlan',
        label,
        entity: (0, exports.id)('entity', work),
        relationId: (0, exports.id)('relation', `${work}_${resource}`),
        neededFieldId: field('hours_needed'),
        afterRelationId: (0, exports.id)('relation', `${work}_waits_for`),
        earliestFieldId: field('not_before'),
        fixedFieldId: field('fixed_date'),
        dueFieldId: field('due'),
        priorityFieldId: field('priority'),
        sinceFieldId: field('ordered_on'),
        resourceHoursFieldId: (0, exports.id)('field', `${resource}_hours_a_day`),
        stages: {
            quoted: [(0, exports.stateOf)(shop, quoted)],
            agreed: [(0, exports.stateOf)(shop, agreed)],
            started: [(0, exports.stateOf)(shop, started)],
            done: [(0, exports.stateOf)(shop, done)],
        },
    };
}
function shopWithPlan(base, shop, options = {}) {
    const chain = shopChain(base, shop, options);
    const revision = (0, index_js_1.draftWorkPlan)((0, index_js_1.workPlanOffers)(applied(base, chain)), {
        ...planInput(shop),
        ...(options.together && {
            withRelationId: (0, exports.id)('relation', `${(0, exports.local)(shop.work)}_starts_with`),
        }),
    });
    const all = [...chain, revision];
    return { chain: all, revision, authored: applied(base, all) };
}
/** A second kind of work on the same resource, with its own role and plan. */
function withSecondWork(base, chain, shop, second) {
    const work = (0, exports.local)(second.work);
    const resource = (0, exports.local)(shop.resource);
    // The same members a shop of its own would make, on the shop's resource.
    const members = shopChain(base, { ...second, resource: shop.resource }, {
        plan: false,
    }).filter((member) => {
        const m = member;
        return (m.kind !== 'declareBookableResource' &&
            m.kind !== 'declareBookingSlot' &&
            (m.label === second.work || m.entity === (0, exports.id)('entity', work)));
    });
    const typed = [...chain, ...members];
    const now = applied(base, typed);
    typed.push((0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(now), (0, index_js_1.bookingOwnerTargets)(now), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: (0, exports.id)('entity', work),
            resourceEntityId: (0, exports.id)('entity', resource),
            role: resource,
            roleLabel: shop.resource,
        },
    }, []));
    const revision = (0, index_js_1.draftWorkPlan)((0, index_js_1.workPlanOffers)(applied(base, typed)), planInput({ ...second, resource: shop.resource }));
    const all = [...typed, revision];
    return { chain: all, revision, authored: applied(base, all) };
}
