/**
 * SMART-LIST-1: what the engine of stages that must be done by a day
 * (`step-deadline.ts`) lets others list: one row for each record that waits in
 * such a stage, with the day it is due and how many days that is ago; and those
 * two as figures beside a record of the type.
 */
import type { Condition } from './condition.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineFigureDeclaration,
  type EngineRests,
  type ReadySourceList,
} from './engine-sources.js';
import {
  bindStepDeadlines,
  declaresStepDeadlines,
  StepDeadlineRefusal,
  type BoundStepDeadline,
} from './step-deadline.js';

const P = 'northstar.steps';
export const STEP_DUE_PROVIDER = P;
export const STEP_DUE_SOURCE = `${P}:source.due`;
/** At most this many records are looked at in one read, over all the stages. */
export const STEP_DUE_LIMIT = 20_000;
export const STEP_DUE = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  type: `${P}:column.type`,
  stage: `${P}:column.stage`,
  since: `${P}:column.since`,
  due: `${P}:column.due`,
  late: `${P}:column.late`,
  gap: `${P}:column.gap`,
  place: `${P}:column.place`,
} as const;
/** Why no day can be told, by the option of the column. */
export const STEP_GAPS = {
  /** The date a rule goes by is empty; each says which one. */
  noDate: (fieldId: string) =>
    `${P}:gap.no_date_${fieldId.split(':field.')[1] ?? 'date'}`,
  noBegin: `${P}:gap.no_begin`,
  noDay: `${P}:gap.no_day`,
} as const;

/** What one rule rests on: its list, its date, the days the company is closed. */
const restsOf = (rule: BoundStepDeadline): EngineRests => {
  const closed =
    rule.by.kind === 'workingDays' && rule.by.closed && rule.closedListQueryId;
  return {
    queryIds: [rule.listQueryId, ...(closed ? [closed] : [])],
    // Closed days of which a person sees none, or only their own, would give
    // another day than the company's.
    ...(closed && { wholeQueryIds: [closed] }),
    fieldIds: rule.by.kind === 'field' ? [rule.by.fieldId] : [],
    nameFieldIds: rule.titleFieldIds,
  };
};
export const stepPartId = (rule: number) => `${P}:part.r${String(rule + 1)}`;

const figureIds = (entityId: string) => {
  const local = entityId.split(':entity.')[1] ?? 'type';
  return { due: `${P}:figure.due_${local}`, late: `${P}:figure.late_${local}` };
};
export const stepFigureOf = (figureId: string): 'due' | 'late' =>
  figureId.startsWith(`${P}:figure.due_`) ? 'due' : 'late';

const hasPlaces = (revision: unknown): boolean =>
  (
    (revision as { readonly operations?: readonly unknown[] }).operations ?? []
  ).some(
    (operation) =>
      (operation as { readonly booking?: { readonly records?: unknown } })
        .booking?.records === 'moments',
  );

/** The rules of a design, or none while one of them cannot stand. */
export function stepRules(revision: unknown): readonly BoundStepDeadline[] {
  if (!declaresStepDeadlines(revision)) return [];
  try {
    return bindStepDeadlines(revision);
  } catch (error) {
    if (error instanceof StepDeadlineRefusal) return [];
    throw error;
  }
}

