"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.aiLimitButtons = aiLimitButtons;
exports.applicationWithAiLimits = applicationWithAiLimits;
/**
 * AI-BASE-1: the two buttons for the limits of the AI, put on the page of a
 * company as Customize does it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const not_an_owner_js_1 = require("./not-an-owner.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
function aiLimitButtons(authored) {
    const offered = (0, popup_actions_js_1.allPopupOptions)(authored).filter(
    // BULK-1 has a third act for an owner alone (`bulk-stop-button.ts`).
    ({ engine }) => engine?.button.ownerOnly && engine.kind !== 'stopBulkJob');
    strict_1.default.deepEqual(offered.map(({ surface, engine }) => [surface, engine.kind]), [
        [not_an_owner_js_1.COMPANY_PAGE, 'addAiLimit'],
        [not_an_owner_js_1.COMPANY_PAGE, 'liftAiLimit'],
    ], 'they are offered on the page of a company and nowhere else');
    return offered.map((option) => (0, popup_revision_js_1.popupCommand)([option], {
        option: (0, popup_revision_js_1.popupOptionId)(option),
        inputs: option.fields.map(({ id }) => ({ binding: id, source: 'entry' })),
        label: option.engine.kind === 'addAiLimit' ? not_an_owner_js_1.ADD_LIMIT : not_an_owner_js_1.LIFT_LIMIT,
    }));
}
/** The shipped application with those two buttons, for a demo to start with. */
function applicationWithAiLimits() {
    const authored = (0, monthly_books_designs_js_1.booksAuthored)(aiLimitButtons((0, monthly_books_designs_js_1.booksAuthored)([])));
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
