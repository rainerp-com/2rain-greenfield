/**
 * SMART-LIST-1: what a saved view keeps by comparing a value: a day against the
 * company's own day, a number, an amount in one currency, or whether it is
 * filled in. Up to eight tests, all of them or any of them. They stand in the
 * list's one statement, before the page is cut, so the page, the count on its
 * tab, a card that counts the view and the CSV cannot differ.
 *
 * What is compared is a field of the listed record, a link of it (filled in or
 * not) or a FIGURE an engine declares of it (`engine-sources.ts`). A test never
 * holds for a value that is not there; "is empty" is asked by its own name.
 */
import { z } from 'zod';

import { engineFiguresOf, type EngineValue } from './engine-sources.js';

/** An older reader would show the whole list under the view's name. */
export const VIEW_CONDITION_SURFACE_READER = 263;
export const MAXIMUM_VIEW_TESTS = 8;
/** Ten years: beyond it a number of days is a typing mistake. */
export const MAXIMUM_VIEW_DAYS = 3_660;

const realDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u)
  .refine((day) => {
    const at = new Date(`${day}T00:00:00Z`);
    return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(day);
  }, 'A real day');
const amount = z
  .string()
  .max(40)
  .regex(/^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/u);
const days = z.int().min(0).max(MAXIMUM_VIEW_DAYS);
const code = z.string().regex(/^[A-Z]{3}$/u);

const PLAIN = [
  'beforeToday',
  'today',
  'afterToday',
  'thisWeek',
  'thisMonth',
  'empty',
  'filled',
] as const;
const BY_DAYS = ['lastDays', 'nextDays', 'olderThanDays'] as const;

type Compare = {
  readonly of: string;
  readonly currency?: string;
  readonly currencyField?: string;
};
/** Written out: a request holds no key without a value. */
export type ViewTest =
  | { readonly of: string; readonly is: (typeof PLAIN)[number] }
  | {
      readonly of: string;
      readonly is: (typeof BY_DAYS)[number];
      readonly days: number;
    }
  | {
      readonly of: string;
      readonly is: 'betweenDays';
      readonly from: string;
      readonly to: string;
    }
  | (Compare & {
      readonly is: 'moreThan' | 'lessThan';
      readonly value: string;
    })
  | (Compare & {
      readonly is: 'between';
      readonly low: string;
      readonly high: string;
    });
export type ViewTestKind = ViewTest['is'];
export type ViewConditions = {
  readonly match: 'all' | 'any';
  readonly tests: readonly ViewTest[];
};

const shapes = (id: z.ZodType<string>) => {
  const of = id;
  // The currency an amount is compared in, and the value of the record that
  // says its own. A person says the first; Customize adds the second.
  const money = { currency: code.optional(), currencyField: id.optional() };
  return [
    z.strictObject({ of, is: z.enum(PLAIN) }),
    /** `lastDays` and `nextDays` hold today; `olderThanDays` begins after them. */
    z.strictObject({ of, is: z.enum(BY_DAYS), days }),
    z
      .strictObject({
        of,
        is: z.literal('betweenDays'),
        from: realDay,
        to: realDay,
      })
      .refine(({ from, to }) => from <= to, 'The first day comes first'),
    z.strictObject({
      of,
      is: z.enum(['moreThan', 'lessThan']),
      value: amount,
      ...money,
    }),
    z.strictObject({
      of,
      is: z.literal('between'),
      low: amount,
      high: amount,
      ...money,
    }),
  ] as const;
};

/** One test as a person's draft, a stored view and a request spell it. */
export const viewTestSchema = (id: z.ZodType<string>) => z.union(shapes(id));
export const viewConditionsSchema = (
  id: z.ZodType<string>,
): z.ZodType<ViewConditions> =>
  z.strictObject({
    match: z.enum(['all', 'any']),
    tests: z.array(viewTestSchema(id)).min(1).max(MAXIMUM_VIEW_TESTS),
  }) as unknown as z.ZodType<ViewConditions>;

