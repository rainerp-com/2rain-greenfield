/**
 * COST-FOLLOW-1: kilns that know what they cost and what their keeper agreed to
 * pay, and firings that book one. A step of "Close" adds a line to the firing,
 * with both amounts of the booked kiln. And refits with parts, whose cost a fill
 * copies onto the lines of a charge, which is an invoice. Made up for this test: no
 * runtime code knows these words, and every amount is invented.
 */
import { readFileSync } from 'node:fs';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import {
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookableResource,
  draftBookingSlot,
  draftReport,
  draftSlotLosses,
  slotLossesTargets,
} from '../../packages/customization/src/index.js';
import { reportTargets } from '../../packages/customization/src/report-revision.js';
import { documentOffers } from '../../packages/customization/src/targets.js';
import { composedApplicationDefinition } from './design-in-use.js';
import { supplyFirst } from './part-for-record-designs.js';
import { shopOf } from './role-reads-fixture.js';
import { releaseOf } from './time-billing-fixture.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
export const entity = (local: string) => `${N}entity.${local}`;
export const field = (local: string) => `${N}field.${local}`;
export const relation = (local: string) => `${N}relation.${local}`;

export const KILN = 'custom_kilns';
export const FIRING = 'custom_firings';
export const CHARGE = `${FIRING}_lines`;
export const OWN_RATE = field('custom_party_own_rate');
export const WORTH = field(`${KILN}_worth`);
export const RATE = field(`${KILN}_rate`);
/** The two amounts of a line. */
export const WEAR = field(`${CHARGE}_wear`);
export const USE = field(`${CHARGE}_use`);
export const WEAR_TOTAL = field(`${FIRING}_worn`);
export const USE_TOTAL = field(`${FIRING}_used`);
export const REFIT = 'custom_refits';
export const PART = `${REFIT}_lines`;
export const PART_COST = field(`${PART}_unit_cost`);
/** The invoice, and what its lines say an item costs and what they charge. */
export const DUE = 'custom_dues';
export const BILLED_COST = field(`${DUE}_lines_unit_cost`);
export const BILLED = field(`${DUE}_lines_amount`);
export const FILL = `${DUE}_fill_refit`;
const SLOT = `${N}slot.${FIRING}_kiln`;

const set = (patches: readonly unknown[]) => ({ kind: 'changeSet', patches });
const cad = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'fixed', code: 'CAD' },
});
const type = (label: string, fields: readonly unknown[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (from: string, label: string, to: string) => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target: entity(to),
  required: false,
});
const starts = (fieldId: string, from: string) => ({
  kind: 'declareStartingValue',
  entity: entity(KILN),
  fieldId,
  from,
});
const total = (label: string, aggregandFieldId: string) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(FIRING),
  value: {
    kind: 'total',
    label,
    relationId: relation(`${CHARGE}_parent`),
    operator: 'sum',
    aggregandFieldId,
  },
});

