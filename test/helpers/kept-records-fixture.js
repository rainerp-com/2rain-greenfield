"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.KEPT_RULES = exports.KEPT_SETUP = exports.KEPT = exports.keptPatches = exports.KINDS = exports.SECTIONS = exports.JOBS = void 0;
/**
 * JOB-RIGHT-1: Jobs made of Sections with lines, and the Kinds of work a line
 * names. Test words only: no runtime code knows them.
 */
const N = 'northstar.app:';
const entity = (local) => `${N}entity.${local}`;
const relation = (local) => `${N}relation.${local}`;
const state = (local) => `${N}state.${local}`;
exports.JOBS = 'custom_jobs';
exports.SECTIONS = 'custom_sections';
exports.KINDS = 'custom_kinds_of_work';
const type = (label, extra = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...extra],
});
/** The three types, their stages, lines and links. */
const keptPatches = () => [
    type('Jobs'),
    {
        kind: 'declareLifecycle',
        entity: entity(exports.JOBS),
        initial: 'Quote',
        states: [
            { label: 'Quote' },
            { label: 'Agreed', role: 'inProgress' },
            { label: 'Closed', role: 'success' },
        ],
        transitions: [
            { label: 'Agree', from: 'Quote', to: 'Agreed' },
            { label: 'Back to quote', from: 'Agreed', to: 'Quote' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
        ],
    },
    type('Kinds of work'),
    type('Sections', [
        { label: 'Amount', type: 'decimal', scale: 2, required: true },
    ]),
    {
        kind: 'addLink',
        entity: entity(exports.SECTIONS),
        target: entity(exports.JOBS),
        label: 'Job',
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: entity(exports.SECTIONS),
        initial: 'New',
        states: [{ label: 'New' }, { label: 'Included', role: 'success' }],
        transitions: [
            { label: 'Include', from: 'New', to: 'Included' },
            { label: 'Leave out', from: 'Included', to: 'New' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: entity(exports.SECTIONS),
        label: 'Tasks',
        fields: [{ label: 'Task', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: entity(`${exports.SECTIONS}_lines`),
        target: entity(exports.KINDS),
        label: 'Kind',
        required: false,
    },
];
exports.keptPatches = keptPatches;
exports.KEPT = {
    while: {
        kind: 'declareKeptWhile',
        entity: entity(exports.SECTIONS),
        link: relation(`${exports.SECTIONS}_job`),
        linkedStates: [state(`${exports.JOBS}_agreed`), state(`${exports.JOBS}_closed`)],
        states: [state(`${exports.SECTIONS}_included`)],
        actions: [],
    },
    links: {
        kind: 'declareKeptLinks',
        entity: entity(exports.KINDS),
        links: [relation(`${exports.SECTIONS}_lines_kind`)],
    },
};
/** The same as steps an owner takes one after the other. */
exports.KEPT_SETUP = [
    {
        name: 'Jobs, their sections and the kinds of work',
        draft: () => ({ kind: 'changeSet', patches: (0, exports.keptPatches)() }),
    },
    {
        // So that the owner's rule alone answers an edit of an agreed section.
        name: 'A section can be edited after it is included',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: entity(exports.SECTIONS),
            states: [],
            transitions: [],
            editableIn: ['Included'],
        }),
    },
    {
        name: 'What a job comes to',
        draft: () => ({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: entity(exports.JOBS),
            value: {
                kind: 'total',
                label: 'Price',
                relationId: relation(`${exports.SECTIONS}_job`),
                operator: 'sum',
                aggregandFieldId: `${N}field.${exports.SECTIONS}_amount`,
                stages: ['Included'],
            },
        }),
    },
];
exports.KEPT_RULES = [
    { name: 'What was agreed stays', draft: () => exports.KEPT.while },
    { name: 'A kind of work can end', draft: () => exports.KEPT.links },
];
