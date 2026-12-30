"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pickups = exports.handovers = exports.BAYS_WITH_END = exports.BAYS = exports.FABRICATION = void 0;
exports.severalChain = severalChain;
exports.severalPlan = severalPlan;
exports.severalShop = severalShop;
exports.withVisits = withVisits;
/**
 * SHOP-PLAN-2: two shops whose work needs several machines and people at once,
 * made only of Customize members on top of `work-plan-shop.ts`. A fabrication
 * shop (a Job on a Station, with two who can weld and a helper) and a repair
 * shop (a Repair by a Technician in one of its bays).
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const work_plan_shop_js_1 = require("./work-plan-shop.js");
const field = (type, name) => (0, work_plan_shop_js_1.id)('field', `${type}_${name}`);
exports.FABRICATION = {
    shop: work_plan_shop_js_1.WORKSHOP,
    second: 'Person',
    says: { label: 'Can weld', type: 'yesNo' },
    from: '08:00',
    to: '14:00',
    links: ['Welder one', 'Welder two', 'Helper'],
    fields: [
        { label: 'Welder hours', type: 'decimal', scale: 2 },
        { label: 'Helper hours', type: 'decimal', scale: 2 },
        { label: 'In one go', type: 'yesNo' },
        { label: 'Planned start', type: 'date' },
        { label: 'Planned end', type: 'date' },
    ],
    choices: {
        also: [
            ...['one', 'two'].map((n) => ({
                relationId: (0, work_plan_shop_js_1.id)('relation', `job_welder_${n}`),
                hoursFieldId: field('job', 'welder_hours'),
                anyOf: field('person', 'can_weld'),
            })),
            {
                relationId: (0, work_plan_shop_js_1.id)('relation', 'job_helper'),
                hoursFieldId: field('job', 'helper_hours'),
            },
        ],
        whole: field('job', 'in_one_go'),
        startFieldId: field('job', 'planned_start'),
        endFieldId: field('job', 'planned_end'),
    },
};
exports.BAYS = {
    shop: work_plan_shop_js_1.REPAIR,
    second: 'Bay',
    says: { label: 'Kind', type: 'choice', options: ['Lift', 'Floor'] },
    from: '08:00',
    to: '16:00',
    links: ['Bay'],
    fields: [
        { label: 'Bay hours', type: 'decimal', scale: 2 },
        { label: 'Planned start', type: 'date' },
    ],
    choices: {
        also: [
            {
                relationId: (0, work_plan_shop_js_1.id)('relation', 'repair_bay'),
                hoursFieldId: field('repair', 'bay_hours'),
                anyOf: (0, work_plan_shop_js_1.id)('option', 'bay_kind_lift'),
            },
        ],
        whole: 'all',
        startFieldId: field('repair', 'planned_start'),
    },
};
/** The repair shop whose plan writes the end too, by which `pickups` go. */
exports.BAYS_WITH_END = {
    ...exports.BAYS,
    fields: [...exports.BAYS.fields, { label: 'Planned end', type: 'date' }],
    choices: { ...exports.BAYS.choices, endFieldId: field('repair', 'planned_end') },
};
/** All but the plan itself. */
function severalChain(base, trade, options = {}) {
    const work = (0, work_plan_shop_js_1.id)('entity', (0, work_plan_shop_js_1.local)(trade.shop.work));
    const second = (0, work_plan_shop_js_1.local)(trade.second);
    const chain = [
        ...(0, work_plan_shop_js_1.shopChain)(base, trade.shop),
        ...[
            {
                kind: 'addRecordType',
                label: trade.second,
                companyOwnership: 'tenantShared',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Places', type: 'number' },
                    {
                        label: 'Status',
                        type: 'choice',
                        required: true,
                        options: ['Ready', 'Away'],
                    },
                    trade.says,
                ],
            },
            {
                kind: 'addRecordType',
                label: trade.second + ' day off',
                companyOwnership: 'tenantShared',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'From', type: 'date' },
                    { label: 'To', type: 'date' },
                ],
            },
            {
                kind: 'addLink',
                label: trade.second,
                entity: (0, work_plan_shop_js_1.id)('entity', second + '_day_off'),
                target: (0, work_plan_shop_js_1.id)('entity', second),
            },
            ...trade.links.map((label) => ({
                kind: 'addLink',
                label,
                entity: work,
                target: (0, work_plan_shop_js_1.id)('entity', second),
            })),
            ...trade.fields.map((one) => ({
                kind: 'addField',
                entity: work,
                field: one,
            })),
        ],
    ];
    chain.push((0, index_js_1.draftBookableResource)((0, index_js_1.bookableResourceTargets)((0, work_plan_shop_js_1.applied)(base, chain)), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: (0, work_plan_shop_js_1.id)('entity', second) },
    }));
    const ready = (0, work_plan_shop_js_1.applied)(base, chain);
    chain.push((0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(ready), (0, index_js_1.bookingOwnerTargets)(ready), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: work,
            resourceEntityId: (0, work_plan_shop_js_1.id)('entity', second),
            role: second,
            roleLabel: trade.second,
        },
    }, []));
    const offers = (0, index_js_1.customizationTargets)((0, work_plan_shop_js_1.applied)(base, chain)).bookingRules;
    const block = offers.blocks.find((b) => b.resourceEntity === (0, work_plan_shop_js_1.id)('entity', second));
    const off = block.timeOffSources.find((t) => t.entityId === (0, work_plan_shop_js_1.id)('entity', second + '_day_off'));
    const status = block.fields.find((f) => f.label === 'Status');
    chain.push((0, index_js_1.draftResourceBlock)(offers, {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: (0, work_plan_shop_js_1.id)('entity', second),
            fieldId: status.fieldId,
            values: [status.values.find((v) => v.label === 'Away').valueId],
            plan: {
                calendar: { days: [1, 2, 3, 4, 5], from: trade.from, to: trade.to },
                timeOff: {
                    entityId: off.entityId,
                    relationId: off.relationId,
                    fromFieldId: off.dates.find((d) => d.label === 'From').fieldId,
                    toFieldId: off.dates.find((d) => d.label === 'To').fieldId,
                },
            },
        },
    }));
    // Its clock comes last: with it, booking has two rights to choose from.
    if (options.clock)
        chain.push({
            kind: 'changeSet',
            patches: [
                ...(0, index_js_1.draftTimeEntries)((0, work_plan_shop_js_1.applied)(base, chain), { entityId: work }, chain),
            ],
        });
    return chain;
}
function severalPlan(base, chain, trade, more = {}) {
    return (0, index_js_1.draftWorkPlan)((0, index_js_1.workPlanOffers)((0, work_plan_shop_js_1.applied)(base, chain)), {
        ...(0, work_plan_shop_js_1.planInput)(trade.shop),
        ...trade.choices,
        ...more,
    });
}
function severalShop(base, trade, options = {}) {
    const chain = severalChain(base, trade, options);
    const revision = severalPlan(base, chain, trade);
    const all = [...chain, revision];
    return { chain: all, revision, authored: (0, work_plan_shop_js_1.applied)(base, all) };
}
/** A handover that follows the planned day of each approved repair. */
const handovers = () => [
    {
        kind: 'addRecordType',
        label: 'Handover',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Day', type: 'date' },
        ],
    },
    {
        kind: 'addLink',
        label: 'Repair',
        entity: (0, work_plan_shop_js_1.id)('entity', 'handover'),
        target: (0, work_plan_shop_js_1.id)('entity', 'repair'),
    },
    {
        kind: 'declareLifecycle',
        entity: (0, work_plan_shop_js_1.id)('entity', 'handover'),
        initial: 'Planned',
        states: [
            { label: 'Planned' },
            { label: 'Handed over', role: 'success' },
            { label: 'Not needed' },
        ],
        transitions: [
            { label: 'Hand over', from: 'Planned', to: 'Handed over' },
            { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
        ],
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Plan handover',
        source: (0, work_plan_shop_js_1.id)('entity', 'repair'),
        target: {
            kind: 'create',
            entity: (0, work_plan_shop_js_1.id)('entity', 'handover'),
            backLink: (0, work_plan_shop_js_1.id)('relation', 'handover_repair'),
            header: [
                { from: field('repair', 'name'), to: field('handover', 'name') },
                {
                    from: field('repair', 'planned_start'),
                    to: field('handover', 'day'),
                },
            ],
            repeat: 'once',
        },
    },
    {
        kind: 'declareFollower',
        entity: (0, work_plan_shop_js_1.id)('entity', 'repair'),
        madeBy: (0, work_plan_shop_js_1.id)('operation', 'repair_handover_generate'),
        dateFrom: field('repair', 'planned_start'),
        dateTo: field('handover', 'day'),
        stages: [(0, work_plan_shop_js_1.id)('state', 'repair_approved')],
        callOff: [(0, work_plan_shop_js_1.id)('operation', 'handover_action_call_off')],
    },
];
exports.handovers = handovers;
/** A second record that follows a repair, by its planned end. By its Day goes a
 * fee: 15.00 for each day after it was free to fetch. */
