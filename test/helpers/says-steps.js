"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SAYS_STEPS = exports.UNBILL = exports.BILL = exports.UNFINISH = exports.FINISH = void 0;
/**
 * LOST-SAYS-1: the hire company of `LOST_TOLD_STEPS` whose repair shop finishes
 * a job with a list of its own: the machine goes back into service, the parts
 * leave stock and are billed, and the invoice is issued. No step of it is one
 * of a hire, so what holds for both holds for any list.
 */
const lost_beside_steps_js_1 = require("./lost-beside-steps.js");
const lost_unit_design_js_1 = require("./lost-unit-design.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const job = (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.job);
const finishes = (0, lost_unit_design_js_1.doesOn)(job);
const rental = (0, three_in_one_setup_js_1.entity)(three_in_one_setup_js_1.TYPES.rental);
const loses = (0, lost_unit_design_js_1.doesOn)(rental);
const GONE = 'Lost with its visit';
exports.FINISH = 'Finish job';
exports.UNFINISH = 'Take back the job';
/** The same without the machine: this one can be taken back whole. */
exports.BILL = 'Bill the job';
exports.UNBILL = 'Take back the bill';
/** Beside “Report lost”: its own stage, from which its losses leave stock. */
const gone = {
    name: 'A rental is lost with its visit, and back',
    draft: (authored) => {
        const back = authored.operations.find((op) => op.operationId ===
            `northstar.app:operation.${three_in_one_setup_js_1.TYPES.rental}_unit_return`);
        const right = back.permission.targetId;
        return {
            kind: 'extendLifecycle',
            entity: rental,
            states: [{ label: 'Gone', role: 'attention' }],
            transitions: [
                {
                    label: GONE,
                    from: 'Agreed',
                    to: 'Gone',
                    asks: [(0, three_in_one_setup_js_1.field)(`${three_in_one_setup_js_1.TYPES.rental}_lost_on`)],
                    right,
                },
                { label: 'It turned up', from: 'Gone', to: 'Agreed', right },
            ],
        };
    },
};
exports.SAYS_STEPS = [
    // Where a unit is kept may be changed on a saved one, as stock allows.
    ...lost_unit_design_js_1.LOST_TOLD_STEPS.flatMap((step) => {
        if (step.name === 'Hand over and Return move the unit in stock')
            return [lost_beside_steps_js_1.keptLater];
        if (step.name === 'Report lost, and back')
            return [step, gone];
        if (step.name === 'Losses leave stock at cost')
            return [
                {
                    name: step.name,
                    draft: (authored) => {
                        const drafted = step.draft(authored);
                        return {
                            ...drafted,
                            take: {
                                ...drafted.take,
                                inStates: [
                                    ...drafted.take.inStates,
                                    `northstar.app:state.${three_in_one_setup_js_1.TYPES.rental}_gone`,
                                ],
                            },
                        };
                    },
                },
            ];
        return [step];
    }),
    {
        name: 'A job is finished in one press, and that can be taken back',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'extendLifecycle',
                entity: job,
                states: [
                    { label: 'Finished', role: 'success' },
                    { label: 'Aside', role: 'attention' },
                    { label: 'Billed', role: 'success' },
                ],
                transitions: [
                    { label: exports.FINISH, from: 'Unit in repair', to: 'Finished' },
                    // Leads back and takes nothing back.
                    { label: 'Reopen', from: 'Finished', to: 'Draft' },
                    { label: 'Open up', from: 'Billed', to: 'Draft' },
                    { label: exports.UNFINISH, from: 'Finished', to: 'Unit in repair' },
                    { label: exports.BILL, from: 'Unit in repair', to: 'Billed' },
                    { label: exports.UNBILL, from: 'Billed', to: 'Unit in repair' },
                    { label: 'Set aside', from: 'Unit in repair', to: 'Aside' },
                    { label: 'Take up', from: 'Aside', to: 'Unit in repair' },
                ],
            },
            { kind: 'declareChangeHistory', entity: job, show: true },
        ]),
    },
    finishes(exports.FINISH, 'Back in service'),
    finishes(exports.FINISH, 'Take work lines from stock', { whenNothing: 'goOn' }),
    finishes(exports.FINISH, 'Take from stock'),
    finishes(exports.FINISH, 'Bill lines', { whenNothing: 'goOn' }),
    finishes(exports.FINISH, 'Issue', {}, 'Bill lines'),
    finishes(exports.UNFINISH, `Take back ${exports.FINISH}`),
    finishes(exports.BILL, 'Take work lines from stock', { whenNothing: 'goOn' }),
    finishes(exports.BILL, 'Take from stock'),
    finishes(exports.BILL, 'Bill lines', { whenNothing: 'goOn' }),
    finishes(exports.BILL, 'Issue', {}, 'Bill lines'),
    finishes(exports.UNBILL, `Take back ${exports.BILL}`),
    // A slip that nothing took has no way back in a list.
    finishes('Set aside', 'Take work lines from stock'),
    finishes('Take up', 'Take back Set aside'),
    // A loss that also calls off a linked visit: an ordinary step on a record of
    // its own, which its undo does not move back.
    {
        name: 'A rental has a visit',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Visits', [{ label: 'Name', type: 'text', required: true }]),
            (0, three_in_one_setup_js_1.link)(rental, 'Visit', (0, three_in_one_setup_js_1.entity)('custom_visits'), false),
            {
                kind: 'declareLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)('custom_visits'),
                initial: 'Planned',
                states: [{ label: 'Planned' }, { label: 'Not needed' }],
                transitions: [
                    { label: 'Call off', from: 'Planned', to: 'Not needed' },
                    { label: 'Plan again', from: 'Not needed', to: 'Planned' },
                ],
            },
        ]),
    },
    loses(GONE, 'End the booking: the Fleet units is lost, on Lost on'),
    loses(GONE, 'Write off on the booked Fleet units'),
    loses(GONE, 'Add a line to Losses, charged at Replacement price'),
    loses(GONE, 'Take losses from stock', { whenNothing: 'goOn' }),
    loses(GONE, 'Take from stock'),
    loses(GONE, 'Bill losses', { whenNothing: 'goOn' }),
    loses(GONE, 'Issue', {}, 'Bill losses'),
    loses(GONE, 'Call off'),
    loses('It turned up', `Take back ${GONE}`),
];
