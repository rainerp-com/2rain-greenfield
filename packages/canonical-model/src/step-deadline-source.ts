/**
 * SMART-LIST-1: what the engine of stages that must be done by a day
 * (`step-deadline.ts`) lets others list: one row for each record that waits in
 * such a stage, with the day it is due and how many days that is ago; and those
 * two as figures beside a record of the type.
 */
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineFigureDeclaration,
  type EngineRests,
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
  noDate: `${P}:gap.no_date`,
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

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const rules = stepRules(revision);
    if (rules.length === 0) return [];
    const types = new Map(
      rules.map(({ entityId, entityLabel }) => [entityId, entityLabel]),
    );
    const stages = new Map(
      rules.map((rule) => [
        rule.stateId,
        types.size > 1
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
            {
              optionId: STEP_GAPS.noDate,
              label: 'The date is empty. Fill it in on the record.',
            },
            {
              optionId: STEP_GAPS.noBegin,
              label: 'It is not known when this stage began.',
            },
            {
              optionId: STEP_GAPS.noDay,
              label: 'The closed days leave no working day. Correct them.',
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
      },
    ];
  },
  figures: (revision) => {
    const byType = new Map<string, BoundStepDeadline[]>();
    for (const rule of stepRules(revision))
      byType.set(rule.entityId, [...(byType.get(rule.entityId) ?? []), rule]);
    return [...byType].flatMap(([entityId, rules]) => {
      const rests = rules.map(restsOf);
      const every = (key: keyof EngineRests) => [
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
