/**
 * What a condition can be asked of a record, and what it says as the record is
 * now: one list and one answer for the steps of an approval (APPROVAL-STEPS-1)
 * and for a thing an action asks only of some records (OUTSIDE-1-A1). Reading
 * the values is `record-known-read.ts`, for both.
 *
 * Offered are the record's own fields, its links, the fields and the stage of
 * the record a link names, the totals an approval may go by, and, where the
 * caller asks for lines, the same of each line.
 */
import {
  approvalAmountChoices,
  compiledApprovalAmount,
} from './approval-amount.js';
import type { CompiledKnown } from './approval-steps-schema.js';
import type { CompiledLineKnown } from './asked-when-schema.js';
import {
  conditionReads,
  conditionTruth,
  joinedTruth,
  operandKey,
  type Condition,
  type ConditionValue,
} from './condition.js';
import type { Truth, ValidationScalar } from './formula-validation.js';
import { linkedHasKey } from './linked-has-schema.js';
import { oneLinksOf } from './linked-record-facts.js';
import { listConditionValues } from './list-conditions.js';
import { active, rows, stateFieldIdOf, target } from './record-fact.js';

type Design = Parameters<typeof approvalAmountChoices>[0] & {
  readonly entities?: readonly unknown[] | undefined;
};
export interface Offered {
  readonly value: ConditionValue;
  readonly from: CompiledKnown['from'];
}

const TAXED = 'Total with taxes and charges';
const operand = (fieldId: string) =>
  ({ kind: 'field', schemaVersion: 'v6', fieldId, select: 'value' }) as const;

/** The record's own stage. An action starts from one stage, so a step that goes
 * by it would be asked always or never, and the action itself changes it. */
export const ownStageIds = (
  design: unknown,
  entityId: string,
): ReadonlySet<string> =>
  new Set(
    rows(design, 'stateMachines').flatMap((machine) =>
      (machine.entity as { targetId?: unknown } | undefined)?.targetId ===
      entityId
        ? [
            stateFieldIdOf(machine),
            // As the list of values names it.
            String(machine.machineId).replace(':', ':derived_state_field.'),
          ]
        : [],
    ),
  );

/** What the record holds itself, its links, and what the records they name
 * hold: each value stored in one row. */
function storedValues(
  design: unknown,
  entityId: string,
  away: ReadonlySet<string>,
  wide: Parameters<typeof listConditionValues>[5] = {},
): readonly Offered[] {
  const links = oneLinksOf(design, entityId);
  const byLink = new Map(links.map((one) => [one.relationId, one]));
  const values = listConditionValues(
    design as Parameters<typeof listConditionValues>[0],
    entityId,
    links.map(({ relationId, label, readQueryId }) => ({
      field: relationId,
      label,
      relation: true,
      reference: { query: { targetId: readQueryId } },
    })),
    undefined,
    () => true,
    wide,
  );
  return values.flatMap((value): Offered[] => {
    const read = value.operand;
    if (read.kind === 'field')
      return away.has(read.fieldId)
        ? []
        : [{ value, from: { kind: 'own', fieldId: read.fieldId } }];
    if (read.kind === 'link')
      return [{ value, from: { kind: 'link', relationId: read.relationId } }];
    if (read.kind !== 'path') return [];
    const link = byLink.get(read.relationIds[0]!)!;
    // A total of the linked record is made of others.
    return [...rows(design, 'rollups'), ...rows(design, 'derivedTotals')].some(
      (one) => one.fieldId === read.fieldId,
    )
      ? []
      : [
          {
            value,
            from: {
              kind: 'linked',
              relationId: link.relationId,
              entityId: link.targetEntityId,
              fieldId: read.fieldId,
              queryId: link.readQueryId,
            },
          },
        ];
  });
}

/** Everything a condition on this record type can be asked by, and where it
 * stands. `whole`: of an action's own rule also its lines, and linked amounts
 * in the currency their record names. */
