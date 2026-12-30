"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.boxesOpenedByName = boxesOpenedByName;
exports.everythingSent = everythingSent;
/**
 * ROLE-CHOICES-1: what its clicked journeys share: the boxes opened by name,
 * and everything a person's browser was sent.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
const staff_parts_js_1 = require("./staff-parts.js");
/** Before anybody opened them, the form says why the boxes are not there. */
async function boxesOpenedByName({ f, o, }) {
    await (0, owner_clicks_designs_js_1.openBuilder)(o);
    await o.reveal('Staff role');
    // Nothing about the boxes in a company that never had one.
    strict_1.default.ok(!(await o.text()).includes(index_js_1.ROLE_CHOICES_CLOSED));
    strict_1.default.ok(!(await o.text()).includes(index_js_1.ROLE_CHOICE_LABELS.customers));
    await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'roleChoices');
    await o.home();
}
/** Every page a person was sent, whole: text, forms and hidden input. */
function everythingSent(page) {
    const pages = [];
    page.on('response', (response) => {
        if (response.headers()['content-type']?.includes('text/html'))
            void response.text().then((html) => pages.push(html), () => undefined);
    });
    return pages;
}
