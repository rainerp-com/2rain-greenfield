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
// postgres-suite: postgres-330 (estimate 347 s)
/**
 * BOOKING-EDGES-1, the added point: a bookable record two other records hold
 * out of service stays blocked until BOTH let go, whoever presses: the other
 * record's step, or the record's own move by hand.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-holds'));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const refusal = async (run) => {
    const answer = await run.then(() => null, (error) => error);
    return answer;
};
/** One unit, and jobs that each opened on it. */
async function jobsOn(w, code, count) {
    const make = await w.setting(code);
    const unit = await make.unit(`Loader ${code}`);
    const jobs = [];
    for (let i = 0; i < count; i++) {
        const job = await make.job(`Job ${code}${'AB'[i]}`, unit.recordId);
        await w.move(w.TYPES.job, job.recordId, 'open');
        jobs.push(job.recordId);
    }
    const press = async (job, action, expect) => {
        const reviewed = await w.review(w.TYPES.job, job, action);
        strict_1.default.equal(reviewed.review.moveLines?.[0]?.outcome, expect, `${action}: ${JSON.stringify(reviewed.review)}`);
        await w.confirm(w.TYPES.job, action, reviewed);
        return reviewed;
    };
    return { unit: unit.recordId, jobs, press };
}
const TAKE = 'take_unit_in';
const GIVE = 'return_unit_to_service';
(0, node_test_1.default)('a unit two jobs hold stays in repair until both let go', async () => {
    const w = await shared();
    const { unit, jobs, press } = await jobsOn(w, 'H1', 2);
    const [a, b] = jobs;
    await press(a, TAKE, 'move');
    await press(b, TAKE, 'alreadyMoved');
    const first = await w.review(w.TYPES.job, a, GIVE);
    await w.confirm(w.TYPES.job, GIVE, first);
    strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'in_repair', 'the unit was freed while another job holds it');
    strict_1.default.equal(first.review.moveLines?.[0]?.outcome, 'stillHeld');
    strict_1.default.deepEqual(first.review.moveLines?.[0]?.heldBy, [
        { entityId: `northstar.app:entity.${w.TYPES.job}`, recordId: b },
    ]);
    strict_1.default.equal(await w.state(w.TYPES.job, a), 'closed');
    await press(b, GIVE, 'move');
    strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('pressed by hand on the unit it is refused, naming the job that holds it', async () => {
    const w = await shared();
    const { unit, jobs, press } = await jobsOn(w, 'H2', 1);
    await press(jobs[0], TAKE, 'move');
    const refused = await refusal(w.move(w.TYPES.unit, unit, 'back_in_service'));
    strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'in_repair', 'the unit was freed by hand while a job holds it');
    strict_1.default.equal(refused?.code, 'MODULE_RECORD_STILL_HELD', String(refused));
    strict_1.default.equal(refused.message, 'Loader H2 stays as it is: Jobs Job H2A still holds it. Finish that first, or archive it if nothing on it is left to do. Nothing was changed.');
    await press(jobs[0], GIVE, 'move');
    strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('no hold is invented: sent in by hand, or on a job that never took it, it comes back by hand', async () => {
    const w = await shared();
    const { unit } = await jobsOn(w, 'H3', 1);
    await w.move(w.TYPES.unit, unit, 'send_to_repair');
    await w.move(w.TYPES.unit, unit, 'back_in_service');
    strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('what was reviewed no longer holds at confirm: nothing moves, and the next review is right', async () => {
    const w = await shared();
    const { unit, jobs, press } = await jobsOn(w, 'H4', 2);
    const [a, b] = jobs;
    await press(a, TAKE, 'move');
    // Reviewed as the only holder; the other job takes hold before confirm.
    const alone = await w.review(w.TYPES.job, a, GIVE);
    strict_1.default.equal(alone.review.moveLines?.[0]?.outcome, 'move');
    await press(b, TAKE, 'alreadyMoved');
    const stale = await refusal(w.confirm(w.TYPES.job, GIVE, alone));
    strict_1.default.equal(stale?.code, 'MODULE_LINKED_STEP_REFUSED', String(stale));
    strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
    // Both reviewed while the other held: the later one must review again, or
    // nobody would hold the unit and it would stay blocked.
    const both = [
        await w.review(w.TYPES.job, a, GIVE),
        await w.review(w.TYPES.job, b, GIVE),
    ];
    const answers = await Promise.all([
        refusal(w.confirm(w.TYPES.job, GIVE, both[0])),
        refusal(w.confirm(w.TYPES.job, GIVE, both[1])),
    ]);
    strict_1.default.equal(answers.filter((one) => one === null).length, 1);
    const left = (await w.state(w.TYPES.job, a)) === 'closed' ? jobs[1] : jobs[0];
    await press(left, GIVE, 'move');
    strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'available');
});
(0, node_test_1.default)('a unit a job has, and a job that has one, are not merged away; let go, they are', async () => {
    const w = await shared();
    const { unit, jobs, press } = await jobsOn(w, 'H5', 1);
    const other = await jobsOn(w, 'H6', 1);
    const seen = async (type, duplicateId, keepId) => {
        const answer = await w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => w.world.runtime.recordMerges.preview(view, {
            entityId: `northstar.app:entity.${type}`,
            duplicateId,
            keepId,
        }));
        strict_1.default.equal(answer.kind, 'preview', JSON.stringify(answer));
        if (answer.kind !== 'preview')
            throw new Error('unreachable');
        return answer.guards;
    };
    const [job, second] = [jobs[0], other.jobs[0]];
    strict_1.default.deepEqual(await seen(w.TYPES.unit, unit, other.unit), []);
    await press(job, TAKE, 'move');
    strict_1.default.deepEqual(await seen(w.TYPES.unit, unit, other.unit), ['held'], 'a unit is merged away under the job that has it');
    strict_1.default.deepEqual(await seen(w.TYPES.job, job, second), ['held'], 'a job is merged away with the unit it has');
    // The one that stays may have one itself.
    strict_1.default.deepEqual(await seen(w.TYPES.unit, other.unit, unit), []);
    // Among finished records that name a duplicate, say their customer, the
    // guard names the one that still has a unit, and why.
    const named = async (recordId) => {
        const admin = new pg_1.default.Client({ connectionString: w.world.databaseUrl });
        await admin.connect();
        try {
            await admin.query('BEGIN ISOLATION LEVEL READ COMMITTED');
            await w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => admin.query(`SELECT set_config('north_star.tenant_id',$1,true),
             set_config('north_star.environment_id',$2,true),
             set_config('north_star.merging_names',$3,true)`, [
                view.tenantId,
                view.environmentId,
                JSON.stringify([
                    { e: `northstar.app:entity.${w.TYPES.job}`, r: recordId },
                    { e: `northstar.app:entity.${w.TYPES.job}`, r: second },
                ]),
            ]));
            const refused = (await refusal(admin.query("SELECT north_star_internal.require_record_archivable('','00000000-0000-0000-0000-000000000000')")));
            return refused && [refused.message, JSON.parse(refused.detail)];
        }
        finally {
            await admin.end();
        }
    };
    strict_1.default.deepEqual(await named(job), ['merge.namedLive', [{ r: job, why: 'held' }]], 'a record that still has a unit was not named');
    await press(job, GIVE, 'move');
    strict_1.default.deepEqual(await seen(w.TYPES.unit, unit, other.unit), []);
    strict_1.default.deepEqual(await seen(w.TYPES.job, job, second), []);
    strict_1.default.equal(await named(job), null);
});
