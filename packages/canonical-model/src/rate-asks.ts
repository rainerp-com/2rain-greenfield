import { selfFilledFields } from './clock-asks.js';
import { recordReadQuery, type RecordReadDesign } from './record-read-query.js';
import {
  TimeClockOperationBinding,
  type TimeClockSetRateBinding,
} from './time-clock.js';

/**
 * MADE-COST-1: a cost rate by any field of the hour. "Add a pay rate" of a
 * record type may say, beside the person, what the work was (`by`): a choice of
 * the type, which its clock can ask at the end, a record it links to, and since
 * COST-RATE-1 any other field of the type or of a record one link away. The
 * person may then be left out. Which rate counts for an hour, the database says
 * (`north_star_internal.labour_rate_for_hour`): the closest match.
 */

/** Operation family: an older runtime would ask for a person every time, and
 * drop what the rate is for. */
export const RATE_ASKS_OPERATION_READER = 285;
/** COST-RATE-1: and one before it would refuse any other field than a choice
 * or a link, and a field one link away. Provisional: renumbered at merge. */
export const RATE_ANY_FIELD_OPERATION_READER = 317;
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

export type RateAsk = NonNullable<TimeClockSetRateBinding['by']>[number];

/** What a rate line says it is for: a field, or `link/field` one link away. */
export const rateAskKey = ({
  through,
  fieldId,
}: Pick<RateAsk, 'through' | 'fieldId'>): string =>
  through ? `${through}/${fieldId}` : fieldId;
/** The argument of the operation that says what a rate is for: one of its own
 * for each key, as a Task binds single values only. */
export const rateAskArgument = (key: string): string => `about:${key}`;

/** Whether any "Add a pay rate" says what a rate may be for. */
export const hasRateAsks = (definition: unknown): boolean =>
  rows(definition, 'operations').some(
    (operation) => (operation.timeClock as Json | undefined)?.by !== undefined,
  );