export function offeredValues(
  of: unknown,
  entityId: string,
  { whole = false }: { readonly whole?: boolean } = {},
): readonly Offered[] {
  const design = of as Design;
  const labelled = [
    ...rows(design, 'fields'),
    ...rows(design, 'rollups'),
    ...rows(design, 'derivedTotals'),
  ];
  const totals = approvalAmountChoices(design, entityId).flatMap(
    ({ fieldId }): Offered[] => {
      const declared = fieldId === undefined ? {} : { fieldId };
      const plain = compiledApprovalAmount(design, entityId, declared);
      const made =
        'rule' in plain
          ? compiledApprovalAmount(design, entityId, {
              ...declared,
              // Which one is no matter: the condition names its own.
              currencyCode: 'CAD',
            })
          : plain;
      if ('rule' in made || made.kind === 'field') return [];
      const { currencyFieldId, currencyCode } = made;
      const { currencyCode: named, ...stored } = made;
      void named;
      return [
        {
          value: {
            operand: operand(made.fieldId),
            label:
              fieldId === undefined
                ? TAXED
                : String(
                    labelled.find((one) => one.fieldId === fieldId)?.label ??
                      fieldId,
                  ),
            ...(currencyFieldId
              ? {
                  kind: 'money' as const,
                  currency: {
                    kind: 'stored' as const,
                    by: currencyFieldId,
                    codes: [],
                  },
                }
              : currencyCode
                ? {
                    kind: 'money' as const,
                    currency: { kind: 'fixed' as const, code: currencyCode },
                  }
                : { kind: 'number' as const }),
          },
          from: { kind: 'total', amount: currencyFieldId ? stored : made },
        },
      ];
    },
  );
  // A total is no column of the record, and what the books write when a
  // document is issued is not there before that; nor is its own stage a question.
  const item = rows(design, 'openItems').find(
    (one) => one.entityId === entityId,
  );
  const away = new Set([
    ...ownStageIds(design, entityId),
    ...totals.map(({ value }) => operandKey(value.operand)),
    ...[...rows(design, 'rollups'), ...rows(design, 'derivedTotals')].map(
      (one) => String(one.fieldId),
    ),
    ...['subtotal', 'total', 'applied', 'balance'].flatMap((name) => {
      const written = item?.[`${name}FieldId`];
      return typeof written === 'string' ? [written] : [];
    }),
  ]);
  const wide = whole ? { linkedCurrency: true as const } : {};
  return [
    ...storedValues(design, entityId, away, wide),
    ...totals,
    ...(whole ? linesOffered(design, entityId) : []),
  ];
}

/** The values of each line of each list of the record. */
const linesOffered = (design: Design, entityId: string): readonly Offered[] => {
  const label = (id: string) =>
    String(
      rows(design, 'entities').find((one) => one.entityId === id)?.label ?? id,
    );
  const worked = new Set(
    [...rows(design, 'rollups'), ...rows(design, 'derivedTotals')].map((one) =>
      String(one.fieldId),
    ),
  );
  return rows(design, 'relations').flatMap((relation) => {
    if (
      !active(relation) ||
      relation.ownership !== 'parentScopedChild' ||
      target(relation.targetEntity) !== entityId
    )
      return [];
    const relationId = String(relation.relationId);
    const lineEntityId = target(relation.sourceEntity);
    const list = label(lineEntityId);
    return storedValues(design, lineEntityId, worked, {
      parent: relationId,
      linkedCurrency: true,
    }).map(({ value, from }) => ({
      from,
      value: {
        ...value,
        label: `${list}, on a line: ${value.label}`,
        line: { relationId, list, label: value.label },
      },
    }));
  });
};

