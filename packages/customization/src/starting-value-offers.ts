/**
 * LOOKUP-KEEP-1: which fields may start from a linked record, from which of
 * its fields, and the sentences the author and the approver read. The binder
 * in the canonical model (`bindLineTotals`) stays the authority; an offer only
 * leaves out what it would certainly refuse.
 */
import {
  itemAmountCurrency,
  standardCostFieldIds,
} from '../../canonical-model/src/item-costs.js';
import {
  startingValueFields,
  startingValueReads,
  startingValues,
  type StartingValueDeclaration,
} from '../../canonical-model/src/starting-value-schema.js';
import { relationLabels } from './relation-labels.js';

type Row = Readonly<Record<string, unknown>>;
export interface StartingValueChoice {
  readonly value: string;
  readonly label: string;
}
/** One field the owner added, and what it may start as. */
export interface StartingValueOffer {
  readonly entityId: string;
  readonly fieldId: string;
  readonly label: string;
  /** "link field": a field of the record that link points to. */
  readonly sources: readonly StartingValueChoice[];
  /** "record type, its up to, its percentage", separated by spaces. */
  readonly markUps: readonly StartingValueChoice[];
  /** Whether it holds an amount, so a set amount or a lowest value fits. */
  readonly amount: boolean;
  /** What it starts as now. */
  readonly now?: string;
}

const rows = (def: Row, key: string) =>
  (Array.isArray(def[key]) ? def[key] : []) as readonly Row[];
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';
const own = (id: string) => /:(?:entity|field)\.custom_/u.test(id);

export interface StartingKind {
  /** Two fields with one of these texts hold the same kind of value. */
  readonly text: string;
  /** How the same kind is added again, for what was looked up. */
  readonly added: Row;
}

/** What a field holds, where that can be copied from record to record. */
export function startingKindOf(def: Row, field: Row): StartingKind | null {
  const fieldId = String(field.fieldId);
  const entityId = ref(field.entity);
  if (field.numbering) return null;
  const type = field.fieldType as Row;
  const logical = rows(def, 'logicalFields').find((f) => f.fieldId === fieldId);
  const code = itemAmountCurrency(entityId, fieldId);
  const money = (currency: unknown): StartingKind => ({
    text: `money ${String(currency)}`,
    added: { type: 'money', currency: { kind: 'fixed', code: currency } },
  });
  if (code) return money(code);
  if (logical?.logicalType === 'money') {
    const source = rows(def, 'entities').find((e) => e.entityId === entityId)
      ?.reportSource as Row | undefined;
    const amount = rows(source ?? {}, 'amounts').find(
      (one) => one.fieldId === fieldId,
    )?.currency as Row | undefined;
    return amount?.kind === 'fixed' ? money(amount.currencyCode) : null;
  }
  if (logical?.logicalType === 'quantity')
    return {
      text: `quantity ${String(logical.unitLabel)}`,
      added: { type: 'quantity', unit: logical.unitLabel, scale: type.scale },
    };
  if (logical?.logicalType === 'decimal')
    return { text: 'decimal', added: { type: 'decimal', scale: type.scale } };
  if (logical?.logicalType === 'longText')
    return { text: 'long text', added: { type: 'longText' } };
  if (logical) return null;
  switch (type.kind) {
    case 'integerFieldType':
      return { text: 'number', added: { type: 'number' } };
    case 'textFieldType':
      return { text: 'text', added: { type: 'text' } };
    case 'dateFieldType':
      return { text: 'date', added: { type: 'date' } };
    case 'booleanFieldType':
      return { text: 'yes/no', added: { type: 'boolean' } };
    default:
      return null;
  }
}

/** Every field something other than a person writes. */
function writtenFields(def: Row): ReadonlySet<string> {
  return new Set([
    ...[
      'derivedDecimals',
      'derivedTotals',
      'rollups',
      'createOnlyFields',
      'calculatedDisplayFields',
      'dateTimeFields',
    ].flatMap((key) => rows(def, key).map((d) => String(d.fieldId))),
    ...rows(def, 'resolvedValues').flatMap((rule) =>
      Object.entries(rule)
        .filter(([key]) => /FieldId$/u.test(key) && key !== 'sourceFieldId')
        .map(([, id]) => String(id)),
    ),
    ...rows(def, 'stateMachines').map((m) =>
      String((m.stateField as Row | undefined)?.fieldId),
    ),
    ...rows(def, 'connectorBindings').map((b) => String(b.fieldId)),
  ]);
}

