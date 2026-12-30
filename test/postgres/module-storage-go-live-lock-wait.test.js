"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-190 (estimate 60 s)
// ROLLBACK-DRIFT-1 slice 2, on the materializer: every lock inside a go-live
// waits five seconds at most. A step that meets a table somebody holds lets go
// of the storage lock all companies share, pauses and is tried again; a table
// held for longer ends the attempt as RECONCILING ("try again later"), and the
// same approval finishes it once the table is free.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:timers/promises");
const node_test_1 = __importDefault(require("node:test"));
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
/** An optional choice field: its go-live adds a check to the live table. */
const gate = {
    local: 'gate',
    label: 'Gate',
    type: {
        kind: 'enumFieldType',
        options: ['Open', 'Shut'].map((label, index) => ({
            kind: 'enumOption',
            label,
            optionId: `${definitions_js_1.FIXTURE_IDS.namespace}:option.gate_${label.toLowerCase()}`,
            orderKey: 10 * (index + 1),
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        })),
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
    },
};
/** A required text field whose go-live writes its default into records. */
function withDefault() {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
        { local: 'region', label: 'Region', type: (0, module_storage_retire_harness_js_1.textType)(40), required: true },
    ]);
    const schemaVersion = definitions_js_1.FIXTURE_LANGUAGE_VERSION;
    Object.assign(definition.fields.at(-1), {
        defaultSemantics: 'coalesceAtRead',
        defaultValue: { kind: 'textValue', schemaVersion, value: '' },
        storageEvolution: {
            kind: 'backfillEvolution',
            residualReadSemantics: 'coalesceAtRead',
            schemaVersion,
        },
    });
    return definition;
}
/** The change prepared and recorded, and somebody holding its table. */
async function preparedBesideAReader(harness, definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [gate]), hold = (table) => `LOCK TABLE ${table} IN ACCESS SHARE MODE`) {
    const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
    const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, definition, v1.compiled);
    const ready = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(harness, staged);
    await (0, module_storage_retire_harness_js_1.recordPreparation)(harness, staged, ready);
    const holder = await harness.admin.connect();
    await holder.query('BEGIN');
    const held = await holder.query(hold(`north_star_module."${(0, module_storage_retire_harness_js_1.masterTarget)(v1).physicalTableName}"`));
    return { held, holder, ready, staged };
}
/** What a go-live comes to within `limit`: its outcome's words. */
const within = (limit, goLive) => Promise.race([
    goLive.then(() => 'ACCEPTED', (error) => String(error.message)),
    (0, promises_1.setTimeout)(limit, 'STILL WAITING', { ref: false }),
]);
(0, node_test_1.default)('a go-live step that meets a busy table is tried again, holding nothing meanwhile', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('go-live-busy-table', async (harness) => {
        const { holder, ready, staged } = await preparedBesideAReader(harness);
        let freeWhileBusy = false;
        try {
            const goingLive = within(40_000, (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, staged, ready, { recorded: true }));
            // Between two tries the go-live has no transaction, so no lock.
            const until = performance.now() + 9_000;
            let waited = false;
            while (performance.now() < until && !freeWhileBusy) {
                const waiting = await harness.admin.query(`SELECT 1 FROM pg_locks WHERE NOT granted AND locktype = 'relation'`);
                if (waiting.rowCount !== 0)
                    waited = true;
                else if (waited) {
                    const held = await harness.admin.query(`SELECT 1 FROM pg_locks AS lock
               JOIN pg_stat_activity AS activity ON activity.pid = lock.pid
              WHERE lock.locktype = 'advisory' AND lock.mode = 'ExclusiveLock'
                AND activity.usename = 'north_star_module_materializer'
                AND activity.state <> 'idle'`);
                    freeWhileBusy = held.rowCount === 0;
                }
                await (0, promises_1.setTimeout)(50);
            }
            await holder.query('ROLLBACK');
            strict_1.default.equal(await goingLive, 'ACCEPTED', 'one busy moment ended an approved go-live');
            strict_1.default.ok(freeWhileBusy, 'a go-live kept the storage lock of all companies while it waited');
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
        }
    });
});
(0, node_test_1.default)('a table held for longer ends the attempt, and the same approval finishes it later', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('go-live-held-table', async (harness) => {
        const { holder, ready, staged } = await preparedBesideAReader(harness);
        try {
            strict_1.default.match(await within(45_000, (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, staged, ready, { recorded: true })), /RECONCILING/u, 'a go-live waited without limit for a table under the storage lock');
            await holder.query('ROLLBACK');
            const { rows } = await harness.admin.query(`SELECT activation_attempt_id AS attempt FROM platform.release_approvals
          WHERE preparation_id = $1`, [ready.preparationId]);
            const finished = await harness.materializer.executeApprovedAttempt({
                activationAttemptId: rows[0].attempt,
                context: harness.context,
                coordinatorId: (0, node_crypto_1.randomUUID)(),
                generationId: ready.generationId,
            });
            strict_1.default.equal(finished.disposition, 'READY_TO_SWAP');
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
        }
    });
});
(0, node_test_1.default)('writing a default into a record somebody is saving waits five seconds at most too', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('go-live-held-record', async (harness) => {
        const { held, holder, ready, staged } = await preparedBesideAReader(harness, withDefault(), (table) => `SELECT record_id FROM ${table} FOR UPDATE`);
        try {
            strict_1.default.ok(held.rowCount, 'no record is held');
            strict_1.default.match(await within(45_000, (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, staged, ready, { recorded: true })), /RECONCILING/u, 'a go-live waited without limit for a record under the storage lock');
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
        }
    });
});
