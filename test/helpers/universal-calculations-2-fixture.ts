/**
 * UNIVERSAL-CALCULATIONS-2: the UNIVERSAL-CALCULATIONS-1 fixture plus an
 * owner-built Client record type the rental contract links to (an optional
 * reference link, `addLink`). The formulas read the client's numbers through
 * the link: `[Client].[Discount percent]`, and the rental line's discount
 * share reads that copy on its header (in place of the typed discount). Test cases only; every block is general (rule 17).
 */
import assert from 'node:assert/strict';

import * as customization from '../../packages/customization/src/index.js';
import { NS } from './line-totals-fixture.js';
import {
  applyCalculations,
  calculationsPatched,
  CONTRACT,
  CURRENCY_CREATE_ONLY,
  FORMULAS,
  h,
  HEADER_LIFECYCLE,
  HEADER_PICKER,
  l,
  LINE_PICKER,
  LINES,
  PARENT,
} from './universal-calculations-fixture.js';
import type { Authored } from './line-totals-fixture.js';

export const CLIENT = `${NS}:entity.custom_client`;
export const CLIENT_LINK = `${NS}:relation.custom_rental_contract_client`;
export const c = (local: string) => `${NS}:field.custom_client_${local}`;

const CLIENT_TYPE = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Client',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Discount percent', type: 'decimal', scale: 2 },
        { label: 'Rebate rate', type: 'decimal', scale: 4 },
      ],
    },
    {
      kind: 'addLink',
      entity: CONTRACT,
      label: 'Client',
      target: CLIENT,
      required: false,
    },
  ],
};

/** The header picker with the client's numbers through the link. */
export const HEADER_PICKER_2: readonly customization.FormulaField[] = [
  ...HEADER_PICKER,
  {
    label: 'Discount percent',
    fieldId: c('discount_percent'),
    relationId: CLIENT_LINK,
    link: 'Client',
  },
  {
    label: 'Rebate rate',
    fieldId: c('rebate_rate'),
    relationId: CLIENT_LINK,
    link: 'Client',
  },
];
export const LINE_PICKER_2: readonly customization.FormulaField[] = [
  ...LINE_PICKER,
  {
    label: 'Linked discount',
    fieldId: h('linked_discount'),
    relationId: PARENT,
  },
];

type Formula = readonly [entity: string, target: string, text: string];
export const LINK_FORMULAS: readonly Formula[] = [
  [CONTRACT, 'Linked discount', '[Client].[Discount percent]'],
  [
    CONTRACT,
    'Client rebate',
    'round([Revenue] * [Client].[Rebate rate], 2, half_even)',
  ],
];
/** The rental's discount share reads the client's discount via its header. */
export const LINKED_SHARE: Formula = [
  LINES,
  'Discount share',
  'header[Linked discount] / 100',
];

const pickerOf2 = (entity: string) =>
  entity === LINES ? LINE_PICKER_2 : HEADER_PICKER_2;
const fieldOf = (entity: string, label: string) =>
  pickerOf2(entity).find((entry) => entry.label === label && !entry.relationId)!
    .fieldId;

export function linkFormulaMember([entity, target, text]: Formula) {
  const parsed = customization.parseFormula(text, pickerOf2(entity));
  assert.equal(parsed.status, 'parsed', `${target}: ${JSON.stringify(parsed)}`);
  return {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: {
      kind: 'derived',
      fieldId: fieldOf(entity, target),
      expression: (parsed as { term: unknown }).term,
    },
  };
}

/**
 * UNIVERSAL-CALCULATIONS-2 (b): a formula over a total of the lines, drafted
 * as the editor drafts it: one total per inline aggregate, then the derived
 * total that reads them by label.
 */
export function totalFormulaMembers(
  entity: string,
  label: string,
  scale: number,
  text: string,
  picker: readonly customization.FormulaField[],
) {
  const parsed = customization.parseFormula(text, picker);
  assert.equal(parsed.status, 'parsed', `${label}: ${JSON.stringify(parsed)}`);
  const { term, aggregates = [] } = parsed as {
    term: unknown;
    aggregates?: readonly customization.FormulaAggregate[];
  };
  return [
    ...aggregates.map((entry) => ({
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity,
      value: {
        kind: 'total',
        label: entry.label,
        relationId: entry.relationId,
        operator: entry.operator,
        ...(entry.aggregandFieldId
          ? { aggregandFieldId: entry.aggregandFieldId }
          : {}),
      },
    })),
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity,
      value: { kind: 'derivedTotal', label, scale, expression: term },
    },
  ];
}