const pickups = () => {
    const of = (name) => field('pickup', name);
    const day = (name) => ({ kind: 'field', fieldId: of(name) });
    const value = (name, expression) => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, work_plan_shop_js_1.id)('entity', 'pickup'),
        value: { kind: 'derived', fieldId: of(name), expression },
    });
    return [
        {
            kind: 'addRecordType',
            label: 'Pickup',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Free until', type: 'date' },
                { label: 'Day', type: 'date' },
                { label: 'Days', type: 'decimal', scale: 0 },
                { label: 'Fee', type: 'decimal', scale: 2 },
            ],
        },
        {
            kind: 'addLink',
            label: 'Repair',
            entity: (0, work_plan_shop_js_1.id)('entity', 'pickup'),
            target: (0, work_plan_shop_js_1.id)('entity', 'repair'),
        },
        value('days', {
            kind: 'duration',
            unit: 'days',
            from: day('free_until'),
            to: day('day'),
            scale: 0,
            rounding: 'ceiling',
        }),
        value('fee', {
            kind: 'arithmetic',
            operator: 'multiply',
            left: day('days'),
            right: { kind: 'decimalLiteral', value: '15' },
        }),
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Plan pickup',
            source: (0, work_plan_shop_js_1.id)('entity', 'repair'),
            target: {
                kind: 'create',
                entity: (0, work_plan_shop_js_1.id)('entity', 'pickup'),
                backLink: (0, work_plan_shop_js_1.id)('relation', 'pickup_repair'),
                header: [
                    { from: field('repair', 'name'), to: of('name') },
                    { from: field('repair', 'not_before'), to: of('free_until') },
                    { from: field('repair', 'planned_end'), to: of('day') },
                ],
                repeat: 'once',
            },
        },
        {
            kind: 'declareFollower',
            entity: (0, work_plan_shop_js_1.id)('entity', 'repair'),
            madeBy: (0, work_plan_shop_js_1.id)('operation', 'repair_pickup_generate'),
            dateFrom: field('repair', 'planned_end'),
            dateTo: of('day'),
            stages: [(0, work_plan_shop_js_1.id)('state', 'repair_approved')],
        },
    ];
};
exports.pickups = pickups;
/** A second kind of work of the fabrication shop, on its people alone: a Visit
 * with a plan of its own, which never names a machine. It has stops of its own,
 * so it is edited only before it is ordered, and its amount goes by its planned
 * end: 90.00 for each day from its "not before" day. */
