"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.inOwnWords = exports.placeEvery = exports.placeButtons = exports.buttonStep = void 0;
exports.asSaved = asSaved;
/** BUTTON-ACTS-2: a design with one more change, as Save writes that change:
 * with the buttons of the acts it turns on. */
const strict_1 = __importDefault(require("node:assert/strict"));
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const index_js_1 = require("../../packages/customization/src/index.js");
function asSaved(authored, change) {
    const applied = (member) => {
        const done = (0, index_js_1.applyCustomizationPatches)(authored, [
            index_js_1.CustomizationPatchSchema.parse(member),
        ]);
        strict_1.default.ok(done.status === 'applied', JSON.stringify(done).slice(0, 900));
        return done.authored;
    };
    return applied((0, index_js_1.withEngineButtons)(index_js_1.CustomizationPatchSchema.parse(change), authored, applied(change)));
}
/** The plain button of an act on the page of a record type, as “Add these
 * buttons” of Customize writes it. */
const plainButton = (authored, type, action) => {
    const option = (0, popup_actions_js_1.allPopupOptions)(authored).find(({ surface, engine }) => engine?.kind === action &&
        [`${type}_detail`, `${type}_list`].includes(surface.split(':surface.')[1]));
    strict_1.default.ok(option, `${type} has no ${action}`);
    return (0, index_js_1.addPlainButtons)([option]);
};
/** That press as one step of a company's set-up. */
const buttonStep = (type, action) => ({
    name: `${action} on ${type}`,
    draft: (authored) => plainButton(authored, type, action),
});
exports.buttonStep = buttonStep;
/** The same written into a design: a company that has an engine already gets no
 * button by itself. */
const placeButtons = (...acts) => (authored) => {
    for (const [type, action] of acts) {
        const { kind: _kind, ...button } = plainButton(authored, type, action);
        void _kind;
        const page = authored.surfaces.find(({ surfaceId }) => surfaceId === button.surface);
        page.popupActions = [
            ...(page.popupActions ?? []),
            button,
        ];
    }
};
exports.placeButtons = placeButtons;
/** That act on every record page that offers it. */
const placeEvery = (action) => (authored) => (0, exports.placeButtons)(...(0, popup_actions_js_1.allPopupOptions)(authored).flatMap(({ surface, engine }) => engine?.kind === action && surface.endsWith('_detail')
    ? [[surface.split(':surface.')[1].slice(0, -7), action]]
    : []))(authored);
exports.placeEvery = placeEvery;
/** What a company makes of buttons it has: words of its own, and moved to the
 * front of the page they stand on. */
const inOwnWords = (...own) => (authored) => {
    for (const [type, action, label, yes] of [...own].reverse()) {
        const page = authored.surfaces.find(({ surfaceId }) => String(surfaceId).endsWith(`:surface.${type}_detail`));
        const buttons = page.popupActions;
        const at = buttons.findIndex(({ target }) => target.kind === 'engineAction' && target.action === action);
        const [button] = buttons.splice(at, 1);
        const text = (words) => ({ schemaVersion: 'v6', text: words });
        buttons.unshift({
            ...button,
            label: text(label),
            words: { yes: text(yes) },
        });
    }
};
exports.inOwnWords = inOwnWords;
