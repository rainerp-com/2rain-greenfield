"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-824 (estimate 170 s)
/**
 * TASKS-RENTAL: what the set-up of the rental company met on its way, cured in
 * batch 281; what is still missing is said as today's. The record is `docs/execution/packets/TASKS-RENTAL.md`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const tasks_rental_design_js_1 = require("../helpers/tasks-rental-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const named = (...names) => tasks_rental_design_js_1.RENTAL_STEPS.filter((step) => names.includes(step.name));
(0, node_test_1.default)('task 28: the price form takes a fee charged once that goes with the rent; what the form of a role offers', () => {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)(named('Machines and hires', 'Hire price'));
    const fee = (0, index_js_1.draftPriceRule)(authored, {
        record: (0, proof_names_js_1.entity)(tasks_rental_design_js_1.HIRE),
        name: 'Hire fee',
        unit: 'atStart',
        schedule: 'withTime',
        currency: 'CAD',
        customer: (0, proof_names_js_1.relation)(`${tasks_rental_design_js_1.HIRE}_customer`),
        currencyField: (0, proof_names_js_1.field)(`${tasks_rental_design_js_1.HIRE}_currency`),
        start: (0, proof_names_js_1.field)(`${tasks_rental_design_js_1.HIRE}_starts_at`),
        end: (0, proof_names_js_1.field)(`${tasks_rental_design_js_1.HIRE}_ends_at`),
        zone: proof_names_js_1.ZONE,
        slot: tasks_rental_design_js_1.SLOT,
        early: 'actualEnd',
        invoice: { target: (0, proof_names_js_1.entity)(tasks_rental_design_js_1.INVOICE) },
    });
    strict_1.default.match(JSON.stringify(fee), /"orWith":"firstTimeBill"/u);
    // The form of a role takes the hire desk as Nora fills it in, and offers
    // nothing with which its people make a PDF or
    // send a customer a link (tasks 9 and 31).
    const design = (0, three_in_one_setup_js_1.normalized)((0, three_in_one_setup_js_1.composeSteps)([...tasks_rental_design_js_1.RENTAL_STEPS, tasks_rental_design_js_1.DESK_ROLE]).authored);
    const offered = (0, index_js_1.staffRoleChoices)(design, new Set(design.permissions.map((one) => String(one.permissionId))));
    strict_1.default.ok(offered.length > 100);
    strict_1.default.deepEqual(offered.filter(({ permissionId }) => /documents:|contacts:|customer_disclose/u.test(permissionId)), []);
});
(0, node_test_1.default)('task 18: a job whose link to its hire is required goes live with the hand-over step', { timeout: 900_000 }, () => (0, proof_world_js_1.withProofWorld)('tasks-rental-refused', named('Machines and hires', 'Delivery jobs', 'Delivered hands the machine over'), async (w) => {
    const { rows } = await w.pool.query('SELECT count(*)::integer AS n FROM platform.booking_commitments');
    strict_1.default.equal(rows[0].n, 0, 'the check before go-live booked something');
}));
