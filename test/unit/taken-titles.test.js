"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-270, READ-SCOPE-1: a part of the application that chooses the text it
 * shows by itself counts as one that shows it, whichever came last.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const taken_titles_js_1 = require("../../packages/canonical-model/src/taken-titles.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const WORK = 'custom_works';
const TASK = `${WORK}_lines`;
const DOING = 'custom_doings';
const CLIENT = 'custom_clients';
const CUSTOMER_NAME = (0, role_reads_fixture_js_1.field)(`${WORK}_customer_name`);
const FULL_NAME = (0, role_reads_fixture_js_1.field)(`${CLIENT}_full_name`);
const WHAT = (0, role_reads_fixture_js_1.field)(`${TASK}_what`);
const text = (label) => ({ label, type: 'text', required: true });
const type = (label, more) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: more,
});
const link = (from, label, to) => ({
    kind: 'addLink',
    entity: (0, role_reads_fixture_js_1.entity)(from),
    label,
    target: (0, role_reads_fixture_js_1.entity)(to),
    required: false,
});
const stages = (on) => ({
    kind: 'declareLifecycle',
    entity: (0, role_reads_fixture_js_1.entity)(on),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
});
/**
 * Work is called by its number, and a client by a code; the names came later,
 * so no link and no search shows them.
 */
const WORKS = [
    {
        kind: 'changeSet',
        patches: [
            type('Works', [text('Job number')]),
            type('Clients', [text('Code'), { label: 'Email', type: 'text' }]),
            type('Doings', [text('Title'), { label: 'Done on', type: 'date' }]),
            link(DOING, 'Work', WORK),
            link(WORK, 'Client', CLIENT),
            {
                kind: 'addLineTable',
                entity: (0, role_reads_fixture_js_1.entity)(WORK),
                label: 'Tasks',
                fields: [
                    { label: 'Note', type: 'text' },
                    { label: 'Result', type: 'choice', options: ['Good', 'Bad'] },
                ],
            },
            stages(DOING),
            stages(WORK),
        ],
    },
    { kind: 'addField', entity: (0, role_reads_fixture_js_1.entity)(WORK), field: text('Customer name') },
    { kind: 'addField', entity: (0, role_reads_fixture_js_1.entity)(CLIENT), field: text('Full name') },
    { kind: 'addField', entity: (0, role_reads_fixture_js_1.entity)(TASK), field: text('What') },
];
/** A role that may do everything with them but add a record. */
const role = (authored) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey: role_reads_fixture_js_1.TECHNICIAN,
        label: 'Technician',
        applicationPermissions: authored.permissions
            .map((one) => String(one.permissionId))
            .filter((id) => id.includes(':permission.custom_') && !id.endsWith('_create')),
    },
});
const works = (...changes) => (0, role_reads_fixture_js_1.shopOf)(WORKS, role, ...changes);
/** Refused in the same words, whichever came first. */
const bothWays = (hiding, part, said) => {
    strict_1.default.equal(works(hiding).said, null);
    strict_1.default.equal(works(part).said, null);
    const first = works(hiding, part);
    strict_1.default.match(first.said ?? 'nothing was refused', said);
    strict_1.default.equal(works(part, hiding).said, first.said);
};
const due = {
    kind: 'declareDue',
    entity: (0, role_reads_fixture_js_1.entity)(WORK),
    followUp: (0, role_reads_fixture_js_1.relation)(`${DOING}_work`),
    label: 'Service',
    every: '30',
    unit: 'day',
    soonDays: '5',
    doneStates: [`northstar.app:state.${DOING}_done`],
    doneDay: (0, role_reads_fixture_js_1.field)(`${DOING}_done_on`),
};
(0, node_test_1.default)('a name that what is due again takes by itself cannot be hidden, whichever came last', () => {
    bothWays((0, role_reads_fixture_js_1.hide)(WORK, CUSTOMER_NAME), due, /^“Customer name” cannot be hidden from “Technician”: a rule for what is due again \(“Service”\) would still show it/u);
    // Another name beside the rule, and the same name without one, stay hidden.
    strict_1.default.equal(works(due, (0, role_reads_fixture_js_1.hide)(CLIENT, FULL_NAME)).said, null);
});
(0, node_test_1.default)('a line that a stage waits for is told by its text, so that text is not hidden beside it', () => {
    bothWays((0, role_reads_fixture_js_1.hide)(TASK, WHAT), {
        kind: 'guardMove',
        entity: (0, role_reads_fixture_js_1.entity)(WORK),
        action: 'Finish',
        requires: {
            kind: 'linesIn',
            lines: (0, role_reads_fixture_js_1.relation)(`${TASK}_parent`),
            field: (0, role_reads_fixture_js_1.field)(`${TASK}_result`),
            answers: ['Good'],
        },
    }, /^“What” cannot be hidden from “Technician”: an action, its condition or its approval .*would still show it/u);
});
(0, node_test_1.default)('every part that chooses a name by itself is counted, in the order of the compiled application', () => {
    const { authored, said } = works(due);
    strict_1.default.equal(said, null);
    const told = (more) => (0, taken_titles_js_1.takenTitles)({ ...authored, ...more }).map(({ section, fieldId }) => [
        section,
        fieldId,
    ]);
    const ofDue = [
        ['dueRules', CUSTOMER_NAME],
        ['dueRules', (0, role_reads_fixture_js_1.field)(`${DOING}_title`)],
    ];
    strict_1.default.deepEqual(told({}), ofDue);
    // The same fields in another order are the same application.
    strict_1.default.deepEqual(told({ fields: [...authored.fields].reverse() }), ofDue);
    const documentEmails = [{ customerRelationId: (0, role_reads_fixture_js_1.relation)(`${WORK}_client`) }];
    strict_1.default.deepEqual(told({ dueRules: [], documentEmails }), [
        ['documentEmails', FULL_NAME],
    ]);
    const bills = (target) => ({
        dueRules: [],
        documentGenerations: [{ sourceEntityId: (0, role_reads_fixture_js_1.entity)(WORK), target }],
    });
    const billed = [
        ['documentGenerations', (0, role_reads_fixture_js_1.field)(`${WORK}_job_number`)],
        // The first text that is stored, not the one that must be filled.
        ['documentGenerations', (0, role_reads_fixture_js_1.field)(`${TASK}_note`)],
    ];
    strict_1.default.deepEqual(told(bills({ kind: 'bill' })), billed);
    strict_1.default.deepEqual(told(bills({ kind: 'collect', sources: [{ entityId: (0, role_reads_fixture_js_1.entity)(CLIENT) }] })), [...billed, ['documentGenerations', (0, role_reads_fixture_js_1.field)(`${CLIENT}_code`)]]);
    strict_1.default.deepEqual(told(bills({ kind: 'create' })), []);
    const machines = authored.stateMachines.map((machine) => machine.entity.targetId === (0, role_reads_fixture_js_1.entity)(WORK)
        ? {
            ...machine,
            transitions: machine.transitions.map((move) => ({
                ...move,
                conditions: [
                    { kind: 'creditLimit', relationId: (0, role_reads_fixture_js_1.relation)(`${WORK}_client`) },
                ],
            })),
        }
        : machine);
    strict_1.default.deepEqual(told({ dueRules: [], stateMachines: machines }), [
        ['stateMachines', FULL_NAME],
    ]);
});
