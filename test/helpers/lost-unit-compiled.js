"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compileLost = compileLost;
/** LOST-UNIT-1B: the design, compiled as an application's next release. */
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const lost_unit_design_js_1 = require("./lost-unit-design.js");
const booking_edges_release_js_1 = require("./booking-edges-release.js");
function compileLost() {
    const company = (0, lost_unit_design_js_1.composeLost)();
    const release = (0, booking_edges_release_js_1.edgesRelease)([], undefined, undefined, company);
    const lists = {};
    for (const machine of company.authored.stateMachines)
        for (const t of machine.transitions) {
            const steps = (t.linkedSteps ?? []);
            if (steps.length)
                lists[String(t.label)] = steps.map((step) => (0, linked_step_js_1.linkableAction)(company.authored, String(step.operationId), String((0, linked_step_js_1.stepTargetOf)(company.authored, String(machine.entity.targetId), step, steps)), step)?.kind);
        }
    return { company, release, lists };
}
