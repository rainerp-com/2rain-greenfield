"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.moveInDesign = exports.MOVE_IN_STEPS = exports.openBills = exports.BILL = exports.INVOICE = exports.NS = void 0;
/**
 * MOVE-IN-1: the design of `move-in-world.ts`, apart from it: a unit test reads
 * it without the helpers that start a database.
 */
const starter_js_1 = require("../../packages/customization/src/starter.js");
const index_js_1 = require("../../packages/domain/src/starters/index.js");
const as_drafted_js_1 = require("./as-drafted.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.NS = 'northstar.app:';
exports.INVOICE = 'custom_customer_invoices';
exports.BILL = 'custom_supplier_bills';
const openBills = (local) => ({
    name: `Open bills on ${local}`,
    draft: (authored) => (0, as_drafted_js_1.asDrafted)(authored, {
        kind: 'declareOpenItemCarryIn',
        entity: (0, three_in_one_setup_js_1.entity)(local),
    }),
});
exports.openBills = openBills;
exports.MOVE_IN_STEPS = [
    ...three_in_one_setup_js_1.STEPS.slice(0, (0, starter_js_1.builderStarter)(index_js_1.DISTRIBUTION_STARTER).steps.length),
    (0, exports.openBills)(exports.INVOICE),
    (0, exports.openBills)(exports.BILL),
];
let made;
const moveInDesign = () => (made ??= (0, three_in_one_setup_js_1.composeSteps)(exports.MOVE_IN_STEPS));
exports.moveInDesign = moveInDesign;
