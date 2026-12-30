"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * GAP DISCOVERY (FAB-PROJECT-AUDIT-1, 2026-12-10): a fabrication shop builds a
 * PROJECT (phases, materials, hours, bays, billing, change orders, customer
 * approval) ENTIRELY through Customize, from `origin/main`. Same method as
 * `rental-customize-discovery.test.ts`: each step runs through the real parser
 * (`parseCustomizationPatch`), the real apply path (`applyCustomizationPatches`
 * with the publish-time link check) and, for everything accepted together, the
 * real isolated compile. A refused step is asserted with its CURRENT text, so
 * the packet that closes it flips one assertion here and one row in
 * docs/execution/audits/FAB-PROJECT-GAPS.md. A step that only works by hand-typed
 * JSON is NOT closed (`drafter` records whether the AI drafter can propose it).
 *
 * Two shapes for phases are walked side by side: (a) phases as a line table on
 * the Project with a materials line table on each phase line; (b) Phase as its
 * own record type linked to the Project, with its own Materials lines.
 * A RECORD, not a feature test. Probes for kinds that do not exist use
 * plausible names only to read the parser's "unsupported" answer.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const discovery_step_js_1 = require("../helpers/discovery-step.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const time_clock_js_1 = require("../../packages/customization/src/time-clock.js");
