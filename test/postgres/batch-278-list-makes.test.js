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
// postgres-suite: postgres-618 (estimate 260 s)
/**
 * BATCH-278: LINK-SET-LATER-S3 with LOST-SAYS-1. A button that makes a record
 * holds the record it makes it from, so that its customer stays the one that
 * was read. A list of steps has the company first and its records after; so has
 * the button. At once on one order, nobody is ended by the database.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const step_locks_js_1 = require("../../packages/postgres-provider/src/step-locks.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const lost_of_several_js_1 = require("../helpers/lost-of-several.js");
const lost_of_several_locks_js_1 = require("../helpers/lost-of-several-locks.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const says_locks_js_1 = require("../helpers/says-locks.js");
const says_locks_steps_js_1 = require("../helpers/says-locks-steps.js");
const several_units_js_1 = require("../helpers/several-units.js");
const two_connections_js_1 = require("../helpers/two-connections.js");
const PLAN = 'custom_orders_checks_generate';
const world = (0, lost_of_several_locks_js_1.locksWorldOf)('batch-278-list-makes', says_locks_steps_js_1.LOCK_STEPS, '20');
(0, node_test_1.after)(world.close);
(0, node_test_1.default)('a list and a button that makes a record from the same order, at once', async () => {
    const locks = await world.open();
    const { s, w, writer } = locks;
    try {
        // The list makes something of another order and also touches this one, so
        // the two share no key of a button.
        const [o, other] = [
            await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(5)]),
            await s.out((0, lost_unit_world_js_1.at)(-5), [(0, lost_unit_world_js_1.at)(5)]),
        ];
        await w.clock(Date.now());
        const checks = async () => (await w.world.list('northstar.app:query.custom_checks_list')).length;
        const known = await checks();
        const storage = await (0, says_locks_js_1.storageOf)(locks);
        const input = (await w.onRecord(several_units_js_1.ORDER, o.id));
        const before = await (0, lost_of_several_js_1.deadlocks)(w);
        const company = (client) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, () => (0, says_locks_js_1.holdCompany)(locks, client));
        const holder = await writer();
        await holder.step(company);
        await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
            const scope = {
                tenantId: view.tenantId,
                environmentId: view.environmentId,
            };
            const steps = [
                {
                    compiled: {
                        stepId: 'northstar.docgen:step.makes',
                        operationId: `northstar.app:operation.${PLAN}`,
                        targetEntityId: (0, proof_world_js_1.entity)(several_units_js_1.ORDER),
                        operationKind: 'action',
                    },
                    reviewed: { targetRecordId: other.id },
                },
            ];
            const lists = await writer();
            const list = lists.step(async (client) => {
                await (0, step_locks_js_1.lockStepKeys)(client, storage, view, scope, agent_world_js_1.COMPANY, steps, `northstar.app:operation.${several_units_js_1.ORDER}_action_close`, () => company(client));
                await (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, () => (0, step_locks_js_1.lockStepRecords)(client, storage, scope, [
                    { entityId: (0, proof_world_js_1.entity)(several_units_js_1.ORDER), recordId: o.id },
                ]));
            });
            const listed = (0, two_connections_js_1.endOf)(list);
            await (0, two_connections_js_1.untilItWaits)((0, two_connections_js_1.anyoneWaits)(w.pool), list);
            const made = (0, billing_drafts_world_js_1.outcome)(w.world.invoke(PLAN, input));
            await (0, two_connections_js_1.untilTheyWait)(w.pool, 2);
            await holder.commit();
            // One that was ended lets go too, or the other one waits for ever.
            const done = await listed;
            await (done === 'done' ? lists.commit() : lists.undo());
            strict_1.default.deepEqual([done, await made], ['done', 'succeeded']);
        });
        await w.pool.query('SELECT pg_stat_clear_snapshot(), pg_sleep(1.1)');
        strict_1.default.equal(await (0, lost_of_several_js_1.deadlocks)(w), before);
        strict_1.default.equal(await checks(), known + 1);
    }
    finally {
        await (0, two_connections_js_1.endWriters)();
    }
});
