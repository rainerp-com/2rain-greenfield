/**
 * GAP DISCOVERY (HANDYMAN-AUDIT-1, 2026-12-10): a handyman / appliance repair
 * business (customer calls or books online; a job with the customer's address and
 * appliance; technician scheduling by skill and area; travel; diagnosis; an
 * estimate the customer approves; parts from the van or ordered; return visit;
 * labour by time clock; photos; customer signature; invoice and payment on site;
 * warranty and callback jobs at no charge; maintenance plans; reminders and
 * reviews; parts sold over the counter) builds it ENTIRELY through Customize,
 * from `origin/main`. Same method as `rental-customize-discovery.test.ts` and
 * `fab-project-discovery.test.ts`: each step runs through the real parser
 * (`parseCustomizationPatch`) and the real apply path (`applyCustomizationPatches`
 * with the publish-time link check); a step marked `compile` also runs the real
 * compiler IN PROCESS (no isolated worker: that one is at its 90 s product limit).
 * A refusal is asserted with its CURRENT text, so the packet that closes it flips
 * one assertion here and one row in docs/execution/audits/HANDYMAN-CUSTOMIZE-GAPS.md.
 * A step that only works by hand-typed JSON is NOT closed (`drafter` records
 * whether the AI drafter can propose it). A RECORD, not a feature test; probes for
 * kinds that do not exist use plausible names only to read the parser's answer.
 *
 * In-process compile: the compiler admits tenant-authored input only under a
 * declared isolated-compile attestation. `ATTESTATION` below declares the caps
 * for this test's own fixed, repository-owned input (never tenant input); it is
 * test-only and the production gate (`customization-sandbox-boundary.test.ts`,
 * which scans `apps/` and `packages/`) is untouched.
 */
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { draftTimeEntries } from '../../packages/customization/src/time-clock.js';
import { draftWorkLog } from '../../packages/customization/src/work-log.js';
import {
  applyCustomizationPatches,
  compileCustomizationCandidate,
  customizationTargets,
  draftBookableResource,
  draftBookingSet,
  draftBookingSlot,
  draftResourceEligibility,
  draftResourceRowsRevision,
  CUSTOMIZATION_PATCH_KINDS,
  isDrafterKind,
  mapTargets,
  draftMapRevision,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';

const NS = 'northstar.app';
const ent = (local: string) => `${NS}:entity.custom_${local}`;
const fld = (local: string) => `${NS}:field.custom_${local}`;
const rel = (local: string) => `${NS}:relation.custom_${local}`;
const PARTY = `${NS}:entity.party`;
const authoredPath = resolve('apps/web/release/app.authored.json');
const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
  string,
  unknown
>;
const tip = parseCompiledApplication(
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
  ) as unknown,
).application;
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);
const ATTESTATION = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 2 * 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 120_000,
} as const;
/** The compiler's answer for the chain: 'compiled' or the JSON of its diagnostics. */
function compileHere(chain: readonly CustomizationPatch[]): string {
  const result = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain,
    parent: tip,
    sandbox: ATTESTATION,
  });
  return result.status === 'rejected'
    ? JSON.stringify(result.diagnostics)
    : 'compiled';
}

type Outcome = 'accepted' | 'refused' | 'invalid' | 'unsupported';
type Authored = Record<string, unknown>;
interface Step {
  readonly id: string;
  readonly kind: string;
  readonly build: (
    authored: Authored,
    chain: readonly CustomizationPatch[],
  ) => unknown;
  readonly expect: Outcome;
  /** The exact current refusal / issues / unsupported message ('' when accepted). */
  readonly text: string;
  /** Whether the AI drafter can propose this step today. */
  readonly drafter: boolean;
  /** The kind is in the drafter registry although this step's variant is not drafted. */
  readonly registered?: boolean;
  /** Apply it to the running tenant (default: yes when accepted). */
  readonly keep?: boolean;
  /** Compile the chain plus this step: 'compiled', or text the compile rejection must contain. */
  readonly compile?: string;
}

