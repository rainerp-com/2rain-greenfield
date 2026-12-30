"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-667 (estimate 280 s)
/**
 * LOST-UNIT-1B clicked in a real browser: the owner adds the last step in
 * Customize, then a person hires a unit out, reports it lost, reads every
 * figure, finds the invoice, and takes it all back.
 */
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const lost_unit_clicks_js_1 = require("../helpers/lost-unit-clicks.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
(0, node_test_1.default)('a hired unit is reported lost, billed and taken back on the pages', async () => {
    const w = await (0, lost_unit_world_js_1.lostWorld)('lost-unit-clicks', { undoLeft: true });
    await w.receive(['9400']);
    await w.backdate(7);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: w.world.compiledApplication,
        port: 0,
    });
    const clicks = await (0, lost_unit_clicks_js_1.lostBrowser)(app.baseUrl);
    try {
        await (0, lost_unit_clicks_js_1.chooseUndo)(clicks);
        await w.backdate(90);
        await (0, lost_unit_clicks_js_1.lostJourney)(w, clicks);
    }
    finally {
        await clicks.browser.close();
        await app.close();
        await w.admin.end();
    }
});
