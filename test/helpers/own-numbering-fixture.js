"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.importsAgreements = exports.importPage = exports.CLOSED = exports.copyJob = exports.makeJob = exports.WAYS_SETUP = exports.ORDERS = exports.NUMBERED = exports.NUMBER_SETUP = exports.ZONES = exports.AGREEMENTS = exports.VISITS = exports.JOBS = void 0;
/**
 * NUMBER-OWN-1: three record types an owner builds. Jobs have a title and an
 * old number people typed; Visits link to a job; Agreements are called by a
 * number people typed. Zones are shared by every company. Test words only: no
 * runtime code knows them.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const N = 'northstar.app:';
const entity = (local) => `${N}entity.${local}`;
const field = (local) => `${N}field.${local}`;
exports.JOBS = 'custom_jobs';
exports.VISITS = 'custom_visits';
exports.AGREEMENTS = 'custom_agreements';
exports.ZONES = 'custom_zones';
const text = (label, required = false) => ({
    label,
    type: 'text',
    required,
});
const type = (label, fields, companyOwnership = 'entityOwned') => ({ kind: 'addRecordType', label, companyOwnership, fields });
exports.NUMBER_SETUP = [
    {
        name: 'Jobs, their visits, agreements and zones',
        draft: () => ({
            kind: 'changeSet',
            patches: [
                type('Jobs', [text('Title', true), text('Old number')]),
                type('Visits', [text('Name', true)]),
                {
                    kind: 'addLink',
                    entity: entity(exports.VISITS),
                    target: entity(exports.JOBS),
                    label: 'Job',
                    required: false,
                },
                type('Agreements', [text('Agreement number', true), text('Place')]),
                type('Zones', [text('Name', true)], 'tenantShared'),
            ],
        }),
    },
];
const step = (name, member) => ({
    name,
    draft: () => ({ kind: 'declareNumbering', ...member }),
});
exports.NUMBERED = {
    jobs: step('Jobs are numbered', {
        entity: entity(exports.JOBS),
        label: 'Job number',
        prefix: 'J',
        start: '0101',
        earlier: 'inOrder',
        name: 'yes',
    }),
    jobsStop: step('Jobs are no longer numbered', {
        entity: entity(exports.JOBS),
        remove: 'yes',
    }),
    jobsAgain: step('Jobs are numbered again', {
        entity: entity(exports.JOBS),
        numberField: field(`${exports.JOBS}_job_number`),
        prefix: 'J',
        start: '0201',
        earlier: 'inOrder',
    }),
    agreements: step('Agreements are numbered', {
        entity: entity(exports.AGREEMENTS),
        numberField: field(`${exports.AGREEMENTS}_agreement_number`),
        prefix: 'A',
        start: '0151',
        earlier: 'keep',
    }),
    zones: step('Zones are numbered', {
        entity: entity(exports.ZONES),
        label: 'Zone number',
        prefix: 'Z',
        start: '1',
        earlier: 'inOrder',
    }),
};
exports.ORDERS = 'custom_orders';
const state = (local) => `${N}state.${local}`;
const raise = (label) => (authored) => authored.documentGenerations.find((one) => one.label === label).operationId;
const onlyRaise = raise('Make job');
/** Every other way a job is made: from an Order, by its button, by a move that
 * presses that button, and by a move that opens one. */