const TYPES = [
  set([
    { kind: 'addField', entity: entity('party'), field: cad('Own rate') },
    type('Kilns', [cad('Worth'), cad('Rate')]),
    link(KILN, 'Item', 'item'),
    link(KILN, 'Keeper', 'party'),
    type('Firings', [{ label: 'Currency', type: 'currency' }]),
    {
      kind: 'addLineTable',
      entity: entity(FIRING),
      label: 'Lines',
      fields: [
        { label: 'What', type: 'text' },
        { ...cad('Wear'), required: true },
        { ...cad('Use'), required: true },
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity(FIRING),
      initial: 'Open',
      states: [{ label: 'Open' }, { label: 'Closed', role: 'attention' }],
      transitions: [
        { label: 'Close', from: 'Open', to: 'Closed' },
        // So the kiln stays booked: a stage nothing leads out of ends that.
        { label: 'Reopen', from: 'Closed', to: 'Open' },
      ],
    },
  ]),
  set([total('Worn', WEAR), total('Used', USE)]),
  starts(
    WORTH,
    `${relation(`${KILN}_item`)} ${field('item_standard_cost_cad')}`,
  ),
  starts(RATE, `${relation(`${KILN}_keeper`)} ${OWN_RATE}`),
];

const owed = (label: string) => ({
  label,
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const state = (local: string) => `${N}state.${DUE}_${local}`;
const DUES = [
  set([
    type('Refits', [{ label: 'Size', type: 'decimal', scale: 2 }]),
    {
      kind: 'addLineTable',
      entity: entity(REFIT),
      label: 'Parts',
      fields: [{ label: 'What', type: 'text' }, cad('Unit cost')],
    },
    link(PART, 'Item', 'item'),
    type('Dues', [
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Number', type: 'text' },
      { label: 'Document date', type: 'date' },
      { label: 'How many', type: 'decimal', scale: 2 },
      ...['Subtotal', 'Total', 'Applied', 'Balance'].map(owed),
    ]),
    {
      ...link(DUE, 'Customer', 'party'),
      required: true,
      recipientScope: 'tenantShared',
    },
    link(DUE, 'Refit', REFIT),
    {
      kind: 'addLineTable',
      entity: entity(DUE),
      label: 'Lines',
      fields: [
        { label: 'What', type: 'text' },
        cad('Unit cost'),
        owed('Amount'),
      ],
    },
    {
      kind: 'declareLifecycle',
      entity: entity(DUE),
      initial: 'Draft',
      states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map(
        (label) => ({ label }),
      ),
      transitions: [
        { label: 'Issue', from: 'Draft', to: 'Open' },
        { label: 'Void', from: 'Open', to: 'Void' },
      ],
    },
    {
      kind: 'declareOpenItem',
      entity: entity(DUE),
      direction: 'receivable',
      side: 'debit',
      counterparty: relation(`${DUE}_customer`),
      currencyField: field(`${DUE}_currency`),
      numberField: field(`${DUE}_number`),
      documentDateField: field(`${DUE}_document_date`),
      subtotalField: field(`${DUE}_subtotal`),
      totalField: field(`${DUE}_total`),
      appliedField: field(`${DUE}_applied`),
      balanceField: field(`${DUE}_balance`),
      lines: { relation: relation(`${DUE}_lines_parent`), amountField: BILLED },
      states: {
        draft: state('draft'),
        open: state('open'),
        partiallySettled: state('partially_settled'),
        settled: state('settled'),
        void: state('void'),
      },
      issue: `${N}transition.${DUE}_issue`,
      void: `${N}transition.${DUE}_void`,
      numbering: { prefix: 'DU' },
    },
  ]),
  {
    ...starts(
      PART_COST,
      `${relation(`${PART}_item`)} ${field('item_standard_cost_cad')}`,
    ),
    entity: entity(PART),
  },
  {
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: entity(DUE),
    lines: relation(`${DUE}_lines_parent`),
    sourceLink: relation(`${DUE}_refit`),
    sourceLines: relation(`${PART}_parent`),
    quantity: field(`${DUE}_how_many`),
    map: ['line_number', 'what'].map((one) => ({
      from: field(`${PART}_${one}`),
      to: field(`${DUE}_lines_${one}`),
      scaled: false,
    })),
    amounts: [{ from: PART_COST, to: BILLED_COST }],
    states: [state('draft')],
  },
];

const booksKiln = (authored: Row) => {
  const resources = bookableResourceTargets(authored as never);
  const kiln = draftBookableResource(resources, {
    kind: 'declareBookableResource',
    bookableResource: { action: 'declare', entityId: entity(KILN) },
  } as never);
  return set([
    kiln,
    draftBookingSlot(
      resources,
      bookingOwnerTargets(authored as never),
      {
        kind: 'declareBookingSlot',
        bookingSlot: {
          action: 'declare',
          ownerEntityId: entity(FIRING),
          resourceEntityId: entity(KILN),
          role: 'kiln',
          roleLabel: 'Kiln',
          writePermission: `${N}permission.${FIRING}_update`,
          fulfilment: 'tracked',
          maxBackdateDays: 31,
        },
      } as never,
      [kiln] as never,
    ),
  ]);
};
/** Only then a step of the firing may ask which kiln it has booked. */
const asksKiln = (authored: Row) =>
  draftSlotLosses(slotLossesTargets(authored), {
    action: 'allowLosses',
    slotId: SLOT,
  });
const addsLine = {
  kind: 'addLinkedStep',
  entity: entity(FIRING),
  action: 'Close',
  operation: `${N}operation.${CHARGE}_create`,
  addLine: {
    slotId: SLOT,
    parentRelationId: relation(`${CHARGE}_parent`),
    numberFieldId: field(`${CHARGE}_line_number`),
    values: {
      [field(`${CHARGE}_what`)]: {
        kind: 'bookedField',
        fieldId: field(`${KILN}_name`),
      },
      [WEAR]: { kind: 'bookedField', fieldId: WORTH },
      [USE]: { kind: 'bookedField', fieldId: RATE },
    },
    relations: {},
    currency: {
      recordFieldId: field(`${FIRING}_currency`),
      priceIn: { code: 'CAD' },
    },
  },
};

/** What each firing was charged for, and its paper. */
export const REPORT = `Wear by firing`;
const report = (authored: Row) => {
  const target = reportTargets(
    normalizeApplicationPackage(structuredClone(authored) as never) as never,
  ).find(({ source }) => source.entityId === entity(CHARGE));
  if (!target) throw new Error('no report over the lines');
  return draftReport(target, REPORT, {
    dimensions: [{ kind: 'direct', fieldId: field(`${CHARGE}_what`) }],
    filters: [],
    measures: [WEAR, USE].map((fieldId, at) => ({
      kind: 'inline',
      measureId: `${N}measure.custom_amount_${String(at)}`,
      label: at ? 'Use' : 'Wear',
      operator: { kind: 'sum', fieldId },
    })),
    outputs: [{ kind: 'table' }, { kind: 'csv' }],
  } as never);
};
const paper = (authored: Row) =>
  draftDocumentTemplate(
    documentOffers(catalogDefinition(authored as never) as never)
      .documentTemplateTargets ?? [],
    {
      kind: 'addDocumentTemplateRevision',
      entity: entity(FIRING),
      templateEdit: {
        label: 'Firing sheet',
        documentKind: 'quote',
        identityField: field(`${FIRING}_name`),
        fields: [field(`${FIRING}_name`)],
        table: {
          relation: relation(`${CHARGE}_parent`),
          label: 'What was used',
          columns: [field(`${CHARGE}_what`), WEAR, USE],
        },
        format: { currency: 'CAD' },
      },
    } as never,
  );

/** The design, with the step that adds the line. */
export const kilnDesign = () => {
  const { authored, said } = shopOf(
    [...TYPES, ...DUES],
    // Goods come in at a cost, so who may read that is who may read a cost.
    ...supplyFirst(composedApplicationDefinition()).map(({ draft }) => draft),
    booksKiln,
    asksKiln,
    addsLine,
    report,
    paper,
  );
  if (said) throw new Error(said);
  return authored;
};
/** Installed as a next version of the shipped application. */
export const kilnRelease = (authored = kilnDesign()) =>
  releaseOf({
    ...authored,
    package: (
      JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Row
    ).package,
  });
