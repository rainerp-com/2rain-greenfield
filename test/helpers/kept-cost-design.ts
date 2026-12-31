/**
 * COST-LATER-1: kilns that know what they cost and what their keeper agreed to
 * pay. "Fire" opens a slip with both amounts and a button makes a ticket with
 * the cost; a slip has a paper and a report. Made up for this test: no runtime
 * code knows these words, and every amount is invented.
 */
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import {
  draftOpenedRecord,
  draftOpenedRecordRemoval,
  draftReport,
  openedRecordRemovals,
  openedRecordTargets,
} from '../../packages/customization/src/index.js';
import { reportTargets } from '../../packages/customization/src/report-revision.js';
import { documentOffers } from '../../packages/customization/src/targets.js';
import { composedApplicationDefinition } from './design-in-use.js';
import { supplyFirst } from './part-for-record-designs.js';

type Row = Record<string, unknown>;
const N = 'northstar.app:';
export const entity = (local: string) => `${N}entity.${local}`;
export const field = (local: string) => `${N}field.${local}`;
export const relation = (local: string) => `${N}relation.${local}`;

export const KILN = 'custom_kilns';
export const SLIP = 'custom_slips';
export const TICKET = 'custom_tickets';
export const OWN_RATE = field('custom_party_own_rate');
export const COST = field(`${SLIP}_cost`);
export const FEE = field(`${SLIP}_fee`);
export const TICKET_COST = field(`${TICKET}_cost`);
export const REPORT = 'Cost by slip';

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
const WORTH = field(`${KILN}_worth`);
const RATE = field(`${KILN}_rate`);

const TYPES = {
  kind: 'changeSet',
  patches: [
    { kind: 'addField', entity: entity('party'), field: cad('Own rate') },
    type('Kilns', [cad('Worth'), cad('Rate')]),
    link(KILN, 'Item', 'item'),
    link(KILN, 'Keeper', 'party'),
    {
      kind: 'declareLifecycle',
      entity: entity(KILN),
      initial: 'Cold',
      states: [{ label: 'Cold' }, { label: 'Hot', role: 'attention' }],
      transitions: [
        { label: 'Fire', from: 'Cold', to: 'Hot' },
        { label: 'Cool', from: 'Hot', to: 'Cold' },
      ],
    },
    type('Slips', [cad('Cost'), cad('Fee')]),
    link(SLIP, 'Kiln', KILN),
    type('Tickets', [cad('Cost')]),
    link(TICKET, 'Kiln', KILN),
  ],
};
const report = (authored: Row) => {
  const target = reportTargets(
    normalizeApplicationPackage(structuredClone(authored) as never) as never,
  ).find(({ source }) => source.entityId === entity(SLIP));
  if (!target) throw new Error('no report over the slips');
  return draftReport(target, REPORT, {
    dimensions: [{ kind: 'direct', fieldId: field(`${SLIP}_name`) }],
    filters: [],
    measures: [
      {
        kind: 'inline',
        measureId: `${N}measure.custom_slip_cost`,
        label: 'Cost',
        operator: { kind: 'sum', fieldId: COST },
      },
    ],
    outputs: [{ kind: 'table' }],
  } as never);
};
const paper = (authored: Row) =>
  draftDocumentTemplate(
    documentOffers(catalogDefinition(authored as never) as never)
      .documentTemplateTargets ?? [],
    {
      kind: 'addDocumentTemplateRevision',
      entity: entity(SLIP),
      templateEdit: {
        label: 'Slip',
        documentKind: 'quote',
        identityField: field(`${SLIP}_name`),
        fields: [field(`${SLIP}_name`), COST, FEE],
        format: { currency: 'CAD' },
      },
    } as never,
  );
const BUTTON = {
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Make ticket',
  source: entity(KILN),
  target: {
    kind: 'create',
    entity: entity(TICKET),
    backLink: relation(`${TICKET}_kiln`),
    header: [
      { from: field(`${KILN}_name`), to: field(`${TICKET}_name`) },
      { from: WORTH, to: TICKET_COST },
    ],
    repeat: 'eachPress',
  },
};
const opensSlip = (authored: Row) => {
  const targets = openedRecordTargets(
    normalizeApplicationPackage(structuredClone(authored) as never),
  );
  const target = targets.find(
    (t) => t.opens.id === entity(SLIP) && t.action === 'Fire',
  );
  if (!target) throw new Error('NOT OFFERED: Fire opens a slip');
  return draftOpenedRecord(targets, target.operation, {
    record: target.opens.id,
    link: target.links[0]!.id,
    copies: [
      { from: field(`${KILN}_name`), to: field(`${SLIP}_name`) },
      { from: WORTH, to: COST },
      { from: RATE, to: FEE },
    ],
  });
};
const step = (name: string, draft: (authored: Row) => unknown) => ({
  name,
  draft,
});

export const KEPT_COST_STEPS = [
  // Goods come in at a cost: who may read that is who may read a cost.
  ...supplyFirst(composedApplicationDefinition()),
  step('Kilns, slips and tickets', () => TYPES),
  step('A kiln is worth what its item costs', () =>
    starts(
      WORTH,
      `${relation(`${KILN}_item`)} ${field('item_standard_cost_cad')}`,
    ),
  ),
  step('A kiln has the rate of its keeper', () =>
    starts(RATE, `${relation(`${KILN}_keeper`)} ${OWN_RATE}`),
  ),
  step('A slip has a report', report),
  step('A slip has a paper', paper),
];
/** Each its own release, so that it can be taken off again. */
export const MAKES_TICKET = step('A kiln makes a ticket', () => BUTTON);
export const OPENS_SLIP = step('Fire opens a slip', opensSlip);
export const OPENS_NOTHING = step('Fire opens no slip', (authored) => {
  const removals = openedRecordRemovals(
    normalizeApplicationPackage(structuredClone(authored) as never),
  );
  return draftOpenedRecordRemoval(removals, removals[0]!.operation);
});
