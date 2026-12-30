/**
 * Customize patch application, open-item role (APPLY-SPLIT pattern: the two
 * `case` blocks OPEN-ITEM-1 slice 3 added to apply.ts, moved verbatim into
 * named functions; apply.ts dispatches each member here). The role itself is
 * declared in `../open-item-role.ts`.
 */
import { copyEngineButtons } from './engine-buttons.js';
import { applyDeclareOpenItem, applyDeclareOpenItemApplication, } from '../open-item-role.js';
import { refusal } from './shared.js';
export function declareOpenItem(authored, patch) {
    const problem = applyDeclareOpenItem(authored, patch);
    if (problem)
        return refusal('CUSTOMIZE_OPEN_ITEM_CONFLICT', problem);
    copyEngineButtons(authored, patch.buttons);
    return null;
}
export function declareOpenItemApplication(authored, patch) {
    const problem = applyDeclareOpenItemApplication(authored, patch);
    return problem ? refusal('CUSTOMIZE_OPEN_ITEM_CONFLICT', problem) : null;
}