/** The canonical ID shape, as `engine-sources.ts` keeps it. */
const ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const Requested = viewConditionsSchema(z.string().max(240).regex(ID));
/** The conditions a request carries, or null when it is no such thing. */
export function parseViewConditions(value: unknown): ViewConditions | null {
  const parsed = Requested.safeParse(value);
  return parsed.success ? parsed.data : null;
}

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown): readonly Row[] =>
  Array.isArray(value) ? value.filter(isRow) : [];
const target = (value: unknown): string =>
  isRow(value) ? String(value.targetId ?? '') : '';

/** Whether a saved view keeps its rows by such tests. */
export const comparesValues = (view: {
  readonly conditions?: unknown;
}): boolean => view.conditions !== undefined;

/** Whether any List of these surfaces has such a view. */
export const surfacesCompareValues = (surfaces: readonly unknown[]): boolean =>
  rows(surfaces).some(
    ({ list }) => isRow(list) && rows(list.views).some(comparesValues),
  );

const RELATIVE: ReadonlySet<ViewTestKind> = new Set([
  'beforeToday',
  'today',
  'afterToday',
  'thisWeek',
  'thisMonth',
  ...BY_DAYS,
]);
/** Whether the test needs to know which day it is for the company. */
export const asksToday = ({ is }: { readonly is: ViewTestKind }): boolean =>
  RELATIVE.has(is);

const DAY_TESTS: readonly ViewTestKind[] = [...RELATIVE, 'betweenDays'];
const NUMBER_TESTS: readonly ViewTestKind[] = [
  'moreThan',
  'lessThan',
  'between',
];
const FILLED_TESTS: readonly ViewTestKind[] = ['empty', 'filled'];

/** The currency an amount is in: one for all, or the record's own field. */
export type ViewCurrency =
  | { readonly kind: 'fixed'; readonly code: string }
  | {
      readonly kind: 'stored';
      readonly fieldId: string;
      readonly codes: readonly string[];
    };

/** Something of the listed record that a view can go by. */
export interface ComparableValue {
  readonly of: string;
  readonly label: string;
  readonly kind: 'day' | 'number' | 'money' | 'text' | 'link';
  readonly tests: readonly ViewTestKind[];
  readonly currency?: ViewCurrency;
  /** It is a figure an engine declares, not a stored value. */
  readonly figure?: true;
}

type Model = {
  readonly fields: readonly unknown[];
  readonly relations?: readonly unknown[];
  readonly entities: readonly unknown[];
};

const testsOf = (kind: ComparableValue['kind']): readonly ViewTestKind[] =>
  kind === 'day'
    ? [...DAY_TESTS, ...FILLED_TESTS]
    : kind === 'number' || kind === 'money'
      ? [...NUMBER_TESTS, ...FILLED_TESTS]
      : FILLED_TESTS;

const figureKind = (value: EngineValue): ComparableValue['kind'] | null => {
  switch (value.kind) {
    case 'date':
    case 'instant':
      return 'day';
    case 'count':
    case 'quantity':
      return 'number';
    case 'money':
      return 'money';
    case 'text':
      return 'text';
    default:
      return null;
  }
};

/**
 * Everything of a record type a view of its list can go by. An amount is there
 * only with a currency its own record names: one kept on another record, or not
 * stated at all, cannot be compared. A link is there when the List shows it as
 * a column: that is where it has its name.
 */
