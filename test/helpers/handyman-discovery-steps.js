"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STEPS = exports.lineStock = exports.invoiceState = exports.linkPurpose = exports.linkBase = exports.revisionId = exports.templateId = exports.lifecycle = exports.op = exports.f = exports.total = exports.money = exports.decOpt = exports.dec = exports.record = exports.textName = exports.ATTESTATION = exports.acknowledgement = exports.tip = exports.base = exports.authoredPath = exports.PARTY = exports.rel = exports.fld = exports.ent = exports.NS = void 0;
exports.compileHere = compileHere;
/**
 * The steps of `handyman-discovery.test.ts`, moved here unchanged so
 * test/postgres/combined-business-*.test.ts can compose them (COMBINED-BUSINESS-1).
 * The record and its assertions stay in that test file.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const time_clock_js_1 = require("../../packages/customization/src/time-clock.js");
const work_log_js_1 = require("../../packages/customization/src/work-log.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.NS = 'northstar.app';
const ent = (local) => `${exports.NS}:entity.custom_${local}`;
exports.ent = ent;
const fld = (local) => `${exports.NS}:field.custom_${local}`;
exports.fld = fld;
const rel = (local) => `${exports.NS}:relation.custom_${local}`;
exports.rel = rel;
exports.PARTY = `${exports.NS}:entity.party`;
exports.authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
exports.base = JSON.parse((0, node_fs_1.readFileSync)(exports.authoredPath, 'utf8'));
exports.tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'))).application;
exports.acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(exports.authoredPath, 'northstar.app:package.application');
exports.ATTESTATION = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 2 * 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 120_000,
};
/** The compiler's answer for the chain: 'compiled' or the JSON of its diagnostics. */
function compileHere(chain) {
    const result = (0, index_js_1.compileCustomizationCandidate)({
        acknowledgement: exports.acknowledgement,
        base: exports.base,
        chain,
        parent: exports.tip,
        sandbox: exports.ATTESTATION,
    });
    return result.status === 'rejected'
        ? JSON.stringify(result.diagnostics)
        : 'compiled';
}
exports.textName = {
    label: 'Name',
    type: 'text',
    required: true,
};
const record = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [exports.textName, ...fields],
});
exports.record = record;
const dec = (label, scale = 2) => ({
    label,
    type: 'decimal',
    scale,
    required: true,
});
exports.dec = dec;
const decOpt = (label, scale = 2) => ({
    label,
    type: 'decimal',
    scale,
});
exports.decOpt = decOpt;
exports.money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const total = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value,
});
exports.total = total;
const f = (fieldId) => ({ kind: 'field', fieldId });
exports.f = f;
const op = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
exports.op = op;
const lifecycle = (entity, states, moves) => ({
    kind: 'declareLifecycle',
    entity,
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
exports.lifecycle = lifecycle;
exports.templateId = `${exports.NS}:template.custom_job_estimate`;
exports.revisionId = `${exports.NS}:revision.custom_job_estimate_1`;
exports.linkBase = {
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    definitionId: `${exports.NS}:customer_link.custom_job_estimate`,
    label: 'Estimate',
    entityId: (0, exports.ent)('job'),
    contactRelationId: (0, exports.rel)('job_customer'),
    maximumLifetimeHours: 24,
};
exports.linkPurpose = {
    templateId: exports.templateId,
    revisionId: exports.revisionId,
    disclosedFieldIds: [(0, exports.fld)('job_name')],
    includeCompanyName: true,
};
const invoiceState = (s) => `${exports.NS}:state.custom_invoice_${s}`;
exports.invoiceState = invoiceState;
const lineStock = (recordType, lines, item, quantity, takeFrom, extra = {}) => ({
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType,
    lines,
    noun: 'parts',
    item,
    quantity,
    location: { on: 'header', link: takeFrom },
    take: { when: 'button' },
    costing: 'quantityOnly',
    ...extra,
});
exports.lineStock = lineStock;
// prettier-ignore
exports.STEPS = [
    // ======== 1. The call: customer, address, appliance, job ========
    { id: 'H01 customer phone and preferred contact (party fields)', kind: 'addField', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addField', entity: exports.PARTY, field: { label: 'Preferred contact', type: 'text' } }) },
    { id: 'H02 Appliance record type: make, model, serial, purchase date, warranty end, owned by a customer (created together)', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Appliance', [{ label: 'Make', type: 'text' }, { label: 'Model', type: 'text' }, { label: 'Serial number', type: 'text' }, { label: 'Purchase date', type: 'date' }, { label: 'Warranty ends', type: 'date' }]),
                { kind: 'addLink', entity: (0, exports.ent)('appliance'), label: 'Customer', target: exports.PARTY, required: true },
                { kind: 'addAddressField', schemaVersion: 'v6', entity: (0, exports.ent)('appliance'), fieldId: (0, exports.fld)('appliance_address'), label: 'Where it is', required: false },
            ] }) },
    { id: 'H03 the serial number is unique per appliance (a unique field)', kind: 'addField (unique)', drafter: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ kind: 'addField', entity: (0, exports.ent)('appliance'), field: { label: 'Serial check', type: 'text', unique: 'company' } }) },
    { id: 'H04 Job record type: customer, appliance, address, what is wrong, priority, job type, warranty claim, no-charge flag, skill and area needed, scheduled start and end (created together)', kind: 'addRecordType + addLink + addAddressField + addDateTimeField', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Job', [
                    { label: 'Currency', type: 'currency', required: true }, { label: 'Problem', type: 'longText' },
                    { label: 'Priority', type: 'choice', options: ['Normal', 'Urgent'] }, { label: 'Job type', type: 'choice', options: ['Repair', 'Warranty', 'Callback', 'Maintenance'] },
                    { label: 'Warranty claim', type: 'yesNo' }, { label: 'No charge', type: 'yesNo' }, { label: 'Skill needed', type: 'text' }, { label: 'Service area', type: 'text' },
                ]),
                { kind: 'addAddressField', schemaVersion: 'v6', entity: (0, exports.ent)('job'), fieldId: (0, exports.fld)('job_address'), label: 'Service address', required: false },
                { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: (0, exports.ent)('job') }, fieldId: (0, exports.fld)('job_start'), label: 'Scheduled start', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
                { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: (0, exports.ent)('job') }, fieldId: (0, exports.fld)('job_end'), label: 'Scheduled end', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
                { kind: 'addLink', entity: (0, exports.ent)('job'), label: 'Customer', target: exports.PARTY, required: true, recipientScope: 'tenantShared' },
                { kind: 'addLink', entity: (0, exports.ent)('job'), label: 'Appliance', target: (0, exports.ent)('appliance'), required: false },
                { kind: 'addLink', entity: (0, exports.ent)('job'), label: 'Original job', target: (0, exports.ent)('job'), required: false },
                { kind: 'addLink', entity: (0, exports.ent)('job'), label: 'Technician', target: exports.PARTY, required: false },
                { kind: 'addLink', entity: (0, exports.ent)('job'), label: 'Take from', target: `${exports.NS}:entity.location`, required: false },
                { kind: 'addLineTable', entity: (0, exports.ent)('job'), label: 'Parts', fields: [{ label: 'Part', type: 'text' }, (0, exports.dec)('Qty'), (0, exports.dec)('Unit price'), (0, exports.decOpt)('Line total')] },
                { kind: 'addLink', entity: (0, exports.ent)('job_lines'), label: 'Item', target: `${exports.NS}:entity.item`, required: false },
            ] }) },
    { id: 'H05 Job lifecycle: New -> Scheduled -> On the way -> Diagnosing -> Estimate sent -> Approved / Declined -> In progress -> Complete -> Invoiced', kind: 'declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => (0, exports.lifecycle)((0, exports.ent)('job'), ['New', 'Scheduled', 'On the way', 'Diagnosing', 'Estimate sent', 'Approved', 'Declined', 'In progress', 'Complete', 'Invoiced'], [['Schedule', 'New', 'Scheduled'], ['Leave', 'Scheduled', 'On the way'], ['Arrive', 'On the way', 'Diagnosing'], ['Send estimate', 'Diagnosing', 'Estimate sent'], ['Approve estimate', 'Estimate sent', 'Approved'], ['Decline estimate', 'Estimate sent', 'Declined'], ['Start work', 'Approved', 'In progress'], ['Finish', 'In progress', 'Complete'], ['Invoice', 'Complete', 'Invoiced']]) },
    { id: 'H06 customer books online: a public request link that creates a Job', kind: 'declareCustomerLink (requestBooking)', drafter: false, registered: true, expect: 'invalid', text: "purpose.kind: Invalid discriminator value. Expected 'view' | 'decide' | 'submitFiles' | 'sign'", keep: false,
        build: () => ({ ...exports.linkBase, definitionId: `${exports.NS}:customer_link.custom_job_request`, purpose: { kind: 'createRecord', ...exports.linkPurpose } }) },
    { id: 'H07 the owner forgot the Item link on the Parts lines and adds it later (a link on a line table of a published Job)', kind: 'addLink', drafter: true, expect: 'accepted', text: '', keep: false,
        build: () => ({ kind: 'addLink', entity: (0, exports.ent)('job_lines'), label: 'Supplier', target: exports.PARTY, required: false }) },
    // ======== 2. Scheduling: technician by skill and area, van, travel, map ========
    { id: 'H08 the technician is a bookable resource with a diary, booked by the Job (party as the resource)', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '', keep: false,
        build: (a) => {
            const targets = (0, index_js_1.customizationTargets)(a);
            const resource = (0, index_js_1.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: exports.PARTY } });
            const slot = (0, index_js_1.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: (0, exports.ent)('job'), resourceEntityId: exports.PARTY, role: 'technician', roleLabel: 'Technician' } }, [resource]);
            return { kind: 'changeSet', patches: [resource, slot] };
        } },
    { id: 'H08b a Technician record type (skills, area) as the bookable resource, booked by the Job; and a Van record type', kind: 'addRecordType + declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => {
            return { kind: 'changeSet', patches: [
                    (0, exports.record)('Technician', [{ label: 'Skills', type: 'text' }, { label: 'Home area', type: 'text' }]),
                    { kind: 'addLink', entity: (0, exports.ent)('technician'), label: 'Person', target: exports.PARTY, required: false },
                    (0, exports.record)('Van', [{ label: 'Plate', type: 'text' }]),
                    { kind: 'addLink', entity: (0, exports.ent)('van'), label: 'Stock location', target: `${exports.NS}:entity.location`, required: false },
                ] };
        } },
    { id: 'H09 the Job books a Technician and a Van (declareBookableResource + declareBookingSlot, scheduled)', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: (a) => {
            const targets = (0, index_js_1.customizationTargets)(a);
            const tech = (0, index_js_1.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: (0, exports.ent)('technician') } });
            const van = (0, index_js_1.draftBookableResource)(targets.bookableResources, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: (0, exports.ent)('van') } });
            const slotTech = (0, index_js_1.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: (0, exports.ent)('job'), resourceEntityId: (0, exports.ent)('technician'), role: 'technician', roleLabel: 'Technician' } }, [tech, van]);
            const slotVan = (0, index_js_1.draftBookingSlot)(targets.bookableResources, targets.bookingOwners, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: (0, exports.ent)('job'), resourceEntityId: (0, exports.ent)('van'), role: 'van', roleLabel: 'Van' } }, [tech, van]);
            return { kind: 'changeSet', patches: [tech, van, slotTech, slotVan] };
        } },
    { id: 'H10 only a technician with the skill the job needs can be booked (declareResourceEligibility: Technician Skills = Job Skill needed)', kind: 'declareResourceEligibility', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: (a) => {
            const offers = (0, index_js_1.customizationTargets)(a).bookingRules;
            const hold = offers.eligibility.find((t) => t.anchors.some((x) => x.slotId.endsWith('technician')));
            return (0, index_js_1.draftResourceEligibility)(offers, { kind: 'declareResourceEligibility', eligibility: { action: 'declare', holdOperationId: hold.holdOperationId, condition: { source: 'candidate', required: true, workFields: [(0, exports.fld)('job_skill_needed')], fieldId: (0, exports.fld)('technician_skills') } } });
        } },
    { id: 'H10b and the area too: a second condition (Technician Home area = Job Service area) on the same hold', kind: 'declareResourceEligibility', drafter: true, expect: 'refused', text: 'Choose an offered hold with the requested rule state.', keep: false,
        build: (a) => {
            const offers = (0, index_js_1.customizationTargets)(a).bookingRules;
            const hold = offers.eligibility.find((t) => t.anchors.some((x) => x.slotId.endsWith('technician')));
            return (0, index_js_1.draftResourceEligibility)(offers, { kind: 'declareResourceEligibility', eligibility: { action: 'declare', holdOperationId: hold.holdOperationId, condition: { source: 'candidate', required: true, workFields: [(0, exports.fld)('job_service_area')], fieldId: (0, exports.fld)('technician_home_area') } } });
        } },
    { id: 'H11 dispatch board: a row per technician and van with the day\'s jobs (addCalendarResourceRowsRevision)', kind: 'addCalendarResourceRowsRevision', drafter: true, expect: 'accepted', text: '',
        build: (a) => (0, index_js_1.draftResourceRowsRevision)(a, { kind: 'addCalendarResourceRowsRevision', label: 'Dispatch rows', entity: (0, exports.ent)('job') }) },
    { id: 'H12 booking set: technician and van held and confirmed together (declareBookingSet)', kind: 'declareBookingSet', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: (a) => (0, index_js_1.draftBookingSet)(a, { kind: 'declareBookingSet', bookingSet: { action: 'declare', ownerEntityId: (0, exports.ent)('job'), setKey: 'visit', setLabel: 'Visit', slotIds: [`${exports.NS}:slot.custom_job_technician`, `${exports.NS}:slot.custom_job_van`] } }) },
    { id: 'H13 route map of today\'s jobs by address (planner map, addMapViewRevision) on the Job list', kind: 'addMapViewRevision', drafter: true, expect: 'accepted', text: '',
        build: (a) => {
            const t = (0, index_js_1.mapTargets)(a).find((m) => m.frame.entityId === (0, exports.ent)('job'));
            return (0, index_js_1.draftMapRevision)(t, { kind: 'addMapViewRevision', surface: t.frame.listSurfaceId, label: 'Route', addressFieldId: t.addresses[0].fieldId, orderFieldId: t.orders[0].fieldId, direction: 'asc' });
        } },
    { id: 'H14 travel time and distance from the previous job (a travel estimate on the schedule)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addTravelEstimate".',
        build: () => ({ kind: 'addTravelEstimate', entity: (0, exports.ent)('job') }) },
    { id: 'H15 "My jobs today" list: filter to the signed-in technician', kind: 'saveListView', drafter: true, expect: 'refused', text: 'CUSTOMIZE_LIST_VIEW_INVALID: Job does not show that link. Show the link as a column first.', keep: false,
        build: () => ({ kind: 'saveListView', surface: `${exports.NS}:surface.custom_job_list`, label: 'My jobs', columns: [`${exports.NS}:list_column.custom_job_list_name`], sort: [], filters: [{ field: (0, exports.rel)('job_technician'), viewer: 'linkedRecord' }] }) },
    { id: 'H15b the owner arranges the Job list to show the Technician link (arrangeLayout order)', kind: 'arrangeLayout', drafter: true, expect: 'refused', text: 'CUSTOMIZE_FIELD_NOT_ON_LIST: Job has no column for northstar.app:relation.custom_job_technician.', keep: false,
        build: () => ({ kind: 'arrangeLayout', surface: `${exports.NS}:surface.custom_job_list`, order: [(0, exports.rel)('job_technician')] }) },
    // ======== 3. On site: clock, diagnosis, photos ========
    { id: 'H16 labour by time clock: technicians clock in and out on the Job (addTimeEntries + setTimeClockRules)', kind: 'addTimeEntries', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
        build: (a, chain) => ({ kind: 'changeSet', patches: [...(0, time_clock_js_1.draftTimeEntries)(a, { entityId: (0, exports.ent)('job') }, chain)] }) },
    { id: 'H17 diagnosis notes: a work log on each Job (addWorkLog)', kind: 'addWorkLog', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
        build: (a, chain) => (0, work_log_js_1.draftWorkLog)(a, { entityId: (0, exports.ent)('job'), categories: { required: true, labels: ['Diagnosis', 'Work done', 'Next step'] }, writers: 'permitted' }, chain) },
    { id: 'H18 before and after photos on the Job (files field with Before / After categories, staff)', kind: 'addDocumentField + addUploadCategory', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: (0, exports.ent)('job'), fieldId: (0, exports.fld)('job_photos'), label: 'Photos', maxCount: 20, required: false, allowedCategoryIds: [`${exports.NS}:category.custom_photo_before`, `${exports.NS}:category.custom_photo_after`] },
                ...['before', 'after'].map((w) => ({ kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${exports.NS}:category.custom_photo_${w}`, entityId: (0, exports.ent)('job'), fieldId: (0, exports.fld)('job_photos'), label: w === 'before' ? 'Before' : 'After', contentTypes: ['image/jpeg'], maxBytes: 5000000, maxCount: 10, required: false, retentionClass: `${exports.NS}:retention.standard`, visibility: 'internal', documentExpiryDate: null })),
            ] }) },
    { id: 'H19 the technician takes the photos from a phone, and "Before" must exist before the job can be Finished (a required category per move)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "requireFilesForMove".',
        build: () => ({ kind: 'requireFilesForMove', entity: (0, exports.ent)('job'), move: 'Finish', category: 'after' }) },
    // ======== 4. Estimate and approval ========
    { id: 'H20 the estimate is a line total (qty x unit price) and a Job total of the parts lines', kind: 'addDerivedValue (derived + total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.total)((0, exports.ent)('job_lines'), { kind: 'derived', fieldId: (0, exports.fld)('job_lines_line_total'), expression: (0, exports.op)('multiply', (0, exports.f)((0, exports.fld)('job_lines_qty')), (0, exports.f)((0, exports.fld)('job_lines_unit_price'))) }),
                (0, exports.total)((0, exports.ent)('job'), { kind: 'total', label: 'Parts total', relationId: (0, exports.rel)('job_lines_parent'), operator: 'sum', aggregandFieldId: (0, exports.fld)('job_lines_line_total') }),
            ] }) },
    { id: 'H21 staff approve the estimate before it is sent to the customer', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'requireApproval', entity: (0, exports.ent)('job'), action: 'Send estimate' }) },
    { id: 'H22 estimate document template', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId: exports.templateId, revisionId: exports.revisionId, previousRevisionId: null, entityId: (0, exports.ent)('job'), label: 'Estimate', documentKind: 'quote', headerQueryId: `${exports.NS}:query.custom_job_get`, identityFieldId: (0, exports.fld)('job_name'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Estimate' }, { kind: 'field', label: 'Job', fieldId: (0, exports.fld)('job_name') }], pageNumbers: true }) },
    { id: 'H23 customer approves or declines the estimate from a link (declareCustomerLink decide)', kind: 'declareCustomerLink (decide)', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ ...exports.linkBase, definitionId: `${exports.NS}:customer_link.custom_job_estimate_decide`, purpose: { kind: 'decide', ...exports.linkPurpose, approveOperationId: `${exports.NS}:operation.custom_job_action_approve_estimate`, declineOperationId: `${exports.NS}:operation.custom_job_action_decline_estimate` } }) },
    { id: 'H24 customer status link (arrival, job status) for the Job', kind: 'declareCustomerLink (view)', drafter: true, expect: 'accepted', text: '',
        build: () => ({ ...exports.linkBase, definitionId: `${exports.NS}:customer_link.custom_job_view`, purpose: { kind: 'view', ...exports.linkPurpose } }) },
    // ======== 5. Parts: van stock, ordered, counter sale ========
    // Re-recorded (APPROVAL-COMPOSES-1): approval gates a generic move, so a Job with "staff approve before sending the estimate" takes stock; Take works only once the estimate is approved, and the drafter lists the Job.
    { id: 'H25 parts taken from the van\'s stock on a person-confirmed slip (declareLineStock, Take from = the van\'s location)', kind: 'declareLineStock', drafter: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => (0, exports.lineStock)((0, exports.ent)('job'), (0, exports.rel)('job_lines_parent'), (0, exports.rel)('job_lines_item'), (0, exports.fld)('job_lines_qty'), (0, exports.rel)('job_take_from'), { take: { when: 'button', inStates: [`${exports.NS}:state.custom_job_approved`, `${exports.NS}:state.custom_job_in_progress`] } }) },
    // Re-recorded (APPROVAL-COMPOSES-1 review fix): accepted beside the approval only with take steps reached through it (Approved, In progress); without steps apply refuses. Not drafted (the drafter drafts quantity only, no cost; INVENTORY-FOR-CUSTOM-APPS-1 adds withCost).
    { id: 'H25b the part cost lands on the job (costing withCost)', kind: 'declareLineStock', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled', keep: false,
        build: () => (0, exports.lineStock)((0, exports.ent)('job'), (0, exports.rel)('job_lines_parent'), (0, exports.rel)('job_lines_item'), (0, exports.fld)('job_lines_qty'), (0, exports.rel)('job_take_from'), { costing: 'withCost', take: { when: 'button', inStates: [`${exports.NS}:state.custom_job_approved`, `${exports.NS}:state.custom_job_in_progress`] } }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter, and it drafts this variant.
    { id: 'H26 a part is not in the van: "Order part" on the Job raises a Parts order record (declareDocumentGeneration create)', kind: 'declareDocumentGeneration (with addRecordType + addLink + declareLifecycle)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Parts order', [(0, exports.decOpt)('Qty')]),
                { kind: 'addLink', entity: (0, exports.ent)('parts_order'), label: 'Job', target: (0, exports.ent)('job'), required: false },
                (0, exports.lifecycle)((0, exports.ent)('parts_order'), ['To order', 'Ordered', 'Received'], [['Order', 'To order', 'Ordered'], ['Receive', 'Ordered', 'Received']]),
                { kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Order part', source: (0, exports.ent)('job'), target: { kind: 'create', entity: (0, exports.ent)('parts_order'), backLink: (0, exports.rel)('parts_order_job'), header: [{ from: (0, exports.fld)('job_name'), to: (0, exports.fld)('parts_order_name') }], repeat: 'eachPress' } },
            ] }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only a listed company-owned record type).
    { id: 'H27 the same order is a real purchase order to the supplier (create into the built-in purchase order)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Purchase order to Job, so the new record points back.', keep: false,
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise purchase order', source: (0, exports.ent)('job'), target: { kind: 'create', entity: `${exports.NS}:entity.purchase_order`, backLink: (0, exports.rel)('job_take_from'), header: [] } }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareLineStock in the drafter, and it drafts this variant.
    { id: 'H28 Counter sale record type (parts sold over the counter): customer optional, Item lines, location, stock taken on a slip', kind: 'declareLineStock (with addRecordType + addLineTable + addLink)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Counter sale', [{ label: 'Currency', type: 'currency', required: true }]),
                { kind: 'addLink', entity: (0, exports.ent)('counter_sale'), label: 'Customer', target: exports.PARTY, required: false },
                { kind: 'addLink', entity: (0, exports.ent)('counter_sale'), label: 'Take from', target: `${exports.NS}:entity.location`, required: true },
                { kind: 'addLineTable', entity: (0, exports.ent)('counter_sale'), label: 'Lines', fields: [{ label: 'Part', type: 'text' }, (0, exports.dec)('Qty'), (0, exports.dec)('Unit price')] },
                { kind: 'addLink', entity: (0, exports.ent)('counter_sale_lines'), label: 'Item', target: `${exports.NS}:entity.item`, required: false },
                (0, exports.lifecycle)((0, exports.ent)('counter_sale'), ['Open', 'Paid'], [['Take payment', 'Open', 'Paid']]),
                (0, exports.lineStock)((0, exports.ent)('counter_sale'), (0, exports.rel)('counter_sale_lines_parent'), (0, exports.rel)('counter_sale_lines_item'), (0, exports.fld)('counter_sale_lines_qty'), (0, exports.rel)('counter_sale_take_from')),
            ] }) },
    { id: 'H28b the line price comes from the item\'s price list when the item is picked', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addPriceFromItem".',
        build: () => ({ kind: 'addPriceFromItem', entity: (0, exports.ent)('counter_sale_lines') }) },
    // ======== 6. Return visit, callbacks, warranty ========
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only another listed record type).
    { id: 'H29 return visit: "Book return visit" on the Job raises a new Job linked to the original (declareDocumentGeneration create, the Job raising a Job)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Book return visit makes another Job from this one; limit the button to states a new Job does not start in, so a record just raised cannot raise again by itself.', keep: false,
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Book return visit', source: (0, exports.ent)('job'), target: { kind: 'create', entity: (0, exports.ent)('job'), backLink: (0, exports.rel)('job_original_job'), header: [{ from: (0, exports.fld)('job_name'), to: (0, exports.fld)('job_name') }, { from: (0, exports.rel)('job_customer'), to: (0, exports.rel)('job_customer') }, { from: (0, exports.fld)('job_currency'), to: (0, exports.fld)('job_currency') }], repeat: 'eachPress' } }) },
    // BUILTIN-LINKS-1: the Job raising a Job once it is Complete (the loop guard) now applies and is drafted; its compile is still
    // refused because this Job carries a total over its parts lines and any raised record type's lines count as server-written
    // (the pre-existing docgen aggregate rule, `capabilityInserts` generatedTarget + relation closure). Listed follow-up.
    { id: 'H29c return visit: the same button limited to a Complete job', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '', compile: 'A total cannot count records the server writes itself', keep: false,
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Book return visit', source: (0, exports.ent)('job'), gate: { states: [`${exports.NS}:state.custom_job_complete`] }, target: { kind: 'create', entity: (0, exports.ent)('job'), backLink: (0, exports.rel)('job_original_job'), header: [{ from: (0, exports.fld)('job_name'), to: (0, exports.fld)('job_name') }, { from: (0, exports.rel)('job_customer'), to: (0, exports.rel)('job_customer') }, { from: (0, exports.fld)('job_currency'), to: (0, exports.fld)('job_currency') }], repeat: 'eachPress' } }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter, and it drafts this variant.
    { id: 'H29b return visit as its own record type (Return visit linked to the Job and copying its customer), raised by a button', kind: 'declareDocumentGeneration (with addRecordType + addLink)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Return visit', [{ label: 'Reason', type: 'longText' }]),
                { kind: 'addLink', entity: (0, exports.ent)('return_visit'), label: 'Job', target: (0, exports.ent)('job'), required: false },
                { kind: 'addLink', entity: (0, exports.ent)('return_visit'), label: 'Customer', target: exports.PARTY, required: false },
                (0, exports.lifecycle)((0, exports.ent)('return_visit'), ['To book', 'Booked', 'Done'], [['Book', 'To book', 'Booked'], ['Finish', 'Booked', 'Done']]),
                { kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Book return visit', source: (0, exports.ent)('job'), target: { kind: 'create', entity: (0, exports.ent)('return_visit'), backLink: (0, exports.rel)('return_visit_job'), header: [{ from: (0, exports.fld)('job_name'), to: (0, exports.fld)('return_visit_name') }, { from: (0, exports.rel)('job_customer'), to: (0, exports.rel)('return_visit_customer') }], repeat: 'eachPress' } },
            ] }) },
    { id: 'H30 callback / warranty job: a Job copy marked Warranty at no charge, free of charge on the invoice (a billing rule: no-charge work)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareBillingRule".',
        build: () => ({ kind: 'declareBillingRule', entity: (0, exports.ent)('job'), rule: 'noCharge', when: (0, exports.fld)('job_no_charge') }) },
    // Re-recorded at batch 245: UNIVERSAL-CALCULATIONS-1 reads a conditional; its `when` must be a comparison, not a bare tick box.
    { id: 'H31 amount due is zero when "No charge" is ticked (a conditional in a computed value)', kind: 'addDerivedValue (derived, conditional)', drafter: true, expect: 'invalid', text: "value.expression.when.kind: Invalid discriminator value. Expected 'compare' | 'all' | 'any'", keep: false,
        build: () => (0, exports.total)((0, exports.ent)('job'), { kind: 'derived', fieldId: (0, exports.fld)('job_amount_due'), expression: { kind: 'conditional', when: (0, exports.f)((0, exports.fld)('job_no_charge')), then: { kind: 'decimalLiteral', value: '0' }, else: (0, exports.f)((0, exports.fld)('job_lines_total')) } }) },
    // ======== 7. Signature, invoice, payment ========
    { id: 'H33 customer signature on completion: signature slot on the Job (addDocumentField signature; hand-typed only)', kind: 'addDocumentField (signature)', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'signature', entityId: (0, exports.ent)('job'), fieldId: (0, exports.fld)('job_completion_signature'), label: 'Customer signature',
            source: { kind: 'template', templateId: exports.templateId },
            consent: { consentId: `${exports.NS}:consent.custom_job`, revision: 1, locale: 'en-CA', title: 'Work completed', text: 'By typing my name and pressing Sign I confirm the work was completed to my satisfaction.' },
            order: 'sequential',
            signers: [{ position: 1, roleId: `${exports.NS}:signer.custom_job`, label: 'Customer', party: { kind: 'contact', relationId: (0, exports.rel)('job_customer') }, capacityLabel: 'Customer' }],
            completion: { kind: 'none' } }) },
    { id: 'H34 customer signs on the technician\'s phone through a link (declareCustomerLink sign)', kind: 'declareCustomerLink (sign)', drafter: false, registered: true, expect: 'accepted', text: '',
        build: () => ({ ...exports.linkBase, definitionId: `${exports.NS}:customer_link.custom_job_sign`, purpose: { kind: 'sign', ...exports.linkPurpose, fieldId: (0, exports.fld)('job_completion_signature'), position: 1 } }) },
    { id: 'H35 Invoice record type, lines, lifecycle, customer link, Job link', kind: 'addRecordType + addLineTable + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Invoice', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Document date', type: 'date' }, ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...exports.money }))]),
                (0, exports.lifecycle)((0, exports.ent)('invoice'), ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'], [['Issue', 'Draft', 'Open'], ['Void', 'Open', 'Void']]),
                { kind: 'addLineTable', entity: (0, exports.ent)('invoice'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Amount', ...exports.money }] },
                { kind: 'addLink', entity: (0, exports.ent)('invoice'), label: 'Customer', target: exports.PARTY, required: true },
                { kind: 'addLink', entity: (0, exports.ent)('invoice'), label: 'Job', target: (0, exports.ent)('job'), required: false },
            ] }) },
    { id: 'H36 the invoice is a receivable open item and posts to the ledger', kind: 'declareOpenItem + declareOpenItemPosting', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                { kind: 'declareOpenItem', entity: (0, exports.ent)('invoice'), direction: 'receivable', side: 'debit', counterparty: (0, exports.rel)('invoice_customer'), currencyField: (0, exports.fld)('invoice_currency'), numberField: (0, exports.fld)('invoice_number'), documentDateField: (0, exports.fld)('invoice_document_date'), subtotalField: (0, exports.fld)('invoice_subtotal'), totalField: (0, exports.fld)('invoice_total'), appliedField: (0, exports.fld)('invoice_applied'), balanceField: (0, exports.fld)('invoice_balance'), lines: { relation: (0, exports.rel)('invoice_lines_parent'), amountField: (0, exports.fld)('invoice_lines_amount') }, states: { draft: (0, exports.invoiceState)('draft'), open: (0, exports.invoiceState)('open'), partiallySettled: (0, exports.invoiceState)('partially_settled'), settled: (0, exports.invoiceState)('settled'), void: (0, exports.invoiceState)('void') }, issue: `${exports.NS}:transition.custom_invoice_issue`, void: `${exports.NS}:transition.custom_invoice_void`, numbering: { prefix: 'INV' } },
                { kind: 'declareOpenItemPosting', entity: (0, exports.ent)('invoice'), defaultRoleId: 'northstar.ledger:role.revenue', allowedRoleIds: ['northstar.ledger:role.revenue'], lineChoosesAccount: false },
            ] }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter does not bill lines onto an invoice).
    { id: 'H37 invoice the Job: its parts and clocked labour billed onto the invoice (declareDocumentGeneration bill)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose an amount of Parts to bill: a stored amount in a currency.', keep: false,
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Invoice job', source: (0, exports.ent)('job'),
            target: { kind: 'bill', document: (0, exports.ent)('invoice'), counterparty: (0, exports.rel)('job_customer'), currency: { fieldId: (0, exports.fld)('job_currency') }, lines: { kind: 'relation', relation: (0, exports.rel)('job_lines_parent'), amount: (0, exports.fld)('job_lines_line_total') }, earned: { kind: 'pressDay' } } }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter, and it drafts this variant.
    { id: 'H37b a draft invoice record raised from the Job (create, no tax, no posting)', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise invoice', source: (0, exports.ent)('job'), target: { kind: 'create', entity: (0, exports.ent)('invoice'), backLink: (0, exports.rel)('invoice_job'), header: [{ from: (0, exports.fld)('job_name'), to: (0, exports.fld)('invoice_name') }, { from: (0, exports.rel)('job_customer'), to: (0, exports.rel)('invoice_customer') }, { from: (0, exports.fld)('job_currency'), to: (0, exports.fld)('invoice_currency') }], repeat: 'eachPress' } }) },
    // Re-recorded: CUSTOMIZE-FORMS-1/2 put bindRatePlan in the drafter; this variant is not drafted (the drafter sources agreedInterval or bookingPossession, not time entries).
    { id: 'H38 labour billed by the clocked hours at a rate (bindRatePlan from time entries)', kind: 'bindRatePlan', drafter: false, registered: true, expect: 'invalid', text: "roles.start: Invalid input: expected string, received undefined | roles.end: Invalid input: expected string, received undefined | source.kind: Invalid discriminator value. Expected 'agreedInterval' | 'bookingPossession'", keep: false,
        build: () => ({ kind: 'bindRatePlan', schemaVersion: 'v6', plan: { id: 'labour', version: '1' }, billedType: (0, exports.ent)('job'), roles: { customer: (0, exports.rel)('job_customer'), currency: (0, exports.fld)('job_currency'), zone: 'America/Edmonton' }, source: { kind: 'timeEntries' } }) },
    { id: 'H39 take a card payment on site by Stripe: "Take payment" on the invoice (declareCardCollection, X15)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareCardCollection".',
        build: () => ({ kind: 'declareCardCollection', receiptEntity: (0, exports.ent)('invoice'), applicationEntity: (0, exports.ent)('invoice'), channels: ['payLink', 'counterTap'] }) },
    { id: 'H40 take cash or a cheque on site: Payment (a credit open item) and its application onto the invoice (declareOpenItem credit + declareOpenItemApplication)', kind: 'addRecordType + declareOpenItem + declareOpenItemApplication', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Payment', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Amount', ...exports.money }, ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...exports.money }))]),
                (0, exports.lifecycle)((0, exports.ent)('payment'), ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'], [['Issue', 'Draft', 'Open'], ['Void', 'Open', 'Void']]),
                { kind: 'addLink', entity: (0, exports.ent)('payment'), label: 'Customer', target: exports.PARTY, required: true },
                (0, exports.record)('Payment application', [(0, exports.decOpt)('Amount')]),
                { kind: 'addLink', entity: (0, exports.ent)('payment_application'), label: 'Payment', target: (0, exports.ent)('payment'), required: true },
                { kind: 'addLink', entity: (0, exports.ent)('payment_application'), label: 'Invoice', target: (0, exports.ent)('invoice'), required: true },
                { kind: 'declareOpenItem', entity: (0, exports.ent)('payment'), direction: 'receivable', side: 'credit', counterparty: (0, exports.rel)('payment_customer'), currencyField: (0, exports.fld)('payment_currency'), numberField: (0, exports.fld)('payment_number'), subtotalField: (0, exports.fld)('payment_subtotal'), totalField: (0, exports.fld)('payment_total'), appliedField: (0, exports.fld)('payment_applied'), balanceField: (0, exports.fld)('payment_balance'), amountField: (0, exports.fld)('payment_amount'),
                    states: { draft: `${exports.NS}:state.custom_payment_draft`, open: `${exports.NS}:state.custom_payment_open`, partiallySettled: `${exports.NS}:state.custom_payment_partially_settled`, settled: `${exports.NS}:state.custom_payment_settled`, void: `${exports.NS}:state.custom_payment_void` }, issue: `${exports.NS}:transition.custom_payment_issue`, void: `${exports.NS}:transition.custom_payment_void`, numbering: { prefix: 'PAY' } },
                { kind: 'declareOpenItemApplication', entity: (0, exports.ent)('payment_application'), source: (0, exports.rel)('payment_application_payment'), target: (0, exports.rel)('payment_application_invoice'), amountField: (0, exports.fld)('payment_application_amount') },
            ] }) },
    // ======== 8. Maintenance plans, reminders, reviews, messages ========
    { id: 'H41 Maintenance plan record type: customer, appliance, every N months, next visit date', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '',
        build: () => ({ kind: 'changeSet', patches: [
                (0, exports.record)('Maintenance plan', [{ label: 'Months between visits', type: 'number' }, { label: 'Next visit', type: 'date' }, { label: 'Active', type: 'yesNo' }]),
                { kind: 'addLink', entity: (0, exports.ent)('maintenance_plan'), label: 'Customer', target: exports.PARTY, required: true },
                { kind: 'addLink', entity: (0, exports.ent)('maintenance_plan'), label: 'Appliance', target: (0, exports.ent)('appliance'), required: false },
            ] }) },
    { id: 'H42 the plan creates the next visit on its date, by itself (a repeating schedule that raises a Job)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareRecurrence".',
        build: () => ({ kind: 'declareRecurrence', entity: (0, exports.ent)('maintenance_plan'), target: (0, exports.ent)('job'), every: { months: 12 } }) },
    { id: 'H44 a message template per message type (booked, on the way, estimate ready, completed, review) with the customer\'s preferred channel', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareCustomerMessage".',
        build: () => ({ kind: 'declareCustomerMessage', entity: (0, exports.ent)('job'), messageType: 'onTheWay', channel: 'sms' }) },
    // ======== 9. Totals, lists, reading across ========
    { id: 'H45 actual hours on the Job from the clock-in time entries', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addActualHoursTotal".',
        build: () => ({ kind: 'addActualHoursTotal', entity: (0, exports.ent)('job') }) },
    { id: 'H46 the customer\'s open jobs and unpaid invoice total shown on the customer (a total on the built-in party over the Jobs that link to it)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'A record and the lines it totals have the same company ownership.',
        build: () => (0, exports.total)(exports.PARTY, { kind: 'total', label: 'Job count', relationId: (0, exports.rel)('job_customer'), operator: 'count' }) },
];