/** What a release keeps of a value a condition reads. */
export function compiledKnown({ value, from }: Offered): CompiledLineKnown {
  const { currency } = value;
  return {
    key: operandKey(value.operand),
    label: value.line?.label ?? value.label,
    kind: value.kind,
    ...(value.options && {
      options: value.options.map(({ optionId, label }) => ({
        optionId,
        label,
      })),
    }),
    ...(currency && {
      currency:
        currency.kind === 'fixed'
          ? { code: currency.code }
          : currency.ofParent
            ? { parentFieldId: currency.by }
            : { fieldId: currency.by },
    }),
    from,
  };
}

/** One value as the record, or the record it names, has it now. */
export interface KnownNow {
  /** As stored: a day as `YYYY-MM-DD`, an exact number, `true`. */
  readonly value: string | null;
  readonly currency?: string | null;
  /** Which record the link names: another one in the same country is another. */
  readonly record?: string | null;
  /** It could not be read: `gone`: the linked record is archived or away. */
  readonly unread?: 'gone' | 'failed';
}

function scalarOf(
  { kind }: Pick<CompiledLineKnown, 'kind'>,
  { value, currency }: KnownNow,
): ValidationScalar | null {
  if (value === null) return null;
  switch (kind) {
    case 'day':
    case 'moment':
      return { kind: 'date', value };
    case 'yesNo':
      return { kind: 'boolean', value: value === 'true' };
    case 'number':
    case 'money':
      return {
        kind: 'decimal',
        value,
        precision: 38,
        scale: 18,
        currency: kind === 'money' ? (currency ?? null) : null,
        unit: null,
      };
    default:
      return { kind: 'text', value };
  }
}

/** Whether something is filled in cannot be told of what could not be read. */
function askedOfUnread(
  condition: Condition,
  unread: ReadonlySet<string>,
): Condition {
  switch (condition.kind) {
    case 'all':
    case 'any':
      return {
        ...condition,
        terms: condition.terms.map((one) => askedOfUnread(one, unread)),
      };
    case 'not':
      return { ...condition, term: askedOfUnread(condition.term, unread) };
    case 'required':
      return unread.has(operandKey(condition.operand))
        ? {
            kind: 'comparison',
            schemaVersion: 'v6',
            operator: 'equal',
            left: condition.operand,
            right: {
              kind: 'literal',
              schemaVersion: 'v6',
              scalar: { kind: 'text', value: '' },
            },
          }
        : condition;
    default:
      return condition;
  }
}

/** The values one row has now, by their key. */
export type RowNow = ReadonlyMap<string, KnownNow>;
/** The lines of each list of the record, by the link to the record. */
export type LinesNow = ReadonlyMap<string, readonly RowNow[]>;
/** OUTSIDE-1-A3: whether a record names this one, by the question. */
export type NamersNow = ReadonlyMap<string, Truth>;

/**
 * Whether a condition holds, as the values are now. What could not be read is
 * not known: neither filled in nor empty.
 */
export function knownTruth(
  condition: Condition,
  known: ReadonlyMap<string, Pick<CompiledLineKnown, 'kind'>>,
  now: RowNow,
  today: string | null,
  lines?: {
    readonly known: ReadonlyMap<
      string,
      ReadonlyMap<string, Pick<CompiledLineKnown, 'kind'>>
    >;
    readonly now: LinesNow;
    readonly namers?: NamersNow;
  },
): Truth {
  const at = (key: string): KnownNow =>
    now.get(key) ?? { value: null, unread: 'failed' };
  const unread = new Set(
    conditionReads(condition)
      .map(operandKey)
      .filter((key) => at(key).unread),
  );
  return conditionTruth(
    askedOfUnread(condition, unread),
    (read) => {
      const key = operandKey(read);
      const one = known.get(key);
      return one ? scalarOf(one, at(key)) : null;
    },
    today,
    ({ relationId, term }) => {
      const of = lines?.known.get(relationId);
      const found = lines?.now.get(relationId);
      return of && found
        ? joinedTruth(
            'any',
            found.map((line) => knownTruth(term, of, line, today)),
          )
        : 'unknown';
    },
    (question) => lines?.namers?.get(linkedHasKey(question)) ?? 'unknown',
  );
}
