"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-573 (estimate 240 s)
/**
 * PROOF-2, SCENARIOS-MAKE.md 40: who may do what, on the signed-in pages. The
 * office agrees jobs and cannot bill, nor open a bill or a payment, by its
 * page or by its address; the workshop sees and clocks its tasks and opens no
 * job and no price, also by address; and a role that is taken away ends at the
 * next press.
 */
const node_test_1 = __importDefault(require("node:test"));
const proof2_make_staff_js_1 = require("../helpers/proof2-make-staff.js");
const proof2_make_staff_days_js_1 = require("../helpers/proof2-make-staff-days.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('40 the office and the workshop do what their roles say', (t) => (0, three_in_one_js_1.withThreeInOne)(t, proof2_make_staff_days_js_1.rolesDay, {
    // A role is given by the worker, after its decision is signed.
    worker: true,
    initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)(proof2_make_staff_js_1.STAFF_STEPS),
}));
