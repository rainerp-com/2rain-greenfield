import {
  DUE_DAYS_LIMIT,
  type DueFields,
  type DueOrderFields,
  type DueTerms,
} from '../../../canonical-model/src/due-terms.js';
import {
  DAYS_FIELD,
  DUE_FIELD,
  END_FIELD,
  NEW_FIELD,
  dayFields,
  dueDates,
  dueOrderWays,
  dueTermsItem,
  endFields,
  entityLabel,
  partyName,
  partyOf,
} from '../due-terms-offers.js';
import type { CustomField, SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

const targetOf = (value: unknown) =>
  String((value as Json | undefined)?.targetId);

/**
 * CUSTOMER-TERMS-1: `dueTerms` on one open item, with the fields the days are
 * said in where the owner names none. No permission, action or record is
 * written; what does not hold together is refused by the canonical binder.
 */
export function applyDueTerms(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareDueTerms' }>,
  /** Adds a field as "Add fields" does (handed in, see descriptor.ts). */
  addField: (into: Json, entity: string, field: CustomField) => Outcome | null,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_DUE_TERMS_INVALID', sentence);
  const item = dueTermsItem(authored, patch.entity);
  if (!item)
    return fail(
      'Choose an invoice or a bill you built that has a document date. A credit note, a deposit or money paid back has no days to pay.',
    );
  const label = entityLabel(authored, patch.entity);
  const standing = item.dueTerms as DueTerms | undefined;
  const store = (more: Json) => {
    authored.openItems = list(authored, 'openItems').map((entry) => {
      if (entry.entityId !== patch.entity) return entry;
      const changed: Json = { ...entry, ...more };
      if (!('dueTerms' in more)) delete changed.dueTerms;
      return changed;
    });
    return null;
  };
  if (patch.remove)
    return standing
      ? store({})
      : fail(`“${label}” has no days to pay to take off.`);
  if ((patch.companyDays === undefined) === (patch.companyEnd === undefined))
    return fail(
      'Say what the company gives when nobody else says it: a number of days, or the last day of the next month, one of the two.',
    );
  if (Number(patch.companyDays ?? '0') > DUE_DAYS_LIMIT)
    return fail(`At most ${String(DUE_DAYS_LIMIT)} days can be agreed.`);

  /** The field of this name, made where there is none. */
  const named = (
    entityId: string,
    name: string,
    type: 'number' | 'yesNo' | 'date',
    kind: string,
  ): string | Outcome => {
    const find = () =>
      list(authored, 'fields').find(
        (f) =>
          targetOf(f.entity) === entityId &&
          f.lifecycle !== 'retired' &&
          String(f.label).toLowerCase() === name.toLowerCase(),
      );
    const there = find();
    if (there)
      return (there.fieldType as Json).kind === kind
        ? String(there.fieldId)
        : fail(
            `“${name}” on ${entityLabel(authored, entityId)} holds something else. Rename it, or choose another field.`,
          );
    const refused = addField(authored, entityId, {
      label: name,
      type,
    });
    return refused ?? String(find()?.fieldId);
  };
  const says = (
    entityId: string,
    name: string,
    chosen: string | undefined,
    before: DueFields | undefined,
  ): DueFields | Outcome => {
    const wanted =
      chosen ??
      (before?.entityId === entityId ? before.daysFieldId : undefined);
    if (
      wanted !== undefined &&
      wanted !== NEW_FIELD &&
      !dayFields(authored, entityId).some((f) => f.fieldId === wanted)
    )
      return fail(
        `Choose a whole-number field of ${entityLabel(authored, entityId)} for its days to pay.`,
      );
    const days =
      wanted === undefined || wanted === NEW_FIELD
        ? named(entityId, DAYS_FIELD, 'number', 'integerFieldType')
        : wanted;
    if (typeof days !== 'string') return days;
    const kept =
      before?.entityId === entityId &&
      endFields(authored, entityId).some(
        (f) => f.fieldId === before.endOfNextMonthFieldId,
      )
        ? before.endOfNextMonthFieldId
        : named(entityId, END_FIELD, 'yesNo', 'booleanFieldType');
    if (typeof kept !== 'string') return kept;
    return {
      name,
      entityId,
      daysFieldId: days,
      endOfNextMonthFieldId: kept,
    };
  };

  // The due date first: the one it has, the one chosen, or a new one.
  let due = item.dueDateFieldId as string | undefined;
  if (due === undefined) {
    if (
      patch.dueDateField !== undefined &&
      !dueDates(authored, item).some((f) => f.fieldId === patch.dueDateField)
    )
      return fail(
        `Choose a date of ${label} for when it is due, other than its document date, or none for the field “${DUE_FIELD}”.`,
      );
    const made =
      patch.dueDateField ??
      named(patch.entity, DUE_FIELD, 'date', 'dateFieldType');
    if (typeof made !== 'string') return made;
    due = made;
  } else if (patch.dueDateField !== undefined && patch.dueDateField !== due)
    return fail(`“${label}” has its due date already.`);

  const party = partyOf(authored, item);
  const counterparty = says(
    party,
    partyName(authored, item),
    patch.partyDays,
    standing?.counterparty,
  );
  if ('status' in counterparty) return counterparty;
  const orders: DueOrderFields[] = [];
  const wayOf = (one: DueOrderFields) =>
    one.relationId ?? one.above?.relationId ?? one.entityId;
  const ways = dueOrderWays(authored, item);
  for (const chosen of patch.orders ?? []) {
    const [way = '', field] = chosen.split(' ');
    const found = ways.find((one) => one.way === way);
    if (!found)
      return fail(
        `Choose from the listed records ${label} is made from or links to.`,
      );
    if (orders.some((one) => wayOf(one) === way))
      return fail(`Choose one field of days for the ${found.name}.`);
    if (
      found.above &&
      orders.some((one) => one.above?.entityId === found.above)
    )
      return fail(
        `Choose one link from the ${entityLabel(authored, found.above)}: with two it would not be clear which one is asked.`,
      );
    const read = says(
      found.entityId,
      found.name,
      field,
      standing?.orders?.find((one) => wayOf(one) === way),
    );
    if ('status' in read) return read;
    orders.push({
      ...read,
      ...(found.above
        ? { above: { entityId: found.above, relationId: way } }
        : way === found.entityId
          ? {}
          : { relationId: way }),
    });
  }
  const terms: DueTerms = {
    company: patch.companyEnd
      ? { kind: 'endOfNextMonth' }
      : { kind: 'days', days: Number(patch.companyDays) },
    counterparty,
    ...(orders.length ? { orders } : {}),
  };
  if (JSON.stringify(standing) === JSON.stringify(terms))
    return fail(`“${label}” is already due this way.`);
  return store({ dueDateFieldId: due, dueTerms: terms as unknown as Json });
}
