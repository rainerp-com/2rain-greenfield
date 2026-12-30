import { nameLocal } from '../../../canonical-model/src/due-again.js';
import {
  expectedProblem,
  type ExpectedRule,
} from '../../../canonical-model/src/expected.js';
import { EXPECTED_START } from '../../../canonical-model/src/expected-work.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** ACCRUE-1: one entry in `expectedRules`, changed or taken off by its name. No
 * permission, action, field or stored value is written. */
export function applyExpected(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareExpected' }>,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_EXPECTED_INVALID', sentence);
  const namespace = String(list(authored, 'entities')[0]?.entityId).split(
    ':',
  )[0]!;
  const id = `${namespace}:expected.${nameLocal(patch.label)}`;
  const rules = [...((authored.expectedRules ?? []) as ExpectedRule[])];
  const known = rules.findIndex((rule) => rule.id === id);
  if (patch.remove) {
    if (known < 0) return fail(`Nothing expected is called “${patch.label}”.`);
    rules.splice(known, 1);
    if (rules.length) authored.expectedRules = rules;
    else delete authored.expectedRules;
    return null;
  }
  if (patch.entity === undefined && (patch.day ?? patch.party ?? patch.amount))
    return fail('A date, a link or an amount goes with a record type.');
  if (patch.entity !== undefined && patch.day === undefined)
    return fail('Choose the date that says when one came.');
  const old = rules[known];
  // What a name looks at stays: words and drafts of the company hang on it.
  if (
    old &&
    (old.records?.entityId !== patch.entity ||
      old.records?.partyRelationId !== patch.party)
  )
    return fail(
      `“${old.label}” looks at something else. Give this one a name of its own, or take that one off first.`,
    );
  const whole = (value: string | undefined, start: number) =>
    value === undefined ? start : Number(value);
  const rule: ExpectedRule = {
    id,
    label: patch.label,
    months: whole(patch.months, old?.months ?? EXPECTED_START.months),
    least: whole(patch.least, old?.least ?? EXPECTED_START.least),
    stopAfter: whole(
      patch.stopAfter,
      old?.stopAfter ?? EXPECTED_START.stopAfter,
    ),
    from: patch.from ?? old?.from ?? '0',
    ...(patch.entity !== undefined && {
      records: {
        entityId: patch.entity,
        dayFieldId: patch.day!,
        ...(patch.party !== undefined && { partyRelationId: patch.party }),
        ...(patch.amount !== undefined && { amountFieldId: patch.amount }),
      },
    }),
  };
  if (known < 0) rules.push(rule);
  else rules[known] = rule;
  authored.expectedRules = rules;
  const problem = expectedProblem(authored);
  return problem && fail(problem.message);
}
