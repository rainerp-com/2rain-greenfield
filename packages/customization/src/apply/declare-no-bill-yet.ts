import { nameLocal } from '../../../canonical-model/src/due-again.js';
import {
  noBillYetProblem,
  type NoBillYetRule,
} from '../../../canonical-model/src/no-bill-yet.js';
import { NO_BILL_YET_START } from '../../../canonical-model/src/no-bill-yet-work.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** ACCRUE-1: one entry in `noBillYetRules`, changed or taken off by its name. No
 * permission, action, field or stored value is written. */
export function applyNoBillYet(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareNoBillYet' }>,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_NO_BILL_YET_INVALID', sentence);
  const namespace = String(list(authored, 'entities')[0]?.entityId).split(
    ':',
  )[0]!;
  const id = `${namespace}:no_bill_yet.${nameLocal(patch.label)}`;
  const rules = [...((authored.noBillYetRules ?? []) as NoBillYetRule[])];
  const known = rules.findIndex((rule) => rule.id === id);
  if (patch.remove) {
    if (known < 0) return fail(`Nothing expected is called “${patch.label}”.`);
    rules.splice(known, 1);
    if (rules.length) authored.noBillYetRules = rules;
    else delete authored.noBillYetRules;
    return null;
  }
  const work = [
    patch.billed,
    patch.quantity,
    patch.price,
    patch.billedQuantity,
    patch.stages,
  ].some((one) => one !== undefined);
  const counts =
    patch.list !== undefined ||
    patch.listDay !== undefined ||
    patch.listMuch !== undefined ||
    patch.paidDay !== undefined ||
    patch.paidOn !== undefined;
  if (counts) {
    if (
      patch.entity !== undefined ||
      work ||
      (patch.firstDay ??
        patch.lastDay ??
        patch.day ??
        patch.party ??
        patch.amountField)
    )
      return fail(
        'What is counted goes by its list alone. Leave the other choices empty.',
      );
    if (
      patch.list === undefined ||
      patch.listDay === undefined ||
      patch.listMuch === undefined
    )
      return fail('Choose the list, its day and how much it says.');
    if ((patch.paidDay === undefined) !== (patch.paidOn === undefined))
      return fail(
        'Choose both days of the pay: up to which day it is, and on which day it went into the books.',
      );
  }
  const days = patch.firstDay !== undefined || patch.lastDay !== undefined;
  if (
    patch.entity === undefined &&
    (work || days || (patch.day ?? patch.party ?? patch.amountField))
  )
    return fail('A date, a link or an amount goes with a record type.');
  if (days) {
    if (patch.firstDay === undefined || patch.lastDay === undefined)
      return fail('Choose both the first and the last day the paper is for.');
    if (work || (patch.day ?? patch.party ?? patch.amountField))
      return fail(
        'A paper that says its days has its own date, party and amount. Choose only its first and its last day.',
      );
  } else if (patch.entity !== undefined && patch.day === undefined)
    return fail('Choose the date that says when one came.');
  if (work && patch.billed === undefined)
    return fail('Choose the link by which a bill names the work.');
  const old = rules[known];
  // What a name looks at stays: words and drafts of the company hang on it.
  if (
    old &&
    ((old.records ?? old.period)?.entityId !== patch.entity ||
      old.records?.partyRelationId !== patch.party ||
      old.records?.done?.billedRelationId !== patch.billed ||
      (old.period !== undefined) !== days ||
      old.counted?.sourceId !== patch.list)
  )
    return fail(
      `“${old.label}” looks at something else. Give this one a name of its own, or take that one off first.`,
    );
  const whole = (value: string | undefined, start: number) =>
    value === undefined ? start : Number(value);
  const rule: NoBillYetRule = {
    id,
    label: patch.label,
    months: whole(patch.months, old?.months ?? NO_BILL_YET_START.months),
    least: whole(patch.least, old?.least ?? NO_BILL_YET_START.least),
    stopAfter: whole(
      patch.stopAfter,
      old?.stopAfter ?? NO_BILL_YET_START.stopAfter,
    ),
    from: patch.from ?? old?.from ?? '0',
    ...(counts && {
      counted: {
        sourceId: patch.list!,
        dayColumnId: patch.listDay!,
        quantityColumnId: patch.listMuch!,
        ...(patch.paidDay !== undefined && {
          paid: {
            entityId: String(
              (
                list(authored, 'fields').find(
                  (field) => field.fieldId === patch.paidDay,
                )?.entity as { targetId?: unknown } | undefined
              )?.targetId,
            ),
            dayFieldId: patch.paidDay,
            onFieldId: patch.paidOn!,
          },
        }),
      },
    }),
    ...(days && {
      period: {
        entityId: patch.entity!,
        fromFieldId: patch.firstDay!,
        toFieldId: patch.lastDay!,
      },
    }),
    ...(patch.entity !== undefined &&
      !days && {
        records: {
          entityId: patch.entity,
          dayFieldId: patch.day!,
          ...(patch.party !== undefined && { partyRelationId: patch.party }),
          ...(patch.amountField !== undefined && {
            amountFieldId: patch.amountField,
          }),
          ...(patch.billed !== undefined && {
            done: {
              ...(patch.stages && { stateIds: [...patch.stages] }),
              ...(patch.quantity !== undefined && {
                quantityFieldId: patch.quantity,
              }),
              ...(patch.price !== undefined && { priceFieldId: patch.price }),
              billedRelationId: patch.billed,
              ...(patch.billedQuantity !== undefined && {
                billedQuantityFieldId: patch.billedQuantity,
              }),
            },
          }),
        },
      }),
  };
  if (known < 0) rules.push(rule);
  else rules[known] = rule;
  authored.noBillYetRules = rules;
  const problem = noBillYetProblem(authored);
  return problem && fail(problem.message);
}
