"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-664 (estimate 480 s)
/**
 * LOST-UNIT-2, step 3: an order with several units, one of which is lost.
 */
const node_test_1 = __importDefault(require("node:test"));
const lost_of_several_steps_js_1 = require("../helpers/lost-of-several-steps.js");
const lost_of_several_js_1 = require("../helpers/lost-of-several.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('one unit of several is lost', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('lost-of-several', lost_of_several_steps_js_1.LOST_OF_SEVERAL, (w) => (0, lost_of_several_js_1.lostOfSeveralCases)(t, w));
});