exports.WAYS_SETUP = [
    {
        name: 'Jobs with stages, and orders that make them',
        draft: () => ({
            kind: 'changeSet',
            patches: [
                type('Jobs', [text('Title', true)]),
                {
                    kind: 'declareLifecycle',
                    entity: entity(exports.JOBS),
                    initial: 'Planned',
                    states: [
                        { label: 'Planned' },
                        { label: 'Closed', role: 'success', locked: true },
                    ],
                    transitions: [{ label: 'Close', from: 'Planned', to: 'Closed' }],
                },
                type('Orders', [text('Name', true)]),
                {
                    kind: 'declareLifecycle',
                    entity: entity(exports.ORDERS),
                    initial: 'New',
                    states: [
                        { label: 'New' },
                        { label: 'Accepted', role: 'inProgress' },
                        { label: 'Inspected', role: 'success' },
                    ],
                    transitions: [
                        { label: 'Accept', from: 'New', to: 'Accepted' },
                        { label: 'Inspect', from: 'New', to: 'Inspected' },
                    ],
                },
                {
                    kind: 'addLink',
                    entity: entity(exports.JOBS),
                    target: entity(exports.ORDERS),
                    label: 'Order',
                    required: false,
                },
                {
                    kind: 'declareDocumentGeneration',
                    schemaVersion: 'v6',
                    label: 'Make job',
                    source: entity(exports.ORDERS),
                    target: {
                        kind: 'create',
                        entity: entity(exports.JOBS),
                        backLink: `${N}relation.${exports.JOBS}_order`,
                        header: [
                            { from: field(`${exports.ORDERS}_name`), to: field(`${exports.JOBS}_title`) },
                        ],
                        repeat: 'eachPress',
                    },
                },
            ],
        }),
    },
    {
        name: 'A job that came from another job',
        draft: () => ({
            kind: 'addLink',
            entity: entity(exports.JOBS),
            target: entity(exports.JOBS),
            label: 'Copy of',
            required: false,
        }),
    },
    {
        // A new job is Planned, so a copy cannot copy itself.
        name: 'A closed job makes a copy of itself',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Copy job',
            source: entity(exports.JOBS),
            gate: { states: [`${N}state.${exports.JOBS}_closed`] },
            target: {
                kind: 'create',
                entity: entity(exports.JOBS),
                backLink: `${N}relation.${exports.JOBS}_copy_of`,
                header: [{ from: field(`${exports.JOBS}_title`), to: field(`${exports.JOBS}_title`) }],
                repeat: 'eachPress',
            },
        }),
    },
    {
        name: 'Accepting an order makes its job',
        draft: (authored) => ({
            kind: 'addLinkedStep',
            entity: entity(exports.ORDERS),
            action: 'Accept',
            operation: onlyRaise(authored),
        }),
    },
    {
        name: 'Inspecting an order opens a job',
        draft: (authored) => {
            const targets = (0, index_js_2.openedRecordTargets)((0, index_js_1.normalizeApplicationPackage)(authored));
            const target = targets.find((one) => one.entityId === entity(exports.ORDERS) &&
                one.opens.id === entity(exports.JOBS) &&
                one.action === 'Inspect');
            return (0, index_js_2.draftOpenedRecord)(targets, target.operation, {
                record: target.opens.id,
                link: target.links[0].id,
                copies: [{ to: field(`${exports.JOBS}_title`), from: field(`${exports.ORDERS}_name`) }],
            });
        },
    },
];
exports.makeJob = onlyRaise;
exports.copyJob = raise('Copy job');
exports.CLOSED = state(`${exports.JOBS}_closed`);
/** The page that brings records of a type in from a file (no kind of change
 * writes one yet), beside their list. */
const importPage = (authored, type, fields) => {
    const surfaces = authored.surfaces;
    const list = surfaces.find((s) => s.surfaceId === `${N}surface.${type}_list`);
    const { list: _columns, surfaceRole: _role, ...page } = list;
    void [_columns, _role];
    surfaces.push({
        ...page,
        archetype: 'task',
        workspace: { membership: 'contextual' },
        label: `Import ${type.replace('custom_', '')}`,
        surfaceId: `${N}surface.${type}_import`,
        slots: ['decision', 'scanInput', 'primaryAction'].map((slot, at) => ({
            kind: 'surfaceSlot',
            schemaVersion: 'v6',
            orderKey: at + 1,
            slot,
            slotId: `${N}slot.${type}_import_${String(at)}`,
            content: list.slots[0].content,
        })),
        recordImport: {
            component: schemas_js_1.RECORD_IMPORT_COMPONENT,
            mode: 'create',
            entityId: entity(type),
            operationId: `${N}operation.${type}_create`,
            fields: fields.map((name) => ({
                fieldId: field(`${type}_${name}`),
            })),
        },
    });
};
exports.importPage = importPage;
const importsAgreements = (authored) => (0, exports.importPage)(authored, exports.AGREEMENTS, ['agreement_number', 'place']);
exports.importsAgreements = importsAgreements;