/** What is late, what is due today, and what cannot be told. */
const readyLate = (
  columns: readonly EngineColumnDeclaration[],
): ReadySourceList => {
  const shown = (...left: readonly string[]) =>
    columns.flatMap(({ columnId }) =>
      columnId === STEP_DUE.record || left.includes(columnId) ? [] : [columnId],
    );
  const due = { kind: 'engine', schemaVersion: 'v6', valueId: STEP_DUE.due };
  const today = { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 };
  const when = (operator: 'lessThan' | 'equal') =>
    ({
      kind: 'comparison',
      schemaVersion: 'v6',
      operator,
      left: due,
      right: today,
    }) as Condition;
  const sort = [{ column: STEP_DUE.due, direction: 'ascending' as const }];
  return {
    label: 'Late',
    views: [
      {
        label: 'Late',
        columns: shown(STEP_DUE.gap),
        sort,
        conditions: when('lessThan'),
      },
      {
        label: 'Due today',
        columns: shown(STEP_DUE.gap, STEP_DUE.late),
        sort,
        conditions: when('equal'),
      },
      {
        label: 'Not known',
        columns: shown(STEP_DUE.due, STEP_DUE.late),
        conditions: {
          kind: 'not',
          schemaVersion: 'v6',
          term: { kind: 'required', schemaVersion: 'v6', operand: due },
        } as Condition,
      },
    ],
  };
};

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const rules = stepRules(revision);
    if (rules.length === 0) return [];
    const types = new Map(
      rules.map(({ entityId, entityLabel }) => [entityId, entityLabel]),
    );
    // Two stages of one name are told apart by their record type.
    const shared = (rule: BoundStepDeadline) =>
      rules.some(
        (other) =>
          other.stateLabel === rule.stateLabel &&
          other.stateId !== rule.stateId,
      );
    const stages = new Map(
      rules.map((rule) => [
        rule.stateId,
        shared(rule)
          ? `${rule.stateLabel} (${rule.entityLabel})`
          : rule.stateLabel,
      ]),
    );
    const options = (from: ReadonlyMap<string, string>) =>
      [...from].map(([optionId, label]) => ({ optionId, label }));
    const columns: EngineColumnDeclaration[] = [
      {
        columnId: STEP_DUE.record,
        label: 'Record',
        value: {
          kind: 'record',
          typeIds: [...types.keys()],
          title: { columnId: STEP_DUE.title },
        },
      },
      {
        columnId: STEP_DUE.title,
        label: 'Name',
        value: { kind: 'text' },
        empty: true,
      },
      {
        columnId: STEP_DUE.type,
        label: 'Kind',
        value: { kind: 'choice', options: options(types) },
      },
      {
        columnId: STEP_DUE.stage,
        label: 'Stage',
        value: { kind: 'choice', options: options(stages) },
      },
      {
        columnId: STEP_DUE.since,
        label: 'Since',
        value: { kind: 'date' },
        empty: true,
      },
      {
        columnId: STEP_DUE.due,
        label: 'Due',
        value: { kind: 'date' },
        empty: true,
      },
      {
        columnId: STEP_DUE.late,
        label: 'Days late',
        value: { kind: 'count', unit: 'days' },
        empty: true,
      },
      {
        columnId: STEP_DUE.gap,
        label: 'Why it is not known',
        value: {
          kind: 'choice',
          options: [
            ...[
              ...new Map(
                rules.flatMap(({ by, fieldLabel }) =>
                  by.kind === 'field'
                    ? [[by.fieldId, fieldLabel ?? 'The date'] as const]
                    : [],
                ),
              ),
            ].map(([fieldId, label]) => ({
              optionId: STEP_GAPS.noDate(fieldId),
              label: `“${label}” is empty, so it cannot be said when it is late. Fill it in on the record.`,
            })),
            {
              optionId: STEP_GAPS.noBegin,
              label:
                'It is not known when this stage began, so it cannot be said when it is late.',
            },
            {
              optionId: STEP_GAPS.noDay,
              label:
                'The closed days leave no working day, so it cannot be said when it is late. Correct the closed days.',
            },
          ],
        },
        empty: true,
      },
      ...(hasPlaces(revision)
        ? [
            {
              columnId: STEP_DUE.place,
              label: 'Where it is',
              value: { kind: 'text' as const },
              empty: true as const,
              known: 'shown' as const,
            },
          ]
        : []),
    ];
    return [
      {
        sourceId: STEP_DUE_SOURCE,
        label: 'Due by a day',
        row: 'One record in a stage that must be done by a day.',
        columns,
        standsFor: { columnId: STEP_DUE.record },
        parts: rules.map((rule, at) => ({
          partId: stepPartId(at),
          label: `${rule.entityLabel}: ${rule.stateLabel}`,
          rests: restsOf(rule),
        })),
        speaksOf: 'now',
        companies: 'one',
        narrowedBy: [STEP_DUE.record],
        order: [
          { columnId: STEP_DUE.due, direction: 'ascending' },
          { columnId: STEP_DUE.title, direction: 'ascending' },
        ],
        limits: { rows: STEP_DUE_LIMIT },
        ready: [readyLate(columns)],
      },
    ];
  },
  figures: (revision) => {
    const byType = new Map<string, BoundStepDeadline[]>();
    for (const rule of stepRules(revision))
      byType.set(rule.entityId, [...(byType.get(rule.entityId) ?? []), rule]);
    return [...byType].flatMap(([entityId, rules]) => {
      const rests = rules.map(restsOf);
      const every = (key: 'queryIds' | 'wholeQueryIds' | 'fieldIds') => [
        ...new Set(rests.flatMap((one) => one[key] ?? [])),
      ];
      const ids = figureIds(entityId);
      const own: Omit<EngineFigureDeclaration, 'figureId' | 'label' | 'value'> =
        {
          ofTypeId: entityId,
          rests: {
            queryIds: every('queryIds'),
            wholeQueryIds: every('wholeQueryIds'),
            fieldIds: every('fieldIds'),
          },
          known: 'every',
          speaksOf: 'now',
          limits: { rows: STEP_DUE_LIMIT },
        };
      return [
        {
          ...own,
          figureId: ids.due,
          label: 'Stage due',
          value: { kind: 'date' as const },
        },
        {
          ...own,
          figureId: ids.late,
          label: 'Days late',
          value: { kind: 'count' as const, unit: 'days' },
        },
      ];
    });
  },
});

/** What an older first page that shows Late shows: how many are on the first
 * view of the company's own list of what is due, once it has made one. */
export function lateCard<T extends string>(
  surfaces: readonly {
    readonly surfaceId: T;
    readonly lifecycle?: unknown;
    readonly list?:
      | {
          readonly source?: { readonly sourceId: string } | undefined;
          readonly views: readonly { readonly viewId: string }[];
        }
      | undefined;
  }[],
) {
  const due = surfaces.find(
    ({ lifecycle, list }) =>
      lifecycle !== 'retired' && list?.source?.sourceId === STEP_DUE_SOURCE,
  );
  const view = due?.list?.views[0]?.viewId;
  return due
    ? {
        kind: 'card' as const,
        surface: due.surfaceId,
        ...(view !== undefined && { view }),
        sumField: undefined,
      }
    : null;
}
