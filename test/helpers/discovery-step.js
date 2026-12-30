"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkDiscoveryStep = checkDiscoveryStep;
const strict_1 = __importDefault(require("node:assert/strict"));
/**
 * Drafter coverage for one discovery walkthrough step. A step that needs its
 * kind must still find it in the drafter registry. A kind that is registered
 * although the step does not need it is only reported: a registry entry alone
 * does not show that the drafter can build this step's variant. The caller
 * keeps asserting the step's outcome and message.
 */
function checkDiscoveryStep(t, step, kind, registered) {
    if (step.registered ?? step.drafter) {
        strict_1.default.ok(registered, `${step.id}: lost drafter coverage of ${kind}`);
    }
    else if (registered) {
        t.diagnostic(`${step.id}: newly registered kind ${kind}, verify this variant separately`);
    }
}
