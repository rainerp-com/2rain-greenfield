"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-398 (estimate 309 s)
/**
 * HIRE-CORRECT-1, slice 2, with GREEN-TAG-1: a return that opened a record
 * about the unit is taken back only once that record is cancelled, and the
 * next return opens its own: exactly one is ever open.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
const hire_correct_world_js_1 = require("../helpers/hire-correct-world.js");
let opened;
const shared = () => {
    const company = (0, returned_unit_setup_js_1.composeUnstocked)();
    const targets = (0, booking_slot_corrections_js_1.slotCorrectionsTargets)(company.authored);
    return (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('hire-corrections-check', (0, booking_edges_world_js_1.edgesRelease)([
        (0, booking_slot_corrections_js_1.draftSlotCorrections)(targets, {
            action: 'allowCorrections',
            slotId: targets[0].slotId,
        }),
    ], undefined, undefined, company)));
};
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refused = (run) => run.then(() => 'done', (error) => String(error.message));
(0, node_test_1.default)('a return is taken back only once what it opened is cancelled; the next return opens one, and one alone is open', async () => {
    const w = await shared();
    const { CHECK, TYPES } = w;
    const make = await w.setting('K1');
    const kind = await w.kind('Kind K1', []);
    const unit = (await make.unit('Loader K1', { kind })).recordId;
    const { rental, booking } = await w.rentOut(make, unit, 'Rental K1');
    const { opened: check } = await w.press(rental, 'return', booking);
    strict_1.default.ok(check);
    const { correct, last } = (0, hire_correct_world_js_1.corrector)(w.world, TYPES.rental, 'unit');
    strict_1.default.match(await refused(correct(rental, { takeBack: true })), /booking\.correctionOpened/u);
    strict_1.default.equal((await last(rental)).state, 'returned');
    await w.world.invoke(`${CHECK}_archive`, {
        recordId: check,
        expectedRevision: (await w.world.read(CHECK, check)).revision,
    });
    await correct(rental, { takeBack: true });
    const out = await last(rental);
    strict_1.default.equal(out.state, 'inUse');
    const again = await w.press(rental, 'return', out);
    strict_1.default.ok(again.opened && again.opened !== check);
    const checks = await w.world.list(`northstar.app:query.${CHECK}_list`);
    strict_1.default.deepEqual(checks.map((one) => one.recordId), [again.opened], 'more than one is open for one return');
});
