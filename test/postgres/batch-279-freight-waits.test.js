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
// postgres-suite: postgres-785 (estimate 260 s)
/**
 * BATCH-279: STAGE-BILLS-1 with RENT-STOPS-1 and LINK-SET-LATER-S3. The charge
 * stops when the pump is collected, two days after it went out: 180.00. It is
 * home two days later, and only then is the 60.00 of return freight billed. And
 * a line that waits for a job waits for the one that was linked last. Hires and
 * jobs are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const booking_slot_moments_js_1 = require("../../packages/customization/src/booking-slot-moments.js");
const booking_slot_stop_js_1 = require("../../packages/customization/src/booking-slot-stop.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const link_later_world_js_1 = require("../helpers/link-later-world.js");
const lost_unit_design_js_1 = require("../helpers/lost-unit-design.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const stage_bills_hire_days_js_1 = require("../helpers/stage-bills-hire-days.js");
const stage_bills_hire_js_1 = require("../helpers/stage-bills-hire.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const STEPS = [
    ...stage_bills_hire_js_1.HIRE_STEPS,
    {
        name: 'The charge can stop before the return',
        draft: (authored) => (0, booking_slot_stop_js_1.draftSlotStop)((0, booking_slot_stop_js_1.slotStopTargets)(authored), {
            action: 'allowChargeStop',
            slotId: lost_unit_design_js_1.LOST_SLOT,
        }),
    },
    {
        name: 'It is collected before it is back',
        draft: (authored) => (0, booking_slot_moments_js_1.draftSlotMoments)((0, booking_slot_moments_js_1.slotMomentsTargets)(authored), {
            action: 'allowCollection',
            slotId: lost_unit_design_js_1.LOST_SLOT,
        }),
    },
    {
        name: 'The cleaning job may be linked later',
        draft: () => (0, link_later_change_js_1.mayChange)(stage_bills_hire_js_1.HIRE, ['cleaning_job']),
    },
];
let opened;
const world = () => (opened ??= (0, lost_unit_world_js_1.lostWorld)('batch-279-freight', {
    steps: STEPS,
    bare: true,
    daily: true,
    day: '90.00',
}));
(0, node_test_1.after)(async () => {
    await (await opened)?.admin.end();
});
(0, node_test_1.default)('BATCH-279: freight waits for the return, not for the end of the rent', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const unit = await w.unit('Pump', null);
    const hire = await w.out('Collected', unit, 5, 5, 'CAD', undefined, '09:00', {}, (0, stage_bills_hire_days_js_1.withExtras)(w, [['Freight back', '60', 'freight_back']]));
    const booked = await w.booking(hire);
    await w.press(hire, 'collected', {
        bookingId: booked.id,
        bookingRevision: booked.revision,
        pauseReason: 'collected',
        reason: 'Told by phone',
        effectiveAt: await w.instant((0, lost_unit_world_js_1.at)(-3)),
    });
    // On its way back: the rent has ended, the freight still waits.
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.saidOf)((0, stage_bills_hire_days_js_1.billExtras)(w, hire)), /Freight back on Collected \(CAD 60\.00\) waits: it is billed once nothing booked here is planned or out any more\./u);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), []);
    await w.moveUnit(hire, 'return', await w.instant((0, lost_unit_world_js_1.at)(-1, '08:00')));
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['180.00', '60.00']]);
});
(0, node_test_1.default)('BATCH-279: an agreed total covers a rent that stopped', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const hire = await w.out('Agreed', await w.unit('Pump agreed', null), 5, 5, 'CAD', undefined, '09:00', {}, (0, stage_bills_hire_days_js_1.withExtras)(w, [
        ['The whole hire', '200', 'agreed_total'],
        ['Freight on top', '60', 'freight_on_top'],
    ]));
    const booked = await w.booking(hire);
    await w.press(hire, 'collected', {
        bookingId: booked.id,
        bookingRevision: booked.revision,
        pauseReason: 'collected',
        reason: 'Told by phone',
        effectiveAt: await w.instant((0, lost_unit_world_js_1.at)(-3)),
    });
    await (0, stage_bills_hire_days_js_1.billExtras)(w, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['200.00']]);
    await w.moveUnit(hire, 'return', await w.instant((0, lost_unit_world_js_1.at)(-1, '08:00')));
    await (0, stage_bills_hire_days_js_1.press)(w, stage_bills_hire_days_js_1.CLOSE, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['200.00', '60.00']]);
});
(0, node_test_1.default)('BATCH-279: a line waits for the job that was linked last', async () => {
    const w = await world();
    const before = await (0, stage_bills_hire_days_js_1.known)(w);
    const pages = (0, link_later_world_js_1.linkLaterPages)({
        run: (actor, body) => w.world.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, body),
        gateway: w.world.runtime.linkChanges,
    });
    const link = async (hire, job) => {
        const answer = await pages.change(pages.ask(stage_bills_hire_js_1.HIRE, 'cleaning_job', hire, job));
        strict_1.default.equal(answer.kind, 'changed', JSON.stringify(answer));
    };
    const job = async (name) => (await w.world.create(three_in_one_setup_js_1.TYPES.job, { name, currency: 'CAD' }, { customer: w.make.customer, location: w.make.kept })).recordId;
    const step = async (id, action) => w.world.invoke(`${three_in_one_setup_js_1.TYPES.job}_action_${action}`, {
        recordId: id,
        expectedRevision: await w.revision(three_in_one_setup_js_1.TYPES.job, id),
    });
    const [first, second] = [await job('First'), await job('Second')];
    // An order is changed only until it is agreed.
    const hire = await w.agreedRental({
        ...w.make,
        rental: async (label, from, to) => {
            const { recordId } = await w.make.rental(label, from, to, {
                customer: w.make.customer,
            });
            await (0, stage_bills_hire_days_js_1.withExtras)(w, [['Cleaning', '80', 'after_the_job']])(recordId);
            await link(recordId, first);
            await link(recordId, second);
            return w.world.read(stage_bills_hire_js_1.HIRE, recordId);
        },
    }, 'Cleaned', (0, lost_unit_world_js_1.at)(-3), (0, lost_unit_world_js_1.at)(2));
    await step(first, 'open');
    await step(first, 'close');
    // The first job is done, but the line waits for the second one now.
    strict_1.default.match(await (0, stage_bills_hire_days_js_1.saidOf)((0, stage_bills_hire_days_js_1.billExtras)(w, hire)), /waits for is “Closed”/u);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), []);
    await step(second, 'open');
    await step(second, 'close');
    await (0, stage_bills_hire_days_js_1.billExtras)(w, hire);
    strict_1.default.deepEqual(await (0, stage_bills_hire_days_js_1.amounts)(w, before), [['80.00']]);
});
