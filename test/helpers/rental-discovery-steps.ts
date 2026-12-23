/**
 * The steps of `rental-customize-discovery.test.ts`, moved here unchanged so
 * test/postgres/combined-business-*.test.ts can compose them (COMBINED-BUSINESS-1).
 * The record and its assertions stay in that test file.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { applyOne } from '../../packages/customization/src/apply.js';
import { draftTimeEntries } from '../../packages/customization/src/time-clock.js';
import { draftWorkLog } from '../../packages/customization/src/work-log.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  calendarTargets,
  consentAmendMembers,
  consentRevisionPlan,
  customizationTargets,
  draftBookableResource,
  draftBookingClass,
  draftLineStock,
  draftLinkedStep,
  draftRatePlanBinding,
  draftDocumentGeneration,
  draftBookingSet,
  draftBookingSlot,
  draftBookingStates,
  draftCalendarRevision,
  draftResourceBlock,
  draftResourceRowsRevision,
  draftSignatureSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

export const NS = 'northstar.app';
export const ent = (local: string) => `${NS}:entity.custom_${local}`;
export const fld = (local: string) => `${NS}:field.custom_${local}`;
export const rel = (local: string) => `${NS}:relation.custom_${local}`;
export const PARTY = `${NS}:entity.party`;
export const authoredPath = resolve('apps/web/release/app.authored.json');
export const base = JSON.parse(readFileSync(authoredPath, 'utf8')) as Record<
  string,
  unknown
>;
export const tip = parseCompiledApplication(
  readCompiledRelease(resolve('apps/web/release/app.compiled')) as unknown,
).application;
export const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  'northstar.app:package.application',
);

export type Outcome = 'accepted' | 'refused' | 'invalid' | 'unsupported';
export type Authored = Record<string, unknown>;
export interface Step {
  /** Walkthrough step. */
  readonly id: string;
  /** The patch kind used, or 'none exists'. */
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
}

export const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
} as const;
export const textName = {
  label: 'Name',
  type: 'text',
  required: true,
} as const;
export const record = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [textName, ...fields],
});
export const ratePlan = {
  schemaVersion: 'v6',
  id: 'unit-rental',
  version: '1',
  currency: 'CAD',
  serviceUnit: 'unit',
  schedule: { kind: 'fixedDays', days: 7 },
  slots: [{ kind: 'money', id: 'daily', currency: 'CAD', scale: 2 }],
  components: [
    {
      id: 'time',
      kind: 'time',
      base: 'serviceInterval',
      stage: 'beforeMinimum',
      taxClassification: 'standard',
      rates: { day: 'daily' },
    },
  ],
};
// BILLING-BINDINGS 1a: the plan billed on the order's customer, currency and
// agreed start and end (the interval source; booking possession is S17).
export const bindOrder = (extra: Record<string, unknown> = {}) => ({
  kind: 'bindRatePlan',
  schemaVersion: 'v6',
  plan: { id: 'unit-rental', version: '1' },
  billedType: ent('rental_order'),
  roles: {
    customer: rel('rental_order_customer'),
    currency: fld('rental_order_currency'),
    start: fld('rental_order_start'),
    end: fld('rental_order_end'),
    zone: 'America/Edmonton',
  },
  source: { kind: 'agreedInterval' },
  ...extra,
});
/** CUSTOMIZE-FORMS-1: the binding drafted from the listed catalog, byte-equal to the typed one. */
export const listedBinding = (a: Authored, typed: Record<string, unknown>) => {
  const choice: Record<string, unknown> = { ...typed };
  delete choice.schemaVersion;
  // Worked out from the booking limit (S13b), never typed.
  delete choice.stages;
  const drafted = draftRatePlanBinding(
    customizationTargets(normalizeApplicationPackage(a) as never)
      .ratePlanBindings!,
    choice,
  );
  assert.equal(JSON.stringify(drafted), JSON.stringify(typed));
  return drafted;
};
/** CUSTOMIZE-FORMS-2: the button drafted from the listed catalog, byte-equal to the typed one. */
export const listedGeneration = (
  a: Authored,
  typed: Record<string, unknown>,
) => {
  const target = typed.target as Record<string, unknown>;
  const drafted = draftDocumentGeneration(
    customizationTargets(normalizeApplicationPackage(a) as never)
      .documentGenerations ?? [],
    {
      kind: 'declareDocumentGeneration',
      label: typed.label,
      raiseFrom: typed.source,
      creates: target.entity,
      backLink: target.backLink,
      copy: target.header,
    },
  );
  assert.equal(
    JSON.stringify(drafted),
    JSON.stringify(CustomizationPatchSchema.parse(typed)),
  );
  return drafted;
};
/** CUSTOMIZE-FORMS-1: a line-stock or linked-step member drafted from the listed catalog, byte-equal to the typed one. */
export const listed = (a: Authored, typed: Record<string, unknown>) => {
  const targets = customizationTargets(a as never);
  const drafted =
    typed.kind === 'addLinkedStep'
      ? draftLinkedStep(targets.linkedSteps ?? [], typed)
      : draftLineStock(targets.lineStock ?? [], {
          kind: typed.kind,
          lineTable: typed.lines,
          noun: typed.noun,
          item: typed.item,
          quantity: typed.quantity,
          location: typed.location,
        });
  assert.equal(JSON.stringify(drafted), JSON.stringify(typed));
  return drafted;
};
export const invoiceState = (s: string) => `${NS}:state.custom_invoice_${s}`;
export const orderList = `${NS}:surface.custom_rental_order_list`;
export const orderColumn = (s: string) =>
  `${NS}:list_column.custom_rental_order_list_${s}`;