/** The contract's line collection, as the editor lists it. */
export const CONTRACT_COLLECTION: readonly customization.FormulaField[] = [
  {
    label: 'Rental net',
    fieldId: l('rental_net'),
    relationId: PARENT,
    collection: 'Lines',
  },
];
export const NET_OF_COMMISSION = totalFormulaMembers.bind(
  null,
  CONTRACT,
  'Net of commission',
  2,
  'round(sum([Lines].[Rental net]) * (1 - [Commission rate]), 2, half_even)',
);

let cached: Authored | undefined;
/** The packet-1 base with the Client type and the contract's Client link. */
export function linkedPatched(): Authored {
  if (!cached) {
    const result = applyCalculations([CLIENT_TYPE], calculationsPatched());
    assert.ok(result.status === 'applied', JSON.stringify(result));
    cached = result.authored as Authored;
  }
  return structuredClone(cached);
}

export function applyLinked(members: readonly unknown[]) {
  return applyCalculations(members, linkedPatched());
}

/** Packet 1's formulas plus the link reads. */
export function linkedAuthored(): Authored {
  const result = applyLinked([
    HEADER_LIFECYCLE,
    CURRENCY_CREATE_ONLY,
    ...LINK_FORMULAS.map(linkFormulaMember),
    ...FORMULAS.map((formula) =>
      linkFormulaMember(
        formula[1] === 'Discount share' ? LINKED_SHARE : formula,
      ),
    ),
    ...NET_OF_COMMISSION([...HEADER_PICKER_2, ...CONTRACT_COLLECTION]),
  ]);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}

export { CONTRACT, LINES, PARENT, h, l };

// ------------------------------------------------- S1: links keyed by link
// UNIVERSAL-CALCULATIONS-2 fix (S1): two links to one record type (Client
// and Ship to), a line's link to its header's own type (Original contract)
// and a record's link to its own type (Parent client). Each formula must
// read its own link's record.
export const SHIP_TO = `${NS}:relation.custom_rental_contract_ship_to`;
export const PARENT_CLIENT = `${NS}:relation.custom_client_parent_client`;
export const JOB = `${NS}:entity.custom_job`;
export const JOB_LINES = `${NS}:entity.custom_job_lines`;
export const JOB_PARENT = `${NS}:relation.custom_job_lines_parent`;
export const ORIGINAL = `${NS}:relation.custom_job_lines_original_job`;
export const j = (local: string) => `${NS}:field.custom_job_${local}`;
export const jl = (local: string) => `${NS}:field.custom_job_lines_${local}`;

const MULTI_LINK_TYPES = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addField',
      entity: CLIENT,
      field: { label: 'Parent discount', type: 'decimal', scale: 2 },
    },
    {
      kind: 'addField',
      entity: CLIENT,
      field: { label: 'Own share', type: 'decimal', scale: 4 },
    },
    {
      kind: 'addLink',
      entity: CLIENT,
      label: 'Parent client',
      target: CLIENT,
      required: false,
    },
    {
      kind: 'addField',
      entity: CONTRACT,
      field: { label: 'Ship discount', type: 'decimal', scale: 2 },
    },
    {
      kind: 'addLink',
      entity: CONTRACT,
      label: 'Ship to',
      target: CLIENT,
      required: false,
    },
    {
      kind: 'addRecordType',
      label: 'Job',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Rate', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLineTable',
      entity: JOB,
      label: 'Lines',
      fields: [
        { label: 'Task', type: 'text' },
        { label: 'Hours', type: 'decimal', scale: 2 },
        { label: 'Header rate', type: 'decimal', scale: 2 },
        { label: 'Original rate', type: 'decimal', scale: 2 },
      ],
    },
    {
      kind: 'addLink',
      entity: JOB_LINES,
      label: 'Original job',
      target: JOB,
      required: false,
    },
  ],
};

