import { list } from './shared.js';
export function copyEngineButtons(authored, buttons = []) {
    for (const button of buttons) {
        const surface = list(authored, 'surfaces').find(({ surfaceId, lifecycle }) => surfaceId === button.surface && lifecycle !== 'retired');
        const there = (surface?.popupActions ?? []);
        // A page that a later version does not have takes no button, and stops
        // nothing; what a company made of the button stays.
        if (surface && !there.some(({ actionId }) => actionId === button.actionId))
            surface.popupActions = [...there, button];
    }
}