function withVisits(base, chain) {
    const visit = { ...work_plan_shop_js_1.WORKSHOP, work: 'Visit', resource: 'Person' };
    const members = (0, work_plan_shop_js_1.shopChain)(base, visit, { plan: false }).filter((member) => {
        const m = member;
        return (m.kind !== 'declareBookableResource' &&
            m.kind !== 'declareBookingSlot' &&
            (m.label === 'Visit' || m.entity === (0, work_plan_shop_js_1.id)('entity', 'visit')));
    });
    const of = (name) => field('visit', name);
    const added = [
        { label: 'Planned start', type: 'date' },
        { label: 'Planned end', type: 'date' },
        { label: 'Days', type: 'decimal', scale: 0 },
        { label: 'Amount', type: 'decimal', scale: 2 },
    ].map((one) => ({
        kind: 'addField',
        entity: (0, work_plan_shop_js_1.id)('entity', 'visit'),
        field: one,
    }));
    const typed = [
        ...chain,
        ...members,
        ...[
            ...added,
            {
                kind: 'addLineTable',
                entity: (0, work_plan_shop_js_1.id)('entity', 'visit'),
                label: 'Stops',
                fields: [{ label: 'Street', type: 'text', required: true }],
            },
        ].map((one) => index_js_1.CustomizationPatchSchema.parse(one)),
    ];
    const now = (0, work_plan_shop_js_1.applied)(base, typed);
    typed.push((0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(now), (0, index_js_1.bookingOwnerTargets)(now), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: (0, work_plan_shop_js_1.id)('entity', 'visit'),
            resourceEntityId: (0, work_plan_shop_js_1.id)('entity', 'person'),
            role: 'person',
            roleLabel: 'Person',
        },
    }, []));
    const revision = (0, index_js_1.draftWorkPlan)((0, index_js_1.workPlanOffers)((0, work_plan_shop_js_1.applied)(base, typed)), {
        ...(0, work_plan_shop_js_1.planInput)(visit),
        resourceHoursFieldId: '',
        anyOf: field('person', 'can_weld'),
        startFieldId: of('planned_start'),
        endFieldId: of('planned_end'),
    });
    // Added after the plan: from now on the end decides an amount.
    const amount = [
        {
            fieldId: of('days'),
            expression: {
                kind: 'duration',
                unit: 'days',
                from: { kind: 'field', fieldId: of('not_before') },
                to: { kind: 'field', fieldId: of('planned_end') },
                scale: 0,
                rounding: 'ceiling',
            },
        },
        {
            fieldId: of('amount'),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: of('days') },
                right: { kind: 'decimalLiteral', value: '90' },
            },
        },
    ].map((value) => index_js_1.CustomizationPatchSchema.parse({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, work_plan_shop_js_1.id)('entity', 'visit'),
        value: { kind: 'derived', ...value },
    }));
    return {
        chain: [...typed, revision, ...amount],
        revision,
    };
}
