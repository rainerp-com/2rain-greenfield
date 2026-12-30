"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.itemPage = exports.lotButtons = exports.placeLotButtons = void 0;
exports.lotPress = lotPress;
/** BUTTON-ACTS-2, door 5: the day of a lot, and the yes to an expired one, by
 * the company's own buttons on the page of the item. */
const agent_world_js_1 = require("../agent/agent-world.js");
const as_saved_js_1 = require("./as-saved.js");
const combined_business_js_1 = require("./combined-business.js");
const engine_press_js_1 = require("./engine-press.js");
const ACTS = { date: 'dateLot', allow: 'allowExpiredLot' };
/** Both buttons, written into a design a test installs. */
exports.placeLotButtons = (0, as_saved_js_1.placeButtons)(['item', ACTS.date], ['item', ACTS.allow]);
/** The same as a change the owner saves. */
const lotButtons = () => ({
    kind: 'changeSet',
    patches: Object.values(ACTS).map((act) => (0, as_saved_js_1.buttonStep)('item', act).draft(combined_business_js_1.base)),
});
exports.lotButtons = lotButtons;
const itemPage = (item) => `/?${new URLSearchParams({ surface: `${engine_press_js_1.N}surface.item_detail`, record: item }).toString()}`;
exports.itemPage = itemPage;
/** Presses one of the two as a person does: filled in, read, and the yes. */
function lotPress(baseUrl, cookie = 'northstar-demo-actor=manager', company = agent_world_js_1.COMPANY) {
    const http = (0, engine_press_js_1.engineHttp)(baseUrl, { cookie });
    return async (item, { act, ...answers }) => {
        const { done } = await (0, engine_press_js_1.pressOnPage)((form) => http.post((0, exports.itemPage)(item), form), (0, engine_press_js_1.placedButton)(ACTS[act], 'item', 'detail'), { company, ...answers });
        return { ...done, given: / data-step-done/u.test(done.html) };
    };
}
