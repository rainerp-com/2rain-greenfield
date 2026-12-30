"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.unbooked = exports.hired = exports.saidOf = exports.known = exports.amounts = exports.billExtras = exports.press = exports.UNDO = exports.CLOSE = exports.withExtras = void 0;
/**
 * STAGE-BILLS-1: what the tests of the hire press and read, over the company of
 * `stage-bills-hire.ts`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const lost_unit_world_js_1 = require("./lost-unit-world.js");
const stage_bills_hire_js_1 = require("./stage-bills-hire.js");
const NS = 'northstar.app';
/** An order is changed only until it is agreed, so its extras come first. */
const withExtras = (w, extras) => async (hire) => {
    for (const [at, [what, charge, kind]] of extras.entries())
        await w.world.create(stage_bills_hire_js_1.EXTRAS, {
            line_number: String(at + 1),
            what,
            charge,
            ...(kind && { kind: (0, stage_bills_hire_js_1.is)(kind) }),
        }, { parent: hire });
};
exports.withExtras = withExtras;
exports.CLOSE = `${NS}:operation.${stage_bills_hire_js_1.HIRE}_action_close`;
exports.UNDO = `${NS}:operation.${stage_bills_hire_js_1.HIRE}_action_undo_close`;
const press = async (w, operation, hire) => {
    const reviewed = await w.review(operation, hire);
    strict_1.default.ok(reviewed.grant, w.said(reviewed));
    const done = await w.confirm(operation, reviewed);
    strict_1.default.equal(done.outcome, 'succeeded');
    return w.said(reviewed);
};
exports.press = press;
const billExtras = async (w, hire) => w.world.invoke(BILL_EXTRAS, {
    recordId: hire,
    expectedRevision: await w.revision(stage_bills_hire_js_1.HIRE, hire),
});
exports.billExtras = billExtras;
const BILL_EXTRAS = `${stage_bills_hire_js_1.HIRE}_customer_invoices_generate`;
const amounts = async (w, known) => (await w.bills(known)).map(({ lines }) => lines.map(({ amount }) => Number(amount).toFixed(2)));
exports.amounts = amounts;
const known = async (w) => new Set((await w.bills()).map(({ id }) => id));
exports.known = known;
const saidOf = (run) => run.then((done) => (done.capabilityResult
    ?.notes ?? []).join('\n'), (error) => error.message);
exports.saidOf = saidOf;
/** Three started days, the pump back since yesterday morning. */
const hired = async (w, name, ...extras) => {
    const unit = await w.unit(`Pump ${name}`, null);
    const hire = await w.out(name, unit, 4, 5, 'CAD', undefined, '09:00', {}, (0, exports.withExtras)(w, extras));
    return {
        hire,
        back: async () => w.moveUnit(hire, 'return', await w.instant((0, lost_unit_world_js_1.at)(-1, '08:00'))),
    };
};
exports.hired = hired;
/** An agreed order that books nothing. */
const unbooked = async (w, name, ...extras) => w.agreedRental({
    ...w.make,
    rental: async (label, from, to) => {
        const made = await w.make.rental(label, from, to, {
            customer: w.make.customer,
        });
        await (0, exports.withExtras)(w, extras)(made.recordId);
        return w.world.read(stage_bills_hire_js_1.HIRE, made.recordId);
    },
}, name, (0, lost_unit_world_js_1.at)(-3), (0, lost_unit_world_js_1.at)(2));
exports.unbooked = unbooked;
