/**
 * BUTTON-ACTS-1: the buttons an engine's own change brings into the design.
 * They are written ONCE, when the change is drafted (`engine-button-draft.ts`),
 * and stored in it. Applying the change only copies them: every draft, publish
 * and upgrade applies all recorded changes again, so nothing here may ask the
 * catalogue of the day. A change that stores none writes none. Apart from the
 * patch language, so that the kinds it is made of can use it.
 */
import type { PopupRevision } from '../../../canonical-model/src/popup-actions.js';
import { type Json, list } from './shared.js';

export function copyEngineButtons(
  authored: Json,
  buttons: readonly PopupRevision[] = [],
): void {
  for (const button of buttons) {
    const surface = list(authored, 'surfaces').find(
      ({ surfaceId, lifecycle }) =>
        surfaceId === button.surface && lifecycle !== 'retired',
    );
    const there = (surface?.popupActions ?? []) as readonly PopupRevision[];
    // A page that a later version does not have takes no button, and stops
    // nothing; what a company made of the button stays.
    if (surface && !there.some(({ actionId }) => actionId === button.actionId))
      surface.popupActions = [...there, button];
  }
}