export function comparableValues(
  model: Model,
  entityId: string,
  columns: readonly {
    readonly field: string;
    readonly label: string;
    readonly relation?: unknown;
  }[],
): readonly ComparableValue[] {
  const entity = rows(model.entities).find((e) => e.entityId === entityId);
  const amounts = rows(
    isRow(entity?.reportSource) ? entity.reportSource.amounts : undefined,
  );
  const fields = rows(model.fields).flatMap((field): ComparableValue[] => {
    if (field.lifecycle === 'retired' || target(field.entity) !== entityId)
      return [];
    const type = isRow(field.fieldType) ? field.fieldType.kind : undefined;
    const own = { of: String(field.fieldId), label: String(field.label) };
    const as = (kind: ComparableValue['kind'], currency?: ViewCurrency) => [
      { ...own, kind, tests: testsOf(kind), ...(currency && { currency }) },
    ];
    switch (type) {
      case 'dateFieldType':
        return as('day');
      case 'dateTimeFieldType':
        return isRow(field.fieldType) &&
          field.fieldType.timezoneSemantics === 'utcInstant'
          ? as('day')
          : [];
      case 'integerFieldType':
      case 'quantityFieldType':
        return as('number');
      case 'exactDecimalFieldType': {
        const stated = amounts.find((one) => one.fieldId === field.fieldId);
        if (!stated) return as('number');
        const { currency } = stated;
        if (!isRow(currency)) return [];
        if (currency.kind === 'fixed')
          return as('money', {
            kind: 'fixed',
            code: String(currency.currencyCode),
          });
        return currency.via === undefined
          ? as('money', {
              kind: 'stored',
              fieldId: String(currency.fieldId),
              codes: (currency.codes as readonly string[] | undefined) ?? [],
            })
          : [];
      }
      case 'textFieldType':
      case 'enumFieldType':
        return as('text');
      default:
        return [];
    }
  });
  const links = rows(model.relations).flatMap((link): ComparableValue[] => {
    const column = columns.find(
      ({ field, relation }) => relation === true && field === link.relationId,
    );
    return column &&
      link.lifecycle !== 'retired' &&
      link.cardinality === 'manyToOne' &&
      target(link.sourceEntity) === entityId
      ? [
          {
            of: column.field,
            label: column.label,
            kind: 'link',
            tests: FILLED_TESTS,
          },
        ]
      : [];
  });
  const figures = engineFiguresOf(model, entityId).flatMap(
    ({ figureId, label, value, beside, known }): ComparableValue[] => {
      const kind = figureKind(value);
      if (known !== 'every' || kind === null) return [];
      const currency: ViewCurrency | undefined =
        value.kind !== 'money'
          ? undefined
          : typeof value.currency === 'string'
            ? { kind: 'fixed', code: value.currency }
            : {
                kind: 'stored',
                fieldId: value.currency.columnId,
                codes:
                  beside?.some(
                    ({ columnId }) =>
                      typeof value.currency === 'object' &&
                      columnId === value.currency.columnId,
                  ) === true
                    ? []
                    : ['none'],
              };
      return [
        {
          of: figureId,
          label,
          kind,
          tests: testsOf(kind),
          ...(currency && { currency }),
          figure: true,
        },
      ];
    },
  );
  return [...fields, ...links, ...figures];
}

