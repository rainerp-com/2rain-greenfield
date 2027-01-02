/**
 * CHANGE-ACT: a value that an action asks for and a rule on the same action
 * looks at refuse each other, in either order. In a file of its own: the rules
 * and the actions both ask it, and neither needs the other.
 */
import { relationLabels } from '../relation-labels.js';
import { type Json, list } from './shared.js';

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;
export const nameOf = (authored: Json, id: string) =>
  String(
    list(authored, 'fields').find((one) => one.fieldId === id)?.label ??
      relationLabels(authored)(id),
  );

/**
 * CHANGE-ACT: the value among these that a rule on this action looks at, itself
 * or in a figure worked out of it. Such a rule is asked before the action writes,
 * so it would judge what stood there before, and an empty box could never be
 * filled in with the action.
 */
export function judgedBeforeAsked(
  authored: Json,
  transitionId: string,
  fieldIds: readonly string[],
): { readonly fieldId: string; readonly message: string } | null {
  const all = (section: string) =>
    (authored[section] as Json[] | undefined) ?? [];
  const presses = all('operations')
    .filter(
      (one) =>
        targetOf((one.effect as Json | undefined)?.transition) === transitionId,
    )
    .map((one) => String(one.operationId));
  const rules = all('formulaRules').filter((rule) =>
    (rule.boundOperationIds as string[]).some((id) => presses.includes(id)),
  );
  if (!rules.length) return null;
  const figures = ['derivedDecimals', 'derivedTotals', 'rollups'].flatMap(all);
  const names = (one: unknown, id: string) =>
    JSON.stringify(one).includes(`"${id}"`);
  for (const fieldId of fieldIds) {
    const reached = new Set([fieldId]);
    for (const id of reached)
      for (const figure of figures)
        if (names(figure, id)) reached.add(String(figure.fieldId));
    const rule = rules.find((one) =>
      [...reached].some((id) => names(one.predicate, id)),
    );
    if (rule) return { fieldId, message: String(rule.message) };
  }
  return null;
}
export const JUDGED_BEFORE = (action: string, value: string, rule: string) =>
  `“${action}” has a rule that looks at “${value}” before the action writes it down: “${rule}”. So “${action}” cannot ask for it as well. Take that rule off, or let an action before it ask for “${value}”.`;
/** The other way round: a rule on an action that wants the value filled in. */
export function askedBeforeJudged(authored: Json): string | null {
  for (const machine of list(authored, 'stateMachines'))
    for (const move of (machine.transitions as Json[] | undefined) ?? []) {
      const must = ((move.conditions ?? []) as Json[])
        .filter((c) => c.kind === 'textGiven' && !c.asks && !c.askedWhen)
        .map((c) => String(c.fieldId))
        .filter((id) =>
          [move, move.approval as Json | undefined].some((holder) =>
            ((holder?.argumentFields ?? []) as Json[]).some(
              (ref) => ref.targetId === id,
            ),
          ),
        );
      const judged = judgedBeforeAsked(
        authored,
        String(move.transitionId),
        must,
      );
      if (judged)
        return JUDGED_BEFORE(
          String(move.label),
          nameOf(authored, judged.fieldId),
          judged.message,
        );
    }
  return null;
}
