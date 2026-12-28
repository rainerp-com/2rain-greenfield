/**
 * SMART-LIST-1, RULE ZERO 11: an engine that only the tests register, over
 * record types the tests make up: what repair bills and machine hires still
 * have to bring in. No runtime code knows it. A list over it, made in
 * Customize, has to work by its declaration alone.
 *
 * It is imported by a compile worker too (`--import`), so this half reads no
 * database.
 */
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceProvider,
} from '../../packages/canonical-model/src/engine-sources.js';

const P = 'acme.moneyout';
export const MONEY_OUT_PROVIDER = P;
export const MONEY_OUT = `${P}:source.open`;
export const OUT = {
  record: `${P}:column.record`,
  name: `${P}:column.name`,
  kind: `${P}:column.kind`,
  due: `${P}:column.due`,
  late: `${P}:column.late`,
  left: `${P}:column.left`,
  currency: `${P}:column.currency`,
  asked: `${P}:column.asked`,
  said: `${P}:column.said`,
} as const;
export const OUT_PARTS = {
  bills: `${P}:part.bills`,
  hires: `${P}:part.hires`,
} as const;
export const OUT_LIMIT = 500;
/** Figures of a repair bill: known for every one, but for the last. */
export const BILL_LATE = `${P}:figure.bill_late`;
export const BILL_TWICE = `${P}:figure.bill_twice`;
export const BILL_TWICE_IN = `${P}:figure.bill_twice_currency`;
export const BILL_SAID = `${P}:figure.bill_said`;

const N = 'northstar.app:';
export const OUT_TYPES = {
  bills: `${N}entity.custom_repair_bill`,
  hires: `${N}entity.custom_machine_hire`,
} as const;
export const OUT_FIELDS = {
  bills: {
    name: `${N}field.custom_repair_bill_name`,
    due: `${N}field.custom_repair_bill_due`,
    left: `${N}field.custom_repair_bill_left`,
  },
  hires: {
    name: `${N}field.custom_machine_hire_name`,
    due: `${N}field.custom_machine_hire_back`,
    left: `${N}field.custom_machine_hire_rate`,
    currency: `${N}field.custom_machine_hire_currency`,
  },
} as const;

const columns: readonly EngineColumnDeclaration[] = [
  {
    columnId: OUT.record,
    label: 'Record',
    value: {
      kind: 'record',
      typeIds: Object.values(OUT_TYPES),
      title: { columnId: OUT.name },
    },
  },
  { columnId: OUT.name, label: 'Name', value: { kind: 'text' }, empty: true },
  {
    columnId: OUT.kind,
    label: 'What it is',
    value: {
      kind: 'choice',
      options: [
        { optionId: OUT_PARTS.bills, label: 'A bill' },
        { optionId: OUT_PARTS.hires, label: 'A hire' },
      ],
    },
  },
  { columnId: OUT.due, label: 'Due', value: { kind: 'date' }, empty: true },
  {
    columnId: OUT.late,
    label: 'Days late',
    value: { kind: 'count', unit: 'days' },
    empty: true,
  },
  {
    columnId: OUT.left,
    label: 'Left',
    value: { kind: 'money', currency: { columnId: OUT.currency } },
    empty: true,
    adds: true,
    // Beyond its rows: an amount is told only to who may see it on the record.
    rests: {
      queryIds: [],
      fieldIds: [OUT_FIELDS.bills.left, OUT_FIELDS.hires.left],
    },
  },
  {
    columnId: OUT.currency,
    label: 'Currency',
    value: { kind: 'text' },
    empty: true,
  },
  { columnId: OUT.asked, label: 'Asked for', value: { kind: 'yesNo' } },
  {
    columnId: OUT.said,
    label: 'In words',
    value: { kind: 'text' },
    empty: true,
    known: 'shown',
  },
];

/** Tests may put other answers in its place, as a later version of it would
 * give; they put these back. */
export const moneyOutEngine: {
  -readonly [K in keyof EngineSourceProvider]: EngineSourceProvider[K];
} = {
  provider: P,
  figures: (revision) => {
    const there = (
      ((revision as { entities?: readonly { entityId?: unknown }[] })
        .entities ?? []) as readonly { entityId?: unknown }[]
    ).some(({ entityId }) => entityId === OUT_TYPES.bills);
    if (!there) return [];
    const of = {
      ofTypeId: OUT_TYPES.bills,
      speaksOf: 'now' as const,
      limits: { rows: OUT_LIMIT },
    };
    const queryIds = [`${N}query.custom_repair_bill_list`];
    return [
      {
        ...of,
        figureId: BILL_LATE,
        label: 'Days late',
        value: { kind: 'count', unit: 'days' },
        known: 'every',
        rests: { queryIds, fieldIds: [OUT_FIELDS.bills.due] },
      },
      {
        ...of,
        figureId: BILL_TWICE,
        label: 'Twice what is left',
        value: { kind: 'money', currency: { columnId: BILL_TWICE_IN } },
        beside: [
          {
            columnId: BILL_TWICE_IN,
            label: 'Currency',
            value: { kind: 'text' },
          },
        ],
        known: 'every',
        rests: { queryIds, fieldIds: [OUT_FIELDS.bills.left] },
      },
      {
        ...of,
        figureId: BILL_SAID,
        label: 'In words',
        value: { kind: 'text' },
        known: 'shown',
        rests: { queryIds, fieldIds: [] },
      },
    ];
  },
  sources: (revision) => {
    const entities = new Set(
      (
        ((revision as { entities?: readonly { entityId?: unknown }[] })
          .entities ?? []) as readonly { entityId?: unknown }[]
      ).map(({ entityId }) => String(entityId)),
    );
    const parts = (['bills', 'hires'] as const).filter((part) =>
      entities.has(OUT_TYPES[part]),
    );
    if (parts.length < 2) return [];
    return [
      {
        sourceId: MONEY_OUT,
        label: 'Money still to come',
        row: 'One bill or hire, with what is still to be paid.',
        columns,
        standsFor: { columnId: OUT.record },
        parts: parts.map((part) => ({
          partId: OUT_PARTS[part],
          label: part === 'bills' ? 'Bills' : 'Hires',
          rests: {
            queryIds: [
              `${N}query.${OUT_TYPES[part].split(':entity.')[1]!}_list`,
            ],
            fieldIds: [],
            nameFieldIds: [OUT_FIELDS[part].name],
          },
        })),
        speaksOf: 'now',
        companies: 'one',
        narrowedBy: [OUT.record],
        order: [{ columnId: OUT.due, direction: 'ascending' }],
        limits: { rows: OUT_LIMIT },
      },
    ];
  },
};
registerEngineSourceProvider(moneyOutEngine);