/** Compares two exact decimals as they are written, without rounding. */
export function compareDecimals(left: string, right: string): number {
  const scale = Math.max(
    ...[left, right].map((v) => (v.split('.')[1] ?? '').length),
  );
  const whole = (value: string) => {
    const [int = '0', part = ''] = value.replace('-', '').split('.');
    const digits = BigInt(int + part.padEnd(scale, '0'));
    return value.startsWith('-') ? -digits : digits;
  };
  const [a, b] = [whole(left), whole(right)];
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Why a test cannot stand on the list of this record type, in the owner's
 * words; null when it can. Customize and the canonical check both ask it.
 */
export function viewTestProblem(
  values: readonly ComparableValue[],
  test: ViewTest,
  list: { readonly recordLabel: string; readonly oneCompany: boolean },
): string | null {
  const value = values.find(({ of }) => of === test.of);
  if (!value)
    return `${list.recordLabel} has no such date, number, amount or link that a view can go by.`;
  const { label, kind, currency } = value;
  if (!value.tests.includes(test.is))
    return kind === 'day'
      ? `${label} is a date. Compare it with a day.`
      : kind === 'number' || kind === 'money'
        ? `${label} is a number. Compare it with a number.`
        : `A view can only ask whether ${label} is filled in.`;
  if (asksToday(test) && !list.oneCompany)
    return `${list.recordLabel} belongs to every company, and each has its own day. Compare ${label} with fixed days.`;
  if ('low' in test && compareDecimals(test.low, test.high) > 0)
    return `Give the lower number of ${label} first.`;
  const asked = 'currency' in test ? test.currency : undefined;
  if (kind === 'money' && NUMBER_TESTS.includes(test.is)) {
    if (asked === undefined)
      return `Say in which currency ${label} is compared.`;
    const codes =
      currency?.kind === 'fixed' ? [currency.code] : (currency?.codes ?? []);
    if (codes.length > 0 && !codes.includes(asked))
      return `${label} is not kept in ${asked}. Choose ${codes.join(' or ')}.`;
  } else if (asked !== undefined)
    return `${label} is not an amount, so it has no currency.`;
  return null;
}

/** A test as it is stored: with the value that says the record's currency. */
export function boundViewTest(
  values: readonly ComparableValue[],
  test: ViewTest,
): ViewTest {
  if (!('currency' in test) || test.currency === undefined) return test;
  const currency = values.find(({ of }) => of === test.of)?.currency;
  const own = Object.fromEntries(
    Object.entries(test).filter(([key]) => key !== 'currencyField'),
  ) as ViewTest;
  return currency?.kind === 'stored'
    ? ({ ...own, currencyField: currency.fieldId } as ViewTest)
    : own;
}

/** The first problem of a view's conditions, or null. */
export function viewConditionsProblem(
  values: readonly ComparableValue[],
  { tests }: ViewConditions,
  list: Parameters<typeof viewTestProblem>[2],
): string | null {
  const said = tests.map((test) => JSON.stringify(test));
  if (new Set(said).size !== said.length)
    return 'The same condition stands there twice. Give each once.';
  for (const test of tests) {
    const problem = viewTestProblem(values, test, list);
    if (problem !== null) return problem;
    if (JSON.stringify(boundViewTest(values, test)) !== JSON.stringify(test))
      return 'An amount is compared beside the currency its own record names.';
  }
  return null;
}

/** The stored values the tests read: each must be one the list's query reads. */
export function comparedFieldIds(
  values: readonly ComparableValue[],
  { tests }: ViewConditions,
): readonly string[] {
  const read = tests.flatMap((test) => {
    const value = values.find(({ of }) => of === test.of);
    return !value || value.figure || value.kind === 'link'
      ? []
      : [
          value.of,
          ...('currencyField' in test && test.currencyField !== undefined
            ? [test.currencyField]
            : []),
        ];
  });
  return [...new Set(read)];
}

const count = (n: number) => `${String(n)} ${n === 1 ? 'day' : 'days'}`;
/** One test in words, the same on the list, the form and the approval. */
export function viewTestWords(label: string, test: ViewTest): string {
  const money = (value: string) =>
    'currency' in test && test.currency !== undefined
      ? `${test.currency} ${value}`
      : value;
  switch (test.is) {
    case 'beforeToday':
      return `${label} is before today`;
    case 'today':
      return `${label} is today`;
    case 'afterToday':
      return `${label} is after today`;
    case 'thisWeek':
      return `${label} is this week`;
    case 'thisMonth':
      return `${label} is this month`;
    case 'lastDays':
      return `${label} is today or within the last ${count(test.days)}`;
    case 'nextDays':
      return `${label} is today or within the next ${count(test.days)}`;
    case 'olderThanDays':
      return `${label} is more than ${count(test.days)} ago`;
    case 'betweenDays':
      return test.from === test.to
        ? `${label} is ${test.from}`
        : `${label} is from ${test.from} to ${test.to}`;
    case 'moreThan':
      return `${label} is more than ${money(test.value)}`;
    case 'lessThan':
      return `${label} is less than ${money(test.value)}`;
    case 'between':
      return `${label} is from ${money(test.low)} to ${money(test.high)}`;
    case 'empty':
      return `${label} is empty`;
    case 'filled':
      return `${label} is filled in`;
  }
}

/** All the tests of a view as one sentence without its full stop. */
export function viewConditionWords(
  { match, tests }: ViewConditions,
  labelOf: (of: string) => string,
): string {
  const words = tests.map((test) => viewTestWords(labelOf(test.of), test));
  const joint = match === 'all' ? ' and ' : ' or ';
  return `keeps only records where ${words.join(joint)}`;
}

/** What an approver and the person looking are told beside it. */
export const VIEW_CONDITION_MEANING =
  'Days are the company’s own days, and a week begins on Monday. A record without the value is left out unless the view asks for empty ones. Who may not see the value cannot open this view.';
