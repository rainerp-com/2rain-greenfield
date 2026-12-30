"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-713 (estimate 310 s)
/**
 * FORTY-AGAIN-1: tasks 15 and 17 of the forty everyday tasks, by clicking in
 * the real sign-in, by the people the text names: the technician takes a
 * generator in with two photos, the office orders, receives, enters and pays
 * the pumps for that job. Each is taken back and done once more. The record is
 * docs/execution/packets/FORTY-AGAIN-1.md.
 */
const node_test_1 = __importDefault(require("node:test"));
const forty_again_design_js_1 = require("../helpers/forty-again-design.js");
const forty_again_repair_js_1 = require("../helpers/forty-again-repair.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('a generator with photos, and two pumps for its job', (t) => (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
    const people = await (0, forty_again_repair_js_1.openRepairShop)(shop);
    shop.mark('company, technician and office');
    const job = await (0, forty_again_repair_js_1.takenIn)(shop, people);
    shop.mark('15');
    await (0, forty_again_repair_js_1.pumpsForTheJob)(shop, people, job);
    shop.mark('17');
}, {
    worker: true,
    // Its services look a file through for viruses, as a deployment does.
    signing: true,
    initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)((0, forty_again_design_js_1.REPAIR_STEPS)()),
}));
