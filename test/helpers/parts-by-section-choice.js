"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.declareCostPlanChoice = declareCostPlanChoice;
const strict_1 = __importDefault(require("node:assert/strict"));
const declare_cost_plan_js_1 = require("../../packages/customization/src/apply/declare-cost-plan.js");
/** What the form sends when its only listed way is chosen. */
function declareCostPlanChoice(authored, entityId) {
    const host = (0, declare_cost_plan_js_1.costPlanHosts)(authored).find((one) => one.entityId === entityId);
    strict_1.default.equal(host?.countsFor.length, 1, JSON.stringify(host));
    return {
        kind: 'declareCostPlan',
        entity: entityId,
        keeping: 'byLine',
        countsFor: host.countsFor[0].value,
    };
}
