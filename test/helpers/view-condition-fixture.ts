/**
 * SMART-LIST-1: lists that know what is due, in trades the block was not made
 * for. A repair shop bills its jobs: an invoice has a due date and what is
 * left to pay. A rental company has hires that go back. The words belong to a
 * test case only; amounts and names are invented.
 */
import {
  customizationTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type {
  Condition,
  ConditionOperator,
} from '../../packages/canonical-model/src/condition.js';
import { applied, patch } from './line-host-fixture.js';
import { readApp } from './time-totals-fixture.js';

type Row = Record<string, unknown>;
export const at = (local: string) => `northstar.app:${local}`;
export const BILL = 'custom_repair_bill';
export const HIRE = 'custom_machine_hire';
export const DEPOT = 'custom_depot';
export const entityOf = (type: string) => at(`entity.${type}`);
export const listOf = (type: string) => at(`surface.${type}_list`);
export const fieldOf = (type: string, field: string) =>
  at(`field.${type}_${field}`);
export const DUE = fieldOf(BILL, 'due');
export const LEFT = fieldOf(BILL, 'left');
export const HOURS = fieldOf(BILL, 'hours');
export const NOTE = fieldOf(BILL, 'note');
export const BACK = fieldOf(HIRE, 'back');
export const RATE = fieldOf(HIRE, 'rate');
export const CURRENCY = fieldOf(HIRE, 'currency');
export const HIRE_DEPOT = at(`relation.${HIRE}_depot`);

export const types: readonly CustomizationPatch[] = [
  patch({
    kind: 'addRecordType',
    label: 'Repair bill',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Due', type: 'date' },
      {
        label: 'Left',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
      { label: 'Hours', type: 'decimal', scale: 2 },
      { label: 'Note', type: 'text' },
    ],
  }),
  patch({
    kind: 'addRecordType',
    label: 'Depot',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Ramp', type: 'yesNo' },
    ],
  }),
  patch({
    kind: 'addRecordType',
    label: 'Machine hire',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Back', type: 'date' },
      { label: 'Currency', type: 'currency' },
      {
        label: 'Rate',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  }),
  patch({
    kind: 'addLink',
    entity: entityOf(HIRE),
    label: 'Depot',
    target: entityOf(DEPOT),
    required: false,
  }),
];

/** A saved view of every column of one type's list. */
export function viewOf(
  authored: Row,
  type: string,
  label: string,
  conditions: unknown,
  sort: readonly unknown[] = [],
): Row {
  const { savedView } = customizationTargets(authored as never).lists.find(
    ({ surfaceId }) => surfaceId === listOf(type),
  )!;
  return {
    kind: 'saveListView',
    surface: listOf(type),
    label,
    columns: savedView!.columns.flatMap(({ columnId, extra }) =>
      extra ? [] : [columnId],
    ),
    sort,
    filters: [],
    conditions,
  };
}
export const viewId = (type: string, label: string) =>
  at(
    `list_view.custom_${type}_list_${label.toLowerCase().replaceAll(' ', '_')}`,
  );

const schemaVersion = 'v6' as const;
type Operand = Condition extends infer C
  ? C extends { readonly kind: 'comparison'; readonly left: infer L }
    ? L
    : never
  : never;
export const value = (fieldId: string): Operand => ({
  kind: 'field',
  schemaVersion,
  fieldId,
  select: 'value',
});
export const today = (
  add = 0,
  of: 'day' | 'week' | 'month' = 'day',
): Operand => ({ kind: 'today', schemaVersion, of, add });
export const day = (said: string): Operand => ({
  kind: 'literal',
  schemaVersion,
  scalar: { kind: 'date', value: said },
});
export const number = (
  said: string,
  currency: string | null = null,
): Operand => ({
  kind: 'literal',
  schemaVersion,
  scalar: {
    kind: 'decimal',
    value: said,
    precision: 38,
    scale: 18,
    currency,
    unit: null,
  },
});
export const compare = (
  left: Operand,
  operator: ConditionOperator,
  right: Operand,
): Condition => ({ kind: 'comparison', schemaVersion, operator, left, right });
export const all = (...terms: readonly Condition[]): Condition => ({
  kind: 'all',
  schemaVersion,
  terms,
});
export const any = (...terms: readonly Condition[]): Condition => ({
  kind: 'any',
  schemaVersion,
  terms,
});
export const filled = (operand: Operand): Condition => ({
  kind: 'required',
  schemaVersion,
  operand,
});
export const empty = (operand: Operand): Condition => ({
  kind: 'not',
  schemaVersion,
  term: filled(operand),
});

export const LATE = 'Late';
export const lateBills = all(
  compare(value(DUE), 'lessThan', today()),
  compare(value(LEFT), 'greaterThan', number('0', 'CAD')),
);
export const RAMP = fieldOf(DEPOT, 'ramp');
/** The views of the PostgreSQL journey. */
export const VIEWS: readonly (readonly [string, string, Condition])[] = [
  [BILL, LATE, lateBills],
  [
    BILL,
    'Look at these',
    any(
      empty(value(DUE)),
      compare(value(DUE), 'lessThan', today(-20)),
      all(
        compare(value(HOURS), 'greaterThanOrEqual', number('2')),
        compare(value(HOURS), 'lessThanOrEqual', number('3.5')),
      ),
    ),
  ],
  [HIRE, 'Late back', compare(value(BACK), 'lessThan', today())],
  [
    HIRE,
    'Dear in dollars',
    all(
      compare(value(RATE), 'greaterThan', number('99.5', 'USD')),
      filled({ kind: 'link', schemaVersion, relationId: HIRE_DEPOT }),
    ),
  ],
  // By a value of the record a link names.
  [
    HIRE,
    'From a depot with a ramp',
    compare(
      {
        kind: 'path',
        schemaVersion,
        relationIds: [HIRE_DEPOT],
        fieldId: RAMP,
      },
      'equal',
      {
        kind: 'literal',
        schemaVersion,
        scalar: { kind: 'boolean', value: true },
      },
    ),
  ],
];

/** The views, each drafted on the design as it then stands, and the card. */
export const viewChanges = [
  ...VIEWS.map(
    ([type, label, conditions]) =>
      (authored: Row) =>
        viewOf(authored, type, label, conditions),
  ),
  {
    kind: 'addMetricCard',
    label: 'Late bills',
    surface: listOf(BILL),
    view: viewId(BILL, LATE),
  },
];

export function authoredWith(views: boolean, base: Row = readApp()): Row {
  let authored = applied(base, types);
  if (views)
    for (const change of viewChanges)
      authored = applied(authored, [
        patch(typeof change === 'function' ? change(authored) : change),
      ]);
  authored.package = base.package;
  return authored;
}