/** The record types of the owner that can be a mark-up table: a plain list
 * that names no other record. */
function markUpTables(def: Row, amount: string): StartingValueChoice[] {
  const naming = new Set(
    rows(def, 'relations')
      .filter(active)
      .map((r) => ref(r.sourceEntity)),
  );
  return rows(def, 'entities')
    .filter(
      (e) =>
        active(e) && own(String(e.entityId)) && !naming.has(String(e.entityId)),
    )
    .flatMap((e) => {
      const fields = rows(def, 'fields').filter(
        (f) =>
          active(f) &&
          ref(f.entity) === e.entityId &&
          own(String(f.fieldId)) &&
          f.presence !== 'required',
      );
      const upTo = fields.filter(
        (f) => startingKindOf(def, f)?.text === amount,
      );
      const rate = rows(def, 'fields').filter(
        (f) =>
          active(f) &&
          ref(f.entity) === e.entityId &&
          startingKindOf(def, f)?.text === 'decimal',
      );
      return upTo.flatMap((u) =>
        rate
          .filter((p) => p.fieldId !== u.fieldId)
          .map((p) => ({
            value: `${String(e.entityId)} ${String(u.fieldId)} ${String(p.fieldId)}`,
            label: `${String(e.label)}: “${String(u.label)}” and “${String(p.label)}”`,
          })),
      );
    });
}

