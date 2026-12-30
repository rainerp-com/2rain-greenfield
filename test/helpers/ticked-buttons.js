"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tickedButton = tickedButton;
/**
 * TICK-ACT-1: a button over the ticked rows of a list, made as the Customize form
 * and the assistant make it (`popupCommand`), on any design.
 */
const record_fact_js_1 = require("../../packages/canonical-model/src/record-fact.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const ticked_button_js_1 = require("../../packages/customization/src/ticked-button.js");
function tickedButton(authored, { list, label, ...ticked }, 
/** The words of the button it changes, or takes off. */
prior, retire = false) {
    const was = (0, record_fact_js_1.rows)((0, record_fact_js_1.rows)(authored, 'surfaces').find((one) => one.surfaceId === list), 'popupActions').find((one) => one.label.text === prior);
    return (0, popup_revision_js_1.popupCommand)([], {
        option: (0, ticked_button_js_1.tickedOptionId)({ surface: list }),
        label,
        inputs: [],
        ticked,
        ...(was && {
            actionId: was.actionId,
            predecessor: was.revisionId,
            retire,
        }),
    }, (0, ticked_button_js_1.tickedButtonOffers)(authored));
}
