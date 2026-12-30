"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withInstalled = withInstalled;
exports.notOffered = notOffered;
/**
 * BATCH-268: a blank company whose installed application already has a choice
 * that a signed-in owner may not make yet: it waits for a review of its own
 * (`STAFF_PARTS_CLOSED`), so the form does not offer it and no click can. The
 * journeys that use such a choice start from here; everything after it is
 * clicked as in any other journey.
 */
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
const strict_1 = __importDefault(require("node:assert/strict"));
/** Runs with the installed application kept: the worker does not stage the
 * shipped one over it. */
async function withInstalled(steps, run) {
    const initial = (0, three_in_one_setup_js_1.initialOf)((0, three_in_one_setup_js_1.composeSteps)(steps));
    const upgrades = process.env.STAFF_WORKER_UPGRADES;
    process.env.STAFF_WORKER_UPGRADES = 'hold';
    try {
        await run(initial);
    }
    finally {
        if (upgrades === undefined)
            delete process.env.STAFF_WORKER_UPGRADES;
        else
            process.env.STAFF_WORKER_UPGRADES = upgrades;
    }
}
/** The signed-in owner's form has none of these boxes. */
async function notOffered(o, section, boxes) {
    await (0, owner_clicks_designs_js_1.openBuilder)(o);
    await o.reveal(section);
    const shown = await o.text();
    for (const box of boxes)
        strict_1.default.ok(!shown.includes(box), `the signed-in form offers “${box}”`);
}
