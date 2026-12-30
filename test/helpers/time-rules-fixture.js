"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DAY = exports.rulesRelease = exports.rulesAuthored = exports.beforeRules = exports.RULE_STEPS = exports.POTTER = exports.LOAD = exports.FIRING_STEPS = exports.FIRING_ASKS = exports.RESULT_OF = exports.RESULT = exports.DONE = exports.PHOTO = exports.SHEET = exports.field = exports.FIRING = void 0;
/**
 * TIME-RULES-1: the application of time-corrections-fixture.ts with what a
 * company asks of clocked time, on a record type nobody of us has heard of
 * (Glaze firings: it asks for everything), on Visits (sold as clocked: breaks
 * and weeks that are approved) and on Jobs (costed at a pay rate: a break by the
 * rule). The words are test words only.
 */
const time_corrections_fixture_js_1 = require("./time-corrections-fixture.js");
Object.defineProperty(exports, "DAY", { enumerable: true, get: function () { return time_corrections_fixture_js_1.DAY; } });
const time_lists_js_1 = require("./time-lists.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const NS = 'northstar.app';
exports.FIRING = 'custom_glaze_firings';
const entity = (local) => `${NS}:entity.${local}`;
const field = (local, name) => `${NS}:field.${local}_${name}`;
exports.field = field;
exports.SHEET = (0, exports.field)(time_billing_fixture_js_1.JOB, 'job_sheet');
exports.PHOTO = (0, exports.field)(exports.FIRING, 'kiln_picture');
exports.DONE = (0, exports.field)(exports.FIRING, 'what_came_out');
exports.RESULT = (0, exports.field)(exports.FIRING, 'glaze');
const RESULT_OF = (name) => `${NS}:option.${exports.FIRING}_glaze_${name}`;
exports.RESULT_OF = RESULT_OF;
exports.FIRING_ASKS = {
    kind: 'declareClockAsks',
    entity: entity(exports.FIRING),
    atEnd: [exports.DONE, exports.RESULT, exports.PHOTO],
    breakName: 'Tea',
    breakPressed: 'yes',
    breakAfter: '5.00',
    breakOff: '0.50',
    lateAfter: '07:00',
    lateWords: 'What kept you?',
    overField: (0, exports.field)(exports.FIRING, 'planned_hours'),
    approveEvery: 'week',
    approveFrom: '2025-01-06',
};
/** The type itself, before anything is asked of its time. */
exports.FIRING_STEPS = [
    () => ({
        kind: 'addRecordType',
        label: 'Glaze firings',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Planned hours', type: 'decimal', scale: 2 },
            { label: 'What came out', type: 'text' },
            { label: 'Glaze', type: 'choice', options: ['Even', 'Cracked'] },
        ],
    }),
    () => ({
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'files',
        entityId: entity(exports.FIRING),
        fieldId: exports.PHOTO,
        label: 'Kiln picture',
        maxCount: 5,
        required: false,
        allowedCategoryIds: [],
    }),
    (authored) => (0, index_js_1.draftTimeEntries)(authored, { entityId: entity(exports.FIRING) })[0],
    () => ({ kind: 'declareTimeCorrections', entity: entity(exports.FIRING) }),
];
/** A second type, and a role that sees only the loads it is the potter of. */
exports.LOAD = 'custom_kiln_loads';
exports.POTTER = 'potter';
const OWN_LOADS = [
    () => ({
        kind: 'addRecordType',
        label: 'Kiln loads',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    () => ({
        kind: 'addLink',
        entity: entity(exports.LOAD),
        label: 'Potter',
        target: entity('party'),
        required: false,
    }),
    (authored) => (0, index_js_1.draftTimeEntries)(authored, { entityId: entity(exports.LOAD) })[0],
    () => ({ kind: 'declareTimeCorrections', entity: entity(exports.LOAD) }),
    () => ({
        kind: 'declareClockAsks',
        entity: entity(exports.LOAD),
        approveEvery: 'week',
        approveFrom: '2025-01-06',
    }),
    (authored) => ({
        kind: 'saveStaffRole',
        role: {
            roleKey: exports.POTTER,
            label: 'Potter',
            applicationPermissions: authored.permissions
                .map((one) => String(one.permissionId))
                .filter((id) => id.includes(`:permission.${exports.LOAD}`) && !id.endsWith('correct_time')),
        },
    }),
    () => ({
        kind: 'declareRoleReads',
        roleKey: exports.POTTER,
        entity: entity(exports.LOAD),
        hiddenFields: [],
        ownBy: `${NS}:relation.${exports.LOAD}_potter`,
    }),
];
exports.RULE_STEPS = [
    () => exports.FIRING_ASKS,
    () => ({
        kind: 'declareClockAsks',
        entity: entity(time_billing_fixture_js_1.VISIT),
        breakPressed: 'yes',
        breakAfter: '5.00',
        breakOff: '0.50',
        approveEvery: 'week',
        approveFrom: '2025-01-06',
    }),
    // A place for papers alone: nobody can add a picture there.
    () => ({
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'files',
        entityId: entity(time_billing_fixture_js_1.JOB),
        fieldId: exports.SHEET,
        label: 'Job sheet',
        maxCount: 5,
        required: false,
        allowedCategoryIds: [`${NS}:category.${time_billing_fixture_js_1.JOB}_sheet`],
    }),
    () => ({
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        entityId: entity(time_billing_fixture_js_1.JOB),
        fieldId: exports.SHEET,
        categoryId: `${NS}:category.${time_billing_fixture_js_1.JOB}_sheet`,
        label: 'Sheet',
        contentTypes: ['application/pdf'],
        maxBytes: 1024 * 1024,
        maxCount: 5,
        required: false,
        retentionClass: 'northstar.documents:retention.manual',
        visibility: 'internal',
        documentExpiryDate: null,
    }),
    () => ({
        kind: 'declareClockAsks',
        entity: entity(time_billing_fixture_js_1.JOB),
        atEnd: [exports.SHEET],
        breakAfter: '5.00',
        breakOff: '0.50',
    }),
];
const beforeRules = () => (0, time_billing_fixture_js_1.timeBillingAuthored)(undefined, [...time_corrections_fixture_js_1.correctionSteps, ...exports.FIRING_STEPS]);
exports.beforeRules = beforeRules;
const rulesAuthored = () => (0, time_billing_fixture_js_1.timeBillingAuthored)(undefined, [
    ...time_corrections_fixture_js_1.correctionSteps,
    ...exports.FIRING_STEPS,
    ...exports.RULE_STEPS,
    ...OWN_LOADS,
]);
exports.rulesAuthored = rulesAuthored;
let fixture;
const rulesRelease = () => 
// With the lists of clocked time, as one press in Customize adds them.
(fixture ??= (0, time_billing_fixture_js_1.releaseOf)((0, time_lists_js_1.withTimeLists)((0, exports.rulesAuthored)().authored, ['entries', 'days', 'shifts'])));
exports.rulesRelease = rulesRelease;
