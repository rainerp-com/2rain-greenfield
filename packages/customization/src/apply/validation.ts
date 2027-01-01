/**
 * Customize patch application, validation (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { declaresLinkConditions } from '../../../canonical-model/src/formula-validation-bindings.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { askedBeforeJudged } from './asked-judged.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
} from './shared.js';

const only = { documentGenerations: [], logicBlocks: [] };

export function addValidation(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addValidation' }>,
): Outcome | null {
  if (
    !isTenantId(patch.rule.ruleId) ||
    !patch.rule.ruleId.startsWith(`${namespaceOf(authored)}:rule.`)
  ) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use a tenant rule ID in the application namespace.',
    );
  }
  const rules =
    authored.formulaRules === undefined ? [] : list(authored, 'formulaRules');
  if (rules.some((rule) => rule.ruleId === patch.rule.ruleId)) {
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'A validation rule already uses that ID.',
    );
  }
  // What a rule may be bound to at all stays the compiler's to say.
  const saves = new Set(
    list(authored, 'operations').flatMap((operation) =>
      ['createRecordEffect', 'updateRecordEffect'].includes(
        String((operation.effect as Json | undefined)?.kind),
      )
        ? [String(operation.operationId)]
        : [],
    ),
  );
  if (
    patch.whenThen !== true &&
    // A link asked for itself is new on an action as well.
    (JSON.stringify(patch.rule.predicate).includes('"kind":"link"') ||
      (patch.rule.boundOperationIds.every((id) => saves.has(id)) &&
        declaresLinkConditions({
          ...authored,
          ...only,
          formulaRules: [patch.rule],
        })))
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'A rule about a choice, a link or the record behind one is written with “When …, then …”.',
    );
  const stood = askedBeforeJudged(authored);
  authored.formulaRules = [...rules, patch.rule];
  const judged = askedBeforeJudged(authored);
  return judged && judged !== stood
    ? refusal('CUSTOMIZE_TARGET_NOT_FOUND', judged)
    : null;
}