export function startingValueOffers(def: Row): StartingValueOffer[] {
  const entities = new Map(
    rows(def, 'entities')
      .filter(active)
      .map((e) => [String(e.entityId), e] as const),
  );
  const links = rows(def, 'relations').filter(
    (r) =>
      active(r) &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne' &&
      own(ref(r.sourceEntity)) &&
      entities.has(ref(r.sourceEntity)) &&
      entities.has(ref(r.targetEntity)),
  );
  if (!links.length) return [];
  const written = writtenFields(def);
  const named = relationLabels(def);
  const byType = Map.groupBy(rows(def, 'fields').filter(active), (f) =>
    ref(f.entity),
  );
  const now = new Map(
    startingValues(
      rows(def, 'resolvedValues') as unknown as StartingValueDeclaration[],
    ).map((rule) => [rule.fieldId, rule] as const),
  );
  const evidence = new Set(
    [...now.values()].flatMap((rule) =>
      startingValueFields(rule).filter((id) => id !== rule.fieldId),
    ),
  );
  return [...new Set(links.map((r) => ref(r.sourceEntity)))]
    .flatMap((entityId) =>
      (byType.get(entityId) ?? []).flatMap((field) => {
        const fieldId = String(field.fieldId);
        if (
          !own(fieldId) ||
          evidence.has(fieldId) ||
          (written.has(fieldId) && !now.has(fieldId))
        )
          return [];
        const kind = startingKindOf(def, field);
        // One line of text is mostly a name; copying a name is what the link
        // itself is for.
        if (!kind || kind.text === 'text') return [];
        const sources = links
          .filter((r) => ref(r.sourceEntity) === entityId)
          .flatMap((r) =>
            (byType.get(ref(r.targetEntity)) ?? [])
              .filter(
                (f) =>
                  !evidence.has(String(f.fieldId)) &&
                  f.classification !== 'restricted' &&
                  startingKindOf(def, f)?.text === kind.text,
              )
              .map((f) => ({
                value: `${String(r.relationId)} ${String(f.fieldId)}`,
                label: `${String(f.label)} of the ${named(String(r.relationId))}`,
              })),
          );
        if (!sources.length) return [];
        const amount = kind.text.startsWith('money ');
        const rule = now.get(fieldId);
        return [
          {
            entityId,
            fieldId,
            label: `${String(field.label)} of ${String(entities.get(entityId)!.label)}`,
            sources,
            markUps: amount ? markUpTables(def, kind.text) : [],
            amount: /^(?:money|quantity|decimal)/u.test(kind.text),
            ...(rule ? { now: startsAs(rule) } : {}),
          },
        ];
      }),
    )
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** "“Hourly price of Customer”, otherwise 95". */
export function startsAs(rule: StartingValueDeclaration): string {
  const { names } = rule;
  return [
    `“${names.source}”`,
    ...(rule.bands
      ? [
          ` with the mark-up of “${names.bands ?? ''}” (the record with the lowest “${names.upTo ?? ''}” that covers it; one without an “${names.upTo ?? ''}” covers everything above)`,
        ]
      : []),
    ...(rule.atLeastFieldId ? [`, or “${names.atLeast ?? ''}” if higher`] : []),
    ...(rule.otherwise
      ? [
          `; where there is none, ${rule.otherwise.kind === 'fixed' ? rule.otherwise.value : `“${names.otherwise ?? ''}”`}`,
        ]
      : []),
  ].join('');
}

/**
 * Read by the approver where a rule is taken off or changed. The amount itself
 * stays guarded where it was made from an item's cost or from money kept on a
 * built-in record (a price agreed with a customer); what says where it came
 * from, always.
 */
function staysHidden(def: Row, rule: StartingValueDeclaration): string {
  const from = new Set(startingValueReads(rule));
  const guarded = rows(def, 'fields').some((row) => {
    const id = String(row.fieldId);
    const owner = String((row.entity as Row | undefined)?.targetId);
    return (
      from.has(id) &&
      (standardCostFieldIds(owner).includes(id) ||
        (!owner.includes(':entity.custom_') &&
          id.includes(':field.custom_') &&
          rows(def, 'logicalFields').some(
            (one) => one.fieldId === id && one.logicalType === 'money',
          )))
    );
  });
  return guarded
    ? 'What it started as until now stays hidden: a person who may not see that sees neither this field nor what shows where it came from, on new records too.'
    : 'What shows where a saved value came from stays hidden from a person who may not read the records it was looked up in. The value itself is shown to whoever reads this field.';
}

/** Every starting value added, changed or taken off, in plain words. */
export function startingValueChangeSentences(from: Row, to: Row): string[] {
  const rulesOf = (def: Row) =>
    new Map(
      startingValues(
        rows(def, 'resolvedValues') as unknown as StartingValueDeclaration[],
      ).map((rule) => [rule.fieldId as string, rule] as const),
    );
  const [before, after] = [rulesOf(from), rulesOf(to)];
  const label = (def: Row, key: 'fields' | 'entities', id: string) =>
    String(
      rows(def, key).find(
        (row) => row[key === 'fields' ? 'fieldId' : 'entityId'] === id,
      )?.label ?? id,
    );
  const lines: string[] = [];
  for (const [fieldId, rule] of after) {
    const old = before.get(fieldId);
    if (old && JSON.stringify(old) === JSON.stringify(rule)) continue;
    const field = label(to, 'fields', fieldId);
    const type = label(to, 'entities', rule.entityId);
    lines.push(
      `“${field}” on ${type} ${old ? 'now starts' : 'starts'} as ${startsAs(rule)}${old ? ` (before: ${startsAs(old)})` : ''}. It is filled in when a record is saved with the field empty, also a record saved before this change. A person may type over it, and what they typed stays.`,
      `  A later change of the linked record${rule.bands ? ` or of “${rule.names.bands ?? ''}”` : ''} changes no saved record. When a record gets another link, a value nobody typed over follows it.`,
      `  “${label(to, 'fields', rule.referenceValueFieldId)}” and “${label(to, 'fields', rule.basisFieldId)}” show what was looked up and where; only the system writes them. A person who may not see ${rule.bands || rule.atLeastFieldId || rule.otherwise?.kind === 'linked' ? 'one of the values it is made from' : `“${rule.names.source}”`} sees none of the three, nor a total or a calculation made of them.${old ? ` ${staysHidden(from, old)}` : ''}`,
    );
  }
  for (const [fieldId, rule] of before)
    if (!after.has(fieldId))
      lines.push(
        `“${label(from, 'fields', fieldId)}” on ${label(from, 'entities', rule.entityId)} no longer starts as ${startsAs(rule)}. Saved records keep their values. ${staysHidden(from, rule)}`,
      );
  return lines;
}