export const linkBase = {
  kind: 'declareCustomerLink',
  schemaVersion: 'northstar.customer-link/v1',
  definitionId: `${NS}:customer_link.custom_quote`,
  label: 'Quote',
  entityId: ent('rental_order'),
  contactRelationId: rel('rental_order_customer'),
  maximumLifetimeHours: 24,
};
export const linkPurpose = {
  templateId: `${NS}:template.custom_rental_quote`,
  revisionId: `${NS}:revision.custom_rental_quote_1`,
  disclosedFieldIds: [fld('rental_order_name')],
  includeCompanyName: true,
};
export const viewFilter = (
  label: string,
  filters: readonly (
    { field: string; value: string } | { field: string; viewer: 'linkedRecord' }
  )[],
) => ({
  kind: 'saveListView',
  surface: orderList,
  label,
  columns: [
    orderColumn('name'),
    orderColumn('custom_rental_order_start'),
    `${NS}:column.custom_rental_order-status`,
  ],
  sort: [],
  filters,
});
/** The rental order's lifecycle state field (derived from its state machine). */
export const stateFieldOf = (a: Authored) => {
  const machine = (a.stateMachines as Authored[]).find(
    (m) => (m.entity as Authored).targetId === ent('rental_order'),
  )!;
  return `${NS}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
};
export const booking = (resource: string, member: string) => (a: Authored) =>
  draftBookingClass(customizationTargets(a as never).bookingClasses!, {
    kind: 'declareBookingClass',
    bookingClass: {
      action: 'declare',
      resource: { entityId: resource },
      member: { entityId: member },
      owner: { entityId: ent('rental_order') },
    },
  });

// prettier-ignore
export const STEPS: readonly Step[] = [
  // ---- 1. Customer (party), site and contact -----------------------------
  { id: 'S01 customer billing terms (party field)', kind: 'addField', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addField', entity: PARTY, field: { label: 'Billing terms', type: 'text' } }) },
  { id: 'S02 customer address (party)', kind: 'addAddressField', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addAddressField', schemaVersion: 'v6', entity: PARTY, fieldId: fld('party_billing_address'), label: 'Billing address', required: false }) },
  { id: 'S03 site record type with its customer, contact and address, created together', kind: 'addRecordType + addLink + addAddressField', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      { kind: 'addRecordType', label: 'Site', companyOwnership: 'tenantShared', fields: [textName, { label: 'Access notes', type: 'longText' }] },
      { kind: 'addLink', entity: ent('site'), label: 'Customer', target: PARTY, required: true },
      { kind: 'addLink', entity: ent('site'), label: 'Site contact', target: PARTY, required: false },
      { kind: 'addAddressField', schemaVersion: 'v6', entity: ent('site'), fieldId: fld('site_address'), label: 'Address', required: false },
    ] }) },
  { id: 'S04 a link added to a record type that is already published (owner forgot one)', kind: 'addLink', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addLink', entity: ent('site'), label: 'Billing contact', target: PARTY, required: false }) },
  // ---- 2. Equipment, truck, technician ------------------------------------
  { id: 'S05 equipment type, equipment unit, truck, crew', kind: 'addRecordType', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Equipment type', []),
      record('Equipment', [{ label: 'Serial', type: 'text' }, { label: 'Status', type: 'choice', required: true, options: ['Ready', 'Out', 'Down'] }]),
      record('Truck', [{ label: 'Plate', type: 'text' }]),
      record('Crew', []),
      { kind: 'addLink', entity: ent('equipment'), label: 'Equipment type', target: ent('equipment_type'), required: false },
    ] }) },
  // ---- 3. Rental order / job ----------------------------------------------
  { id: 'S07 rental order record type (+ requested start/end)', kind: 'addRecordType + addDateTimeField + addLink', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Rental order', [
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Delivery notes', type: 'longText' },
        { label: 'Deposit', ...money },
      ]),
      { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: ent('rental_order') }, fieldId: fld('rental_order_start'), label: 'Start', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
      { kind: 'addDateTimeField', schemaVersion: 'northstar.date-time-field/v1', target: { kind: 'tenantRecordType', recordTypeId: ent('rental_order') }, fieldId: fld('rental_order_end'), label: 'End', required: false, zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' } },
      { kind: 'addLink', entity: ent('rental_order'), label: 'Customer', target: PARTY, required: true, recipientScope: 'tenantShared' },
      { kind: 'addLink', entity: ent('rental_order'), label: 'Site', target: ent('site'), required: false },
      { kind: 'addLink', entity: ent('rental_order'), label: 'Technician', target: PARTY, required: false },
    ] }) },
  { id: 'S08 lifecycle Quote -> Sent -> Accepted / Declined -> Reserved -> Out -> Returned -> Invoiced', kind: 'declareLifecycle', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'declareLifecycle', entity: ent('rental_order'), initial: 'Quote',
      states: ['Quote', 'Sent', 'Accepted', 'Declined', 'Reserved', 'Out', 'Returned', 'Invoiced'].map((label) => ({ label })),
      transitions: [['Approve', 'Quote', 'Sent'], ['Accept', 'Sent', 'Accepted'], ['Decline', 'Sent', 'Declined'], ['Reserve', 'Accepted', 'Reserved'], ['Send out', 'Reserved', 'Out'], ['Return', 'Out', 'Returned'], ['Invoice', 'Returned', 'Invoiced']].map(([label, from, to]) => ({ label, from, to })) }) },
  { id: 'S09 order lines', kind: 'addLineTable', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addLineTable', entity: ent('rental_order'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Quantity', type: 'number' }] }) },
  { id: 'S10 staff approval of the quote', kind: 'requireApproval', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'requireApproval', entity: ent('rental_order'), action: 'Approve' }) },
  // ---- 4. Booking ----------------------------------------------------------
  { id: 'S11 equipment units as a bookable class for the order', kind: 'declareBookingClass', drafter: true, expect: 'accepted', text: '',
    build: booking(ent('equipment_type'), ent('equipment')) },
  { id: 'S12 technicians (party Worker) as a bookable class', kind: 'declareBookingClass', drafter: true, expect: 'accepted', text: '',
    build: booking(ent('crew'), PARTY) },
  // BOOKING-SLOT-2: the rental order books one unit, tracked (hand-over and
  // return), and a unit marked Down cannot be held through it. A block offers
  // only a required choice field, so Status is required in S06.
  { id: 'S12b a unit marked Down cannot be booked (declareResourceBlock on the equipment) - BOOKING-SLOT-2', kind: 'declareResourceBlock (with declareBookableResource + declareBookingSlot tracked)', drafter: true, expect: 'accepted', text: '',
    build: (a) => {
      const targets = customizationTargets(a as never);
      const resource = draftBookableResource(targets.bookableResources!, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: ent('equipment') } });
      const slot = draftBookingSlot(targets.bookableResources!, targets.bookingOwners!, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('rental_order'), resourceEntityId: ent('equipment'), role: 'unit', roleLabel: 'Unit', fulfilment: 'tracked', maxBackdateDays: 1 } }, [resource]);
      const withSlot = structuredClone(a) as Authored;
      for (const [patch, previous] of [[resource, []], [slot, [resource]]] as const)
        assert.equal(applyOne(withSlot as never, patch as never, previous as never), null);
      const block = draftResourceBlock(customizationTargets(withSlot as never).bookingRules!, { kind: 'declareResourceBlock', resourceBlock: { action: 'declare', resourceEntity: ent('equipment'), fieldId: fld('equipment_status'), values: [`${NS}:option.custom_equipment_status_down`] } });
      return { kind: 'changeSet', patches: [resource, slot, block] };
    } },
  { id: 'S13 named-unit booking slot (unit / truck / technician diaries) - BOOKING-SLOT-1', kind: 'declareBookableResource + declareBookingSlot', drafter: true, expect: 'accepted', text: '',
    build: (a) => {
      const targets = customizationTargets(a as never);
      const resource = draftBookableResource(targets.bookableResources!, { kind: 'declareBookableResource', bookableResource: { action: 'declare', entityId: ent('truck') } });
      const slot = draftBookingSlot(targets.bookableResources!, targets.bookingOwners!, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('rental_order'), resourceEntityId: ent('truck'), role: 'truck', roleLabel: 'Truck' } }, [resource]);
      return { kind: 'changeSet', patches: [resource, slot] };
    } },
  // BOOKING-SLOT-UI-3 (owner rule 2026-12-06): the business decides when booking
  // happens; a rental books only at contract (the signed order is Reserved),
  // never at quote. Hold, Confirm and Change hours of every role the order
  // books (the Unit, the Truck, and the Equipment type and Crew class roles:
  // fix round 1) are limited to Reserved; Cancel is always allowed.
  { id: 'S13b rental books only at contract: Unit, Truck and the class roles limited to Reserved (limitBookingStates) - BOOKING-SLOT-UI-3', kind: 'limitBookingStates', drafter: true, expect: 'accepted', text: '',
    build: (a) => {
      const offers = customizationTargets(a as never).bookingStates!.filter((t) => t.ownerEntity === ent('rental_order'));
      assert.deepEqual(offers.map((t) => t.roleLabel).sort(), ['Crew', 'Equipment type', 'Truck', 'Unit']);
      const limit = (slotId: string) => draftBookingStates(offers, { kind: 'limitBookingStates', bookingStates: { action: 'limit', slotId, states: ['Reserved'] } })[0]!;
      return { kind: 'changeSet', patches: offers.map((t) => limit(t.slotId)) };
    } },
  // X17-S4b1: a set of scheduled roles is accepted (the order's truck and a
  // second, escort truck, with the calendar that shows them); the tracked
  // Unit cannot join a set (owner ruling, H18). A probe: S31 builds its own.
  { id: 'S14 exact set X17: scheduled roles together (truck + escort truck); a tracked unit refused - X17-S4B1', kind: 'declareBookingSet (with declareBookingSlot + addCalendarResourceRowsRevision)', drafter: true, expect: 'accepted', text: '', keep: false,
    build: (a, chain) => {
      const targets = customizationTargets(a as never);
      const escort = draftBookingSlot(targets.bookableResources!, targets.bookingOwners!, { kind: 'declareBookingSlot', bookingSlot: { action: 'declare', ownerEntityId: ent('rental_order'), resourceEntityId: ent('truck'), role: 'escort', roleLabel: 'Escort truck' } });
      const slot = (role: string) => `${NS}:slot.custom_rental_order_${role}`;
      const after = (patches: CustomizationPatch[]) => {
        const r = applyCustomizationPatches(base, [...chain, ...patches]);
        assert.equal(r.status, 'applied', JSON.stringify(r).slice(0, 300));
        return (r as { authored: Authored }).authored;
      };
      const rows = draftResourceRowsRevision(after([escort]), { kind: 'addCalendarResourceRowsRevision', label: 'Truck day', entity: ent('rental_order'), slotIds: [slot('truck'), slot('escort')] });
      const viewed = after([escort, rows]);
      assert.throws(() => draftBookingSet(viewed, { kind: 'declareBookingSet', bookingSet: { action: 'declare', ownerEntityId: ent('rental_order'), setKey: 'kit', setLabel: 'Kit', slotIds: [slot('unit'), slot('truck')] } }), /A booking set can include only scheduled roles for now; Unit is handed over and returned, so book it on its own\./u);
      const set = draftBookingSet(viewed, { kind: 'declareBookingSet', bookingSet: { action: 'declare', ownerEntityId: ent('rental_order'), setKey: 'trucks', setLabel: 'Trucks', slotIds: [slot('truck'), slot('escort')] } });
      return { kind: 'changeSet', patches: [escort, rows, set] };
    } },
  { id: 'S15 link a worker account to the technician (X6 staff link)', kind: 'none exists', drafter: false, expect: 'unsupported',
    text: 'This version does not support patch kind "declareStaffLink".',
    build: () => ({ kind: 'declareStaffLink', target: PARTY }) },
  // ---- 5. Pricing, billing, receivable ------------------------------------
  { id: 'S16 rate plan (structure only)', kind: 'addRatePlanVersion', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan }) },
  // BILLING-BINDINGS 1b: the plan bills the tracked Unit role S12b declared,
  // from the hand-over to its return (one booking per order). Not
  // kept: S18 and S22 bind the interval plan on the same record type (R3).
  { id: 'S17 rate plan billed from booking possession (bindRatePlan bookingPossession on the tracked Unit role) - BILLING-BINDINGS 1b', kind: 'bindRatePlan (bookingPossession, with addRatePlanVersion)', drafter: true, expect: 'accepted', text: '', keep: false,
    build: () => ({ kind: 'changeSet', patches: [
      { kind: 'addRatePlanVersion', schemaVersion: 'v6', ratePlan: { ...ratePlan, id: 'unit-possession', serviceUnit: 'each' } },
      bindOrder({ plan: { id: 'unit-possession', version: '1' }, source: { kind: 'bookingPossession', slotId: `${NS}:slot.custom_rental_order_unit` } }),
    ] }) },
  // CUSTOMIZE-FORMS-1: S18 and S22 are drafted from the shared catalog (the
  // screen form and the AI drafter), not typed: the same bytes as bindOrder.
  { id: 'S18 quote of the rate plan over the agreed start and end (bindRatePlan, quote only)', kind: 'bindRatePlan', drafter: true, expect: 'accepted', text: '', keep: false,
    build: (a) => listedBinding(a, bindOrder()) },
  { id: 'S19 invoice record type, lines, customer link, lifecycle', kind: 'addRecordType + addLineTable + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Invoice', [
        { label: 'Currency', type: 'currency', required: true }, { label: 'Number', type: 'text' }, { label: 'Document date', type: 'date' },
        ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({ label, ...money })),
      ]),
      { kind: 'declareLifecycle', entity: ent('invoice'), initial: 'Draft', states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })), transitions: [{ label: 'Issue', from: 'Draft', to: 'Open' }, { label: 'Void', from: 'Open', to: 'Void' }] },
      { kind: 'addLineTable', entity: ent('invoice'), label: 'Lines', fields: [{ label: 'Item', type: 'text' }, { label: 'Amount', ...money }] },
      { kind: 'addLink', entity: ent('invoice'), label: 'Customer', target: PARTY, required: true },
    ] }) },
  { id: 'S20 invoice is a receivable open item', kind: 'declareOpenItem', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'declareOpenItem', entity: ent('invoice'), direction: 'receivable', side: 'debit', counterparty: rel('invoice_customer'), currencyField: fld('invoice_currency'), numberField: fld('invoice_number'), documentDateField: fld('invoice_document_date'), subtotalField: fld('invoice_subtotal'), totalField: fld('invoice_total'), appliedField: fld('invoice_applied'), balanceField: fld('invoice_balance'), lines: { relation: rel('invoice_lines_parent'), amountField: fld('invoice_lines_amount') }, states: { draft: invoiceState('draft'), open: invoiceState('open'), partiallySettled: invoiceState('partially_settled'), settled: invoiceState('settled'), void: invoiceState('void') }, issue: `${NS}:transition.custom_invoice_issue`, void: `${NS}:transition.custom_invoice_void`, numbering: { prefix: 'INV' } }) },
  { id: 'S21 open item posts to the ledger', kind: 'declareOpenItemPosting', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'declareOpenItemPosting', entity: ent('invoice'), defaultRoleId: 'northstar.ledger:role.revenue', allowedRoleIds: ['northstar.ledger:role.revenue'], lineChoosesAccount: false }) },
  { id: 'S22 "Generate charges" drafting invoice lines from the rate plan (bindRatePlan with drafts)', kind: 'bindRatePlan', drafter: true, expect: 'accepted', text: '', keep: false,
    build: (a) => listedBinding(a, bindOrder({ drafts: { documentType: ent('invoice') },
      // BOOKED-STAGES-1: S13b books only when Reserved, so an order is charged there and in the stages after it.
      stages: { stateField: `${NS}:derived_state_field.machine.custom_rental_order`, states: ['reserved', 'out', 'returned', 'invoiced'].map((state) => `${NS}:state.custom_rental_order_${state}`) } })) },
  // ---- 6. Customer links, documents, signature ----------------------------
  { id: 'S23 quote document template', kind: 'addDocumentTemplateRevision', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addDocumentTemplateRevision', schemaVersion: 'northstar.document-template-revision/v1', templateId: linkPurpose.templateId, revisionId: linkPurpose.revisionId, previousRevisionId: null, entityId: ent('rental_order'), label: 'Rental quote', documentKind: 'quote', headerQueryId: `${NS}:query.custom_rental_order_get`, identityFieldId: fld('rental_order_name'), currencyFieldId: null, format: { locale: 'en-CA', timeZone: 'America/Edmonton', currency: 'CAD', dateStyle: 'medium', numberGrouping: true, pageSize: 'LETTER' }, layout: [{ kind: 'heading', text: 'Quote' }, { kind: 'field', label: 'Name', fieldId: fld('rental_order_name') }], pageNumbers: true }) },
  { id: 'S24 customer view link on the quote', kind: 'declareCustomerLink (view)', drafter: true, expect: 'accepted', text: '',
    build: () => ({ ...linkBase, purpose: { kind: 'view', ...linkPurpose } }) },
  { id: 'S25 customer DECIDE link on the quote (approve / decline) - X14 slice 3', kind: 'declareCustomerLink (decide)', drafter: false, registered: true, expect: 'accepted',
    // WALKTHROUGH-SETUP-1: the customer has its own step (Sent -> Accepted / Declined), no approval block on it.
    text: '',
    build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_quote_decide`, purpose: { kind: 'decide', ...linkPurpose, approveOperationId: `${NS}:operation.custom_rental_order_action_accept`, declineOperationId: `${NS}:operation.custom_rental_order_action_decline` } }) },
  { id: 'S26 upload field + proof-of-delivery categories (staff and customer-visible, S27a)', kind: 'addDocumentField + addUploadCategory', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      { kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'files', entityId: ent('rental_order'), fieldId: fld('rental_order_pod'), label: 'Proof of delivery', maxCount: 10, required: false, allowedCategoryIds: [`${NS}:category.custom_pod`, `${NS}:category.custom_pod_customer`] },
      { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${NS}:category.custom_pod`, entityId: ent('rental_order'), fieldId: fld('rental_order_pod'), label: 'Proof of delivery', contentTypes: ['image/jpeg', 'application/pdf'], maxBytes: 5000000, maxCount: 5, required: false, retentionClass: `${NS}:retention.standard`, visibility: 'internal', documentExpiryDate: null },
      { kind: 'addUploadCategory', schemaVersion: 'northstar.document-category/v1', categoryId: `${NS}:category.custom_pod_customer`, entityId: ent('rental_order'), fieldId: fld('rental_order_pod'), label: 'Customer photo', contentTypes: ['image/jpeg'], maxBytes: 5000000, maxCount: 5, required: false, retentionClass: `${NS}:retention.standard`, visibility: 'customer', documentExpiryDate: null },
    ] }) },
  { id: 'S27 customer uploads the POD / delivery request through a link - X14 slice 2', kind: 'declareCustomerLink (submitFiles)', drafter: false, registered: true, expect: 'accepted',
    // WALKTHROUGH-SETUP-1: kept; S27a's customer category is already on the field.
    text: '',
    build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_pod_upload`, purpose: { kind: 'submitFiles', fieldId: fld('rental_order_pod'), categoryIds: [`${NS}:category.custom_pod_customer`] } }) },
  // X14-SIGN-4A1 admits the sign purpose; a sign link still names its signature
  // slot and signer position (the slot itself is declared by SIGN-SLOT-CUSTOMIZE).
  { id: 'S28 sign link with no slot named (a sign link must name its signature slot and signer position)', kind: 'declareCustomerLink (sign)', drafter: false, registered: true, expect: 'invalid',
    text: 'purpose.fieldId: Invalid input: expected string, received undefined | purpose.position: Invalid input: expected number, received undefined',
    build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_contract_sign`, purpose: { kind: 'sign', ...linkPurpose } }) },
  // X14-SIGN-4A1: the slot carries its own consent words (no separate consent member).
  // SIGN-SLOT-CUSTOMIZE-S3: the Customize screen (Ask a contact to sign) and the
  // drafter (addDocumentField with type "signature") build it; S29c is the screen's change.
  { id: 'S29 contract signature slot with its consent words (addDocumentField type signature)', kind: 'addDocumentField (signature)', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'addDocumentField', schemaVersion: 'northstar.document-field/v1', type: 'signature', entityId: ent('rental_order'), fieldId: fld('rental_order_contract_signature'), label: 'Customer signature',
      source: { kind: 'template', templateId: linkPurpose.templateId },
      consent: { consentId: `${NS}:consent.custom_rental_order`, revision: 1, locale: 'en-CA', title: 'Rental contract consent', text: 'By typing my name and pressing Sign I agree to the attached rental contract.' },
      order: 'sequential',
      signers: [{ position: 1, roleId: `${NS}:signer.custom_rental_order`, label: 'Customer', party: { kind: 'contact', relationId: rel('rental_order_customer') }, capacityLabel: 'Authorized representative' }],
      completion: { kind: 'none' } }) },
  { id: 'S29b customer e-signs the contract through a link (declareCustomerLink sign, the screen form offers it once a slot exists)', kind: 'declareCustomerLink (sign)', drafter: false, registered: true, expect: 'accepted', text: '',
    build: () => ({ ...linkBase, definitionId: `${NS}:customer_link.custom_contract_sign`, purpose: { kind: 'sign', ...linkPurpose, fieldId: fld('rental_order_contract_signature'), position: 1 } }) },
  // SIGN-SLOT-CUSTOMIZE-S3: the screen's change, slot and sign link together; the
  // server picks the consent revision (1 on a fresh tenant). A probe: S29 is the kept slot.
  { id: 'S29c a second slot and its sign link from the Customize screen - SIGN-SLOT-CUSTOMIZE-S3', kind: 'addDocumentField (signature) + declareCustomerLink (sign)', drafter: true, expect: 'accepted', text: '', keep: false,
    build: (a) => {
      const normalized = normalizeApplicationPackage(a);
      const targets = customizationTargets(normalized as never);
      return draftSignatureSlot(normalized as never, targets.signatureTargets ?? [], targets.customerLinkTargets ?? [], { kind: 'addSignatureSlot', entityId: ent('rental_order'), revisionId: linkPurpose.revisionId, contactRelationId: linkBase.contactRelationId, label: 'Guarantor signature', consentText: 'By typing my name and pressing Sign I guarantee the attached rental terms and rates.' }, 1);
    } },
  // The consent is the slot's own; a change of words is a new revision (screen form and drafter).
  // A probe, like S29c: the chain stays main's length, since every later compile replays it
  // and the BILLING-BINDINGS probe runs near the sandbox's 90 s limit on CI.
  { id: 'S29d consent words changed later - SIGN-SLOT-CUSTOMIZE-S3', kind: 'amendSignatureConsent', drafter: true, expect: 'accepted', text: '', keep: false,
    build: (a) => {
      const slot = (customizationTargets(normalizeApplicationPackage(a) as never).signatureSlots ?? []).find((s) => s.label === 'Customer signature')!;
      return consentAmendMembers(slot.fieldId, slot.revision, consentRevisionPlan(slot.revision, 0)!, { locale: slot.locale, title: slot.consentTitle, text: 'By typing my name and pressing Sign I agree to the attached rental contract and damage waiver.' })[0];
    } },
  // ---- 7. Views ------------------------------------------------------------
  { id: 'S30 dispatch calendar, one dated point per job', kind: 'addCalendarViewRevision', drafter: true, expect: 'accepted', text: '',
    build: (a) => {
      const target = calendarTargets(a as never).find((c) => c.frame.entityId === ent('rental_order'))!;
      return draftCalendarRevision(target, 'Dispatch', { startFieldId: fld('rental_order_start'), axis: { kind: 'companyBusinessCalendar' }, factFieldIds: [] } as never);
    } },
  // X17-S4a: a row per resource from the order's declared roles (Equipment,
  // Truck), agreed hours on the business calendar. Kept: later steps build on it.
  { id: 'S31 dispatch calendar with a row per resource - X17-S4a', kind: 'addCalendarResourceRowsRevision', drafter: true, expect: 'accepted', text: '',
    build: (a) => draftResourceRowsRevision(a as never, { kind: 'addCalendarResourceRowsRevision', label: 'Dispatch rows', entity: ent('rental_order') }) },
  // LIST-FILTERS-1: S32 and S33 are accepted. "Mine" goes through a link to the
  // workers (Party), here the Technician link; the status is pinned by its label.
  { id: 'S32 "My jobs" list: filter to the viewer through the Technician link', kind: 'saveListView', drafter: true, expect: 'accepted', text: '',
    build: () => viewFilter('My jobs', [{ field: rel('rental_order_technician'), viewer: 'linkedRecord' }]) },
  { id: 'S32b "My jobs" through a link to something other than the workers (Site) is refused', kind: 'saveListView', drafter: true, expect: 'refused',
    text: "CUSTOMIZE_LIST_VIEW_INVALID: Only a link to your workers can mean 'mine'. Site is not one.",
    build: () => viewFilter('Site jobs', [{ field: rel('rental_order_site'), viewer: 'linkedRecord' }]) },
  { id: 'S33 "On rent" list: status is Out', kind: 'saveListView', drafter: true, expect: 'accepted', text: '',
    build: (a) => viewFilter('On rent', [{ field: stateFieldOf(a), value: 'Out' }]) },
  { id: 'S33b a status that the lifecycle does not have is refused, with the ones it has', kind: 'saveListView', drafter: true, expect: 'refused',
    text: "CUSTOMIZE_LIST_VIEW_INVALID: 'Lost' is not a status of Rental order. Choose one of: Quote, Sent, Accepted, Declined, Reserved, Out, Returned, Invoiced.",
    build: (a) => viewFilter('Lost', [{ field: stateFieldOf(a), value: 'Lost' }]) },
  // RUNNING-CHARGE-2: built as `chargeSoFar` on a saved view. Here the order
  // is priced by no rule yet, so it is refused in words; the accepted column
  // is proved in test/unit/charge-so-far.test.ts and on PostgreSQL.
  { id: 'S34 a charge so far column on a list nothing bills yet is refused, with the way out', kind: 'saveListView', drafter: true, expect: 'refused',
    text: "CUSTOMIZE_LIST_VIEW_INVALID: Nothing bills this list's record type yet. Add a price rule that drafts onto an invoice first.",
    build: (a) => ({ ...viewFilter('Charges on rent', [{ field: stateFieldOf(a), value: 'Out' }]), chargeSoFar: true }) },
  // ---- 8. Return inspection and repair ------------------------------------
  { id: 'S35 return inspection and repair order record types', kind: 'addRecordType + addLink + addLineTable', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Return inspection', [{ label: 'Currency', type: 'currency', required: true }, { label: 'Damage found', type: 'yesNo' }, { label: 'Notes', type: 'longText' }]),
      { kind: 'addLink', entity: ent('return_inspection'), label: 'Rental order', target: ent('rental_order'), required: true },
      // Links are chosen at creation. A raised repair must already know who
      // to bill and where the parts come from. No link edits after creation.
      { kind: 'addLink', entity: ent('return_inspection'), label: 'Customer', target: PARTY, required: true },
      { kind: 'addLink', entity: ent('return_inspection'), label: 'Take from', target: `${NS}:entity.location`, required: false },
      // X5-DOCGEN slice 2: the repair order keeps its customer and currency, so its lines can be billed (S36b).
      record('Repair order', [{ label: 'Currency', type: 'currency' }]),
      { kind: 'addLink', entity: ent('repair_order'), label: 'Rental order', target: ent('rental_order'), required: false },
      { kind: 'addLink', entity: ent('repair_order'), label: 'Customer', target: PARTY, required: false },
      // X5-DOCGEN slice 1: the repair order links back to the inspection that raised it.
      { kind: 'addLink', entity: ent('repair_order'), label: 'Return inspection', target: ent('return_inspection'), required: false },
      // PARTS-FROM-STOCK: lines carry a stock Item and a quantity, and the order says where parts come from.
      { kind: 'addLink', entity: ent('repair_order'), label: 'Take from', target: `${NS}:entity.location`, required: false },
      { kind: 'addLineTable', entity: ent('repair_order'), label: 'Lines', fields: [{ label: 'Part', type: 'text' }, { label: 'Qty', type: 'decimal', scale: 2 }, { label: 'Hours', type: 'decimal', scale: 2 }, { label: 'Amount', ...money }] },
      { kind: 'addLink', entity: ent('repair_order_lines'), label: 'Item', target: `${NS}:entity.item`, required: false },
    ] }) },
  // X5-DOCGEN slice 1 flips S36 for create; CUSTOMIZE-FORMS-2 drafts it
  // from the shared catalog (the screen form and the AI drafter).
  { id: 'S36 inspection raises a repair order (create-from / document generation, X5)', kind: 'declareDocumentGeneration', drafter: true, expect: 'accepted', text: '',
    build: (a) => listedGeneration(a, { kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Raise repair order', source: ent('return_inspection'),
      target: { kind: 'create', entity: ent('repair_order'), backLink: rel('repair_order_return_inspection'),
        header: [
            { from: fld('return_inspection_name'), to: fld('repair_order_name') },
            { from: fld('return_inspection_currency'), to: fld('repair_order_currency') },
            { from: rel('return_inspection_rental_order'), to: rel('repair_order_rental_order') },
            { from: rel('return_inspection_customer'), to: rel('repair_order_customer') },
            { from: rel('return_inspection_take_from'), to: rel('repair_order_take_from') },
          ] } }) },
  // X5-DOCGEN slice 2 flips S36b: the repair order's lines are billed onto its own invoice draft (gathering is slice 3).
  // The drafter offers create only: billing onto an invoice is not listed (CUSTOMIZE-FORMS-2).
  { id: 'S36b repair lines billed onto a separate invoice draft (X5 bill, slice 2)', kind: 'declareDocumentGeneration', drafter: false, registered: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'declareDocumentGeneration', schemaVersion: 'v6', label: 'Bill repair lines', source: ent('repair_order'),
      target: { kind: 'bill', document: ent('invoice'), counterparty: rel('repair_order_customer'), currency: { fieldId: fld('repair_order_currency') },
        lines: { kind: 'relation', relation: rel('repair_order_lines_parent'), amount: fld('repair_order_lines_amount') }, earned: { kind: 'pressDay' } } }) },
  // ---- 9. Repair shop floor (WALKTHROUGH-REAUDIT-1) -----------------------
  // Parts off stock: PARTS-FROM-STOCK-1, drafted from the shared catalog (CUSTOMIZE-FORMS-1), byte-equal to the typed member.
  { id: 'S37 repair parts taken off stock on a person-confirmed slip (declareLineStock)', kind: 'declareLineStock', drafter: true, expect: 'accepted', text: '',
    build: (a) => listed(a, ({ kind: 'declareLineStock', schemaVersion: 'v6', recordType: ent('repair_order'), lines: rel('repair_order_lines_parent'), noun: 'parts',
      item: rel('repair_order_lines_item'), quantity: fld('repair_order_lines_qty'), location: { on: 'header', link: rel('repair_order_take_from') },
      take: { when: 'button' }, costing: 'quantityOnly' })) },
  // Technicians clock in/out: TIME-CLOCK-1, drafted exactly as the Customize screen drafts it.
  { id: 'S38 technicians clock in and out on a repair order (addTimeEntries + setTimeClockRules)', kind: 'addTimeEntries', drafter: false, expect: 'accepted', text: '',
    build: (a, chain) => ({ kind: 'changeSet', patches: [...draftTimeEntries(a as never, { entityId: ent('repair_order') }, chain)] }) },
  // A work log / tech story per job: WORK-LOG-1, drafted as the Customize screen drafts it.
  { id: 'S39 a work log (tech story) on each repair order (addWorkLog)', kind: 'addWorkLog', drafter: false, expect: 'accepted', text: '',
    build: (a, chain) => draftWorkLog(a as never, { entityId: ent('repair_order'), categories: { required: true, labels: ['Found', 'Did', 'Next'] }, writers: 'permitted' } as never, chain) },
  // A delivery work order: its own record, linked to the rental order that books the unit (S12b).
  { id: 'S40 delivery work order record type, linked to the rental order, Open -> Completed', kind: 'addRecordType + addLink + declareLifecycle', drafter: true, expect: 'accepted', text: '',
    build: () => ({ kind: 'changeSet', patches: [
      record('Delivery work order', []),
      { kind: 'addLink', entity: ent('delivery_work_order'), label: 'Rental order', target: ent('rental_order'), required: false },
      { kind: 'declareLifecycle', entity: ent('delivery_work_order'), initial: 'Open', states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }, { label: 'Checked in', role: 'success' }], transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }, { from: 'Completed', to: 'Checked in', label: 'Check in' }] },
    ] }) },
  // LINKED-STEP-S1: completing the delivery also does Hand over on the rental order's tracked Unit booking.
  // CUSTOMIZE-FORMS-1: drafted from the shared catalog (screen form and drafter), byte-equal to the typed member.
  { id: 'S41 completing the delivery hands the unit over (addLinkedStep)', kind: 'addLinkedStep', drafter: true, expect: 'accepted', text: '',
    build: (a) => listed(a, { kind: 'addLinkedStep', entity: ent('delivery_work_order'), action: 'Complete', link: rel('delivery_work_order_rental_order'), operation: `${NS}:operation.custom_rental_order_unit_start` }) },
  // LINKED-STEP-S2 flips S42: check-in (Return) is the second linkable operation on the same member.
  { id: 'S42 unit checked in at the shop (return) as a linked step (addLinkedStep; LINKED-STEP-S2)', kind: 'addLinkedStep', drafter: false, registered: true, expect: 'accepted', text: '', keep: false,
    build: () => ({ kind: 'addLinkedStep', entity: ent('delivery_work_order'), action: 'Check in', link: rel('delivery_work_order_rental_order'), operation: `${NS}:operation.custom_rental_order_unit_return` }) },
];
