"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FACTS-1 (review B1): a rule over many records that waits for itself is
 * refused whatever its shape, and one that can end is not. Small designs, by
 * hand; the same function is asked by Customize and by the compiler.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_hold_js_1 = require("../../packages/canonical-model/src/record-hold.js");
const record_wait_ring_js_1 = require("../../packages/canonical-model/src/record-wait-ring.js");
const record_wait_states_js_1 = require("../../packages/canonical-model/src/record-wait-states.js");
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
function design(types, links) {
    const ref = (targetId) => ({ targetId });
    return {
        entities: Object.keys(types).map((entityId) => ({
            entityId,
            label: entityId,
            companyOwnership: 'entityOwned',
        })),
        queries: Object.keys(types).map((of) => ({
            queryId: `${of}.get`,
            queryType: 'get',
            tier: 'q0',
            sourceEntity: ref(of),
        })),
        relations: links.map(([relationId, from, to]) => ({
            relationId,
            cardinality: 'manyToOne',
            ownership: 'reference',
            sourceEntity: ref(from),
            targetEntity: ref(to),
        })),
        stateMachines: Object.entries(types).map(([of, edges]) => ({
            machineId: `t.x:machine.${of}`,
            entity: ref(of),
            initialState: ref(edges[0][1]),
            states: [...new Set(edges.flatMap((e) => [e[1], e[2]]))].map((stateId) => ({ stateId, label: stateId })),
            transitions: edges.map(([label, from, to, more]) => ({
                transitionId: `${of}.${label}`,
                label,
                fromState: ref(from),
                toState: ref(to),
                ...more,
            })),
        })),
        operations: Object.entries(types).flatMap(([of, edges]) => edges.map(([label]) => ({
            operationId: `${of}.${label}`,
            effect: { transition: ref(`${of}.${label}`) },
        }))),
    };
}
const waits = (kind, relationId, stateIds, otherwise = 'refuse') => ({ conditions: [{ kind, relationId, stateIds, otherwise }] });
const every = (relationId, ...stateIds) => waits('linkedHereIn', relationId, stateIds);
const linked = (relationId, ...stateIds) => waits('linkedIn', relationId, stateIds);
const does = (relationId, operationId) => ({
    linkedSteps: [{ operationKind: 'move', relationId, operationId }],
});
const problem = (...of) => (0, record_hold_js_1.mutualWaitProblem)(design(...of))?.rule ?? null;
const ofJob = ['of', 'Visit', 'Job'];
const job = (more) => [['Close', 'Open', 'Closed', more]];
(0, node_test_1.default)('the last of many that would do what waits for them all is refused', () => {
    const finish = [
        'Finish',
        'Planned',
        'Finished',
        does('of', 'Job.Close'),
    ];
    const said = '“Finish” on Visit also does “Close” on the linked Job, and “Close” on Job waits until every Visit record that links to it is Finished. With two open Visit records, neither could ever do “Finish”. Leave the linked step off and do “Close” by hand, or let the rule only warn if it is not live yet.';
    strict_1.default.equal(problem({ Visit: [finish], Job: job(every('of', 'Finished')) }, [ofJob]), said);
    // One that is cancelled lets the other go, but never both be finished.
    strict_1.default.match(problem({
        Visit: [
            finish,
            ['Cancel', 'Planned', 'Cancelled', { meaning: 'cancels' }],
        ],
        Job: job(every('of', 'Finished', 'Cancelled')),
    }, [ofJob]) ?? 'accepted', /With two open Visit records, neither could ever do “Finish”/u);
    // Nor does the step help when its own stage is not one that is waited for.
    strict_1.default.match(problem({
        Visit: [finish, ['File', 'Finished', 'Filed']],
        Job: job(every('of', 'Filed')),
    }, [ofJob]) ?? 'accepted', /neither could ever do/u);
    // A warning, and an action beside it that finishes one without the step.
    strict_1.default.equal(problem({
        Visit: [finish],
        Job: job(waits('linkedHereIn', 'of', ['Finished'], 'warn')),
    }, [ofJob]), null);
    strict_1.default.equal(problem({
        Visit: [
            ['Done', 'Planned', 'Finished'],
            ['Finish last', 'Planned', 'Finished', does('of', 'Job.Close')],
        ],
        Job: job(every('of', 'Finished')),
    }, [ofJob]), null);
    // The step does something else on the job.
    strict_1.default.equal(problem({
        Visit: [['Finish', 'Planned', 'Finished', does('of', 'Job.Begin')]],
        Job: [
            ['Begin', 'New', 'Open'],
            ['Close', 'Open', 'Closed', every('of', 'Finished')],
        ],
    }, [ofJob]), null);
});
(0, node_test_1.default)('a whole and its parts that wait for each other are refused; one direction alone is not', () => {
    const partOf = ['partOf', 'Work', 'Work'];
    const work = (more) => ({
        Work: [
            ['Start', 'New', 'Open'],
            ['Close', 'Open', 'Closed', more],
        ],
    });
    const both = {
        conditions: [
            ...linked('partOf', 'Closed').conditions,
            ...every('partOf', 'Closed').conditions,
        ],
    };
    strict_1.default.equal(problem(work(both), [partOf]), '“Close” on Work waits until the linked Work is Closed. “Close” on Work waits until every Work record that links to it is Closed. Neither could ever be done. Let the rule you add now only warn, or leave it out: one that is live stays as it is.');
    strict_1.default.equal(problem(work(linked('partOf', 'Closed')), [partOf]), null);
    strict_1.default.equal(problem(work(every('partOf', 'Closed')), [partOf]), null);
    // The part waits only for the whole to be under way.
    strict_1.default.equal(problem(work({
        conditions: [
            ...linked('partOf', 'Open', 'Closed').conditions,
            ...every('partOf', 'Closed').conditions,
        ],
    }), [partOf]), null);
    // A step to the whole is the first shape, on one type.
    strict_1.default.match(problem(work({ ...every('partOf', 'Closed'), ...does('partOf', 'Work.Close') }), [partOf]) ?? 'accepted', /With two open Work records, neither could ever do “Close”/u);
});
(0, node_test_1.default)('a chain over three types with one link of many is refused by the same walk', () => {
    const links = [
        ofJob,
        ['paidBy', 'Visit', 'Bill'],
        ['for', 'Bill', 'Job'],
    ];
    const three = (visit, bill, close = every('of', 'Finished')) => problem({
        Visit: [['Finish', 'Planned', 'Finished', visit]],
        Bill: [['Pay', 'Sent', 'Paid', bill]],
        Job: job(close),
    }, links);
    strict_1.default.equal(three(linked('paidBy', 'Paid'), linked('for', 'Closed')), '“Finish” on Visit waits until the linked Bill is Paid. “Pay” on Bill waits until the linked Job is Closed. “Close” on Job waits until every Visit record that links to it is Finished. None of them could ever be done. Let the rule you add now only warn, or leave it out: one that is live stays as it is.', 'three records that wait for each other were accepted');
    // The same ring closed by a step.
    strict_1.default.match(three(linked('paidBy', 'Paid'), does('for', 'Job.Close')) ?? 'accepted', /“Pay” on Bill also does “Close” on the linked Job, and “Close” on Job waits until every Visit/u);
    // Without the last rule, or with a warning, it can end.
    strict_1.default.equal(three(linked('paidBy', 'Paid'), {}), null);
    strict_1.default.equal(three({}, linked('for', 'Closed')), null);
    strict_1.default.equal(three(linked('paidBy', 'Paid'), linked('for', 'Closed'), waits('linkedHereIn', 'of', ['Finished'], 'warn')), null);
    // Only the older rule, one record each: as before, it is not refused here.
    strict_1.default.equal(problem({
        Visit: [['Finish', 'Planned', 'Finished', linked('paidBy', 'Paid')]],
        Bill: [['Pay', 'Sent', 'Paid', linked('for', 'Closed')]],
        Job: job(linked('last', 'Finished')),
    }, [...links.slice(1), ['last', 'Job', 'Visit']]), null);
});
(0, node_test_1.default)('two links to one type name two records, and a dead end of the owner’s is not a ring', () => {
    // The visit waits for the job BEFORE it, not for its own.
    strict_1.default.equal(problem({
        Visit: [['Finish', 'Planned', 'Finished', linked('after', 'Closed')]],
        Job: job(every('of', 'Finished')),
    }, [ofJob, ['after', 'Visit', 'Job']]), null);
    // Its own job, by the link the rule looks at.
    strict_1.default.match(problem({
        Visit: [['Finish', 'Planned', 'Finished', linked('of', 'Closed')]],
        Job: job(every('of', 'Finished')),
    }, [ofJob]) ?? 'accepted', /Neither could ever be done/u);
    // Nothing leads to "Checked".
    strict_1.default.equal(problem({
        Visit: [
            ['Finish', 'Planned', 'Finished', does('of', 'Job.Close')],
            ['Recheck', 'Checked', 'Finished'],
        ],
        Job: job(every('of', 'Checked')),
    }, [ofJob]), null);
});
/** The steps of one action, in its order. */
const steps = (...of) => ({
    linkedSteps: of.map(([relationId, operationId, goOn]) => ({
        operationKind: 'move',
        relationId,
        operationId,
        ...(goOn ? { whenRefused: 'goOn' } : {}),
    })),
});
const CANCELS = { meaning: 'cancels' };
const VISITS = [
    ['Start', 'Planned', 'Started'],
    ['Cancel', 'Planned', 'Cancelled', CANCELS],
    ['Plan again', 'Cancelled', 'Planned'],
];
const machine = (give) => [
    ['Take in', 'Free', 'In repair'],
    ['Give back', 'In repair', 'Free', give],
];
const ofMachine = ['on', 'Fix', 'Machine'];
(0, node_test_1.default)('a stage once reached and left again helps nobody', () => {
    const why = 'two begun records could never both finish, and it was accepted';
    // A cancelled visit can be planned again.
    const visits = (finish, close) => problem({
        Visit: [...VISITS, ['Finish', 'Started', 'Finished', finish]],
        Job: job(close),
    }, [ofJob]);
    const close = every('of', 'Finished', 'Cancelled');
    strict_1.default.match(visits(does('of', 'Job.Close'), close) ?? 'accepted', /neither could ever do “Finish”/u, why);
    // A machine is free, in repair and free again; begun and closed by steps.
    const fixes = (close, ...states) => problem({
        Fix: [
            ['Begin', 'Planned', 'Begun', does('on', 'Machine.Take in')],
            ['Close', 'Begun', 'Closed', close],
        ],
        Machine: machine(every('on', ...states)),
    }, [ofMachine]);
    for (const states of [['Closed'], ['Planned', 'Closed']])
        strict_1.default.match(fixes(does('on', 'Machine.Give back'), ...states) ?? 'accepted', /neither could ever do “Close”/u, why);
    strict_1.default.equal(fixes({}, 'Planned', 'Closed'), null);
    // The same without a step: the repair waits until the machine is free.
    strict_1.default.equal(fixes(linked('on', 'Free'), 'Planned', 'Closed'), '“Close” on Fix waits until the linked Machine is Free. “Give back” on Machine waits until every Fix record that links to it is Planned or Closed. With two open Fix records, neither could ever do “Close”. Let the rule you add now only warn, or leave it out: one that is live stays as it is.');
    // A job that is cancelled lets the visit go, and can never be closed.
    strict_1.default.match(visits(linked('of', 'Closed', 'Cancelled'), every('of', 'Finished')) ??
        'accepted', /could ever be done/u);
});
(0, node_test_1.default)('a step that may stay undone is no wait, and every step of an action is read', () => {
    const visits = (more) => problem({
        Visit: [...VISITS, ['Finish', 'Started', 'Finished', more]],
        Job: job(every('of', 'Finished', 'Cancelled')),
        Van: [['Park', 'Out', 'Parked']],
    }, [ofJob, ['by', 'Visit', 'Van']]);
    strict_1.default.equal(visits(steps(['of', 'Job.Close', true])), null, 'the last visit that closes the job was refused');
    strict_1.default.match(visits(steps(['by', 'Van.Park'], ['of', 'Job.Close'])) ?? 'accepted', /neither could ever do “Finish”/u, 'the second step of an action was not looked at');
    strict_1.default.equal(visits(steps(['by', 'Van.Park'], ['of', 'Job.Close', true])), null);
    // The ring over several records reads them alike.
    const bills = (more) => problem({
        Visit: [['Finish', 'Planned', 'Finished', linked('paidBy', 'Paid')]],
        Bill: [['Pay', 'Sent', 'Paid', more]],
        Van: [['Park', 'Out', 'Parked']],
        Job: job(every('of', 'Finished')),
    }, [
        ofJob,
        ['paidBy', 'Visit', 'Bill'],
        ['for', 'Bill', 'Job'],
        ['with', 'Bill', 'Van'],
    ]);
    strict_1.default.match(bills(steps(['with', 'Van.Park'], ['for', 'Job.Close'])) ?? 'accepted', /could ever be done/u);
    strict_1.default.equal(bills(steps(['with', 'Van.Park'], ['for', 'Job.Close', true])), null);
});
(0, node_test_1.default)('ordinary designs are accepted', () => {
    const ordinary = {
        'the first visit opens the job, a person closes it': [
            {
                Visit: [
                    ['Start', 'Planned', 'Started', does('of', 'Job.Open')],
                    ['Finish', 'Started', 'Finished'],
                    ['Cancel', 'Planned', 'Cancelled', CANCELS],
                    ['Plan again', 'Cancelled', 'Planned'],
                ],
                Job: [
                    ['Open', 'Draft', 'Open'],
                    ['Close', 'Open', 'Closed', every('of', 'Finished', 'Cancelled')],
                    ['Reopen', 'Closed', 'Open'],
                ],
            },
            [ofJob],
        ],
        'a rental order with several units': [
            {
                Unit: [
                    ['Hand over', 'Booked', 'Out', linked('in', 'Confirmed', 'Running')],
                    ['Take back', 'Out', 'Back'],
                ],
                Order: [
                    ['Confirm', 'Draft', 'Confirmed'],
                    ['Run', 'Confirmed', 'Running'],
                    ['Finish', 'Running', 'Finished', every('in', 'Back')],
                ],
            },
            [['in', 'Unit', 'Order']],
        ],
        'a purchase order with receipts and bills': [
            {
                Receipt: [['Post', 'Draft', 'Posted', linked('for', 'Ordered')]],
                Bill: [
                    ['Approve', 'Draft', 'Approved', linked('of', 'Ordered', 'Closed')],
                    ['Pay', 'Approved', 'Paid', linked('of', 'Closed')],
                ],
                Purchase: [
                    ['Order', 'Draft', 'Ordered'],
                    [
                        'Close',
                        'Ordered',
                        'Closed',
                        {
                            conditions: [
                                ...every('for', 'Posted').conditions,
                                ...every('of', 'Approved', 'Paid').conditions,
                            ],
                        },
                    ],
                ],
            },
            [
                ['for', 'Receipt', 'Purchase'],
                ['of', 'Bill', 'Purchase'],
            ],
        ],
        'a repair with a check': [
            {
                Check: [
                    ['Pass', 'Open', 'Passed'],
                    ['Fail', 'Open', 'Failed'],
                    ['Check again', 'Failed', 'Open'],
                ],
                Repair: [
                    ['Begin', 'New', 'Begun', does('unit', 'Unit.Take in')],
                    ['Ready', 'Begun', 'Ready', every('of', 'Passed')],
                    ['Close', 'Ready', 'Closed', does('unit', 'Unit.Give back')],
                ],
                Unit: machine({}),
            },
            [
                ['of', 'Check', 'Repair'],
                ['unit', 'Repair', 'Unit'],
            ],
        ],
        'a whole and its parts': [
            {
                Work: [
                    ['Start', 'New', 'Open', linked('part', 'Open')],
                    ['Close', 'Open', 'Closed', every('part', 'Closed')],
                ],
            },
            [['part', 'Work', 'Work']],
        ],
        'one quote accepted, the others rejected': [
            {
                Quote: [
                    ['Accept', 'Sent', 'Accepted', does('for', 'Job.Award')],
                    ['Reject', 'Sent', 'Rejected'],
                ],
                Job: [
                    ['Award', 'Open', 'Awarded', every('for', 'Accepted', 'Rejected')],
                ],
            },
            [['for', 'Quote', 'Job']],
        ],
        'one quote accepted only while the job is open, the others rejected': [
            {
                Quote: [
                    [
                        'Accept',
                        'Sent',
                        'Accepted',
                        { ...linked('for', 'Open'), ...does('for', 'Job.Award') },
                    ],
                    ['Reject', 'Sent', 'Rejected'],
                ],
                Job: [
                    ['Award', 'Open', 'Awarded', every('for', 'Accepted', 'Rejected')],
                ],
            },
            [['for', 'Quote', 'Job']],
        ],
        'visits that finish only while the job is open, and a person closes it': [
            {
                Visit: [['Finish', 'Planned', 'Finished', linked('of', 'Open')]],
                Job: job(every('of', 'Finished')),
            },
            [ofJob],
        ],
    };
    for (const [name, of] of Object.entries(ordinary))
        strict_1.default.equal(problem(...of), null, `refused: ${name}`);
});
(0, node_test_1.default)('where a stage stops bookings, a repair that ends lets go and another still holds: accepted', () => {
    const of = design({
        Fix: [
            ['Begin', 'Planned', 'Begun', does('on', 'Machine.Take in')],
            ['Close', 'Begun', 'Closed', does('on', 'Machine.Give back')],
        ],
        Machine: [['Buy', 'New', 'Free'], ...machine(every('on', 'Closed'))],
    }, [ofMachine]);
    strict_1.default.match((0, record_hold_js_1.mutualWaitProblem)(of)?.rule ?? 'accepted', /neither could ever do “Close”/u);
    const books = {
        operationId: 'Order.Book',
        booking: {
            resourceEntity: 'Machine',
            resourceBlocks: {
                fieldId: 't.x:derived_state_field.machine.Machine',
                values: ['In repair'],
            },
        },
    };
    // The first of the two closes and leaves the machine where it is.
    strict_1.default.equal((0, record_hold_js_1.mutualWaitProblem)({ ...of, operations: [...of.operations, books] }), null, 'the first repair only lets go while another holds the machine');
});
(0, node_test_1.default)('who has the linked record is the stored hold’s own rule: what it keeps, and what a press by hand cannot free', () => {
    const booked = (types, ...stopped) => {
        const of = design(types, [['on', 'Rent', 'Loader']]);
        return (0, record_hold_js_1.mutualWaitProblem)({
            ...of,
            operations: [
                ...of.operations,
                ...(stopped.length
                    ? [
                        {
                            operationId: 'Rent.Book',
                            booking: {
                                resourceEntity: 'Loader',
                                resourceBlocks: {
                                    fieldId: 't.x:derived_state_field.machine.Loader',
                                    values: stopped,
                                },
                            },
                        },
                    ]
                    : []),
            ],
        });
    };
    // "Free it" by hand helps only while no rent has the loader.
    const freed = {
        Rent: [
            ['Start', 'Agreed', 'Hire', does('on', 'Loader.Take')],
            ['Hand back', 'Hire', 'Back', does('on', 'Loader.Give back')],
            ['Close', 'Back', 'Closed'],
        ],
        Loader: [
            ['Take', 'Free', 'Out'],
            ['Give back', 'Out', 'Free', every('on', 'Closed')],
            ['Free it', 'Out', 'Free'],
        ],
    };
    strict_1.default.equal(booked(freed), null, 'refused where nobody has the loader');
    strict_1.default.match(booked(freed, 'Out')?.rule ?? 'accepted a rent nobody can hand back', /could (?:ever|never both) do “Hand back”/u);
    // “End” brings the loader from one stopped stage to another. While a rent
    // keeps it, the last of two rents alone brings it back.
    const checked = (keeps) => ({
        Rent: [
            ['Start', 'Agreed', 'Hire', does('on', 'Loader.Take')],
            [
                'End',
                'Hire',
                'Checking',
                {
                    linkedSteps: [
                        {
                            operationKind: 'move',
                            relationId: 'on',
                            operationId: 'Loader.To check',
                            ...(keeps ? { keeps: true } : {}),
                        },
                    ],
                },
            ],
            ['Close', 'Checking', 'Closed', does('on', 'Loader.Checked')],
        ],
        Loader: [
            ['Take', 'Free', 'Out'],
            ['To check', 'Out', 'Check'],
            ['Checked', 'Check', 'Free', every('on', 'Closed')],
        ],
    });
    strict_1.default.equal(booked(checked(true), 'Out', 'Check'), null, 'refused though the last rent that has the loader brings it back');
    strict_1.default.match(booked(checked(false), 'Out', 'Check')?.rule ?? 'accepted', /do “Close”/u);
});
(0, node_test_1.default)('a design with too many rules between its types stops at the counted work, and the approver reads so', (t) => {
    // Every type waits for the next by two links, and the last asks the first.
    const large = (types, finish = {}) => {
        const of = [...Array(types).keys()];
        const links = of.slice(1).flatMap((n) => [
            [`a${n}`, `T${n - 1}`, `T${n}`],
            [`b${n}`, `T${n - 1}`, `T${n}`],
        ]);
        return design(Object.fromEntries(of.map((n) => [
            `T${n}`,
            [
                ['Begin', 'New', 'Open'],
                [
                    'Close',
                    'Open',
                    'Closed',
                    n === types - 1
                        ? every('back', 'Open', 'Closed')
                        : {
                            conditions: [`a${n + 1}`, `b${n + 1}`].flatMap((link) => linked(link, 'Open', 'Closed').conditions),
                            ...(n === 0 ? finish : {}),
                        },
                ],
            ],
        ])), [...links, ['back', 'T0', `T${types - 1}`]]);
    };
    const few = large(5);
    strict_1.default.equal((0, record_hold_js_1.mutualWaitProblem)(few), null);
    strict_1.default.equal((0, record_hold_js_1.mutualWaitUnchecked)(few), false);
    const many = large(24);
    // Counted, never timed: a clock would answer otherwise on a busy computer.
    const spend = record_wait_states_js_1.WaitBudget.prototype.spend;
    const work = { spent: 0, largest: 0 };
    t.mock.method(record_wait_states_js_1.WaitBudget.prototype, 'spend', function (steps) {
        work.spent += steps;
        work.largest = Math.max(work.largest, steps);
        spend.call(this, steps);
    });
    const found = (0, record_hold_js_1.mutualWaitUnchecked)(many);
    t.mock.restoreAll();
    strict_1.default.equal(found, true, 'a design nobody followed to the end was passed');
    strict_1.default.equal((0, record_hold_js_1.mutualWaitProblem)(many), null);
    strict_1.default.ok(work.spent > record_wait_ring_js_1.MAX_WAIT_WORK && work.spent <= record_wait_ring_js_1.MAX_WAIT_WORK + work.largest, `one answer cost ${String(work.spent)} of ${String(record_wait_ring_js_1.MAX_WAIT_WORK)}`);
    strict_1.default.ok(work.largest < 1_000, 'one step is a small part of the bound');
    const none = { ...many, stateMachines: [] };
    const last = (from, to) => (0, guard_move_js_1.moveConditionLines)(from, to).at(-1);
    strict_1.default.equal(last(none, many), guard_move_js_1.MUTUAL_WAIT_UNCHECKED);
    strict_1.default.equal(last(many, many), undefined);
    strict_1.default.notEqual(last({ ...few, stateMachines: [] }, few), guard_move_js_1.MUTUAL_WAIT_UNCHECKED);
});
