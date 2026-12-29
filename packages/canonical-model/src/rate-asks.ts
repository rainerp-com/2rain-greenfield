import { clockAskFields } from './clock-asks.js';
import {
  TimeClockOperationBinding,
  type TimeClockSetRateBinding,
} from './time-clock.js';

/**
 * MADE-COST-1: a cost rate by any field of the hour. "Add a pay rate" of a
 * record type may say, beside the person, what the work was (`by`): a choice of
 * the type, which its clock can ask at the end, or a record it links to. The
 * person may then be left out. Which rate counts for an hour, the database says
 * (`north_star_internal.labour_rate_for_hour`): the closest match.
 */

/** Operation family: an older runtime would ask for a person every time, and
 * drop what the rate is for. */
export const RATE_ASKS_OPERATION_READER = 285;
/** At most so many things a rate may say, beside its person. */
export const MOST_RATE_ASKS = 3;

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const active = (row: Json) =>
  row.lifecycle !== 'retired' && row.lifecycle !== 'deprecated';
const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');

/** The argument of the operation that says what a rate is for: one of its own
 * for each field, as a Task binds single values only. */
export const rateAskArgument = (fieldId: string): string => `about:${fieldId}`;

export type RateAsk = NonNullable<TimeClockSetRateBinding['by']>[number];

/** Whether any "Add a pay rate" says what a rate may be for. */
export const hasRateAsks = (definition: unknown): boolean =>
  rows(definition, 'operations').some(
    (operation) => (operation.timeClock as Json | undefined)?.by !== undefined,
  );

/** What a rate of this type may be for; null where only a person has one. */
export function rateAsksOf(
  definition: unknown,
  entityId: string,
): readonly RateAsk[] | null {
  for (const operation of rows(definition, 'operations')) {
    if (operation.timeClock === undefined || operation.lifecycle === 'retired')
      continue;
    const { data } = TimeClockOperationBinding.safeParse(operation.timeClock);
    if (data?.operation === 'setRate' && data.entityId === entityId)
      return data.by ?? null;
  }
  return null;
}

/** The choices of a type and its links to other records. */
export function rateAskFields(
  definition: unknown,
  entityId: string,
): readonly {
  readonly fieldId: string;
  readonly label: string;
  readonly kind: RateAsk['kind'];
  /** Decided by where the link leads, never by a word. */
  readonly person?: true;
}[] {
  const people = new Set(
    rows(definition, 'operations')
      .map((operation) => operation.timeClock as Json | undefined)
      .map((clock) => clock?.workerEntityId),
  );
  const typeOf = (id: string) =>
    rows(definition, 'entities').find(({ entityId: own }) => own === id);
  return [
    ...clockAskFields(definition, entityId)
      .filter(({ kind }) => kind === 'choice')
      .map(({ id, label }) => ({
        fieldId: id,
        label,
        kind: 'choice' as const,
      })),
    ...rows(definition, 'relations')
      .filter(
        (relation) =>
          active(relation) &&
          relation.ownership === 'reference' &&
          relation.cardinality === 'manyToOne' &&
          target(relation.sourceEntity) === entityId,
      )
      .map((relation) => ({
        fieldId: String(relation.relationId),
        label: String(
          relation.label ??
            typeOf(target(relation.targetEntity))?.label ??
            relation.relationId,
        ),
        kind: 'link' as const,
        ...(people.has(target(relation.targetEntity)) ||
        typeOf(target(relation.targetEntity))?.accountLinkTarget
          ? { person: true as const }
          : {}),
      })),
  ];
}

/** The binding as a release is read: each in the words it has now, a choice
 * with its options; one that left the type is asked no more. */
export function compiledRateAsks<T extends object>(
  definition: unknown,
  clock: T,
): T {
  const { by, entityId } = clock as { by?: RateAsk[]; entityId?: string };
  if (!by) return clock;
  const known = rateAskFields(definition, String(entityId));
  return {
    ...clock,
    by: by.flatMap(({ fieldId, kind, label }) => {
      const field = known.find((one) => one.fieldId === fieldId);
      if (!field) return [];
      return [
        {
          fieldId,
          kind,
          label: (kind === 'link' && label) || field.label,
          ...(field.person && { person: true }),
          ...(kind === 'choice' && {
            options: rows(definition, 'fields')
              .filter((one) => one.fieldId === fieldId)
              .flatMap((one) => rows(one.fieldType, 'options'))
              .filter(active)
              .map((one) => ({
                id: String(one.optionId),
                label: String(one.label),
              })),
          }),
        },
      ];
    }),
  };
}

/**
 * "Add a pay rate" of a page with the choices a rate may be for: each is an
 * input worked out when a release is compiled, so one more option is there as
 * soon as the field has it. Its links are inputs of the Task itself.
 */
export function withRateAsks<C>(definition: unknown, composition: C): C {
  let changed = false;
  const actions = rows(composition, 'actions').map((action) => {
    const [step, ...others] = rows(action, 'steps');
    const operation = rows(definition, 'operations').find(
      (one) =>
        one.operationId === target(step?.operation) &&
        (one.timeClock as Json | undefined)?.operation === 'setRate',
    );
    if (!operation || !step || others.length) return action;
    const { by = [] } = compiledRateAsks(
      definition,
      operation.timeClock as { by?: RateAsk[] },
    );
    const choices = by.filter(({ kind }) => kind === 'choice');
    if (!choices.length) return action;
    changed = true;
    const own = String(action.actionId).replace(':action.', ':input.');
    const inputs = rows(action, 'inputs');
    const from = Math.max(0, ...inputs.map((one) => Number(one.orderKey)));
    const wanted = choices.map((choice, at) => ({
      ...choice,
      inputId: `${own}_for_${String(at + 1)}`,
    }));
    return {
      ...action,
      inputs: [
        ...inputs,
        ...wanted.map(({ inputId, label, options }, at) => ({
          inputId,
          label: `Only for this ${label!} (empty: for every one)`,
          required: false,
          orderKey: from + at + 1,
          type: 'text',
          presentation: {
            kind: 'choice',
            options: options!.map((one) => ({
              value: one.id,
              label: one.label,
            })),
          },
        })),
      ],
      steps: [
        {
          ...step,
          bindings: [
            ...rows(step, 'bindings'),
            ...wanted.map(({ inputId, fieldId }) => ({
              path: ['arguments', rateAskArgument(fieldId)],
              value: { source: 'input', inputId },
            })),
          ],
        },
      ],
    };
  });
  return changed ? ({ ...composition, actions } as C) : composition;
}
