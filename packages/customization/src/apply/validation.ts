/**
 * Customize patch application, validation (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
} from './shared.js';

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
  authored.formulaRules = [...rules, patch.rule];
  return null;
}