const work_log_js_1 = require("../../packages/customization/src/work-log.js");
const compile_step_identity_js_1 = require("../helpers/compile-step-identity.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const ent = (local) => `${NS}:entity.custom_${local}`;
const fld = (local) => `${NS}:field.custom_${local}`;
const rel = (local) => `${NS}:relation.custom_${local}`;
const PARTY = `${NS}:entity.party`;
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const base = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application');
const textName = { label: 'Name', type: 'text', required: true };
const record = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [textName, ...fields],
});
const dec = (label, scale = 2) => ({
    label,
    type: 'decimal',
    scale,
    required: true,
});
const decOpt = (label, scale = 2) => ({
    label,
    type: 'decimal',
    scale,
});
const total = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value,
});
const f = (fieldId) => ({ kind: 'field', fieldId });
const op = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const lifecycle = (entity, states, moves) => ({
    kind: 'declareLifecycle',
    entity,
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const templateId = `${NS}:template.custom_project_quote`;
const revisionId = `${NS}:revision.custom_project_quote_1`;
const linkBase = {
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    definitionId: `${NS}:customer_link.custom_project_quote`,
    label: 'Quote',
    entityId: ent('project'),
    contactRelationId: rel('project_customer'),
    maximumLifetimeHours: 24,
};
const linkPurpose = {
    templateId,
    revisionId,
    disclosedFieldIds: [fld('project_name')],
    includeCompanyName: true,
};
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const stateFieldOf = (a, entity) => {
    const machine = a.stateMachines.find((m) => m.entity.targetId === ent(entity));
    return `${NS}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
};
const text = (value) => ({
    schemaVersion: 'v6',
    kind: 'literal',
    scalar: { kind: 'text', value },
});
// prettier-ignore
const STEPS = [
    // ======== SHAPE (a): phases as a line table on the record, materials as a line table on each phase line ("Job") ========
    { id: 'A01 Job record type with its customer, Phases lines and the phase\'s assigned person, created together', kind: 'addRecordType + addLink + addLineTable', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Job', [{ label: 'Currency', type: 'currency', required: true }, dec('Percent complete'), { label: 'Start date', type: 'date' }, { label: 'Due date', type: 'date' }]),
                { kind: 'addLink', entity: ent('job'), label: 'Customer', target: PARTY, required: true },
                { kind: 'addLineTable', entity: ent('job'), label: 'Phases', fields: [{ label: 'Phase', type: 'text' }, dec('Planned hours'), { label: 'Start', type: 'date' }, { label: 'End', type: 'date' }, { label: 'Status', type: 'choice', options: ['Not started', 'In progress', 'Done'] }, dec('Percent complete'), { label: 'Bay', type: 'text' }] },
                { kind: 'addLink', entity: ent('job_lines'), label: 'Assigned to', target: PARTY, required: false },
            ] }) },
    { id: 'A02 Phases added later as a line table on a Job that is already published', kind: 'addLineTable', drafter: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ kind: 'addLineTable', entity: ent('job'), label: 'Extras', fields: [{ label: 'Item', type: 'text' }] }) },
    // FAB-GAPS-2 (row 11): an optional link on the lines of a published line table the owner built.
    { id: 'A03 a link added to the phase line table later (owner forgot "Assigned to")', kind: 'addLink', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'addLink', entity: ent('job_lines'), label: 'Foreman', target: PARTY, required: false }) },
    // ROLLUPS-S1 (row 1): refused at apply in the owner's words instead of at compile (CANON_RELATION_PARENT_TOPOLOGY_INVALID).
    { id: 'A04 materials as a line table ON a phase line (a line table on a line table)', kind: 'addLineTable', drafter: true, expect: 'unsupported', text: 'A line table cannot have its own line table: make it a record type that links here, and add its lines there.', keep: false,
        build: () => ({ kind: 'addLineTable', entity: ent('job_lines'), label: 'Materials', fields: [{ label: 'Part', type: 'text' }, dec('Qty'), dec('Unit cost'), decOpt('Line cost')] }) },
    // FAB-GAPS-3 F3 (row 1): the drafter and the form steer to Phase as its own record linked to its parent, with its materials as that record's lines.
    { id: 'A04b the steered shape: Job phase as its own record linked to the Job, with its Materials lines', kind: 'addRecordType + addLink + addLineTable', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                record('Job phase', [dec('Planned hours')]),
                { kind: 'addLink', entity: ent('job_phase'), label: 'Job', target: ent('job'), required: true },
                { kind: 'addLineTable', entity: ent('job_phase'), label: 'Materials', fields: [{ label: 'Part', type: 'text' }, dec('Qty'), dec('Unit cost')] },
            ] }) },
    { id: 'A05 Job total of the phases planned hours (sum over its lines)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('job'), { kind: 'total', label: 'Planned hours', relationId: rel('job_lines_parent'), operator: 'sum', aggregandFieldId: fld('job_lines_planned_hours') }) },
    // The workable form of (a): materials as a SECOND, flat line table on the Job with a Phase column.
    { id: 'A07 materials as a second flat line table on the Job (each line names its phase in a text column)', kind: 'addLineTable', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'addLineTable', entity: ent('job'), label: 'Materials', fields: [{ label: 'Phase name', type: 'text' }, { label: 'Part', type: 'text' }, dec('Qty'), dec('Unit cost'), decOpt('Line cost')] }) },
    { id: 'A08 each Job material line costs quantity x unit cost; the Job totals its material cost', kind: 'addDerivedValue (derived + total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                total(ent('job_materials'), { kind: 'derived', fieldId: fld('job_materials_line_cost'), expression: op('multiply', f(fld('job_materials_qty')), f(fld('job_materials_unit_cost'))) }),
                total(ent('job'), { kind: 'total', label: 'Material cost', relationId: rel('job_materials_parent'), operator: 'sum', aggregandFieldId: fld('job_materials_line_cost') }),
            ] }) },
    // ======== SHAPE (b): Phase as its own record linked to the Project, with its own Materials lines ========
    { id: 'B01 Project record type: customer, currency, contract price, dates', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Project', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Contract price', ...money }, { label: 'Start date', type: 'date' }, { label: 'Due date', type: 'date' }, dec('Percent complete')]),
                { kind: 'addLink', entity: ent('project'), label: 'Customer', target: PARTY, required: true, recipientScope: 'tenantShared' },
            ] }) },
    { id: 'B02 Project lifecycle: Quote -> Sent -> Accepted / Declined -> Active -> Complete -> Invoiced', kind: 'declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => lifecycle(ent('project'), ['Quote', 'Sent', 'Accepted', 'Declined', 'Active', 'Complete', 'Invoiced'], [['Approve', 'Quote', 'Sent'], ['Accept', 'Sent', 'Accepted'], ['Decline', 'Sent', 'Declined'], ['Start', 'Accepted', 'Active'], ['Finish', 'Active', 'Complete'], ['Invoice', 'Complete', 'Invoiced']]) },
    { id: 'B03 staff approve the quote before it is sent', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'requireApproval', entity: ent('project'), action: 'Approve' }) },
    // FAB-GAPS-2 (row 12): no longer needed for the decide link (B31); kept out of the chain to prove it.
    { id: 'B03b quote / milestone lines on the Project (Item, Amount), added after the lifecycle', kind: 'addLineTable', drafter: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ kind: 'addLineTable', entity: ent('project'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Amount', ...money }] }) },
    { id: 'B04 Phase record type: planned hours, dates, percent, project link, assigned person, previous phase, materials lines + Item link (created together)', kind: 'addRecordType + addLink + addLineTable', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Phase', [dec('Planned hours'), dec('Percent complete'), decOpt('Earned hours'), { label: 'Start', type: 'date' }, { label: 'End', type: 'date' }, { label: 'Sequence', type: 'number' }, { label: 'Bay', type: 'text' }]),
                { kind: 'addLink', entity: ent('phase'), label: 'Project', target: ent('project'), required: true },
                { kind: 'addLink', entity: ent('phase'), label: 'Assigned to', target: PARTY, required: false },
                { kind: 'addLink', entity: ent('phase'), label: 'Previous phase', target: ent('phase'), required: false },
                { kind: 'addLink', entity: ent('phase'), label: 'Take from', target: `${NS}:entity.location`, required: false },
                { kind: 'addLineTable', entity: ent('phase'), label: 'Materials', fields: [{ label: 'Part', type: 'text' }, dec('Qty'), dec('Unit cost'), decOpt('Line cost')] },
                { kind: 'addLink', entity: ent('phase_lines'), label: 'Item', target: `${NS}:entity.item`, required: false },
            ] }) },
    { id: 'B05 Phase lifecycle: Not started -> In progress -> Done', kind: 'declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => lifecycle(ent('phase'), ['Not started', 'In progress', 'Done'], [['Start', 'Not started', 'In progress'], ['Finish', 'In progress', 'Done']]) },
    { id: 'B06 a material line costs quantity x unit cost', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('phase_lines'), { kind: 'derived', fieldId: fld('phase_lines_line_cost'), expression: op('multiply', f(fld('phase_lines_qty')), f(fld('phase_lines_unit_cost'))) }) },
    { id: 'B07 Phase material cost = sum of its material lines', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => total(ent('phase'), { kind: 'total', label: 'Material cost', relationId: rel('phase_lines_parent'), operator: 'sum', aggregandFieldId: fld('phase_lines_line_cost') }) },
    { id: 'B08 Project planned hours = sum of the linked Phase records planned hours (total over linked records)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => total(ent('project'), { kind: 'total', label: 'Planned hours', relationId: rel('phase_project'), operator: 'sum', aggregandFieldId: fld('phase_planned_hours') }) },
    { id: 'B09 Project material cost = sum of the Phase "Material cost" totals (a total over a total)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'A total sums a derived value or a required stored decimal of its lines.',
        build: () => total(ent('project'), { kind: 'total', label: 'Material cost', relationId: rel('phase_project'), operator: 'sum', aggregandFieldId: fld('phase_material_cost') }) },
    { id: 'B10 Project material cost summed straight over the Phase materials lines (two hops: project -> phase -> line)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'A total reads the lines of one parent-scoped relation of its record type',
        build: () => total(ent('project'), { kind: 'total', label: 'Material cost', relationId: rel('phase_lines_parent'), operator: 'sum', aggregandFieldId: fld('phase_lines_line_cost') }) },
    { id: 'B11 phase earned hours = planned hours x percent complete x 0.01 (same-row derived)', kind: 'addDerivedValue (derived)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('phase'), { kind: 'derived', fieldId: fld('phase_earned_hours'), expression: op('multiply', op('multiply', f(fld('phase_planned_hours')), f(fld('phase_percent_complete'))), { kind: 'decimalLiteral', value: '0.01' }) }) },
    { id: 'B11b Project earned hours = sum of the Phase earned hours (a total over a derived stored field)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => total(ent('project'), { kind: 'total', label: 'Earned hours', relationId: rel('phase_project'), operator: 'sum', aggregandFieldId: fld('phase_earned_hours') }) },
    // FAB-GAPS-2 (row 5): division. Exact, rounded once to the declared places; a zero divisor leaves it empty.
    { id: 'B12 percent complete of the project = earned hours / planned hours x 100 (division)', kind: 'addDerivedValue (derivedTotal)', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'changeSet', patches: [
                total(ent('project'), { kind: 'total', label: 'Planned hours', relationId: rel('phase_project'), operator: 'sum', aggregandFieldId: fld('phase_planned_hours') }),
                total(ent('project'), { kind: 'total', label: 'Earned hours', relationId: rel('phase_project'), operator: 'sum', aggregandFieldId: fld('phase_earned_hours') }),
                total(ent('project'), { kind: 'derivedTotal', label: 'Percent done', expression: op('multiply', { ...op('divide', { kind: 'value', label: 'Earned hours' }, { kind: 'value', label: 'Planned hours' }), scale: 4 }, { kind: 'decimalLiteral', value: '100' }), scale: 2 }),
            ] }) },
    { id: 'B22 Bay record type', kind: 'addRecordType', drafter: true, expect: 'accepted', text: '',
        build: () => record('Bay', []) },
    { id: 'B22b a phase books a bay (declareBookableResource + declareBookingSlot, scheduled)', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: (a) => {
            const targets = (0, index_js_1.customizationTargets)(a);
            const resource = (0, index_js_1.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: ent('bay') } });
            const slot = (0, index_js_1.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('phase'), resourceEntityId: ent('bay'), role: 'bay', roleLabel: 'Bay' } }, [resource]);
            return { kind: 'changeSet', patches: [resource, slot] };
        } },
    // ---- people, time, stock on a phase ----
    { id: 'B13 people clock in and out on a phase (addTimeEntries + setTimeClockRules)', kind: 'addTimeEntries', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
        build: (a, chain) => ({ kind: 'changeSet', patches: [...(0, time_clock_js_1.draftTimeEntries)(a, { entityId: ent('phase') }, chain)] }) },
    { id: 'B14 a work log on each phase (addWorkLog)', kind: 'addWorkLog', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
        build: (a, chain) => (0, work_log_js_1.draftWorkLog)(a, { entityId: ent('phase'), categories: { required: true, labels: ['Done', 'Next'] }, writers: 'permitted' }, chain) },
    // FAB-GAPS-3 F1 (row 2): a clock, a work log and a bay booking insert no Phase, Project or Materials record, so the totals stay.
    { id: 'B14b Phase material cost total, with time entries and a work log now on the Phase', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('phase'), { kind: 'total', label: 'Material cost', relationId: rel('phase_lines_parent'), operator: 'sum', aggregandFieldId: fld('phase_lines_line_cost') }) },
    { id: 'B14c Project earned hours over the linked Phases, with time entries and a work log on the Phase', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('project'), { kind: 'total', label: 'Earned hours', relationId: rel('phase_project'), operator: 'sum', aggregandFieldId: fld('phase_earned_hours') }) },
    { id: 'B15 phase materials issued from stock on a person-confirmed slip (declareLineStock)', kind: 'declareLineStock', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: ent('phase'), lines: rel('phase_lines_parent'), noun: 'parts',
            item: rel('phase_lines_item'), quantity: fld('phase_lines_qty'), location: { on: 'header', link: rel('phase_take_from') },
            take: { when: 'button' }, costing: 'withCost' }) },
    { id: 'B15b phase materials issued from stock, quantity only (no cost)', kind: 'declareLineStock', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: ent('phase'), lines: rel('phase_lines_parent'), noun: 'parts',
            item: rel('phase_lines_item'), quantity: fld('phase_lines_qty'), location: { on: 'header', link: rel('phase_take_from') },
            take: { when: 'button' }, costing: 'quantityOnly' }) },
    { id: 'B16 the issued cost lands on the phase (costing withCost: is the issued cost readable as a field?)', kind: 'none exists', drafter: false, expect: 'unsupported',
        text: 'This version does not support patch kind "addIssuedCostTotal".',
        build: () => ({ kind: 'addIssuedCostTotal', entity: ent('phase') }) },
    // TIME-TOTALS-1 (FAB-GAPS-3 F4, row 6): a total over the clocked time, re-pointed from the made-up
    // "addActualHoursTotal" to the real member; the project adds its phases' seconds and rounds once.
    { id: 'B17 actual hours on each phase from the clock-in time entries (total, source timeEntries)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('phase'), { kind: 'total', label: 'Actual hours', source: { kind: 'timeEntries' }, scale: 2 }) },
    { id: 'B17b actual hours on the project = sum of the Phase actual hours (total of totals over clocked time)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('project'), { kind: 'total', label: 'Actual hours', relationId: rel('phase_project'), operator: 'sum', aggregandFieldId: fld('phase_actual_hours') }) },
    { id: 'B17c actual hours as % of plan on the project (division of the clocked total)', kind: 'addDerivedValue (derivedTotal)', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => ({ kind: 'changeSet', patches: [
                total(ent('project'), { kind: 'total', label: 'Planned hours', relationId: rel('phase_project'), operator: 'sum', aggregandFieldId: fld('phase_planned_hours') }),
                total(ent('project'), { kind: 'derivedTotal', label: 'Hours of plan', expression: op('multiply', { ...op('divide', { kind: 'value', label: 'Actual hours' }, { kind: 'value', label: 'Planned hours' }), scale: 3 }, { kind: 'decimalLiteral', value: '100' }), scale: 1 }),
            ] }) },
    // ---- order of phases: B cannot start before A is done ----
    { id: 'B18 a phase links to the phase before it (self link, set at creation: "Previous phase", B04)', kind: 'addLink', drafter: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ kind: 'addLink', entity: ent('phase'), label: 'Predecessor', target: ent('phase'), required: false }) },
    { id: 'B19 a phase cannot Start until its Previous phase is Done (addValidation transition guard, X3)', kind: 'addValidation', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled',
        build: (a) => ({ kind: 'addValidation', rule: { kind: 'validationRule', schemaVersion: 'v6', ruleId: `${NS}:rule.custom_phase_start_guard`, targetId: ent('phase'), boundOperationIds: [`${NS}:operation.custom_phase_action_start`],
                trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' }, absence: { kind: 'validationThreeValued', schemaVersion: 'v6' }, effect: 'refuse', existingRecords: 'grandfather',
                message: 'The previous phase is not done yet.', fieldAnchors: [rel('phase_previous_phase')],
                predicate: { schemaVersion: 'v6', kind: 'comparison', operator: 'equal', left: { schemaVersion: 'v6', kind: 'path', relationIds: [rel('phase_previous_phase')], fieldId: stateFieldOf(a, 'phase') }, right: text(`${NS}:state.custom_phase_done`) } } }) },
    // ---- a phase creates a work order, or IS one, and books bays ----
    { id: 'B20 Work order record type linked to the phase', kind: 'addRecordType + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Work order', [dec('Hours')]),
                { kind: 'addLink', entity: ent('work_order'), label: 'Phase', target: ent('phase'), required: false },
                lifecycle(ent('work_order'), ['Open', 'Done'], [['Complete', 'Open', 'Done']]),
            ] }) },
    { id: 'B21 a phase raises a work order (declareDocumentGeneration create)', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise work order', source: ent('phase'),
            target: { kind: 'create', entity: ent('work_order'), backLink: rel('work_order_phase'), header: [{ from: fld('phase_name'), to: fld('work_order_name') }, { from: fld('phase_planned_hours'), to: fld('work_order_hours') }] } }) },
    // ---- quote and invoice from the project ----
    { id: 'B23 Invoice record type with lines and customer link', kind: 'addRecordType + addLineTable + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                record('Invoice', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Document date', type: 'date' }, ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money }))]),
                lifecycle(ent('invoice'), ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'], [['Issue', 'Draft', 'Open'], ['Void', 'Open', 'Void']]),
                { kind: 'addLineTable', entity: ent('invoice'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Amount', ...money }] },
                { kind: 'addLink', entity: ent('invoice'), label: 'Customer', target: PARTY, required: true },
                { kind: 'addLink', entity: ent('invoice'), label: 'Project', target: ent('project'), required: false },
            ] }) },
    // X5-DOCGEN-2 (merged here, review follow-up 2): Bill exists; this project's Invoice is not a declared receivable
    // open item, so the bill is refused on the document, no longer as "not available yet" (owner-closed at X5 slice 4).
    { id: 'B24 fixed price: the project bills its contract price onto the invoice (declareDocumentGeneration bill)', kind: 'declareDocumentGeneration', drafter: true, expect: 'refused',
        text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose an invoice type: a receivable with lines.',
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Bill project', source: ent('project'),
            target: { kind: 'bill', document: ent('invoice'), counterparty: rel('project_customer'), currency: { fieldId: fld('project_currency') },
                lines: { kind: 'relation', relation: rel('phase_project'), amount: fld('phase_planned_hours') }, earned: { kind: 'pressDay' } } }) },
    { id: 'B25 progress billing: a project raises a draft invoice record (create, no posting)', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise progress invoice', source: ent('project'),
            target: { kind: 'create', entity: ent('invoice'), backLink: rel('invoice_project'), header: [{ from: fld('project_name'), to: fld('invoice_name') }, { from: rel('project_customer'), to: rel('invoice_customer') }, { from: fld('project_currency'), to: fld('invoice_currency') }], repeat: 'eachPress' } }) },
    { id: 'B26 time and materials: bill the clocked hours at a rate (bindRatePlan from time entries)', kind: 'bindRatePlan', drafter: true, expect: 'invalid', text: "roles.start: Invalid input: expected string, received undefined | roles.end: Invalid input: expected string, received undefined | source.kind: Invalid discriminator value. Expected 'agreedInterval' | 'bookingPossession'",
        build: () => ({ kind: 'bindRatePlan', schemaVersion: 'v6', plan: { id: 'shop-rate', version: '1' }, billedType: ent('project'), roles: { customer: rel('project_customer'), currency: fld('project_currency'), zone: 'America/Edmonton' }, source: { kind: 'timeEntries' } }) },
    // ---- change orders ----
    { id: 'B27 Change order record type linked to the project, with a price change, Requested -> Approved / Rejected, staff approval', kind: 'addRecordType + addLink + declareLifecycle + requireApproval', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                record('Change order', [dec('Price change'), { label: 'Reason', type: 'longText' }]),
                { kind: 'addLink', entity: ent('change_order'), label: 'Project', target: ent('project'), required: true },
                lifecycle(ent('change_order'), ['Requested', 'Approved', 'Rejected'], [['Approve', 'Requested', 'Approved'], ['Reject', 'Requested', 'Rejected']]),
                { kind: 'requireApproval', entity: ent('change_order'), action: 'Approve' },
            ] }) },
    // FAB-GAPS-3 F1 (row 2): "Raise work order" inserts Work orders only; Project and Change order totals compile.
    { id: 'B28 Project total of ALL its change orders price change (total over linked records)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('project'), { kind: 'total', label: 'All changes', relationId: rel('change_order_project'), operator: 'sum', aggregandFieldId: fld('change_order_price_change') }) },
    // FAB-GAPS-3 F2 (row 10): a total over only the records in given stages (stored as state IDs, so a renamed stage changes nothing).
    { id: 'B29 Project total of only the APPROVED change orders (stages: Approved)', kind: 'addDerivedValue (total with stages)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('project'), { kind: 'total', label: 'Approved changes', relationId: rel('change_order_project'), operator: 'sum', aggregandFieldId: fld('change_order_price_change'), stages: ['Approved'] }) },
    { id: 'B29b Project pending changes = all changes - approved changes (derived total over a stage total)', kind: 'addDerivedValue (derivedTotal)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => total(ent('project'), { kind: 'derivedTotal', label: 'Pending changes', expression: op('subtract', { kind: 'value', label: 'All changes' }, { kind: 'value', label: 'Approved changes' }), scale: 2 }) },
    { id: 'B29c a stage the change order does not have is refused in words', kind: 'addDerivedValue (total with stages)', drafter: true, expect: 'refused', text: 'CUSTOMIZE_TARGET_NOT_FOUND: Change order has no stage "Signed". Its stages are: Requested, Approved, Rejected.',
        build: () => total(ent('project'), { kind: 'total', label: 'Signed changes', relationId: rel('change_order_project'), operator: 'sum', aggregandFieldId: fld('change_order_price_change'), stages: ['Signed'] }) },
    // ---- the customer approves the quote and signs ----
    { id: 'B30 quote document template for the project', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId, revisionId, previousRevisionId: null, entityId: ent('project'), label: 'Project quote', documentKind: 'quote', headerQueryId: `${NS}:query.custom_project_get`, identityFieldId: fld('project_name'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Quote' }, { kind: 'field', label: 'Name', fieldId: fld('project_name') }], pageNumbers: true }) },
    { id: 'B31 customer DECIDE link: approve / decline the quote from a link (the Project has no line table)', kind: 'declareCustomerLink (decide)', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_project_quote_decide`, purpose: { kind: 'decide', ...linkPurpose, approveOperationId: `${NS}:operation.custom_project_action_accept`, declineOperationId: `${NS}:operation.custom_project_action_decline` } }) },
    { id: 'B32 contract signature slot on the project (addDocumentField signature; hand-typed only)', kind: 'addDocumentField (signature)', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'signature', entityId: ent('project'), fieldId: fld('project_contract_signature'), label: 'Customer signature',
            source: { kind: 'template', templateId },
            consent: { consentId: `${NS}:consent.custom_project`, revision: 1, locale: 'en-CA', title: 'Project contract consent', text: 'By typing my name and pressing Sign I agree to the attached quote and terms.' },
            order: 'sequential',
            signers: [{ position: 1, roleId: `${NS}:signer.custom_project`, label: 'Customer', party: { kind: 'contact', relationId: rel('project_customer') }, capacityLabel: 'Authorized representative' }],
            completion: { kind: 'none' } }) },
    { id: 'B33 customer signs through a link', kind: 'declareCustomerLink (sign)', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_project_sign`, purpose: { kind: 'sign', ...linkPurpose, fieldId: fld('project_contract_signature'), position: 1 } }) },
    { id: 'B34 customer view link (status page) for the project', kind: 'declareCustomerLink (view)', drafter: true, expect: 'accepted', text: '',
        build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_project_view`, purpose: { kind: 'view', ...linkPurpose } }) },
];
const refusalText = (r) => `${r.code}: ${r.message}`;
function run(step, authored, chain) {
    const input = step.build(authored, chain);
    if (input.kind === 'drafterRefused')
        return {
            outcome: 'refused',
            text: String(input.message),
        };
    const parsed = (0, index_js_1.parseCustomizationPatch)(input);
    if (parsed.status === 'unsupported')
        return { outcome: 'unsupported', text: parsed.message };
    if (parsed.status === 'invalid')
        return { outcome: 'invalid', text: parsed.issues.join(' | ') };
    const applied = (0, index_js_1.applyCustomizationPatches)(base, [...chain, parsed.patch], undefined, true);
    if (applied.status === 'applied')
        return {
            outcome: 'accepted',
            text: '',
            next: applied.authored,
            patch: parsed.patch,
        };
    if (applied.status === 'refused')
        return { outcome: 'refused', text: refusalText(applied) };
    return { outcome: 'unsupported', text: applied.message };
}
(0, node_test_1.default)('a fabrication project, built step by step through Customize', async (t) => {
    let authored = base;
    const chain = [];
    const probes = new Map();
    // COMPILE-PERF-2: each step compiles through the service's step cache, so
    // only the prefixes not compiled before go to the isolated worker; the
    // whole chain still compiles from the tip in one request at the end.
    const steps = (0, index_js_1.createSandboxStepCache)(256);
    /** Per prefix index of the final chain, the digest its incremental compile gave. */
    const incremental = new Map();
    for (const step of STEPS) {
        const idKey = step.id.split(' ')[0];
        if ((process.env.FAB_SKIP ?? '').split(',').includes(idKey))
            continue;
        await t.test(step.id, async () => {
            const result = run(step, authored, chain);
            if (process.env.FAB_DUMP)
                (0, node_fs_1.appendFileSync)(process.env.FAB_DUMP, `#### ${step.id}\n   ${result.outcome} | ${result.text}\n`);
            strict_1.default.equal(result.outcome, step.expect, `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`);
            strict_1.default.equal(result.text, step.text, `${step.id}: refusal text changed`);
            const kind = step.kind.startsWith('none exists')
                ? ''
                : step.kind.split(/[ (]/u)[0];
            (0, discovery_step_js_1.checkDiscoveryStep)(t, step, kind, kind !== '' && (0, index_js_1.isDrafterKind)(kind));
            let compileFailed = false;
            if (result.outcome === 'accepted' &&
                step.compile &&
                (!process.env.FAB_ONLY ||
                    process.env.FAB_ONLY.split(',').includes(idKey))) {
                const compiled = await (0, index_js_1.compileInSandboxWithStepCache)({
                    acknowledgement,
                    base,
                    chain: [...chain, result.patch],
                    tip: (0, index_js_1.serializeRelease)(tip),
                }, steps);
                if (compiled.status === 'compiled')
                    compiled.steps.forEach((answer, index) => {
                        const kept = index < chain.length || step.keep !== false;
                        if (kept)
                            incremental.set(index, (0, compile_step_identity_js_1.stepDigest)(answer));
                    });
                const got = compiled.status === 'compiled'
                    ? 'compiled'
                    : JSON.stringify(compiled);
                if (process.env.FAB_DUMP)
                    (0, node_fs_1.appendFileSync)(process.env.FAB_DUMP, `   compile: ${got.slice(0, 700)}\n`);
                compileFailed = got !== 'compiled';
                if (step.compile === 'compiled')
                    strict_1.default.equal(got, 'compiled', step.id);
                else
                    strict_1.default.ok(got.includes(step.compile), `${step.id}: ${got.slice(0, 600)}`);
            }
            if (result.outcome === 'accepted' &&
                step.keep !== false &&
                !compileFailed) {
                authored = result.next;
                chain.push(result.patch);
            }
            else if (result.outcome === 'accepted')
                probes.set(step.id.split(' ')[0], result.patch);
        });
    }
    if (process.env.FAB_OPS)
        (0, node_fs_1.appendFileSync)(process.env.FAB_OPS, JSON.stringify(authored.operations
            .map((o) => o.operationId)
            .filter((id) => id.includes('custom_project'))));
    let whole;
    await t.test('everything accepted compiles in the isolated worker', async () => {
        const result = await (0, index_js_1.compileInSandbox)({
            acknowledgement,
            base,
            chain,
            tip: (0, index_js_1.serializeRelease)(tip),
        });
        whole = result;
        strict_1.default.equal(result.status, 'compiled', JSON.stringify(result.status === 'compiled' ? '' : result).slice(0, 2000));
    });
    await t.test('COMPILE-PERF-2: every step of the whole chain equals its incremental compile, and the last equals the reference path', async () => {
        strict_1.default.equal(whole?.status, 'compiled');
        const answers = whole.status === 'compiled' ? whole.steps : [];
        strict_1.default.equal(answers.length, chain.length);
        // The whole-chain request continues each prefix's replay from the
        // previous one; the incremental requests compiled one new prefix each.
        if (!process.env.FAB_ONLY && !process.env.FAB_SKIP)
            strict_1.default.ok(incremental.size > chain.length / 2, `${String(incremental.size)} of ${String(chain.length)} steps compiled incrementally`);
        for (const [index, digest] of incremental)
            strict_1.default.equal((0, compile_step_identity_js_1.stepDigest)(answers[index]), digest, `step ${String(index)}`);
        const reference = await (0, compile_step_identity_js_1.compileOnReferencePath)({
            acknowledgement,
            base,
            chain,
            startAt: chain.length - 1,
            tip: answers.at(-2).release,
        });
        strict_1.default.equal(reference.status, 'compiled');
        const [last] = reference.status === 'compiled' ? reference.steps : [];
        strict_1.default.equal((0, compile_step_identity_js_1.stepDigest)(last), (0, compile_step_identity_js_1.stepDigest)(answers.at(-1)));
    });
    await t.test('COMPILE-PERF-3: every step of the whole chain, compiled cold in one isolated request, gives the same bytes on the reference path', async () => {
        strict_1.default.equal(whole?.status, 'compiled');
        await (0, compile_step_identity_js_1.assertEveryStepSameAsReferencePath)({ acknowledgement, base, chain, tip: (0, index_js_1.serializeRelease)(tip) }, whole.status === 'compiled' ? whole.steps : undefined);
    });
});
