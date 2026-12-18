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
