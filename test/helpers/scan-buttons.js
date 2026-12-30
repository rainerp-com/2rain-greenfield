"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buttonOn = buttonOn;
exports.withButtons = withButtons;
/**
 * SCAN-1: a design with buttons a company put on its pages, each written through
 * the same command as the form of Customize. The page is found by its record
 * type and the act by its name in the catalogue.
 */
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const combined_business_js_1 = require("./combined-business.js");
/** The change that puts one button on a page of this design. */
function buttonOn(authored, { page, act, label, scanned, everyPage }) {
    const options = (0, popup_actions_js_1.allPopupOptions)((0, index_js_1.normalizeApplicationPackage)(authored));
    const option = options.find((one) => one.surface === page && one.engine?.kind === act);
    if (!option)
        throw new Error(`${page} has no act ${act}`);
    return (0, popup_revision_js_1.popupCommand)(options, {
        option: (0, popup_revision_js_1.popupOptionId)(option),
        label,
        ...(everyPage && { everyPage }),
        inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
        ...(scanned && {
            scan: {
                on: 'page',
                fills: option.fields.find(({ id }) => id.endsWith(scanned)).id,
            },
        }),
    });
}
function withButtons(design, buttons) {
    const chain = [...design];
    for (const button of buttons) {
        const applied = (0, index_js_2.applyCustomizationPatches)(combined_business_js_1.base, chain);
        if (applied.status !== 'applied')
            throw new Error(JSON.stringify(applied));
        chain.push(buttonOn(applied.authored, button));
    }
    return chain;
}