const textName = { label: 'Name', type: 'text', required: true } as const;
const record = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [textName, ...fields],
});
const dec = (label: string, scale = 2) => ({
  label,
  type: 'decimal',
  scale,
  required: true,
});
const decOpt = (label: string, scale = 2) => ({
  label,
  type: 'decimal',
  scale,
});
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
} as const;
const total = (entity: string, value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity,
  value,
});
const f = (fieldId: string) => ({ kind: 'field', fieldId });
const op = (operator: string, left: unknown, right: unknown) => ({
  kind: 'arithmetic',
  operator,
  left,
  right,
});
const lifecycle = (entity: string, states: string[], moves: string[][]) => ({
  kind: 'declareLifecycle',
  entity,
  initial: states[0],
  states: states.map((label) => ({ label })),
  transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
const templateId = `${NS}:template.custom_job_estimate`;
const revisionId = `${NS}:revision.custom_job_estimate_1`;
const linkBase = {
  kind: 'declareCustomerLink',
  schemaVersion: 'northstar.customer-link/v1',
  definitionId: `${NS}:customer_link.custom_job_estimate`,
  label: 'Estimate',
  entityId: ent('job'),
  contactRelationId: rel('job_customer'),
  maximumLifetimeHours: 24,
};
const linkPurpose = {
  templateId,
  revisionId,
  disclosedFieldIds: [fld('job_name')],
  includeCompanyName: true,
};
const invoiceState = (s: string) => `${NS}:state.custom_invoice_${s}`;
const lineStock = (
  recordType: string,
  lines: string,
  item: string,
  quantity: string,
  takeFrom: string,
  extra: Record<string, unknown> = {},
) => ({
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

// prettier-ignore
const STEPS: readonly Step[] = [
  // ======== 1. The call: customer, address, appliance, job ========
  { id: 'H01 customer phone and preferred contact (party fields)', kind: 'addField', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addField', entity: PARTY, field: { label: 'Preferred contact', type: 'text' } }) },
  { id: 'H02 Appliance record type: make, model, serial, purchase date, warranty end, owned by a customer (created together)', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Appliance', [{ label: 'Make', type: 'text' }, { label: 'Model', type: 'text' }, { label: 'Serial number', type: 'text' }, { label: 'Purchase date', type: 'date' }, { label: 'Warranty ends', type: 'date' }]),
      { kind: 'addLink', entity: ent('appliance'), label: 'Customer', target: PARTY, required: true },
      { kind: 'addAddressField', schemaVersion: 'v6', entity: ent('appliance'), fieldId: fld('appliance_address'), label: 'Where it is', required: false },
    ] }) },
  { id: 'H03 the serial number is unique per appliance (a unique field)', kind: 'addField (unique)', drafter: true, expect: 'accepted', text: '', keep: false,
    build: () => ({ kind: 'addField', entity: ent('appliance'), field: { label: 'Serial check', type: 'text', unique: 'company' } }) },
  { id: 'H04 Job record type: customer, appliance, address, what is wrong, priority, job type, warranty claim, no-charge flag, skill and area needed, scheduled start and end (created together)', kind: 'addRecordType + addLink + addAddressField + addDateTimeField', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Job', [
        { label: 'Currency', type: 'currency', required: true }, { label: 'Problem', type: 'longText' },
        { label: 'Priority', type: 'choice', options: ['Normal', 'Urgent'] }, { label: 'Job type', type: 'choice', options: ['Repair', 'Warranty', 'Callback', 'Maintenance'] },
        { label: 'Warranty claim', type: 'yesNo' }, { label: 'No charge', type: 'yesNo' }, { label: 'Skill needed', type: 'text' }, { label: 'Service area', type: 'text' },
      ]),
      { kind: 'addAddressField', schemaVersion: 'v6', entity: ent('job'), fieldId: fld('job_address'), label: 'Service address', required: false },
      { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: ent('job') }, fieldId: fld('job_start'), label: 'Scheduled start', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
      { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: ent('job') }, fieldId: fld('job_end'), label: 'Scheduled end', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
      { kind: 'addLink', entity: ent('job'), label: 'Customer', target: PARTY, required: true, recipientScope: 'tenantShared' },
      { kind: 'addLink', entity: ent('job'), label: 'Appliance', target: ent('appliance'), required: false },
      { kind: 'addLink', entity: ent('job'), label: 'Original job', target: ent('job'), required: false },
      { kind: 'addLink', entity: ent('job'), label: 'Technician', target: PARTY, required: false },
      { kind: 'addLink', entity: ent('job'), label: 'Take from', target: `${NS}:entity.location`, required: false },
      { kind: 'addLineTable', entity: ent('job'), label: 'Parts', fields: [{ label: 'Part', type: 'text' }, dec('Qty'), dec('Unit price'), decOpt('Line total')] },
      { kind: 'addLink', entity: ent('job_lines'), label: 'Item', target: `${NS}:entity.item`, required: false },
    ] }) },
  { id: 'H05 Job lifecycle: New -> Scheduled -> On the way -> Diagnosing -> Estimate sent -> Approved / Declined -> In progress -> Complete -> Invoiced', kind: 'declareLifecycle', drafter: true, expect: 'accepted', text: '',
    build: () => lifecycle(ent('job'), ['New', 'Scheduled', 'On the way', 'Diagnosing', 'Estimate sent', 'Approved', 'Declined', 'In progress', 'Complete', 'Invoiced'],
      [['Schedule', 'New', 'Scheduled'], ['Leave', 'Scheduled', 'On the way'], ['Arrive', 'On the way', 'Diagnosing'], ['Send estimate', 'Diagnosing', 'Estimate sent'], ['Approve estimate', 'Estimate sent', 'Approved'], ['Decline estimate', 'Estimate sent', 'Declined'], ['Start work', 'Approved', 'In progress'], ['Finish', 'In progress', 'Complete'], ['Invoice', 'Complete', 'Invoiced']]) },
  { id: 'H06 customer books online: a public request link that creates a Job', kind: 'declareCustomerLink (requestBooking)', drafter: false, registered: true, expect: 'invalid', text: "purpose.kind: Invalid discriminator value. Expected 'view' | 'decide' | 'submitFiles' | 'sign'", keep: false,
    build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_job_request`, purpose: { kind: 'createRecord', ...linkPurpose } }) },
  { id: 'H07 the owner forgot the Item link on the Parts lines and adds it later (a link on a line table of a published Job)', kind: 'addLink', drafter: true, expect: 'accepted', text: '', keep: false,
    build: () => ({ kind: 'addLink', entity: ent('job_lines'), label: 'Supplier', target: PARTY, required: false }) },
  // ======== 2. Scheduling: technician by skill and area, van, travel, map ========
  { id: 'H08 the technician is a bookable resource with a diary, booked by the Job (party as the resource)', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '', keep: false,
    build: (a) => {
      const targets = customizationTargets(a as never);
      const resource = draftBookableResource(targets.bookableResources!, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: PARTY } });
      const slot = draftBookingSlot(targets.bookableResources!, targets.bookingOwners!, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('job'), resourceEntityId: PARTY, role: 'technician', roleLabel: 'Technician' } }, [resource]);
      return { kind: 'changeSet', patches: [resource, slot] };
    } },
  { id: 'H08b a Technician record type (skills, area) as the bookable resource, booked by the Job; and a Van record type', kind: 'addRecordType + declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => {
      return { kind: 'changeSet', patches: [
        record('Technician', [{ label: 'Skills', type: 'text' }, { label: 'Home area', type: 'text' }]),
        { kind: 'addLink', entity: ent('technician'), label: 'Person', target: PARTY, required: false },
        record('Van', [{ label: 'Plate', type: 'text' }]),
        { kind: 'addLink', entity: ent('van'), label: 'Stock location', target: `${NS}:entity.location`, required: false },
      ] };
    } },
  { id: 'H09 the Job books a Technician and a Van (declareBookableResource + declareBookingSlot, scheduled)', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: (a) => {
      const targets = customizationTargets(a as never);
      const tech = draftBookableResource(targets.bookableResources!, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: ent('technician') } });
      const van = draftBookableResource(targets.bookableResources!, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: ent('van') } });
      const slotTech = draftBookingSlot(targets.bookableResources!, targets.bookingOwners!, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('job'), resourceEntityId: ent('technician'), role: 'technician', roleLabel: 'Technician' } }, [tech, van]);
      const slotVan = draftBookingSlot(targets.bookableResources!, targets.bookingOwners!, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('job'), resourceEntityId: ent('van'), role: 'van', roleLabel: 'Van' } }, [tech, van]);
      return { kind: 'changeSet', patches: [tech, van, slotTech, slotVan] };
    } },
  { id: 'H10 only a technician with the skill the job needs can be booked (declareResourceEligibility: Technician Skills = Job Skill needed)', kind: 'declareResourceEligibility', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: (a) => {
      const offers = customizationTargets(a as never).bookingRules!;
      const hold = offers.eligibility.find((t) => t.anchors.some((x) => x.slotId.endsWith('technician')))!;
      return draftResourceEligibility(offers, { kind: 'declareResourceEligibility', eligibility: { action: 'declare', holdOperationId: hold.holdOperationId, condition: { source: 'candidate', required: true, workFields: [fld('job_skill_needed')], fieldId: fld('technician_skills') } } });
    } },
  { id: 'H10b and the area too: a second condition (Technician Home area = Job Service area) on the same hold', kind: 'declareResourceEligibility', drafter: true, expect: 'refused', text: 'Choose an offered hold with the requested rule state.', keep: false,
    build: (a) => {
      const offers = customizationTargets(a as never).bookingRules!;
      const hold = offers.eligibility.find((t) => t.anchors.some((x) => x.slotId.endsWith('technician')))!;
      return draftResourceEligibility(offers, { kind: 'declareResourceEligibility', eligibility: { action: 'declare', holdOperationId: hold.holdOperationId, condition: { source: 'candidate', required: true, workFields: [fld('job_service_area')], fieldId: fld('technician_home_area') } } });
    } },
  { id: 'H11 dispatch board: a row per technician and van with the day\'s jobs (addCalendarResourceRowsRevision)', kind: 'addCalendarResourceRowsRevision', drafter: true, expect: 'accepted', text: '',
    build: (a) => draftResourceRowsRevision(a as never, { kind: 'addCalendarResourceRowsRevision', label: 'Dispatch rows', entity: ent('job') }) },
  { id: 'H12 booking set: technician and van held and confirmed together (declareBookingSet)', kind: 'declareBookingSet', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: (a) => draftBookingSet(a as never, { kind: 'declareBookingSet', bookingSet: { action: 'declare', ownerEntityId: ent('job'), setKey: 'visit', setLabel: 'Visit', slotIds: [`${NS}:slot.custom_job_technician`, `${NS}:slot.custom_job_van`] } }) },
  { id: 'H13 route map of today\'s jobs by address (planner map, addMapViewRevision) on the Job list', kind: 'addMapViewRevision', drafter: true, expect: 'accepted', text: '',
    build: (a) => {
      const t = mapTargets(a as never).find((m) => m.frame.entityId === ent('job'))!;
      return draftMapRevision(t, { kind: 'addMapViewRevision', surface: t.frame.listSurfaceId, label: 'Route', addressFieldId: t.addresses[0]!.fieldId, orderFieldId: t.orders[0]!.fieldId, direction: 'asc' } as never);
    } },
  { id: 'H14 travel time and distance from the previous job (a travel estimate on the schedule)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addTravelEstimate".',
    build: () => ({ kind: 'addTravelEstimate', entity: ent('job') }) },
  { id: 'H15 "My jobs today" list: filter to the signed-in technician', kind: 'saveListView', drafter: true, expect: 'refused', text: 'CUSTOMIZE_LIST_VIEW_INVALID: Job does not show that link. Show the link as a column first.', keep: false,
    build: () => ({ kind: 'saveListView', surface: `${NS}:surface.custom_job_list`, label: 'My jobs', columns: [`${NS}:list_column.custom_job_list_name`], sort: [], filters: [{ field: rel('job_technician'), viewer: 'linkedRecord' }] }) },
  { id: 'H15b the owner arranges the Job list to show the Technician link (arrangeLayout order)', kind: 'arrangeLayout', drafter: true, expect: 'refused', text: 'CUSTOMIZE_FIELD_NOT_ON_LIST: Job has no column for northstar.app:relation.custom_job_technician.', keep: false,
    build: () => ({ kind: 'arrangeLayout', surface: `${NS}:surface.custom_job_list`, order: [rel('job_technician')] }) },
  // ======== 3. On site: clock, diagnosis, photos ========
  { id: 'H16 labour by time clock: technicians clock in and out on the Job (addTimeEntries + setTimeClockRules)', kind: 'addTimeEntries', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
    build: (a, chain) => ({ kind: 'changeSet', patches: [...draftTimeEntries(a as never, { entityId: ent('job') }, chain)] }) },
  { id: 'H17 diagnosis notes: a work log on each Job (addWorkLog)', kind: 'addWorkLog', drafter: false, expect: 'accepted', text: '', compile: 'compiled',
    build: (a, chain) => draftWorkLog(a as never, { entityId: ent('job'), categories: { required: true, labels: ['Diagnosis', 'Work done', 'Next step'] }, writers: 'permitted' } as never, chain) },
  { id: 'H18 before and after photos on the Job (files field with Before / After categories, staff)', kind: 'addDocumentField + addUploadCategory', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: ent('job'), fieldId: fld('job_photos'), label: 'Photos', maxCount: 20, required: false, allowedCategoryIds: [`${NS}:category.custom_photo_before`, `${NS}:category.custom_photo_after`] },
      ...['before', 'after'].map((w) => ({ kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${NS}:category.custom_photo_${w}`, entityId: ent('job'), fieldId: fld('job_photos'), label: w === 'before' ? 'Before' : 'After', contentTypes: ['image/jpeg'], maxBytes: 5000000, maxCount: 10, required: false, retentionClass: `${NS}:retention.standard`, visibility: 'internal', documentExpiryDate: null })),
    ] }) },
  { id: 'H19 the technician takes the photos from a phone, and "Before" must exist before the job can be Finished (a required category per move)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "requireFilesForMove".',
    build: () => ({ kind: 'requireFilesForMove', entity: ent('job'), move: 'Finish', category: 'after' }) },
  // ======== 4. Estimate and approval ========
  { id: 'H20 the estimate is a line total (qty x unit price) and a Job total of the parts lines', kind: 'addDerivedValue (derived + total)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      total(ent('job_lines'), { kind: 'derived', fieldId: fld('job_lines_line_total'), expression: op('multiply', f(fld('job_lines_qty')), f(fld('job_lines_unit_price'))) }),
      total(ent('job'), { kind: 'total', label: 'Parts total', relationId: rel('job_lines_parent'), operator: 'sum', aggregandFieldId: fld('job_lines_line_total') }),
    ] }) },
  { id: 'H21 staff approve the estimate before it is sent to the customer', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'requireApproval', entity: ent('job'), action: 'Send estimate' }) },
  { id: 'H22 estimate document template', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId, revisionId, previousRevisionId: null, entityId: ent('job'), label: 'Estimate', documentKind: 'quote', headerQueryId: `${NS}:query.custom_job_get`, identityFieldId: fld('job_name'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Estimate' }, { kind: 'field', label: 'Job', fieldId: fld('job_name') }], pageNumbers: true }) },
  { id: 'H23 customer approves or declines the estimate from a link (declareCustomerLink decide)', kind: 'declareCustomerLink (decide)', drafter: false, registered: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_job_estimate_decide`, purpose: { kind: 'decide', ...linkPurpose, approveOperationId: `${NS}:operation.custom_job_action_approve_estimate`, declineOperationId: `${NS}:operation.custom_job_action_decline_estimate` } }) },
  { id: 'H24 customer status link (arrival, job status) for the Job', kind: 'declareCustomerLink (view)', drafter: true, expect: 'accepted', text: '',
    build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_job_view`, purpose: { kind: 'view', ...linkPurpose } }) },
  // ======== 5. Parts: van stock, ordered, counter sale ========
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareLineStock in the drafter; this variant is not drafted (its catalog lists only record types apply accepts).
  { id: 'H25 parts taken from the van\'s stock on a person-confirmed slip (declareLineStock, Take from = the van\'s location)', kind: 'declareLineStock', drafter: false, registered: true, expect: 'refused', text: "CUSTOMIZE_LINE_STOCK_INVALID: Job's lifecycle is also moved by an approval, so stock cannot be kept in step with it. Remove that, or choose another record type.", keep: false,
    build: () => lineStock(ent('job'), rel('job_lines_parent'), rel('job_lines_item'), fld('job_lines_qty'), rel('job_take_from')) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareLineStock in the drafter; this variant is not drafted (the drafter drafts quantity only, no cost).
  { id: 'H25b the part cost lands on the job (costing withCost)', kind: 'declareLineStock', drafter: false, registered: true, expect: 'refused', text: "CUSTOMIZE_LINE_STOCK_INVALID: Job's lifecycle is also moved by an approval, so stock cannot be kept in step with it. Remove that, or choose another record type.", keep: false,
    build: () => lineStock(ent('job'), rel('job_lines_parent'), rel('job_lines_item'), fld('job_lines_qty'), rel('job_take_from'), { costing: 'withCost' }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter, and it drafts this variant.
  { id: 'H26 a part is not in the van: "Order part" on the Job raises a Parts order record (declareDocumentGeneration create)', kind: 'declareDocumentGeneration (with addRecordType + addLink + declareLifecycle)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Parts order', [decOpt('Qty')]),
      { kind: 'addLink', entity: ent('parts_order'), label: 'Job', target: ent('job'), required: false },
      lifecycle(ent('parts_order'), ['To order', 'Ordered', 'Received'], [['Order', 'To order', 'Ordered'], ['Receive', 'Ordered', 'Received']]),
      { kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Order part', source: ent('job'), target: { kind: 'create', entity: ent('parts_order'), backLink: rel('parts_order_job'), header: [{ from: fld('job_name'), to: fld('parts_order_name') }], repeat: 'eachPress' } },
    ] }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only a listed company-owned record type).
  { id: 'H27 the same order is a real purchase order to the supplier (create into the built-in purchase order)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose a link on Purchase order to Job, so the new record points back.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise purchase order', source: ent('job'), target: { kind: 'create', entity: `${NS}:entity.purchase_order`, backLink: rel('job_take_from'), header: [] } }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareLineStock in the drafter, and it drafts this variant.
  { id: 'H28 Counter sale record type (parts sold over the counter): customer optional, Item lines, location, stock taken on a slip', kind: 'declareLineStock (with addRecordType + addLineTable + addLink)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Counter sale', [{ label: 'Currency', type: 'currency', required: true }]),
      { kind: 'addLink', entity: ent('counter_sale'), label: 'Customer', target: PARTY, required: false },
      { kind: 'addLink', entity: ent('counter_sale'), label: 'Take from', target: `${NS}:entity.location`, required: true },
      { kind: 'addLineTable', entity: ent('counter_sale'), label: 'Lines', fields: [{ label: 'Part', type: 'text' }, dec('Qty'), dec('Unit price')] },
      { kind: 'addLink', entity: ent('counter_sale_lines'), label: 'Item', target: `${NS}:entity.item`, required: false },
      lifecycle(ent('counter_sale'), ['Open', 'Paid'], [['Take payment', 'Open', 'Paid']]),
      lineStock(ent('counter_sale'), rel('counter_sale_lines_parent'), rel('counter_sale_lines_item'), fld('counter_sale_lines_qty'), rel('counter_sale_take_from')),
    ] }) },
  { id: 'H28b the line price comes from the item\'s price list when the item is picked', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addPriceFromItem".',
    build: () => ({ kind: 'addPriceFromItem', entity: ent('counter_sale_lines') }) },
  // ======== 6. Return visit, callbacks, warranty ========
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter creates only another listed record type).
  { id: 'H29 return visit: "Book return visit" on the Job raises a new Job linked to the original (declareDocumentGeneration create, the Job raising a Job)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Book return visit makes another Job from this one; limit the button to states a new Job does not start in, so a record just raised cannot raise again by itself.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Book return visit', source: ent('job'), target: { kind: 'create', entity: ent('job'), backLink: rel('job_original_job'), header: [{ from: fld('job_name'), to: fld('job_name') }, { from: rel('job_customer'), to: rel('job_customer') }, { from: fld('job_currency'), to: fld('job_currency') }], repeat: 'eachPress' } }) },
  // BUILTIN-LINKS-1: the Job raising a Job once it is Complete (the loop guard) now applies and is drafted; its compile is still
  // refused because this Job carries a total over its parts lines and any raised record type's lines count as server-written
  // (the pre-existing docgen aggregate rule, `capabilityInserts` generatedTarget + relation closure). Listed follow-up.
  { id: 'H29c return visit: the same button limited to a Complete job', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '', compile: 'A total cannot count records the server writes itself', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Book return visit', source: ent('job'), gate: { states: [`${NS}:state.custom_job_complete`] }, target: { kind: 'create', entity: ent('job'), backLink: rel('job_original_job'), header: [{ from: fld('job_name'), to: fld('job_name') }, { from: rel('job_customer'), to: rel('job_customer') }, { from: fld('job_currency'), to: fld('job_currency') }], repeat: 'eachPress' } }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter, and it drafts this variant.
  { id: 'H29b return visit as its own record type (Return visit linked to the Job and copying its customer), raised by a button', kind: 'declareDocumentGeneration (with addRecordType + addLink)', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Return visit', [{ label: 'Reason', type: 'longText' }]),
      { kind: 'addLink', entity: ent('return_visit'), label: 'Job', target: ent('job'), required: false },
      { kind: 'addLink', entity: ent('return_visit'), label: 'Customer', target: PARTY, required: false },
      lifecycle(ent('return_visit'), ['To book', 'Booked', 'Done'], [['Book', 'To book', 'Booked'], ['Finish', 'Booked', 'Done']]),
      { kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Book return visit', source: ent('job'), target: { kind: 'create', entity: ent('return_visit'), backLink: rel('return_visit_job'), header: [{ from: fld('job_name'), to: fld('return_visit_name') }, { from: rel('job_customer'), to: rel('return_visit_customer') }], repeat: 'eachPress' } },
    ] }) },
  { id: 'H30 callback / warranty job: a Job copy marked Warranty at no charge, free of charge on the invoice (a billing rule: no-charge work)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareBillingRule".',
    build: () => ({ kind: 'declareBillingRule', entity: ent('job'), rule: 'noCharge', when: fld('job_no_charge') }) },
  { id: 'H31 amount due is zero when "No charge" is ticked (a conditional in a computed value)', kind: 'addDerivedValue (derived, conditional)', drafter: true, expect: 'invalid', text: "value.expression.kind: Invalid discriminator value. Expected 'field' | 'value' | 'decimalLiteral' | 'arithmetic' | 'duration' | 'shift' | 'path'", keep: false,
    build: () => total(ent('job'), { kind: 'derived', fieldId: fld('job_amount_due'), expression: { kind: 'conditional', when: f(fld('job_no_charge')), then: { kind: 'decimalLiteral', value: '0' }, else: f(fld('job_lines_total')) } }) },
  // ======== 7. Signature, invoice, payment ========
  { id: 'H33 customer signature on completion: signature slot on the Job (addDocumentField signature; hand-typed only)', kind: 'addDocumentField (signature)', drafter: false, registered: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'signature', entityId: ent('job'), fieldId: fld('job_completion_signature'), label: 'Customer signature',
      source: { kind: 'template', templateId },
      consent: { consentId: `${NS}:consent.custom_job`, revision: 1, locale: 'en-CA', title: 'Work completed', text: 'By typing my name and pressing Sign I confirm the work was completed to my satisfaction.' },
      order: 'sequential',
      signers: [{ position: 1, roleId: `${NS}:signer.custom_job`, label: 'Customer', party: { kind: 'contact', relationId: rel('job_customer') }, capacityLabel: 'Customer' }],
      completion: { kind: 'none' } }) },
  { id: 'H34 customer signs on the technician\'s phone through a link (declareCustomerLink sign)', kind: 'declareCustomerLink (sign)', drafter: false, registered: true, expect: 'accepted', text: '',
    build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_job_sign`, purpose: { kind: 'sign', ...linkPurpose, fieldId: fld('job_completion_signature'), position: 1 } }) },
  { id: 'H35 Invoice record type, lines, lifecycle, customer link, Job link', kind: 'addRecordType + addLineTable + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Invoice', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Document date', type: 'date' }, ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money }))]),
      lifecycle(ent('invoice'), ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'], [['Issue', 'Draft', 'Open'], ['Void', 'Open', 'Void']]),
      { kind: 'addLineTable', entity: ent('invoice'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Amount', ...money }] },
      { kind: 'addLink', entity: ent('invoice'), label: 'Customer', target: PARTY, required: true },
      { kind: 'addLink', entity: ent('invoice'), label: 'Job', target: ent('job'), required: false },
    ] }) },
  { id: 'H36 the invoice is a receivable open item and posts to the ledger', kind: 'declareOpenItem + declareOpenItemPosting', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      { kind: 'declareOpenItem', entity: ent('invoice'), direction: 'receivable', side: 'debit', counterparty: rel('invoice_customer'), currencyField: fld('invoice_currency'), numberField: fld('invoice_number'), documentDateField: fld('invoice_document_date'), subtotalField: fld('invoice_subtotal'), totalField: fld('invoice_total'), appliedField: fld('invoice_applied'), balanceField: fld('invoice_balance'), lines: { relation: rel('invoice_lines_parent'), amountField: fld('invoice_lines_amount') }, states: { draft: invoiceState('draft'), open: invoiceState('open'), partiallySettled: invoiceState('partially_settled'), settled: invoiceState('settled'), void: invoiceState('void') }, issue: `${NS}:transition.custom_invoice_issue`, void: `${NS}:transition.custom_invoice_void`, numbering: { prefix: 'INV' } },
      { kind: 'declareOpenItemPosting', entity: ent('invoice'), defaultRoleId: 'northstar.ledger:role.revenue', allowedRoleIds: ['northstar.ledger:role.revenue'], lineChoosesAccount: false },
    ] }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter; this variant is not drafted (the drafter does not bill lines onto an invoice).
  { id: 'H37 invoice the Job: its parts and clocked labour billed onto the invoice (declareDocumentGeneration bill)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'refused', text: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID: Choose an amount of Parts to bill: a stored amount in a currency.', keep: false,
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Invoice job', source: ent('job'),
      target: { kind: 'bill', document: ent('invoice'), counterparty: rel('job_customer'), currency: { fieldId: fld('job_currency') }, lines: { kind: 'relation', relation: rel('job_lines_parent'), amount: fld('job_lines_line_total') }, earned: { kind: 'pressDay' } } }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put declareDocumentGeneration in the drafter, and it drafts this variant.
  { id: 'H37b a draft invoice record raised from the Job (create, no tax, no posting)', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise invoice', source: ent('job'), target: { kind: 'create', entity: ent('invoice'), backLink: rel('invoice_job'), header: [{ from: fld('job_name'), to: fld('invoice_name') }, { from: rel('job_customer'), to: rel('invoice_customer') }, { from: fld('job_currency'), to: fld('invoice_currency') }], repeat: 'eachPress' } }) },
  // Re-recorded: CUSTOMIZE-FORMS-1/2 put bindRatePlan in the drafter; this variant is not drafted (the drafter sources agreedInterval or bookingPossession, not time entries).
  { id: 'H38 labour billed by the clocked hours at a rate (bindRatePlan from time entries)', kind: 'bindRatePlan', drafter: false, registered: true, expect: 'invalid', text: "roles.start: Invalid input: expected string, received undefined | roles.end: Invalid input: expected string, received undefined | source.kind: Invalid discriminator value. Expected 'agreedInterval' | 'bookingPossession'", keep: false,
    build: () => ({ kind: 'bindRatePlan', schemaVersion: 'v6', plan: { id: 'labour', version: '1' }, billedType: ent('job'), roles: { customer: rel('job_customer'), currency: fld('job_currency'), zone: 'America/Edmonton' }, source: { kind: 'timeEntries' } }) },
  { id: 'H39 take a card payment on site by Stripe: "Take payment" on the invoice (declareCardCollection, X15)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareCardCollection".',
    build: () => ({ kind: 'declareCardCollection', receiptEntity: ent('invoice'), applicationEntity: ent('invoice'), channels: ['payLink', 'counterTap'] }) },
  { id: 'H40 take cash or a cheque on site: Payment (a credit open item) and its application onto the invoice (declareOpenItem credit + declareOpenItemApplication)', kind: 'addRecordType + declareOpenItem + declareOpenItemApplication', drafter: true, expect: 'accepted', text: '', compile: 'compiled',
    build: () => ({ kind: 'changeSet', patches: [
      record('Payment', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Amount', ...money }, ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money }))]),
      lifecycle(ent('payment'), ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'], [['Issue', 'Draft', 'Open'], ['Void', 'Open', 'Void']]),
      { kind: 'addLink', entity: ent('payment'), label: 'Customer', target: PARTY, required: true },
      record('Payment application', [decOpt('Amount')]),
      { kind: 'addLink', entity: ent('payment_application'), label: 'Payment', target: ent('payment'), required: true },
      { kind: 'addLink', entity: ent('payment_application'), label: 'Invoice', target: ent('invoice'), required: true },
      { kind: 'declareOpenItem', entity: ent('payment'), direction: 'receivable', side: 'credit', counterparty: rel('payment_customer'), currencyField: fld('payment_currency'), numberField: fld('payment_number'), subtotalField: fld('payment_subtotal'), totalField: fld('payment_total'), appliedField: fld('payment_applied'), balanceField: fld('payment_balance'), amountField: fld('payment_amount'),
        states: { draft: `${NS}:state.custom_payment_draft`, open: `${NS}:state.custom_payment_open`, partiallySettled: `${NS}:state.custom_payment_partially_settled`, settled: `${NS}:state.custom_payment_settled`, void: `${NS}:state.custom_payment_void` }, issue: `${NS}:transition.custom_payment_issue`, void: `${NS}:transition.custom_payment_void`, numbering: { prefix: 'PAY' } },
      { kind: 'declareOpenItemApplication', entity: ent('payment_application'), source: rel('payment_application_payment'), target: rel('payment_application_invoice'), amountField: fld('payment_application_amount') },
    ] }) },
  // ======== 8. Maintenance plans, reminders, reviews, messages ========
  { id: 'H41 Maintenance plan record type: customer, appliance, every N months, next visit date', kind: 'addRecordType + addLink', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Maintenance plan', [{ label: 'Months between visits', type: 'number' }, { label: 'Next visit', type: 'date' }, { label: 'Active', type: 'yesNo' }]),
      { kind: 'addLink', entity: ent('maintenance_plan'), label: 'Customer', target: PARTY, required: true },
      { kind: 'addLink', entity: ent('maintenance_plan'), label: 'Appliance', target: ent('appliance'), required: false },
    ] }) },
  { id: 'H42 the plan creates the next visit on its date, by itself (a repeating schedule that raises a Job)', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareRecurrence".',
    build: () => ({ kind: 'declareRecurrence', entity: ent('maintenance_plan'), target: ent('job'), every: { months: 12 } }) },
  { id: 'H44 a message template per message type (booked, on the way, estimate ready, completed, review) with the customer\'s preferred channel', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "declareCustomerMessage".',
    build: () => ({ kind: 'declareCustomerMessage', entity: ent('job'), messageType: 'onTheWay', channel: 'sms' }) },
  // ======== 9. Totals, lists, reading across ========
  { id: 'H45 actual hours on the Job from the clock-in time entries', kind: 'none exists', drafter: false, expect: 'unsupported', text: 'This version does not support patch kind "addActualHoursTotal".',
    build: () => ({ kind: 'addActualHoursTotal', entity: ent('job') }) },
  { id: 'H46 the customer\'s open jobs and unpaid invoice total shown on the customer (a total on the built-in party over the Jobs that link to it)', kind: 'addDerivedValue (total)', drafter: true, expect: 'accepted', text: '', keep: false, compile: 'A record and the lines it totals have the same company ownership.',
    build: () => total(PARTY, { kind: 'total', label: 'Job count', relationId: rel('job_customer'), operator: 'count' }) },
];

const refusalText = (r: { code: string; message: string }) =>
  `${r.code}: ${r.message}`;

function run(
  step: Step,
  authored: Authored,
  chain: readonly CustomizationPatch[],
) {
  let input: unknown;
  try {
    input = step.build(authored, chain);
  } catch (error) {
    // A drafter helper that refuses in words is a refusal at the owner's screen.
    return { outcome: 'refused' as Outcome, text: (error as Error).message };
  }
  const parsed = parseCustomizationPatch(input);
  if (parsed.status === 'unsupported')
    return { outcome: 'unsupported' as Outcome, text: parsed.message };
  if (parsed.status === 'invalid')
    return { outcome: 'invalid' as Outcome, text: parsed.issues.join(' | ') };
  const applied = applyCustomizationPatches(
    base,
    [...chain, parsed.patch],
    undefined,
    true,
  );
  if (applied.status === 'applied')
    return {
      outcome: 'accepted' as Outcome,
      text: '',
      next: applied.authored as Authored,
      patch: parsed.patch,
    };
  if (applied.status === 'refused')
    return { outcome: 'refused' as Outcome, text: refusalText(applied) };
  return { outcome: 'unsupported' as Outcome, text: applied.message };
}

test('a handyman / appliance repair business, built step by step through Customize', async (t) => {
  let authored: Authored = base;
  const chain: CustomizationPatch[] = [];
  for (const step of STEPS) {
    const idKey = step.id.split(' ')[0]!;
    if ((process.env.HANDY_SKIP ?? '').split(',').includes(idKey)) continue;
    await t.test(step.id, () => {
      const result = run(step, authored, chain);
      if (process.env.HANDY_DUMP)
        appendFileSync(
          process.env.HANDY_DUMP,
          `#### ${step.id}\n   ${result.outcome} | ${result.text}\n`,
        );
      if (process.env.HANDY_DUMP && step.text === 'DUMMY') return;
      assert.equal(
        result.outcome,
        step.expect,
        `${step.id}: expected ${step.expect}, got ${result.outcome} (${result.text})`,
      );
      assert.equal(result.text, step.text, `${step.id}: refusal text changed`);
      const kind = step.kind.startsWith('none exists')
        ? ''
        : step.kind.split(/[ (]/u)[0]!;
      assert.equal(
        kind !== '' && isDrafterKind(kind),
        step.registered ?? step.drafter,
        `${step.id}: drafter coverage of ${kind || 'a missing kind'} changed`,
      );
      let compileFailed = false;
      if (result.outcome === 'accepted' && step.compile) {
        const got = compileHere([...chain, result.patch!]);
        if (process.env.HANDY_DUMP)
          appendFileSync(
            process.env.HANDY_DUMP,
            `   compile: ${got.slice(0, 600)}\n`,
          );
        compileFailed = got !== 'compiled';
        if (step.compile === 'compiled') assert.equal(got, 'compiled', step.id);
        else
          assert.ok(
            got.includes(step.compile),
            `${step.id}: ${got.slice(0, 600)}`,
          );
      }
      if (
        result.outcome === 'accepted' &&
        step.keep !== false &&
        !compileFailed
      ) {
        authored = result.next!;
        chain.push(result.patch!);
      }
    });
  }
  await t.test(
    'H15 why: the Job list shows 16 columns (the cap), and the Technician link, made after the others, is not one of them',
    () => {
      const surface = (authored.surfaces as Authored[]).find(
        (x) => x.surfaceId === `${NS}:surface.custom_job_list`,
      );
      const columns = ((surface?.list as Authored).columns as Authored[]).map(
        (c) => c.field,
      );
      assert.equal(columns.length, 16, 'LIST_COLUMN_DISPLAY_LIMIT');
      assert.ok(!columns.includes(rel('job_technician')));
    },
  );
  await t.test(
    'H43 reminders and review requests: the AI drafter can write a workflow (date and move triggers) but no member of the vocabulary sends a message',
    () => {
      assert.ok(isDrafterKind('saveWorkflow'));
      const sends = CUSTOMIZATION_PATCH_KINDS.filter((kind) =>
        /message|notif|sms|email|remind|review|send/iu.test(kind),
      );
      assert.deepEqual(
        sends,
        [],
        'a member that sends a customer message now exists: re-run H43/H44',
      );
      assert.ok(base.workflows === undefined || Array.isArray(base.workflows));
    },
  );
  await t.test('everything accepted compiles together (in process)', () => {
    assert.equal(compileHere(chain), 'compiled');
  });
});
