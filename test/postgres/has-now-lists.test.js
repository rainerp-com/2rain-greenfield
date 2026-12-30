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
// postgres-suite: postgres-556 (estimate 235 s)
/**
 * HAS-NOW-1 beside STEPS-1 (BATCH-263): a record ends by an action that does a
 * list of steps. Where the job stands that the list also moves decides whether
 * the action is named, and the list that clocks its person out is not refused
 * for that very clock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const has_now_world_js_1 = require("../helpers/has-now-world.js");
let opened;
const shared = () => (opened ??= (0, has_now_world_js_1.hasNowWorld)('has-now-lists'));
(0, node_test_1.after)(async () => {
    await (await opened)?.close().catch(() => undefined);
});
const refusal = async (run) => run.then(() => null, (error) => error);
/** A rental on site with its loader out. */
async function onSite(w, named = true) {
    const unit = await w.trailer();
    const { id, job } = await w.rental(unit, named);
    const act = async (action) => w.confirm(has_now_world_js_1.RENTAL, action, await w.review(has_now_world_js_1.RENTAL, id, action));
    await act('start');
    await w.move(has_now_world_js_1.RENTAL, id, 'go_to_site');
    return { unit, id, job, act, abandon: () => w.move(has_now_world_js_1.RENTAL, id, 'abandon') };
}
(0, node_test_1.default)('a way back that also moves the job is named while the job can still be moved', async () => {
    const w = await shared();
    const on = await onSite(w);
    strict_1.default.deepEqual((await w.now(has_now_world_js_1.RENTAL, on.id)).links, {
        [`northstar.app:relation.${has_now_world_js_1.RENTAL}_loader`]: `northstar.app:state.${has_now_world_js_1.TRAILER}_out`,
        [`northstar.app:relation.${has_now_world_js_1.RENTAL}_job`]: `northstar.app:state.${has_now_world_js_1.JOB}_planned`,
    });
    const refused = await refusal(on.abandon());
    strict_1.default.equal(await w.state(has_now_world_js_1.RENTAL, on.id), 'on_site', 'the rental ended in silence with its loader out, though Wrap up is there');
    strict_1.default.equal(refused?.message, 'Abandon cannot go ahead while this record still has what Start took. Press Wrap up first: it gives it back. Nothing was changed.');
    await on.act('wrap_up');
    strict_1.default.equal(await w.state(has_now_world_js_1.RENTAL, on.id), 'closed');
    strict_1.default.equal(await w.state(has_now_world_js_1.JOB, on.job), 'done');
    strict_1.default.deepEqual((0, has_now_world_js_1.holders)(await w.now(has_now_world_js_1.TRAILER, on.unit)), []);
    strict_1.default.equal(await w.state(has_now_world_js_1.TRAILER, on.unit), 'available');
    // It names no job: Wrap up cannot be pressed, so nobody is sent there.
    const none = await onSite(w, false);
    strict_1.default.equal(await refusal(none.abandon()), null, 'a rental without a job is told to press an action that needs one');
});
(0, node_test_1.default)('a list that gives back, moves the job, stops the clock and closes works in one press', async () => {
    const w = await shared();
    const { time } = w;
    const on = await onSite(w);
    const own = await time.clockIn(time.ana, has_now_world_js_1.RENTAL, on.id);
    const other = await time.clockIn(time.ben, has_now_world_js_1.RENTAL, on.id);
    strict_1.default.deepEqual((await w.now(has_now_world_js_1.RENTAL, on.id)).has
        .filter((one) => one.source === 'clock')
        .map((one) => [one.held.recordId, one.mine ?? false])
        .sort(), [
        [time.ana.worker, true],
        [time.ben.worker, false],
    ].sort());
    // Somebody else's clock still counts, once, and the review says so before
    // there is anything to say yes to; Wrap up stops nobody's.
    const reviewed = await w.review(has_now_world_js_1.RENTAL, on.id, 'sign_off');
    strict_1.default.equal(reviewed.grant, undefined);
    strict_1.default.match(String(reviewed.review.stopped?.message), /while someone is still clocked in on this record/u, 'the rental closed while somebody else is clocked in on it');
    await time.clockOut(time.ben, has_now_world_js_1.RENTAL, on.id, String(other.entryId), 1);
    strict_1.default.match(String((await refusal(on.act('wrap_up')))?.message), /while someone is still clocked in on this record/u);
    strict_1.default.equal(await w.state(has_now_world_js_1.JOB, on.job), 'planned');
    await on.act('sign_off');
    strict_1.default.equal(await w.state(has_now_world_js_1.RENTAL, on.id), 'closed');
    strict_1.default.equal(await w.state(has_now_world_js_1.JOB, on.job), 'done');
    strict_1.default.equal(await w.state(has_now_world_js_1.TRAILER, on.unit), 'available');
    strict_1.default.deepEqual((await w.now(has_now_world_js_1.RENTAL, on.id)).has, []);
    const { rows } = await w.admin.query('SELECT state FROM platform.time_entry_heads WHERE entry_id = $1', [String(own.entryId)]);
    strict_1.default.deepEqual(rows, [{ state: 'closed' }]);
    await time.settle();
});
