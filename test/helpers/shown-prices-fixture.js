"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.priceShop = exports.showItemPrice = exports.readsJobs = exports.COMES_FROM = exports.LOOKED_UP = exports.UP_TO = exports.PERCENT = void 0;
/**
 * READ-SCOPE-1, part 3: the jobs, parts and mark-ups of LOOKUP-KEEP-1 with a
 * role that may read all of them and never what an item costs.
 */
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const starting_values_fixture_js_1 = require("./starting-values-fixture.js");
exports.PERCENT = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.BANDS}_percent`);
exports.UP_TO = (0, starting_values_fixture_js_1.field)(`${starting_values_fixture_js_1.BANDS}_cost_up_to`);
exports.LOOKED_UP = `${starting_values_fixture_js_1.ITEM_PRICE}_looked_up`;
exports.COMES_FROM = `${starting_values_fixture_js_1.ITEM_PRICE}_comes_from`;
/** Customers and items are read by everybody who reads a job. */
const readsJobs = (authored) => (0, role_reads_fixture_js_1.technicianRole)(authored, [(0, role_reads_fixture_js_1.permission)('party_read'), (0, role_reads_fixture_js_1.permission)('item_read')]);
exports.readsJobs = readsJobs;
/** The tick: the price of an item on a part, without its cost. */
exports.showItemPrice = { ...(0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.PARTS), shownPrices: [starting_values_fixture_js_1.ITEM_PRICE] };
const priceShop = (...changes) => (0, role_reads_fixture_js_1.shopOf)([...starting_values_fixture_js_1.STARTING_SETUP, ...starting_values_fixture_js_1.ITEM_STEPS.slice(0, 1)].map((s) => s.draft()), exports.readsJobs, ...[...starting_values_fixture_js_1.STARTING_RULES, ...starting_values_fixture_js_1.ITEM_STEPS.slice(1)].map((s) => s.draft()), ...changes);
exports.priceShop = priceShop;
