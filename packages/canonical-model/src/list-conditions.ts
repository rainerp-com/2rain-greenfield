/**
 * SMART-LIST-1: what a condition on a List can be asked of: the stored values
 * of the listed record, its links and what the records they name hold, and what
 * engines declare of it. The words, the checks and the answer are the one
 * language of `condition.ts`; this file only says what there is to compare.
 */
import {
  bindCondition,
  conditionProblem,
  conditionReads,
  type BoundCondition,
  type Condition,
  type ConditionCurrency,
  type ConditionValue,
} from './condition.js';
import {
  type EngineCatalogue,
  type EngineColumnDeclaration,
  type EngineValue,
} from './engine-sources.js';
import { linkedListQueryId } from './linked-view-filter.js';

/** An older reader would show the whole list under the view's name. */
export const VIEW_CONDITION_SURFACE_READER = 273;
/** How many columns a view adds up under its rows. */
export const MAXIMUM_VIEW_TOTALS = 4;

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown): readonly Row[] =>
  Array.isArray(value) ? value.filter(isRow) : [];
const target = (value: unknown): string =>
  isRow(value) ? String(value.targetId ?? '') : '';
const schemaVersion = 'v6' as const;

/** Whether a saved view keeps its rows by a condition. */
export const hasCondition = (view: {
  readonly conditions?: unknown;
}): boolean => view.conditions !== undefined;

/** Whether any List of these surfaces has such a view. */
export const surfacesHaveConditions = (surfaces: readonly unknown[]): boolean =>
  rows(surfaces).some(
    ({ list }) => isRow(list) && rows(list.views).some(hasCondition),
  );

type Model = {
  readonly fields: readonly unknown[];
  readonly entities: readonly unknown[];
  readonly relations?: readonly unknown[];
  readonly queries?: readonly unknown[];
};
type Columns = readonly {
  readonly field: string;
  readonly label: string;
  readonly relation?: unknown;
  readonly reference?:
    { readonly query: { readonly targetId: string } } | undefined;
}[];

type Described = Pick<ConditionValue, 'kind' | 'currency' | 'options'>;
interface Named {
  readonly id: string;
  readonly label: string;
  readonly described: Described;
}

/** What a stored field is to a condition; null when nothing can be asked of it.
 * An amount counts only with a currency its own record names. */
function describedField(
  field: Row,
  amounts: readonly Row[],
  /** Of a line: its link to the record that may name the currency. */
  parent?: string,
): Described | null {
  const type = isRow(field.fieldType) ? field.fieldType : {};
  switch (type.kind) {
    case 'dateFieldType':
      return { kind: 'day' };
    case 'dateTimeFieldType':
      return type.timezoneSemantics === 'utcInstant'
        ? { kind: 'moment' }
        : null;
    case 'integerFieldType':
    case 'quantityFieldType':
      return { kind: 'number' };
    case 'exactDecimalFieldType': {
      const stated = amounts.find((one) => one.fieldId === field.fieldId);
      if (!stated) return { kind: 'number' };
      const { currency } = stated;
      if (!isRow(currency)) return null;
      const via = currency.via;
      const ofParent =
        parent !== undefined &&
        Array.isArray(via) &&
        via.length === 1 &&
        String(via[0]) === parent;
      if (via !== undefined && !ofParent) return null;
      return {
        kind: 'money',
        currency:
          currency.kind === 'fixed'
            ? { kind: 'fixed', code: String(currency.currencyCode) }
            : {
                kind: 'stored',
                by: String(currency.fieldId),
                codes: (currency.codes as readonly string[] | undefined) ?? [],
                ...(ofParent && { ofParent: true as const }),
              },
      };
    }
    case 'textFieldType':
      return { kind: 'text' };
    case 'booleanFieldType':
      return { kind: 'yesNo' };
    case 'enumFieldType':
      return {
        kind: 'choice',
        options: rows(type.options).map((option) => ({
          optionId: String(option.optionId),
          label: String(option.label),
        })),
      };
    default:
      return null;
  }
}

