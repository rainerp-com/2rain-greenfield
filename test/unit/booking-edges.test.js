"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKING-EDGES-1: the words and the choices of the packet, without a
 * database: the billed period, the hours a record says, which records hold
 * another, and the two settings an owner makes through Customize.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_task_js_1 = require("../../apps/web/src/booking-task.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_step_review_js_1 = require("../../apps/web/src/linked-step-review.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const move_condition_js_1 = require("../../packages/canonical-model/src/move-condition.js");
const record_hold_js_1 = require("../../packages/canonical-model/src/record-hold.js");
const billed_period_js_1 = require("../../packages/canonical-model/src/billed-period.js");
const canonical_model_1 = require("@north-star/canonical-model");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const NS = 'northstar.app';
const wall = (instant) => instant.slice(0, 16).replace('T', ' ');
const line = {
    periodStart: '2026-03-02T09:00:00Z',
    periodEnd: '2026-03-06T10:00:00Z',
};
(0, node_test_1.default)('a billed line says when it was out, beside the agreed time where they differ', () => {
    const words = (use) => (0, billed_period_js_1.billedPeriodWords)(line, use, wall);
    // Agreed Monday to Thursday; out Wednesday, back Friday (billed to it).
    strict_1.default.deepEqual(words({
        start: '2026-03-04T08:30:00Z',
        end: '2026-03-06T10:00:00Z',
        agreedEnd: '2026-03-05T09:00:00Z',
    }), [
        '2026-03-04 08:30 (agreed 2026-03-02 09:00)',
        '2026-03-06 10:00 (agreed 2026-03-05 09:00)',
    ]);
    // Back early and billed to the agreed end: the return is said.
    strict_1.default.deepEqual(words({
        start: line.periodStart,
        end: '2026-03-04T12:00:00Z',
        agreedEnd: line.periodEnd,
    }), ['2026-03-02 09:00', '2026-03-04 12:00 (agreed 2026-03-06 10:00)']);
    // The same times, still out, or not billed by use: nothing beside them.
    const plain = ['2026-03-02 09:00', '2026-03-06 10:00'];
    strict_1.default.deepEqual(words({
        start: line.periodStart,
        end: line.periodEnd,
        agreedEnd: line.periodEnd,
    }), plain);
    strict_1.default.deepEqual(words({ start: line.periodStart, end: null, agreedEnd: null }), plain);
    strict_1.default.deepEqual(words(undefined), plain);
});
(0, node_test_1.default)('the hours a record says are its own two dates, never a guess', () => {
    const zone = 'America/Edmonton';
    const from = { start: 's', end: 'e' };
    const says = (s, e, where = zone) => (0, booking_task_js_1.recordPeriod)(from, (id) => (id === 's' ? s : e), where);
    const [start, end] = ['2026-06-01T15:00:00.000Z', '2026-06-03T15:00:00.000Z'];
    strict_1.default.deepEqual(says({ instant: start }, { instant: end })?.entry, {
        start: '2026-06-01T09:00',
        end: '2026-06-03T09:00',
        startOffset: '',
        endOffset: '',
    });
    // A time that happens twice keeps which one it is.
    const twice = says('2026-11-01T06:30:00Z', '2026-11-02T06:30:00Z', 'America/New_York').entry;
    strict_1.default.equal(twice.start, '2026-11-01T01:30');
    strict_1.default.equal(twice.startOffset, '-18000');
    strict_1.default.equal(says(start, null), null);
    strict_1.default.equal(says(end, start), null);
    const chosen = JSON.stringify({
        kind: 'time',
        start: '2026-06-01T09:00',
        end: '2026-06-04T09:00',
    });
    const read = (id) => (id === 's' ? start : end);
    strict_1.default.equal((0, booking_task_js_1.periodCompared)(from, read, chosen, zone, 'Order'), "This Order says 2026-06-01 09:00 to 2026-06-03 09:00. You chose 2026-06-01 09:00 to 2026-06-04 09:00. The Order's own dates are not changed.");
});
(0, node_test_1.default)('dates that became empty, half empty, turned round or unreadable are said, on the page and in the review', () => {
    const zone = 'America/Edmonton';
    const [start, end] = ['2026-06-10T15:00:00.000Z', '2026-06-15T15:00:00.000Z'];
    const slotId = 'n.a:slot.x';
    const notices = (s, e, state = 'confirmed') => (0, booking_task_js_1.bookingNotices)({
        projections: {
            operation: {
                payload: {
                    kind: 'operationCatalogPayload',
                    operations: [],
                    schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
                },
            },
        },
    }, {
        actions: [
            {
                steps: [],
                inputs: [{ periodFrom: { start: 's', end: 'e' } }],
                conditions: [
                    { value: { source: 'booking', slotId, field: 'state' } },
                ],
            },
        ],
        children: [],
    }, {
        status: 'ready',
        zone,
        slots: new Map([[slotId, { slotId, state, agreed: { start, end } }]]),
    }, 'order', (id) => {
        const stored = id === 's' ? s : e;
        if (stored instanceof Error)
            throw stored;
        return stored;
    }).map((notice) => notice.sentence);
    const chosen = JSON.stringify({
        kind: 'time',
        start: '2026-06-10T09:00',
        end: '2026-06-15T09:00',
    });
    const cases = [
        ['no end', start, null, 'has no end (its start is 2026-06-10 09:00)'],
        ['no start', '', end, 'has no start (its end is 2026-06-15 09:00)'],
        ['no dates', null, undefined, 'has no start and no end'],
        [
            'an end before the start',
            '2026-06-20T15:00:00Z',
            end,
            'ends before it starts: 2026-06-20 09:00 to 2026-06-15 09:00',
        ],
        [
            'an end at the start',
            start,
            start,
            'starts and ends at the same time: 2026-06-10 09:00 to 2026-06-10 09:00',
        ],
        [
            'dates that are not shown',
            new Error('withheld'),
            end,
            'has dates that cannot be read here',
        ],
    ];
    strict_1.default.deepEqual(notices(start, end), []);
    for (const [name, s, e, said] of cases) {
        strict_1.default.deepEqual(notices(s, e), [
            `This role is booked for 2026-06-10 09:00 to 2026-06-15 09:00, but this order ${said}. The booking was not moved. To book other hours, correct the dates of this order, cancel the booking and hold again.`,
        ], `the page is silent about ${name}`);
        strict_1.default.equal((0, booking_task_js_1.periodCompared)({ start: 's', end: 'e' }, (id) => {
            const stored = id === 's' ? s : e;
            if (stored instanceof Error)
                throw stored;
            return stored;
        }, chosen, zone, 'order'), `This order ${said}. You chose 2026-06-10 09:00 to 2026-06-15 09:00. The order's own dates are not changed.`, `the review is silent about ${name}`);
    }
    strict_1.default.match(notices(start, null, 'inUse')[0], /handed over already/u);
});
(0, node_test_1.default)('who still holds, or booked, is named only as far as it may be seen', () => {
    strict_1.default.equal((0, linked_step_js_1.stillHeldBy)(['Job B']), 'Job B still holds it');
    strict_1.default.equal((0, linked_step_js_1.stillHeldBy)(['Job B', null]), 'Job B and another record still hold it');
    strict_1.default.equal((0, linked_step_js_1.stillHeldBy)([null, null]), 'another record you cannot see still holds it');
    const booking = { state: 'confirmed', start: 'a', end: 'b' };
    strict_1.default.equal(move_condition_js_1.MOVE_CONDITION_SENTENCES.booked('Loader 1', [{ ...booking, by: null }]), 'Loader 1 is booked. You cannot see which record booked it.');
});
const composed = (0, three_in_one_setup_js_1.composeThreeInOne)();
const chain = composed.changes.map((change) => change.patch);
const apply = (...more) => (0, index_js_1.applyCustomizationPatches)(composed.base, [
    ...chain,
    ...more,
]);
const authored = (outcome) => {
    strict_1.default.equal(outcome.status, 'applied', JSON.stringify(outcome).slice(0, 400));
    return outcome.authored;
};
(0, node_test_1.default)('the dates a role books for are set, replaced and taken off through Customize', () => {
    const [target] = (0, index_js_1.slotPeriodTargets)(composed.authored);
    strict_1.default.equal(target?.role, 'Fleet unit');
    strict_1.default.deepEqual(target.dates.map((d) => d.label), ['Starts at', 'Ends at']);
    const { start, end } = target.taken;
    const slotId = target.slotId;
    strict_1.default.throws(() => (0, index_js_1.draftSlotPeriod)([target], {
        action: 'takePeriod',
        slotId,
        start,
        end: start,
    }), /two different fields/u);
    const off = authored(apply((0, index_js_1.draftSlotPeriod)([target], { action: 'leavePeriod', slotId })));
    strict_1.default.equal((0, index_js_1.slotPeriodTargets)(off)[0].taken, undefined);
    // The same choice again changes nothing, so it is refused.
    const again = apply((0, index_js_1.draftSlotPeriod)([target], { action: 'takePeriod', slotId, start, end }));
    strict_1.default.equal(again.status, 'refused');
});
(0, node_test_1.default)('a warning that waits for a signature is refused: it lets the move go ahead', () => {
    const outcome = apply({
        kind: 'guardMove',
        entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.job}`,
        action: 'Close',
        requires: { kind: 'signed', field: `${NS}:document_field.any` },
        otherwise: 'warn',
    });
    strict_1.default.equal(outcome.status, 'refused');
    strict_1.default.match(outcome.message, /^A warning cannot wait for a signature\./u);
});
(0, node_test_1.default)('a rule on an action warns or refuses, and is not put on the move that does what it asks', () => {
    const machine = (of, type) => of.stateMachines.find((m) => m.entity.targetId === `${NS}:entity.${type}`);
    const conditions = (of, type) => Object.fromEntries(machine(of, type).transitions.map((t) => [
        t.label,
        t.conditions?.map((c) => [c.kind, c.otherwise]),
    ]));
    strict_1.default.deepEqual(conditions(composed.authored, three_in_one_setup_js_1.TYPES.unit), {
        'Send to repair': [['notBooked', 'warn']],
        'Back in service': undefined,
    });
    const jobs = conditions(composed.authored, three_in_one_setup_js_1.TYPES.job);
    strict_1.default.deepEqual(jobs.Close, [['linkedIn', 'refuse']]);
    // It is written on every move into Closed; the one that does it itself
    // does not wait (`booking-edges-order` reads what is compiled).
    strict_1.default.deepEqual(jobs['Return unit to service'], jobs.Close);
    const refused = (patch) => {
        const outcome = apply(patch);
        strict_1.default.equal(outcome.status, 'refused', JSON.stringify(outcome));
        return outcome.message;
    };
    const rule = { kind: 'guardMove', entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.job}` };
    strict_1.default.match(refused({ ...rule, action: 'Close', requires: { kind: 'notBooked' } }), /No record books a Jobs/u);
    strict_1.default.match(refused({
        ...rule,
        entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`,
        action: 'Send to repair',
        requires: { kind: 'notBooked' },
    }), /already looks at this/u);
});
(0, node_test_1.default)('what a step does is read from its two stages and the owner’s word, never from the design around it', () => {
    const stopped = new Set(['out', 'check', 'repair']);
    const does = (from, to, keeps = false, cancels = false) => (0, record_hold_js_1.stepDoes)({ from, to, keeps }, cancels, stopped);
    strict_1.default.equal(does('free', 'out'), 'keeps');
    strict_1.default.equal(does('out', 'free'), 'lets');
    strict_1.default.equal(does('out', 'free', true), 'lets');
    // Between two stopped stages the owner says it; unsaid, it passes it on.
    strict_1.default.equal(does('out', 'check'), 'lets');
    strict_1.default.equal(does('out', 'check', true), 'keeps');
    strict_1.default.equal(does('free', 'sold'), 'other');
    // A cancelled record has nothing, whatever its step does.
    strict_1.default.equal(does('out', 'check', true, true), 'lets');
    strict_1.default.equal(does('free', 'out', false, true), 'lets');
    const at = (did, state, who = {}, [from, to] = ['out', 'check']) => (0, record_hold_js_1.stepOutcome)(did, { from, to }, stopped, {
        state,
        has: false,
        had: false,
        others: false,
        ...who,
    });
    // Whoever has it goes on, wherever it stands; whoever has not is refused.
    strict_1.default.equal(at('keeps', 'repair', { has: true }), 'goesOn');
    strict_1.default.equal(at('keeps', 'repair', { has: true, others: true }), 'goesOn');
    strict_1.default.equal(at('keeps', 'repair'), 'wrongState');
    strict_1.default.equal(at('keeps', 'free'), 'wrongState');
    // Two jobs on one machine; not one hire's second step onto another's unit.
    strict_1.default.equal(at('keeps', 'check', { others: true }), 'alreadyMoved');
    strict_1.default.equal(at('keeps', 'check', { others: true, had: true }), 'held');
    // Letting go is never refused.
    strict_1.default.equal(at('lets', 'free', { has: true }), 'free');
    strict_1.default.equal(at('lets', 'repair', { has: true }), 'elsewhere');
    strict_1.default.equal(at('lets', 'out', { has: true, others: true }), 'stillHeld');
    strict_1.default.equal(at('lets', 'out', { others: true }, ['out', 'free']), 'stillHeld');
    // One that has nothing passes it on as it did before holds were stored.
    strict_1.default.equal(at('lets', 'out', { others: true }), 'move');
});
(0, node_test_1.default)('a step that lets go says so, and never that this record has to come back', () => {
    const said = (extra) => (0, linked_step_review_js_1.linkedMoveLine)({
        kind: 'move',
        stepId: 's',
        operationId: 'o',
        targetEntityId: 'e',
        targetRecordId: 'r',
        outcome: 'letGo',
        fromStateId: 'Out',
        toStateId: 'Checking',
        currentStateId: 'In repair',
        ...extra,
    }, {
        step: 'Take back',
        target: 'Unit',
        targetName: 'U-1',
        state: String,
        heldBy: ['Job B'],
    });
    strict_1.default.equal(said({ outcome: 'stillHeld' }), "Unit U-1 stays In repair: Job B still holds it. Confirming finishes this record's step all the same; Unit U-1 does not move with it.");
    strict_1.default.match(said({ stays: 'noMove' }), /this record no longer holds it\.$/u);
    strict_1.default.equal(said({ outcome: 'wrongState', heldBy: [{ entityId: 'j', recordId: 'b' }] }), "Unit U-1 is In repair: Job B still holds it, so this record can't take it again (Take back). Finish that first.");
    const heldBy = [{ entityId: 'j', recordId: 'b' }];
    strict_1.default.equal(said({ outcome: 'goesOn' }), 'Unit U-1 stays In repair, not Checking: it was moved from Out in the meantime. Confirming goes on with this record, which still has it.');
    strict_1.default.match(said({ outcome: 'alreadyMoved', heldBy }), / Job B still holds it: Unit U-1 comes back when every one of them has let it go\.$/u);
});
const design = (cases, things) => {
    const machine = (of, initial, edges) => ({
        machineId: `t.x:machine.${of}`,
        entity: { targetId: of },
        initialState: { targetId: initial },
        states: [...new Set(edges.flatMap(([, from, to]) => [from, to]))].map((stateId) => ({ stateId, label: stateId })),
        transitions: edges.map(([name, from, to, extra]) => ({
            transitionId: `${of}.${name}`,
            label: name,
            fromState: { targetId: from },
            toState: { targetId: to },
            ...extra,
        })),
    });
    const owned = { companyOwnership: 'entityOwned' };
    const get = (of) => ({
        queryId: `get.${of}`,
        queryType: 'get',
        tier: 'q0',
        sourceEntity: { targetId: of },
    });
    const link = (relationId, from, to) => ({
        relationId,
        cardinality: 'manyToOne',
        sourceEntity: { targetId: from },
        targetEntity: { targetId: to },
    });
    const press = (of) => (edge) => ({
        operationId: `${of}.${edge[0]}`,
        effect: { transition: { targetId: `${of}.${edge[0]}` } },
    });
    return {
        entities: [
            { entityId: 'Case', label: 'Case', ...owned },
            { entityId: 'Thing', label: 'Thing', ...owned },
        ],
        queries: [get('Case'), get('Thing')],
        relations: [link('uses', 'Case', 'Thing'), link('for', 'Thing', 'Case')],
        stateMachines: [
            machine('Case', cases[0][1], cases),
            machine('Thing', things[0][1], things),
        ],
        operations: [
            ...cases.map(press('Case')),
            ...things.map(press('Thing')),
            {
                operationId: 'book',
                booking: {
                    resourceEntity: 'Thing',
                    resourceBlocks: {
                        fieldId: 't.x:derived_state_field.machine.Thing',
                        values: ['In', 'Checked', 'Scrapped'],
                    },
                },
            },
        ],
    };
};
const wait = (relationId, ...stateIds) => ({
    conditions: [{ kind: 'linkedIn', relationId, stateIds, otherwise: 'refuse' }],
});
const does = (operationId) => ({
    linkedSteps: [{ operationKind: 'move', relationId: 'uses', operationId }],
});
const takes = ['Take', 'Open', 'Working', does('Thing.Send')];
const gives = ['Give', 'Ready', 'Closed', does('Thing.Back')];
const things = [
    ['Send', 'Free', 'In'],
    ['Check', 'In', 'Checked'],
    ['Back', 'In', 'Free'],
    ['Scrap', 'In', 'Scrapped'],
];
(0, node_test_1.default)('records that would wait for each other for good are refused; a wait that can end is not', () => {
    const ready = (extra = {}) => ['Ready', 'Working', 'Ready', extra];
    const problem = (cases, other = things) => (0, record_hold_js_1.mutualWaits)(design(cases, other))[0]?.rule ?? null;
    strict_1.default.equal(problem([takes, ready(), gives]), null);
    // An earlier move of the holder waits for what only its last one does.
    strict_1.default.match(problem([takes, ready(wait('uses', 'Free')), gives]) ?? 'accepted', /^“Ready” on Case waits until the linked Thing is Free, but the linked step of “Give” on Case is what lets the Thing go from In\. Neither could ever be done\./u);
    // A stage the thing reaches while it is held; a scrapped thing is a dead
    // end of its own, not two records waiting for each other.
    strict_1.default.equal(problem([takes, ready(wait('uses', 'Checked')), gives]), null);
    // The thing's own move waits for a stage the holder is not in by then, and
    // the thing has no other way on.
    const backWaits = (...stages) => [
        ['Send', 'Free', 'In'],
        ['Back', 'In', 'Free', wait('for', ...stages)],
    ];
    strict_1.default.match(problem([takes, ready(), gives, ['File', 'Closed', 'Filed']], [...backWaits('Filed')]) ?? 'accepted', /^“Back” on Thing waits until the linked Case is Filed, but the linked step of “Give” on Case does it while the Case goes to Closed\./u);
    strict_1.default.equal(problem([takes, ready(), gives], backWaits('Closed')), null);
    // Given back through a stage that stops bookings too: the same dead end.
    const viaCheck = ['Give', 'Ready', 'Closed', does('Thing.Check')];
    const checks = [
        ['Send', 'Free', 'In'],
        ['Check', 'In', 'Checked'],
        ['Pass', 'Checked', 'Free'],
    ];
    strict_1.default.equal(problem([takes, ready(), viaCheck], checks), null);
    strict_1.default.match(problem([takes, ready(wait('uses', 'Free')), viaCheck], checks) ??
        'accepted', /^“Ready” on Case waits until the linked Thing is Free, but the linked step of “Give” on Case is what lets the Thing go from In\./u);
    // Two plain rules, no step at all.
    const plain = (stage) => problem([['Close', 'Open', 'Closed', wait('uses', 'Paid')]], [
        ['Send', 'Free', 'Sent'],
        ['Pay', 'Sent', 'Paid', wait('for', stage)],
    ]);
    strict_1.default.equal(plain('Closed'), '“Close” on Case waits until the linked Thing is Paid, and “Pay” on Thing waits until the linked Case is Closed. Neither could ever be done. Change one of the two rules.');
    strict_1.default.equal(plain('Open'), null);
});
/** The company with a check after a repair that the job itself waits for; a
 * unit waiting for it cannot be booked either. */
const withCheck = () => {
    const inRepair = `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_in_repair`;
    const design = JSON.parse(JSON.stringify(authored(apply({
        kind: 'extendLifecycle',
        entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`,
        states: [{ label: 'Awaiting check', role: 'attention' }],
        transitions: [
            {
                label: 'Send to check',
                from: 'In repair',
                to: 'Awaiting check',
            },
            { label: 'Checked', from: 'Awaiting check', to: 'Available' },
        ],
    }, {
        kind: 'extendLifecycle',
        entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.job}`,
        states: [{ label: 'In check', role: 'inProgress' }],
        transitions: [
            {
                label: 'Send for check',
                from: 'Unit in repair',
                to: 'In check',
            },
            { label: 'Check passed', from: 'In check', to: 'Closed' },
        ],
    }))), (key, value) => key === 'values' && JSON.stringify(value) === JSON.stringify([inRepair])
        ? [inRepair, `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_awaiting_check`]
        : value);
    design.package = composed.base.package;
    return design;
};
/** What the approver reads about a change of `design`. */
const approverReads = (design, change) => {
    const next = authored((0, index_js_1.applyCustomizationPatches)(design, [
        change,
    ]));
    const [from, to] = [design, { ...next, package: design.package }].map((of) => (0, canonical_model_1.normalizeApplicationPackage)(structuredClone(of)));
    return (0, index_js_1.renderReleaseDiff)({
        diff: { changes: (0, index_js_2.diffSemanticModels)(from, to) },
        from: from,
        storage: [],
        to: to,
    }).text;
};
(0, node_test_1.default)('the assistant and the form draft the same two changes from the listed choices', async () => {
    const targets = (0, index_js_1.customizationTargets)(composed.authored);
    const assistant = async (kind, input, offered = targets) => {
        const answers = [
            { tool: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL, input: { kinds: [kind] } },
            { tool: index_js_1.DRAFT_CUSTOMIZATION_TOOL, input: { kind, ...input } },
        ];
        let turn = 0;
        const proposal = await (0, index_js_1.draftPatchFromRequest)({
            modelId: 'booking-edges-scripted',
            next() {
                const answer = answers[turn++];
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer
                        ? [
                            {
                                id: `c${String(turn)}`,
                                input: answer.input,
                                name: answer.tool,
                            },
                        ]
                        : [],
                });
            },
        }, 'As the owner asked', offered);
        strict_1.default.equal(proposal.status, 'parsed', JSON.stringify(proposal));
        return proposal.patch;
    };
    const screen = async (submission, offered = targets) => {
        const drafts = [];
        const { html } = await (0, customize_screen_js_1.renderCustomizeScreen)({
            status: () => Promise.resolve({
                rollbackAvailable: false,
                activeChain: [],
                activeFence: 2,
                upgrades: [],
                upgradeRefusal: null,
                activeReleaseId: 'r',
                activeReleaseRoot: 'a'.repeat(64),
                patches: [],
            }),
            targets: () => Promise.resolve(offered),
            draft: (patch) => {
                drafts.push(patch);
                return Promise.resolve({ status: 'refused', message: 'stop here' });
            },
        }, '/?customize', { action: 'draft', ...submission });
        return { drafts, html };
    };
    const form = async (submission, offered = targets) => {
        const { drafts } = await screen(submission, offered);
        strict_1.default.equal(drafts.length, 1);
        return drafts[0];
    };
    const move = `${NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_back_in_service`;
    const entity = `${NS}:entity.${three_in_one_setup_js_1.TYPES.unit}`;
    const rule = await assistant('guardMove', {
        entity,
        action: move,
        notBooked: true,
        otherwise: 'warn',
    });
    strict_1.default.deepEqual(rule, {
        kind: 'guardMove',
        entity,
        action: 'Back in service',
        requires: { kind: 'notBooked' },
        otherwise: 'warn',
    });
    strict_1.default.deepEqual(await form({
        kind: 'guardMove',
        entityId: entity,
        operationId: move,
        notBooked: 'yes',
        otherwise: 'warn',
    }), rule);
    const slotId = (0, index_js_1.slotPeriodTargets)(composed.authored)[0].slotId;
    const dates = await assistant('addBookingSlotTasks', {
        bookingSlotTasks: { action: 'leavePeriod', slotId },
    });
    strict_1.default.deepEqual(dates.choices, { period: null });
    strict_1.default.deepEqual(await form({
        kind: 'addBookingSlotTasks',
        slotId,
        periodAction: 'leavePeriod',
    }), dates);
    // Round 5: who has the unit after a step between two stopped stages.
    strict_1.default.equal(targets.linkedSteps?.some((t) => t.steps.some((s) => s.asksKeeps)), false, 'asked where nothing is to be said');
    const further = (0, index_js_1.customizationTargets)(withCheck());
    const step = {
        entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.job}`,
        action: 'Send for check',
        link: `${NS}:relation.${three_in_one_setup_js_1.TYPES.job}_fleet_unit`,
        operation: `${NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_send_to_check`,
    };
    const submitted = {
        kind: 'addLinkedStep',
        entity: step.entity,
        move: step.action,
        step: `${step.link} ${step.operation}`,
    };
    for (const keeps of [true, false]) {
        const drafted = await assistant('addLinkedStep', { ...step, keeps }, further);
        strict_1.default.deepEqual(drafted, {
            kind: 'addLinkedStep',
            ...step,
            ...(keeps ? { keeps: true } : {}),
        });
        strict_1.default.deepEqual(await form({ ...submitted, keeps: keeps ? 'yes' : 'no' }, further), drafted);
        const told = approverReads(withCheck(), drafted);
        strict_1.default.ok(told.includes(keeps
            ? 'After this the jobs still has the fleet units: the fleet units cannot be booked until the jobs lets it go.'
            : 'After this the jobs no longer has the fleet units: it passes it on as it stands, for whoever may bring it back.'), told);
    }
    // Unsaid, the form asks before anything is drafted. No later action of the
    // job moves the unit, so no is proposed: a finished job would keep it.
    const alone = await screen(submitted, further);
    strict_1.default.equal(alone.drafts.length, 0, 'drafted without the owner’s word');
    strict_1.default.doesNotMatch(alone.html, /value="yes" checked/u, 'a finished record is proposed to keep its unit');
    strict_1.default.match(alone.html, /value="no" checked/u);
    strict_1.default.match(alone.html, /With yes, the Jobs has it until/u);
    // With “Check passed” bringing it back, yes.
    const gives = authored((0, index_js_1.applyCustomizationPatches)(withCheck(), [
        {
            kind: 'addLinkedStep',
            ...step,
            action: 'Check passed',
            operation: `${NS}:operation.${three_in_one_setup_js_1.TYPES.unit}_action_checked`,
        },
    ]));
    const asked = await screen(submitted, (0, index_js_1.customizationTargets)(gives));
    strict_1.default.equal(asked.drafts.length, 0, 'drafted without the owner’s word');
    strict_1.default.match(asked.html, /After this, does this record still have the Fleet units\?/u);
    strict_1.default.match(asked.html, /value="yes" checked/u);
    strict_1.default.doesNotMatch(asked.html, /value="no" checked/u);
    // Round 6: the list of stages that stop bookings, changed while a step
    // between two of them is in use: one question for it, then the change.
    const used = authored((0, index_js_1.applyCustomizationPatches)(withCheck(), [
        { kind: 'addLinkedStep', ...step },
    ]));
    const inRepair = `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_in_repair`;
    const check = `${NS}:state.${three_in_one_setup_js_1.TYPES.unit}_awaiting_check`;
    const narrow = JSON.parse(JSON.stringify(used), (key, value) => key === 'values' &&
        JSON.stringify(value) === JSON.stringify([inRepair, check])
        ? [inRepair]
        : value);
    const offered = (0, index_js_1.customizationTargets)(narrow);
    const block = offered.bookingRules.blocks.find((one) => one.resourceEntity === entity);
    const chosen = {
        kind: 'declareResourceBlock',
        resourceEntity: entity,
        statusField: block.current.predicate.fieldId,
        [`status:${inRepair}`]: 'on',
        [`status:${check}`]: 'on',
    };
    const question = await screen(chosen, offered);
    strict_1.default.equal(question.drafts.length, 0, 'the list was drafted unasked');
    strict_1.default.match(question.html, /Send for check on Jobs: After this, does this record still have the Fleet units\?/u);
    strict_1.default.match(question.html, /name="keeps:0" value="no" checked/u);
    const answer = {
        entity: step.entity,
        action: step.action,
        link: step.link,
        keeps: true,
    };
    const answeredList = (await form({
        ...chosen,
        'step:0': `${step.entity} ${step.link} ${step.action}`,
        'keeps:0': 'yes',
    }, offered));
    strict_1.default.equal(answeredList.patches[0].choices, null);
    strict_1.default.deepEqual(answeredList.patches[1].choices.steps, [answer]);
    // The assistant names the same step; without an answer nothing is drafted.
    const free = JSON.parse(JSON.stringify(narrow), (key, value) => key === 'resourceBlocks' ? undefined : value);
    const resourceBlock = {
        action: 'declare',
        resourceEntity: entity,
        fieldId: chosen.statusField,
        values: [inRepair, check],
    };
    const byAssistant = await assistant('declareResourceBlock', { resourceBlock: { ...resourceBlock, steps: [answer] } }, (0, index_js_1.customizationTargets)(free));
    strict_1.default.deepEqual(byAssistant.choices, answeredList.patches[1].choices, 'the assistant and the form draft two different changes');
    const unanswered = (0, index_js_1.customizationTargets)(free);
    strict_1.default.throws(() => (0, booking_rules_js_1.draftResourceBlock)(unanswered.bookingRules, {
        kind: 'declareResourceBlock',
        resourceBlock,
    }), /“Send for check” on Jobs .* Say yes or no for it\./u);
    await strict_1.default.rejects(assistant('declareResourceBlock', { resourceBlock }, unanswered), /"status":"invalid"/u);
});