const CLIENT_PICKER: readonly customization.FormulaField[] = [
  { label: 'Discount percent', fieldId: c('discount_percent') },
  {
    label: 'Discount percent',
    fieldId: c('discount_percent'),
    relationId: PARENT_CLIENT,
    link: 'Parent client',
  },
];
const CONTRACT_PICKER: readonly customization.FormulaField[] = [
  ...HEADER_PICKER_2,
  {
    label: 'Discount percent',
    fieldId: c('discount_percent'),
    relationId: SHIP_TO,
    link: 'Ship to',
  },
];
const JOB_LINE_PICKER: readonly customization.FormulaField[] = [
  { label: 'Hours', fieldId: jl('hours') },
  { label: 'Rate', fieldId: j('rate'), relationId: JOB_PARENT },
  {
    label: 'Rate',
    fieldId: j('rate'),
    relationId: ORIGINAL,
    link: 'Original job',
  },
];

function memberOver(
  picker: readonly customization.FormulaField[],
  entity: string,
  fieldId: string,
  text: string,
) {
  const parsed = customization.parseFormula(text, picker);
  assert.equal(parsed.status, 'parsed', `${text}: ${JSON.stringify(parsed)}`);
  return {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: {
      kind: 'derived',
      fieldId,
      expression: (parsed as { term: unknown }).term,
    },
  };
}

/** The formulas of the S1 cases, each reading through its own link. */
export const MULTI_LINK_FORMULAS = [
  memberOver(
    CLIENT_PICKER,
    CLIENT,
    c('parent_discount'),
    '[Parent client].[Discount percent]',
  ),
  memberOver(CLIENT_PICKER, CLIENT, c('own_share'), '[Discount percent] / 100'),
  memberOver(
    CONTRACT_PICKER,
    CONTRACT,
    h('ship_discount'),
    '[Ship to].[Discount percent]',
  ),
  // A line reads the same field ID through its parent link and through a
  // link to another record of its header's type.
  memberOver(JOB_LINE_PICKER, JOB_LINES, jl('header_rate'), 'header[Rate]'),
  memberOver(
    JOB_LINE_PICKER,
    JOB_LINES,
    jl('original_rate'),
    '[Original job].[Rate]',
  ),
];

/** S1: linkedAuthored's package plus the four links of the S1 cases. */
export function multiLinkAuthored(): Authored {
  const base = applyCalculations([MULTI_LINK_TYPES], linkedPatched());
  assert.ok(base.status === 'applied', JSON.stringify(base));
  const result = applyCalculations(
    [
      HEADER_LIFECYCLE,
      CURRENCY_CREATE_ONLY,
      ...LINK_FORMULAS.map(linkFormulaMember),
      ...FORMULAS.map((formula) =>
        linkFormulaMember(
          formula[1] === 'Discount share' ? LINKED_SHARE : formula,
        ),
      ),
      ...NET_OF_COMMISSION([...HEADER_PICKER_2, ...CONTRACT_COLLECTION]),
      ...MULTI_LINK_FORMULAS,
    ],
    base.authored as Authored,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}

// ------------------------------- ruling 3: a stored formula over a total
/**
 * UNIVERSAL-CALCULATIONS-2 ruling 3: a stored number of the contract whose
 * formula reads the total of its lines (`[Sum of Rental net (Lines)]`, the
 * total NET_OF_COMMISSION places), drafted as the editor drafts it for a
 * stored field: recomputed at every save and line write while a draft.
 */
export const STORED_TOTAL_FORMULA = [
  {
    kind: 'addField',
    entity: CONTRACT,
    field: {
      label: 'Lines eighth',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  },
  (() => {
    const parsed = customization.parseFormula(
      'round([Sum of Rental net (Lines)] / 8, 2, half_even)',
      [{ label: 'Sum of Rental net (Lines)', fieldId: 'total', total: true }],
    );
    assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: CONTRACT,
      value: {
        kind: 'derived',
        fieldId: h('lines_eighth'),
        expression: (parsed as { term: unknown }).term,
      },
    };
  })(),
];

/** multiLinkAuthored plus the stored formula over the lines total. */
export function storedTotalAuthored(): Authored {
  const result = applyCalculations(STORED_TOTAL_FORMULA, multiLinkAuthored());
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Authored;
}
