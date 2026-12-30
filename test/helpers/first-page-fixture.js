"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.urgentPart = exports.PRICES = exports.helperKeeps = exports.callsHelper = exports.MORE_DAYS = exports.MORE = exports.CRATE_STAGES = exports.CRATE = exports.CALL = exports.officePageWithReport = exports.reportPart = exports.ownBy = exports.officePage = exports.technicianPage = exports.lateList = exports.LATE_LIST = exports.PART = exports.page = exports.roundsOut = exports.roundsInTwo = exports.byPromise = exports.TWO_DAYS = exports.deadline = exports.helperReads = exports.helperRole = exports.HELPER = exports.officeRole = exports.roundsReport = exports.TRADES = exports.PROMISED = exports.OPEN = exports.OFFICE = exports.CLOSED = exports.ROUND = exports.surface = exports.state = void 0;
exports.pageManifest = pageManifest;
/**
 * FIRST-PAGE-1: the shop of READ-SCOPE-1 (jobs and machines) with a promised
 * date, a delivery round of another trade and the days the company is closed.
 * Test words only: no runtime code knows them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const step_deadline_source_js_1 = require("../../packages/canonical-model/src/step-deadline-source.js");
const source_lists_js_1 = require("./source-lists.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const N = 'northstar.app:';
const state = (local) => `${N}state.${local}`;
exports.state = state;
const surface = (local) => `${N}surface.${local}`;
exports.surface = surface;
exports.ROUND = 'custom_rounds';
exports.CLOSED = 'custom_closed_days';
exports.OFFICE = 'office';
exports.OPEN = (0, exports.state)(`${role_reads_fixture_js_1.JOB}_open`);
exports.PROMISED = (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_promised`);
/** Jobs get a promised date; deliveries and closed days are types beside. */
exports.TRADES = [
    {
        kind: 'addField',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        field: { label: 'Promised', type: 'date' },
    },
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Rounds',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Leaves', type: 'date' },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, role_reads_fixture_js_1.entity)(exports.ROUND),
                initial: 'Loading',
                states: [
                    { label: 'Loading' },
                    { label: 'On the road' },
                    { label: 'Back' },
                ],
                transitions: [
                    { label: 'Leave', from: 'Loading', to: 'On the road' },
                    { label: 'Return', from: 'On the road', to: 'Back' },
                    { label: 'Turn round', from: 'On the road', to: 'Loading' },
                ],
            },
            {
                kind: 'addRecordType',
                label: 'Closed days',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'From', type: 'date' },
                    { label: 'Until', type: 'date' },
                ],
            },
        ],
    },
];
/** How many rounds leave on each day. */
const roundsReport = (authored) => {
    const normal = (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
    const target = (0, report_revision_js_1.reportTargets)(normal).find(({ source }) => source.listSurfaceId === (0, exports.surface)(`${exports.ROUND}_list`));
    strict_1.default.ok(target, 'no report can be made on rounds');
    return (0, index_js_2.draftReport)(target, 'Rounds by day', {
        dimensions: [{ kind: 'direct', fieldId: (0, role_reads_fixture_js_1.field)(`${exports.ROUND}_leaves`) }],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: `${N}measure.custom_count`,
                label: 'Count',
                operator: { kind: 'count' },
            },
        ],
        outputs: [
            { kind: 'table' },
            { kind: 'csv' },
            {
                kind: 'chart',
                shape: 'bars',
                measureId: `${N}measure.custom_count`,
            },
        ],
    });
};
exports.roundsReport = roundsReport;
/** A second role, with all that has to do with the company's own types. */
const officeRole = (authored) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey: exports.OFFICE,
        label: 'Office',
        applicationPermissions: authored.permissions
            .map((one) => String(one.permissionId))
            .filter((id) => id.includes(':permission.custom_')),
    },
});
exports.officeRole = officeRole;
/** A third role, which does not see the promised date. */
exports.HELPER = 'helper';
const helperRole = (authored) => ({
    kind: 'saveStaffRole',
    role: {
        ...(0, exports.officeRole)(authored).role,
        roleKey: exports.HELPER,
        label: 'Helper',
    },
});
exports.helperRole = helperRole;
exports.helperReads = {
    kind: 'declareRoleReads',
    roleKey: exports.HELPER,
    entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
    hiddenFields: [exports.PROMISED],
    // Its own jobs too: beside a role that sees all of them, a technician kept to
    // their own would lose the date as well (role-reads.ts, fieldsHiddenFromRoles).
    ownBy: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_technician`),
};
const deadline = (local, stage, more) => ({
    kind: 'declareStepDeadline',
    entity: (0, role_reads_fixture_js_1.entity)(local),
    state: (0, exports.state)(`${local}_${stage}`),
    ...more,
});
exports.deadline = deadline;
/** Two working days, Monday to Friday, without the days they are closed. */
exports.TWO_DAYS = {
    days: '2',
    weekdays: ['1', '2', '3', '4', '5'],
    closedFrom: (0, role_reads_fixture_js_1.field)(`${exports.CLOSED}_from`),
    closedTo: (0, role_reads_fixture_js_1.field)(`${exports.CLOSED}_until`),
};
exports.byPromise = (0, exports.deadline)(role_reads_fixture_js_1.JOB, 'open', { dayField: exports.PROMISED });
exports.roundsInTwo = (0, exports.deadline)(exports.ROUND, 'loading', exports.TWO_DAYS);
exports.roundsOut = (0, exports.deadline)(exports.ROUND, 'on_the_road', { days: '1' });
const page = (roleKey, ...parts) => ({
    kind: 'declareFirstPage',
    roleKey,
    parts,
});
exports.page = page;
exports.PART = {
    late: `card ${(0, exports.surface)('custom_late_list')} view=${N}list_view.custom_custom_late_list_late`,
    jobs: `card ${(0, exports.surface)(`${role_reads_fixture_js_1.JOB}_list`)}`,
    jobsList: `list ${(0, exports.surface)(`${role_reads_fixture_js_1.JOB}_list`)}`,
    machines: `card ${(0, exports.surface)(`${role_reads_fixture_js_1.MACHINE}_list`)}`,
    roundsList: `list ${(0, exports.surface)(`${exports.ROUND}_list`)}`,
    newJob: `create ${(0, exports.surface)(`${role_reads_fixture_js_1.JOB}_form`)}`,
    newRound: `create ${(0, exports.surface)(`${exports.ROUND}_form`)}`,
};
/** What is late, as the company makes it with one press in Customize. */
exports.LATE_LIST = (0, exports.surface)('custom_late_list');
exports.lateList = (0, source_lists_js_1.readyList)(step_deadline_source_js_1.STEP_DUE_SOURCE);
exports.technicianPage = (0, exports.page)(role_reads_fixture_js_1.TECHNICIAN, exports.PART.late, exports.PART.jobs, exports.PART.jobsList, exports.PART.newJob);
exports.officePage = (0, exports.page)(exports.OFFICE, exports.PART.newRound, exports.PART.machines, exports.PART.roundsList, exports.PART.late);
exports.ownBy = (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_technician`);
/** The report's part, by the name the design gives it. */
const reportPart = (authored) => (0, index_js_1.firstPageChoices)(authored).find(({ label }) => label === 'Report: Rounds by day').value;
exports.reportPart = reportPart;
/** The office's page, with the report beside the button. */
const officePageWithReport = (authored) => (0, exports.page)(exports.OFFICE, exports.PART.newRound, (0, exports.reportPart)(authored), ...exports.officePage.parts.slice(1));
exports.officePageWithReport = officePageWithReport;
/** The page manifest of the compiled design, and the reader it asks for. */
function pageManifest(...changes) {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, role_reads_fixture_js_1.roleReadsRelease)(...changes));
    const { compiled } = application;
    const projection = compiled.bundle.releaseManifest.projections.find((one) => one.familyId === index_js_3.PROJECTION_FAMILY_IDS.surfaceManifest);
    // Read here: the shared reader stands in a file that starts PostgreSQL, and
    // the unit lists take turns with nothing that does.
    const read = (hash) => JSON.parse(new TextDecoder().decode(compiled.bundle.artifacts.find((one) => one.contentHash === hash)
        .canonicalBytes));
    const { chunks } = read(projection.artifactRoot);
    return {
        payload: read(chunks[0].contentHash),
        floor: Number(projection.requiredRuntimeCapability.minimumVersion),
    };
}
/** Calls are found by their number; whose they are stands in a second name. */
exports.CALL = 'custom_calls';
/** Work that goes through twelve stages, each with a day of its own. */
exports.CRATE = 'custom_crates';
exports.CRATE_STAGES = Array.from({ length: 12 }, (_, at) => `Bench ${String(at + 1)}`);
const crateState = (at) => (0, exports.state)(`${exports.CRATE}_bench_${String(at + 1)}`);
/** What the first page is tried with beside the two trades. */
exports.MORE = [
    {
        kind: 'addField',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        field: {
            label: 'Priority',
            type: 'choice',
            options: ['High', 'Low'],
        },
    },
    {
        kind: 'saveListView',
        surface: (0, exports.surface)(`${role_reads_fixture_js_1.JOB}_list`),
        label: 'Urgent',
        columns: [`${N}list_column.${role_reads_fixture_js_1.JOB}_list_name`],
        sort: [],
        filters: [
            {
                field: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_priority`),
                value: `${N}option.${role_reads_fixture_js_1.JOB}_priority_high`,
            },
        ],
    },
    {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Calls',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Call number', type: 'text', required: true },
                    { label: 'Customer name', type: 'text', required: true },
                    { label: 'Answer by', type: 'date' },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, role_reads_fixture_js_1.entity)(exports.CALL),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Answered' }],
                transitions: [{ label: 'Answer', from: 'Open', to: 'Answered' }],
            },
            {
                kind: 'addRecordType',
                label: 'Crates',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, role_reads_fixture_js_1.entity)(exports.CRATE),
                initial: exports.CRATE_STAGES[0],
                states: exports.CRATE_STAGES.map((label) => ({ label })),
                transitions: exports.CRATE_STAGES.slice(1).map((to, at) => ({
                    label: `To ${to}`,
                    from: exports.CRATE_STAGES[at],
                    to,
                })),
            },
        ],
    },
];
exports.MORE_DAYS = [
    (0, exports.deadline)(exports.CALL, 'open', { dayField: (0, role_reads_fixture_js_1.field)(`${exports.CALL}_answer_by`) }),
    {
        kind: 'changeSet',
        patches: exports.CRATE_STAGES.map((_, at) => ({
            kind: 'declareStepDeadline',
            entity: (0, role_reads_fixture_js_1.entity)(exports.CRATE),
            state: crateState(at),
            days: '1',
        })),
    },
];
/** The helper adds no calls, so that a required name can be kept from them. */
const callsHelper = (authored) => {
    const { role, ...patch } = (0, exports.helperRole)(authored);
    return {
        ...patch,
        role: {
            ...role,
            applicationPermissions: role.applicationPermissions.filter((id) => !id.endsWith(`${exports.CALL}_create`)),
        },
    };
};
exports.callsHelper = callsHelper;
exports.helperKeeps = [
    { ...exports.helperReads, hiddenFields: [exports.PROMISED, (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_priority`)] },
    {
        kind: 'declareRoleReads',
        roleKey: exports.HELPER,
        entity: (0, role_reads_fixture_js_1.entity)(exports.CALL),
        hiddenFields: [(0, role_reads_fixture_js_1.field)(`${exports.CALL}_customer_name`)],
    },
];
exports.PRICES = `card ${(0, exports.surface)('item_list')} sum=${(0, role_reads_fixture_js_1.field)('item_price_cad')}`;
/** One saved view, one sum and a list, on the page of the office as well. */
const urgentPart = (authored) => (0, index_js_1.firstPageChoices)(authored).find(({ label }) => label === 'Number of records: Jobs, Urgent').value;
exports.urgentPart = urgentPart;
