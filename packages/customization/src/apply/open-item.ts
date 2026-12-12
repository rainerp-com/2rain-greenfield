/**
 * Customize patch application, open-item role (APPLY-SPLIT pattern: the two
 * `case` blocks OPEN-ITEM-1 slice 3 added to apply.ts, moved verbatim into
 * named functions; apply.ts dispatches each member here). The role itself is
 * declared in `../open-item-role.ts`.
 */
import type { SingleCustomizationPatch } from '../patch.js';
import {
  applyDeclareOpenItem,
  applyDeclareOpenItemApplication,
  applyDeclareOpenItemCarryIn,
} from '../open-item-role.js';
import { type Json, type Outcome, refusal } from './shared.js';

export function declareOpenItem(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOpenItem' }>,
): Outcome | null {
  const problem = applyDeclareOpenItem(authored, patch);
  return problem ? refusal('CUSTOMIZE_OPEN_ITEM_CONFLICT', problem) : null;
}

export function declareOpenItemApplication(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'declareOpenItemApplication' }
  >,
): Outcome | null {
  const problem = applyDeclareOpenItemApplication(authored, patch);
  return problem ? refusal('CUSTOMIZE_OPEN_ITEM_CONFLICT', problem) : null;
}

export function declareOpenItemCarryIn(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareOpenItemCarryIn' }>,
): Outcome | null {
  const problem = applyDeclareOpenItemCarryIn(authored, patch);
  return problem ? refusal('CUSTOMIZE_OPEN_ITEM_CONFLICT', problem) : null;
}
