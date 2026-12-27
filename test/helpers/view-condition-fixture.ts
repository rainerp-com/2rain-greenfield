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
    fields: [{ label: 'Name', type: 'text', required: true }],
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
    columns: savedView!.columns.map(({ columnId }) => columnId),
    sort,
    filters: [],
    conditions,
  };
}
export const viewId = (type: string, label: string) =>
  at(
    `list_view.custom_${type}_list_${label.toLowerCase().replaceAll(' ', '_')}`,
  );

export const LATE = 'Late';
export const lateBills = {
  match: 'all',
  tests: [
    { of: DUE, is: 'beforeToday' },
    { of: LEFT, is: 'moreThan', value: '0', currency: 'CAD' },
  ],
};
/** The views of the PostgreSQL journey; the longest list of tests is in it. */
export const VIEWS: readonly (readonly [string, string, unknown])[] = [
  [BILL, LATE, lateBills],
  [
    BILL,
    'Look at these',
    {
      match: 'any',
      tests: [
        { of: DUE, is: 'empty' },
        { of: DUE, is: 'olderThanDays', days: 20 },
        { of: HOURS, is: 'between', low: '2', high: '3.5' },
      ],
    },
  ],
  [
    HIRE,
    'Late back',
    { match: 'all', tests: [{ of: BACK, is: 'beforeToday' }] },
  ],
  [
    HIRE,
    'Dear in dollars',
    {
      match: 'all',
      tests: [
        { of: RATE, is: 'moreThan', value: '99.5', currency: 'USD' },
        { of: HIRE_DEPOT, is: 'filled' },
      ],
    },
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