/** What a declared value of an engine is to a condition. */
export function describedEngineValue(value: EngineValue): Described | null {
  switch (value.kind) {
    case 'date':
      return { kind: 'day' };
    case 'instant':
      return { kind: 'moment' };
    case 'count':
    case 'quantity':
      return { kind: 'number' };
    case 'money': {
      const currency: ConditionCurrency =
        typeof value.currency === 'string'
          ? { kind: 'fixed', code: value.currency }
          : { kind: 'stored', by: value.currency.columnId, codes: [] };
      return { kind: 'money', currency };
    }
    case 'choice':
      return { kind: 'choice', options: value.options };
    case 'yesNo':
      return { kind: 'yesNo' };
    case 'text':
      return { kind: 'text' };
    case 'record':
      return { kind: 'link' };
    case 'page':
      return null;
  }
}
/** The columns of an engine's source, as a condition can be asked of them. */
export const engineColumnValues = (
  columns: readonly EngineColumnDeclaration[],
): readonly ConditionValue[] =>
  columns.flatMap(({ columnId, label, value }) => {
    const described = describedEngineValue(value);
    return described
      ? [
          {
            operand: {
              kind: 'engine' as const,
              schemaVersion,
              valueId: columnId,
            },
            label,
            ...described,
          },
        ]
      : [];
  });

const amountsOf = (model: Model, entityId: string) => {
  const entity = rows(model.entities).find((e) => e.entityId === entityId);
  return rows(
    isRow(entity?.reportSource) ? entity.reportSource.amounts : undefined,
  );
};
const fieldsOf = (model: Model, entityId: string, parent?: string) => {
  const amounts = amountsOf(model, entityId);
  return rows(model.fields).flatMap((field) => {
    const described =
      field.lifecycle !== 'retired' && target(field.entity) === entityId
        ? describedField(field, amounts, parent)
        : null;
    return described
      ? [{ id: String(field.fieldId), label: String(field.label), described }]
      : [];
  });
};

/** The stages of a type, under the field the compiler gives them. */
function stageOf(
  model: Model & { readonly stateMachines?: unknown },
  entityId: string,
): Named | null {
  const machine = rows(model.stateMachines).find(
    (one) => target(one.entity) === entityId && one.lifecycle !== 'retired',
  );
  if (!machine) return null;
  const [namespace, local] = String(machine.machineId).split(':');
  return {
    id: `${namespace!}:derived_state_field.${local!}`,
    label: 'Status',
    described: {
      kind: 'choice',
      options: rows(machine.states).map((state) => ({
        optionId: String(state.stateId),
        label: String(state.label),
      })),
    },
  };
}
/** Fields and the stage of a type, each once: a finished design also lists the
 * stage among its fields. */
function valuesOf(
  model: Model,
  entityId: string,
  parent?: string,
): readonly Named[] {
  const stage = stageOf(model, entityId);
  return [
    ...(stage ? [stage] : []),
    ...fieldsOf(model, entityId, parent).filter(({ id }) => id !== stage?.id),
  ];
}

/**
 * Everything a condition of this List can be asked of. A link, and what the
 * record it names holds, is there when the List shows it as a column: that is
 * where it has its name, and the list by which its record is read. Of a linked
 * record only what that list reads already is offered, unless `any` says that
 * the caller will add it.
 */
export function listConditionValues(
  model: Model,
  entityId: string,
  columns: Columns,
  /** Of this very design, asked once by whoever looks at it; without it only
   * what the design itself holds. */
  catalogue?: Pick<EngineCatalogue, 'figuresOf'>,
  any: (linkedEntityId: string) => boolean = () => false,
  /** OUTSIDE-1-A1: for a caller that reads the stored rows itself. */
  wide: {
    /** The rows are lines: their link to the record they belong to. */
    readonly parent?: string;
    /** Also linked amounts in the currency their own record names. */
    readonly linkedCurrency?: true;
  } = {},
): readonly ConditionValue[] {
  const own = valuesOf(model, entityId, wide.parent).map(
    ({ id, label, described }): ConditionValue => ({
      operand: { kind: 'field', schemaVersion, fieldId: id, select: 'value' },
      label,
      ...described,
    }),
  );
  const links = rows(model.relations).flatMap((link): ConditionValue[] => {
    const relationId = String(link.relationId);
    const column = columns.find(
      ({ field, relation }) => relation === true && field === relationId,
    );
    if (
      !column ||
      link.lifecycle === 'retired' ||
      link.cardinality !== 'manyToOne' ||
      target(link.sourceEntity) !== entityId
    )
      return [];
    const filled: ConditionValue = {
      operand: { kind: 'link', schemaVersion, relationId },
      label: column.label,
      kind: 'link',
    };
    const readBy = linkedListQueryId(columns, relationId);
    const linked = target(link.targetEntity);
    const read = new Set(
      rows(
        rows(model.queries).find((query) => query.queryId === readBy)
          ?.selections,
      ).map((selection) => target(selection.field)),
    );
    return [
      filled,
      ...(readBy === null
        ? []
        : valuesOf(model, linked)
            .filter(({ id }) => read.has(id) || any(linked))
            // A linked amount in the currency its own record names is not
            // offered: that currency would have to be read as well.
            .filter(
              ({ described: { currency } }) =>
                wide.linkedCurrency || currency?.kind !== 'stored',
            )
            .map(({ id, label, described }): ConditionValue => ({
              operand: {
                kind: 'path',
                schemaVersion,
                relationIds: [relationId],
                fieldId: id,
              },
              label: `${column.label}: ${label}`,
              ...described,
              readBy,
            }))),
    ];
  });
  const figures = (catalogue?.figuresOf.get(entityId) ?? []).flatMap(
    ({ figureId, label, value, known }) =>
      known === 'every'
        ? engineColumnValues([{ columnId: figureId, label, value }])
        : [],
  );
  return [...own, ...links, ...figures];
}

