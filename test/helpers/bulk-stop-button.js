"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOP_CHANGE = void 0;
exports.stopChangeButton = stopChangeButton;
/**
 * BULK-1: the button with which an owner of the business stops a change to many
 * records, put on the page of a company as Customize does it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const not_an_owner_js_1 = require("./not-an-owner.js");
exports.STOP_CHANGE = 'Stop it';
function stopChangeButton(authored) {
    const offered = (0, popup_actions_js_1.allPopupOptions)(authored).filter(({ engine }) => engine?.kind === 'stopBulkJob');
    strict_1.default.deepEqual(offered.map(({ surface }) => surface), [not_an_owner_js_1.COMPANY_PAGE], 'it is offered on the page of a company and nowhere else');
    return (0, popup_revision_js_1.popupCommand)(offered, {
        option: (0, popup_revision_js_1.popupOptionId)(offered[0]),
        inputs: [],
        label: exports.STOP_CHANGE,
    });
}