/** Whether one of them may be for more than a choice or a link of the type. */
export const hasWideRateAsks = (definition: unknown): boolean =>
  rows(definition, 'operations').some((operation) =>
    rows(operation.timeClock, 'by').some(
      ({ kind, through }) =>
        through !== undefined || (kind !== 'choice' && kind !== 'link'),
    ),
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

/** What a kind of field is called where a rate names it; none for a time, a
 * measured quantity or an address. */
const KINDS: Readonly<Record<string, RateAsk['kind']>> = {
  enumFieldType: 'choice',
  booleanFieldType: 'tick',
  textFieldType: 'text',
  integerFieldType: 'number',
  exactDecimalFieldType: 'number',
  moneyFieldType: 'number',
  dateFieldType: 'day',
};
/** A longer text is a note, not something an hour is told apart by. */
const LONGEST_TEXT = 500;

export interface RateAskField {
  readonly through?: string;
  readonly fieldId: string;
  readonly label: string;
  readonly kind: RateAsk['kind'];
  /** Decided by where the link leads, never by a word. */
  readonly person?: true;
  /** One link away: the right to read a record of that type. */
  readonly readPermission?: string;
}

/**
 * What a rate of this type may name: its own fields and links, then those of
 * each record it links to. A field that fills itself, or that a number was
 * given to, is left out: it moves while the work goes on. So is a linked type
 * whose records nobody is given to read.
 */
export function rateAskFields(
  definition: unknown,
  entityId: string,
): readonly RateAskField[] {
  const people = new Set(
    rows(definition, 'operations')
      .map((operation) => operation.timeClock as Json | undefined)
      .map((clock) => clock?.workerEntityId),
  );
  const typeOf = (id: string) =>
    rows(definition, 'entities').find(({ entityId: own }) => own === id);
  const standsForPerson = (id: string) =>
    people.has(id) || Boolean(typeOf(id)?.accountLinkTarget);
  const filled = selfFilledFields(definition);
  const linksOf = (type: string) =>
    rows(definition, 'relations').flatMap((relation) => {
      const to = target(relation.targetEntity);
      return active(relation) &&
        relation.ownership === 'reference' &&
        relation.cardinality === 'manyToOne' &&
        target(relation.sourceEntity) === type
        ? [
            {
              to,
              link: {
                fieldId: String(relation.relationId),
                label: String(
                  relation.label ?? typeOf(to)?.label ?? relation.relationId,
                ),
                kind: 'link' as const,
                ...(standsForPerson(to) && { person: true as const }),
              },
            },
          ]
        : [];
    });
  const fieldsOf = (type: string): RateAskField[] => [
    ...rows(definition, 'fields').flatMap((field): RateAskField[] => {
      const form = field.fieldType as Json | undefined;
      const kind = KINDS[String(form?.kind)];
      return kind &&
        active(field) &&
        target(field.entity) === type &&
        field.numbering === undefined &&
        !filled.has(String(field.fieldId)) &&
        !(kind === 'text' && Number(form?.maximumLength) > LONGEST_TEXT)
        ? [{ fieldId: String(field.fieldId), label: String(field.label), kind }]
        : [];
    }),
    ...linksOf(type).map(({ link }) => link),
  ];
  return [
    ...fieldsOf(entityId),
    ...linksOf(entityId).flatMap(
      ({ to, link: { fieldId: through, label } }) => {
        const read = recordReadQuery(definition as RecordReadDesign, to) as
          { readonly permission?: unknown } | undefined;
        const readPermission = target(read?.permission);
        return readPermission
          ? fieldsOf(to).map((one) => ({
              ...one,
              through,
              label: `${label}: ${one.label}`,
              readPermission,
              ...(standsForPerson(to) && { person: true as const }),
            }))
          : [];
      },
    ),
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
    by: by.flatMap(({ through, fieldId, kind, label }) => {
      const field = known.find(
        (one) => one.fieldId === fieldId && one.through === through,
      );
      if (!field) return [];
      return [
        {
          ...(through && { through, readPermission: field.readPermission! }),
          fieldId,
          kind,
          label: ((kind === 'link' || through) && label) || field.label,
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

const TICKS = [
  { id: 'true', label: 'Yes' },
  { id: 'false', label: 'No' },
] as const;
/** The longest name a page takes. */
const LONGEST_LABEL = 240;
/** How "Add a pay rate" asks for one of them. */
export function rateAskLabel(label: string, kind: RateAsk['kind']): string {
  const how =
    kind === 'day'
      ? 'YYYY-MM-DD; '
      : kind === 'text'
        ? 'never a person’s name; '
        : '';
  const after = ` (${how}empty: for every one)`;
  return `${`Only for this ${label}`.slice(0, LONGEST_LABEL - after.length)}${after}`;
}

/** A value a rate names, as a person reads it; not for a link. */
export const rateAskValue = (
  { kind, options }: Pick<RateAsk, 'kind' | 'options'>,
  value: string,
): string =>
  (kind === 'tick' ? TICKS : options)?.find(({ id }) => id === value)?.label ??
  value;

/** What a rate is for, in words, by the names of the release; a record is not
 * named here, for that is a question of who reads. */
export function rateAskWords(
  by: readonly RateAsk[] | undefined,
  matches: Readonly<Record<string, string | null>>,
): string {
  return Object.entries(matches)
    .map(([key, value]) => {
      const one = by?.find((ask) => rateAskKey(ask) === key);
      if (value === null || !one) return 'something not shown to you';
      return one.kind === 'link'
        ? `one ${one.label ?? 'record'}`
        : `${one.label ?? key}: ${rateAskValue(one, value)}`;
    })
    .join(' and ');
}

/**
 * "Add a pay rate" of a page with what a rate may be for: each field is an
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
    const asked = by.filter(({ kind }) => kind !== 'link');
    if (!asked.length) return action;
    changed = true;
    const own = String(action.actionId).replace(':action.', ':input.');
    const inputs = rows(action, 'inputs');
    const from = Math.max(0, ...inputs.map((one) => Number(one.orderKey)));
    const wanted = asked.map((one, at) => ({
      ...one,
      inputId: `${own}_for_${String(at + 1)}`,
      options: one.kind === 'tick' ? TICKS : one.options,
    }));
    return {
      ...action,
      inputs: [
        ...inputs,
        ...wanted.map(({ inputId, label, kind, options }, at) => ({
          inputId,
          label: rateAskLabel(label!, kind),
          required: false,
          orderKey: from + at + 1,
          type: 'text',
          ...(options && {
            presentation: {
              kind: 'choice',
              options: options.map((one) => ({
                value: one.id,
                label: one.label,
              })),
            },
          }),
        })),
      ],
      steps: [
        {
          ...step,
          bindings: [
            ...rows(step, 'bindings'),
            ...wanted.map((one) => ({
              path: ['arguments', rateAskArgument(rateAskKey(one))],
              value: { source: 'input', inputId: one.inputId },
            })),
          ],
        },
      ],
    };
  });
  return changed ? ({ ...composition, actions } as C) : composition;
}