/** The stored values a condition reads: each must be one the list's query reads. */
export function comparedFieldIds({
  where,
  currencies = [],
}: BoundCondition): readonly string[] {
  const own = conditionReads(where).flatMap((operand) =>
    operand.kind === 'field' ? [operand.fieldId] : [],
  );
  return [
    ...new Set([
      ...own,
      ...currencies.flatMap(({ of, by }) => (own.includes(of) ? [by] : [])),
    ]),
  ];
}

/** The values of engines a condition compares, with the currency beside one. */
export function engineReadsOf({
  where,
  currencies = [],
}: BoundCondition): readonly string[] {
  const own = conditionReads(where).flatMap((operand) =>
    operand.kind === 'engine' ? [operand.valueId] : [],
  );
  return [
    ...new Set([
      ...own,
      ...currencies.flatMap(({ of, by }) => (own.includes(of) ? [by] : [])),
    ]),
  ];
}

/** The values of linked records a condition reads, with the list each is read
 * by. One that names no such list is refused by whoever reads. */
export function linkedReadsOf({ where, links = [] }: BoundCondition): readonly {
  readonly relationId: string;
  readonly queryId: string;
  readonly fieldId: string;
}[] {
  return conditionReads(where).flatMap((operand) =>
    operand.kind === 'path'
      ? [
          {
            relationId: operand.relationIds[0]!,
            queryId:
              links.find(
                ({ relationId }) => relationId === operand.relationIds[0],
              )?.queryId ?? '',
            fieldId: operand.fieldId,
          },
        ]
      : [],
  );
}

/** Why a stored condition cannot stand on this List, or null. */
export function listConditionProblem(
  values: readonly ConditionValue[],
  bound: BoundCondition,
  at: Parameters<typeof conditionProblem>[2],
): string | null {
  const problem = conditionProblem(bound.where, values, at);
  if (problem !== null) return problem;
  return JSON.stringify(bindCondition(bound.where, values)) ===
    JSON.stringify(bound)
    ? null
    : 'A condition is stored with the currencies and links it rests on.';
}

/**
 * What a stored condition says of the design's own fields and links, without the
 * terms that go by a value of an engine; null when nothing else is left. Those
 * were judged when the change was drafted: an engine that declares something
 * else today must never make a stored design invalid.
 */
export function ofTheDesign(bound: BoundCondition): BoundCondition | null {
  const engine = new Set<string>();
  const kept = (one: Condition): Condition | null => {
    switch (one.kind) {
      case 'all':
      case 'any': {
        const terms = one.terms.flatMap((term) => kept(term) ?? []);
        return terms.length > 1 ? { ...one, terms } : (terms[0] ?? null);
      }
      case 'not': {
        const term = kept(one.term);
        return term && { ...one, term };
      }
      default: {
        const read = conditionReads(one).flatMap((operand) =>
          operand.kind === 'engine' ? [operand.valueId] : [],
        );
        read.forEach((id) => engine.add(id));
        return read.length ? null : one;
      }
    }
  };
  const where = kept(bound.where);
  if (!where) return null;
  const currencies = bound.currencies?.filter(({ of }) => !engine.has(of));
  return {
    where,
    ...(currencies?.length && { currencies }),
    ...(bound.links && { links: bound.links }),
  };
}

/** What an approver is told beside the words. */
export const CONDITION_MEANING =
  'Days are the own days of each record’s company, and a week begins on Monday. A record without the value, or with an amount in another currency, is left out unless the view asks for empty ones. Who may not see a value it goes by cannot open this view.';
