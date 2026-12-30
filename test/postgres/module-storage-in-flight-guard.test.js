"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-332 (estimate 134 s)
// BATCH-250C (STORAGE-RETIRE-2 review J1, J3, R1), on the materializer:
//  J1. converging a refused change's empty table waits for its table lock
//      only as long as the search-key rebuild's lock timeout; a busy table
//      ends the preparation (55P03, a worker WAIT) instead of holding the one
//      storage lock for every company without limit;
//  J3. a generation that is not a root and is past preparation (a failed
//      go-live, READY_TO_SWAP) still names its tables: no third design
//      converges over them, even when a settled refused plan names them too;
//  R1. a choice option an unrecorded design of another company admits is not
//      abandoned: a design without it is not accepted;
//  3.  a go-live that ran a tightening on a live table inside its attempt and
//      then failed is expired by the staff worker (staff-settle-failed-go-live)
//      but explains nothing: its leftovers stay unaccounted and it is named.
// Fix round 1 (BATCH-250C review):
//  S1. that is decided per target release: a sibling generation of the same
//      release that never entered go-live does not account it;
//  S2. a backfill cut after a committed batch (no step row yet) counts as
//      having entered go-live;
//  S4. while an in-flight plan cannot be read, no choice option is abandoned.
// Fix round 2 (review D1, D5): what a failed go-live left on a live table is
// decided by object: no other retired RELEASE that names the same field
// explains it, in either order, from either company, for a check, a unique
// index or a cut backfill; and a design is not prepared over the default
// values such a backfill wrote.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
const memo = { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80) };
const region = {
    local: 'region',
    label: 'Region',
    type: (0, module_storage_retire_harness_js_1.textType)(40),
    required: true,
};
/** An optional choice field on the live record type, as the staff path
 *  drafts it: its check is added to the live table inside the attempt. */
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
/** The required Region with a default the backfill writes into live rows. */
function requiredRegion() {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [region]);
    const added = definition.fields.at(-1);
    const schemaVersion = String(definition.languageVersion);
    added.defaultSemantics = 'coalesceAtRead';
    added.defaultValue = { kind: 'textValue', schemaVersion, value: '' };
    added.storageEvolution = {
        kind: 'backfillEvolution',
        residualReadSemantics: 'coalesceAtRead',
        schemaVersion,
    };
    return definition;
}
/** The same definition in the language that has scoped uniqueness. */
const inV6 = (definition) => JSON.parse(JSON.stringify(definition)
    .replaceAll(`"${index_js_1.LANGUAGE_VERSIONS.v3}"`, `"${index_js_1.LANGUAGE_VERSIONS.v6}"`)
    .replaceAll(`"${index_js_1.NORMALIZATION_PROFILE_VERSIONS.v3}"`, `"${index_js_1.NORMALIZATION_PROFILE_VERSIONS.v6}"`));
/** A text field no two records may share. */
const badge = { local: 'badge', label: 'Badge', type: (0, module_storage_retire_harness_js_1.textType)(40) };
function uniqueBadge(...more) {
    const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [...more, badge]);
    const added = definition.fields.at(-1);
    added.businessKey = { scope: 'everywhere' };
    added.collation = 'unicodeCaseInsensitive';
    return definition;
}
/** Badge without its uniqueness. */
function plainBadge() {
    const definition = uniqueBadge();
    delete definition.fields.at(-1)
        .businessKey;
    return definition;
}
/** Version 1 live in the language that has scoped uniqueness. */
async function liveInV6(harness) {
    const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6((0, module_storage_retire_harness_js_1.emptyModuleDefinition)()), null);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
    const v1 = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6((0, definitions_js_1.ordinaryModuleV1)()), empty.compiled);
    await (0, module_storage_retire_harness_js_1.prepare)(harness, v1);
    await (0, module_storage_retire_harness_js_1.goLive)(harness, v1);
    return v1;
}
/**
 * STORAGE-ON-1: Badge, not unique and without letter folding, is live in the
 * other company. What a failed unique Badge of this company left then stands
 * on a column a live design names, and refuses that company's saves. No
 * preparation lets it come to this (a design that names the column is refused
 * first), so the release is pointed at directly: these tests ask the check
 * itself. (A rule with a column NO live design names, and an index that is not
 * unique, are accepted: module-storage-failed-leftovers.test.ts.)
 */
async function badgeLiveInOther(harness, v1) {
    const other = harness.otherCompany;
    const definition = plainBadge();
    definition.fields.at(-1).collation =
        'binary';
    await (0, module_storage_retire_harness_js_1.goLive)(other, await (0, module_storage_retire_harness_js_1.stage)(other, inV6(definition), v1.compiled));
}
/** The kinds of the steps a generation ran inside an attempt. */
async function attemptSteps(harness, generationId) {
    const steps = await harness.admin.query(`SELECT DISTINCT element.element_kind AS kind
       FROM north_star_internal.module_storage_element_applications AS step
       JOIN north_star_internal.module_storage_elements AS element USING (element_id)
      WHERE step.generation_id = $1 AND step.attempt_id IS NOT NULL
      ORDER BY 1`, [generationId]);
    return steps.rows.map((step) => step.kind);
}
async function liveCheck(harness) {
    return harness.materializer.verifyLiveCatalog(harness.context).then((result) => result.drift.join('; '), (error) => String(error.message));
}
(0, node_test_1.default)('converging a refused table waits for its lock only as long as the lock timeout (J1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-lock-timeout', async (harness) => {
        const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
        const plain = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, definitions_js_1.ordinaryModuleV1)(), empty.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, plain));
        const table = (0, module_storage_retire_harness_js_1.masterTarget)(plain).physicalTableName;
        // Someone holds a lock on the refused, empty table.
        const holder = await harness.admin.connect();
        try {
            await holder.query('BEGIN');
            await holder.query(`LOCK TABLE north_star_module."${table}" IN ACCESS SHARE MODE`);
            const revised = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [memo]), empty.compiled);
            const started = performance.now();
            const outcome = await Promise.race([
                (0, module_storage_retire_harness_js_1.prepare)(harness, revised).then(() => 'ACCEPTED', (error) => String(error.code ?? error)),
                new Promise((resolve) => setTimeout(() => resolve('STILL WAITING'), 30_000)),
            ]);
            strict_1.default.equal(outcome, '55P03', 'the convergence lock waited without limit under the storage lock');
            strict_1.default.ok(performance.now() - started < 20_000);
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
        }
    });
});
(0, node_test_1.default)('a field added to a table somebody holds waits only as long as the lock timeout (STORAGE-ON-1 step 4)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-live-lock-timeout', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const holder = await harness.admin.connect();
        try {
            await holder.query('BEGIN');
            await holder.query(`LOCK TABLE north_star_module."${(0, module_storage_retire_harness_js_1.masterTarget)(v1).physicalTableName}" IN ACCESS SHARE MODE`);
            const added = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [memo]), v1.compiled);
            const outcome = await Promise.race([
                (0, module_storage_retire_harness_js_1.prepare)(harness, added).then(() => 'ACCEPTED', (error) => String(error.code ?? error)),
                new Promise((resolve) => setTimeout(() => resolve('STILL WAITING'), 20_000)),
            ]);
            strict_1.default.equal(outcome, '55P03', 'a preparation waited without limit for a table under the storage lock');
            await holder.query('ROLLBACK');
            strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, added)), 'ACCEPTED');
        }
        finally {
            await holder.query('ROLLBACK');
            holder.release();
        }
    });
});
(0, node_test_1.default)('a failed go-live that is no root still names its tables; nothing converges over them (J3)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-failed-attempt', async (harness) => {
        const other = harness.otherCompany;
        const emptyA = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, emptyA);
        const emptyB = await (0, module_storage_retire_harness_js_1.stage)(other, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(other, emptyB);
        // A's first design of the record type is refused (settled).
        const refusedA = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, definitions_js_1.ordinaryModuleV1)(), emptyA.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, refusedA));
        // B stages the record type with Memo and enters go-live, which fails
        // after its storage ran: the generation stays READY_TO_SWAP, no root.
        const designB = await (0, module_storage_retire_harness_js_1.stage)(other, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [memo]), emptyB.compiled);
        const stagedB = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(other, designB);
        await harness.admin.query(`UPDATE north_star_internal.module_storage_generations
          SET state = 'READY_TO_SWAP' WHERE generation_id = $1`, [stagedB.generationId]);
        // A sends the record type again with Memo and a required Region.
        const designA = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [memo, region]), emptyA.compiled);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, designA)), /^INERT_STORAGE_CONFLICT: .*still being prepared for review/u, 'a table a failed, non-root go-live names was converged over');
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, (0, module_storage_retire_harness_js_1.masterTarget)(designA).physicalTableName, (0, module_storage_retire_harness_js_1.columnOf)(designA, 'region')), undefined, 'the refused convergence left a column behind');
    });
});
(0, node_test_1.default)('a choice option an unrecorded design of another company admits is not abandoned (R1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-choice-option', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const v1B = await (0, module_storage_retire_harness_js_1.liveV1)(other);
        // A's "add C" is refused (settled); B's "add C" is staged and not yet
        // recorded (unsettled).
        const refusedC = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withRoleOptions)((0, definitions_js_1.ordinaryModuleV1)(), ['Crated']), v1A.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, refusedC));
        const stagedC = await (0, module_storage_retire_harness_js_1.stage)(other, (0, module_storage_retire_harness_js_1.withRoleOptions)((0, definitions_js_1.ordinaryModuleV1)(), ['Crated']), v1B.compiled);
        await (0, module_storage_retire_harness_js_1.prepareForAttempt)(other, stagedC);
        // A then proposes D without C.
        const optionD = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withRoleOptions)((0, definitions_js_1.ordinaryModuleV1)(), ['Docked']), v1A.compiled);
        const outcome = await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, optionD));
        strict_1.default.notEqual(outcome, 'ACCEPTED', "an option another company's unrecorded design admits was treated as abandoned");
        strict_1.default.match(outcome, /^ENUM_DOMAIN_NARROWING_REJECTED: /u);
    });
});
(0, node_test_1.default)('a failed go-live that tightened a live table inside its attempt is named, never accounted (item 3)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-tightened-attempt', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        // A required field on the live record type: its attempt runs the
        // backfill and the not-null check on the live table, then the go-live
        // fails before its swap and the worker expires the generation.
        const definition = (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [region]);
        const added = definition.fields.at(-1);
        const schemaVersion = String(definition.languageVersion);
        added.defaultSemantics = 'coalesceAtRead';
        added.defaultValue = { kind: 'textValue', schemaVersion, value: '' };
        added.storageEvolution = {
            kind: 'backfillEvolution',
            residualReadSemantics: 'coalesceAtRead',
            schemaVersion,
        };
        const required = await (0, module_storage_retire_harness_js_1.stage)(harness, definition, v1.compiled);
        const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, required, undefined, { failBeforeSwap: true });
        const steps = await harness.admin.query(`SELECT DISTINCT element.element_kind AS kind
         FROM north_star_internal.module_storage_element_applications AS step
         JOIN north_star_internal.module_storage_elements AS element USING (element_id)
        WHERE step.generation_id = $1 AND step.attempt_id IS NOT NULL
        ORDER BY 1`, [generationId]);
        strict_1.default.ok(steps.rows.some((step) => step.kind !== 'addColumn'), `the attempt ran no tightening: ${JSON.stringify(steps.rows)}`);
        // The go-live's outcome is recorded: it failed, nothing was swapped. The
        // preparation is then no root (0218), and the worker expires it.
        await harness.admin.query(`INSERT INTO platform.release_activation_attempt_outcomes (
         tenant_id, environment_id, activation_attempt_id, outcome_id,
         outcome_version, outcome_code, pointer_outcome, verification_outcome,
         workflow_disposition, workflow_status, terminal, outcome_digest)
       SELECT approval.tenant_id, approval.environment_id,
              approval.activation_attempt_id, gen_random_uuid(),
              'northstar.release-activation-outcome/v1',
              'DEFINITIVE_BLOCKING_FAILURE', 'NOT_SWAPPED', 'NOT_RUN',
              'CONSUMED', 'FAILED', true, sha256('failed before its swap')
         FROM platform.release_approvals AS approval
         JOIN north_star_internal.module_storage_generations AS generation
           ON generation.preparation_id = approval.preparation_id
        WHERE generation.generation_id = $1`, [generationId]);
        await (0, module_storage_retire_harness_js_1.expire)(harness, generationId);
        const verification = await harness.materializer
            .verifyLiveCatalog(harness.context)
            .then((result) => result.drift.join('; '), (error) => String(error.message));
        strict_1.default.match(verification, /changed stored tables before it failed/u, 'a go-live that tightened a live table and failed was accounted as refused storage');
    });
});
(0, node_test_1.default)('a failed go-live that added an index over a live column inside its attempt is named, never accounted (item 3)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-choice-attempt', async (harness) => {
        const v1 = await liveInV6(harness);
        const v1B = await liveInV6(harness.otherCompany);
        const choice = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6(uniqueBadge()), v1.compiled);
        const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, choice, undefined, { failBeforeSwap: true });
        const steps = await attemptSteps(harness, generationId);
        strict_1.default.ok(steps.some((kind) => kind !== 'addColumn'), `the attempt ran no tightening: ${JSON.stringify(steps)}`);
        await (0, module_storage_retire_harness_js_1.failedForGood)(harness, generationId);
        await badgeLiveInOther(harness, v1B);
        strict_1.default.match(await liveCheck(harness), /changed stored tables before it failed/u, 'a go-live that added an index over a live column and failed was accounted as refused storage');
    });
});
(0, node_test_1.default)('a sibling generation that never entered go-live does not account a failed go-live of its release (S1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-sibling-attempt', async (harness) => {
        const v1 = await liveInV6(harness);
        const v1B = await liveInV6(harness.otherCompany);
        const choice = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6(uniqueBadge()), v1.compiled);
        // G1: staged and expired without an approval (a worker pass cut after
        // staging, or a review that lapsed and is sent again unchanged).
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, choice));
        // G2 of the same release is approved; its go-live adds the check to the
        // live table and fails for good.
        const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, choice, undefined, { failBeforeSwap: true });
        const steps = await attemptSteps(harness, generationId);
        strict_1.default.ok(steps.some((kind) => kind !== 'addColumn'), `the attempt ran no tightening: ${JSON.stringify(steps)}`);
        await (0, module_storage_retire_harness_js_1.failedForGood)(harness, generationId);
        await badgeLiveInOther(harness, v1B);
        strict_1.default.match(await liveCheck(harness), /changed stored tables before it failed/u, 'a sibling generation accounted a failed go-live that tightened a live table');
        // The index over the live column stays unaccounted: neither generation
        // explains it, nor does the failed plan itself (STORAGE-ON-1: a plan
        // explains only what stands on columns no live design names).
        const over = (0, module_storage_retire_harness_js_1.masterTarget)(choice).indexes.filter((index) => index.indexKind === 'scopedUnique' &&
            !(0, module_storage_retire_harness_js_1.masterTarget)(v1).indexes.some((known) => known.physicalName === index.physicalName));
        strict_1.default.equal(over.length, 1);
        strict_1.default.match(await liveCheck(harness), new RegExp(`surplus managed index ${(0, module_storage_retire_harness_js_1.masterTarget)(choice).physicalTableName}\\.${over[0].physicalName}(;|$)`, 'u'), 'a sibling generation accounted a failed go-live that tightened a live table');
    });
});
(0, node_test_1.default)('a backfill cut after a committed batch counts as having entered go-live (S2)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-cut-backfill', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const required = await (0, module_storage_retire_harness_js_1.stage)(harness, requiredRegion(), v1.compiled);
        const staged = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(harness, required);
        harness.faults.afterBackfillCheckpointCommitted = () => {
            throw new Error('cut after the first backfill batch');
        };
        await strict_1.default.rejects((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, required, staged, {
            failBeforeSwap: true,
        }));
        delete harness.faults.afterBackfillCheckpointCommitted;
        // The cut left a committed backfill batch and no other in-attempt step.
        strict_1.default.deepEqual((await attemptSteps(harness, staged.generationId)).filter((kind) => kind !== 'addColumn'), [], 'the cut attempt ran a step besides its backfill');
        strict_1.default.equal((await harness.admin.query(`SELECT 1 FROM north_star_internal.module_storage_backfill_checkpoints
            WHERE generation_id = $1`, [staged.generationId])).rowCount, 1, 'the cut attempt committed no backfill batch');
        await (0, module_storage_retire_harness_js_1.failedForGood)(harness, staged.generationId);
        strict_1.default.match(await liveCheck(harness), /changed stored tables before it failed/u, 'a go-live cut inside its backfill was accounted as refused storage');
    });
});
(0, node_test_1.default)('no choice option is abandoned while an in-flight plan cannot be read (S4)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-unreadable-option', async (harness) => {
        const other = harness.otherCompany;
        const v1A = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const v1B = await (0, module_storage_retire_harness_js_1.liveV1)(other);
        // A's "add C" is refused (settled), so C alone would be abandoned.
        const refusedC = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withRoleOptions)((0, definitions_js_1.ordinaryModuleV1)(), ['Crated']), v1A.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, refusedC));
        // B's design admitting C (the option's label is its own, so its release
        // bytes are its own; the option ID, and so the storage, are A's) entered
        // go-live and failed: READY_TO_SWAP, no root. Its plan can no longer be
        // read.
        const designB = (0, module_storage_retire_harness_js_1.withRoleOptions)((0, definitions_js_1.ordinaryModuleV1)(), ['Crated']);
        for (const field of designB.fields)
            for (const option of field.fieldType.options ?? [])
                if (option.label === 'Crated')
                    option.label = 'Crated (B)';
        const stagedC = await (0, module_storage_retire_harness_js_1.stage)(other, designB, v1B.compiled);
        const inFlight = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(other, stagedC);
        await harness.admin.query(`UPDATE north_star_internal.module_storage_generations
          SET state = 'READY_TO_SWAP' WHERE generation_id = $1`, [inFlight.generationId]);
        await harness.admin.query(`ALTER TABLE platform.release_artifact_blobs DISABLE RULE release_artifact_blobs_reject_update`);
        await harness.admin.query(`UPDATE platform.release_artifact_blobs AS blob
          SET canonical_bytes = set_byte(blob.canonical_bytes,
                octet_length(blob.canonical_bytes) - 2,
                get_byte(blob.canonical_bytes, octet_length(blob.canonical_bytes) - 2) # 1)
         FROM platform.tenant_releases AS release
        WHERE release.release_id = $1 AND blob.content_hash = release.content_hash`, [stagedC.release]);
        await harness.admin.query(`ALTER TABLE platform.release_artifact_blobs ENABLE RULE release_artifact_blobs_reject_update`);
        (0, module_storage_materializer_js_1.clearRetiredStorageCache)();
        // A then proposes D without C.
        const optionD = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withRoleOptions)((0, definitions_js_1.ordinaryModuleV1)(), ['Docked']), v1A.compiled);
        strict_1.default.notEqual(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, optionD)), 'ACCEPTED', 'an option an unreadable in-flight design may admit was treated as abandoned');
    });
});
/** Round 2 (D1): the unique Badge alone goes live and fails for good after
 *  its unique index was added over the column live in the other company. */
async function failedBadge(harness, live) {
    const choice = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6(uniqueBadge()), live.compiled);
    const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, choice, undefined, { failBeforeSwap: true });
    strict_1.default.ok((await attemptSteps(harness, generationId)).includes('createIndex'), 'the failed go-live added no index over the live column');
    await (0, module_storage_retire_harness_js_1.failedForGood)(harness, generationId);
    return choice;
}
(0, node_test_1.default)('another refused release with the same field, prepared first, does not account a failed go-live (D1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-sibling-release', async (harness) => {
        const v1 = await liveInV6(harness);
        const v1B = await liveInV6(harness.otherCompany);
        const lapsed = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6(uniqueBadge(memo)), v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, lapsed));
        await failedBadge(harness, v1);
        await badgeLiveInOther(harness, v1B);
        strict_1.default.match(await liveCheck(harness), /changed stored tables before it failed/u, 'another release that names the field accounted an index only a failed go-live added');
    });
});
(0, node_test_1.default)('another refused release with the same field, prepared after the failure, does not account it (D1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-later-release', async (harness) => {
        const v1 = await liveInV6(harness);
        const v1B = await liveInV6(harness.otherCompany);
        await failedBadge(harness, v1);
        // The later design declares the index itself, so it is prepared.
        const later = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6(uniqueBadge(memo)), v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, later));
        await badgeLiveInOther(harness, v1B);
        strict_1.default.match(await liveCheck(harness), /changed stored tables before it failed/u, 'a later lapsed release accounted an index only a failed go-live added');
    });
});
(0, node_test_1.default)("another company's refused release with the same field does not account a failed go-live (D1)", async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-other-company', async (harness) => {
        const other = harness.otherCompany;
        const v1 = await liveInV6(harness);
        const v1B = await liveInV6(other);
        const lapsed = await (0, module_storage_retire_harness_js_1.stage)(other, inV6(uniqueBadge(memo)), v1B.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(other, await (0, module_storage_retire_harness_js_1.prepare)(other, lapsed));
        await failedBadge(harness, v1);
        await badgeLiveInOther(harness, v1B);
        strict_1.default.match(await liveCheck(harness), /changed stored tables before it failed/u, "another company's release accounted an index only a failed go-live added");
    });
});
(0, node_test_1.default)('a unique index only a failed go-live built is not accepted for the same field without uniqueness (D1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-unique-index', async (harness) => {
        const v1 = await liveInV6(harness);
        // C1: the unique field beside Memo, lapsed.
        const both = inV6((0, module_storage_retire_harness_js_1.withFields)(uniqueBadge(), [memo]));
        const lapsed = await (0, module_storage_retire_harness_js_1.stage)(harness, both, v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, lapsed));
        // C2: the unique field; its go-live builds the index and fails.
        const unique = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6(uniqueBadge()), v1.compiled);
        const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, unique, undefined, { failBeforeSwap: true });
        strict_1.default.ok((await attemptSteps(harness, generationId)).includes('createIndex'), 'the failed go-live built no unique index');
        await (0, module_storage_retire_harness_js_1.failedForGood)(harness, generationId);
        // C3: the same label and type, not unique: its records would be refused
        // by an index its design does not have.
        const plain = await (0, module_storage_retire_harness_js_1.stage)(harness, inV6(plainBadge()), v1.compiled);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, plain)), /changed stored tables before it failed/u, 'a design without uniqueness was prepared over a unique index a failed go-live built');
    });
});
/** Round 2 (D1 e, D5): the required field's go-live is cut after its first
 *  committed backfill batch and has failed for good. */
async function cutBackfill(harness, live) {
    const required = await (0, module_storage_retire_harness_js_1.stage)(harness, requiredRegion(), live.compiled);
    const staged = await (0, module_storage_retire_harness_js_1.prepareForAttempt)(harness, required);
    harness.faults.afterBackfillCheckpointCommitted = () => {
        throw new Error('cut after the first backfill batch');
    };
    await strict_1.default.rejects((0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, required, staged, { failBeforeSwap: true }));
    delete harness.faults.afterBackfillCheckpointCommitted;
    await (0, module_storage_retire_harness_js_1.failedForGood)(harness, staged.generationId);
}
(0, node_test_1.default)('another refused release with the same field does not account a cut backfill (D1)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-backfill-release', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const lapsed = await (0, module_storage_retire_harness_js_1.stage)(harness, 
        // (Not Memo: a second text field would change the shared search key,
        // which refuses by itself and would hide what this test asks.)
        (0, module_storage_retire_harness_js_1.withFields)(requiredRegion(), [gate]), v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, lapsed));
        await cutBackfill(harness, v1);
        strict_1.default.match(await liveCheck(harness), /changed stored tables before it failed/u, 'another release that names the field accounted a cut backfill');
    });
});
(0, node_test_1.default)("a design is not prepared over the default values a failed go-live's backfill wrote (D5)", async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-backfill-reused', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        await cutBackfill(harness, v1);
        const again = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [region, memo].map((field) => ({ ...field, required: false }))), v1.compiled);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, again)), /^INERT_STORAGE_CONFLICT: .*already wrote its default value/u, "a design was prepared over the values a failed go-live's backfill wrote");
    });
});
/** The choice field alone goes live and fails for good after its check was
 *  added to the live table. */
async function failedGate(harness, live) {
    const choice = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [gate]), live.compiled);
    const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, choice, undefined, { failBeforeSwap: true });
    strict_1.default.ok((await attemptSteps(harness, generationId)).includes('addNotValidConstraint'), 'the failed go-live added no check to the live table');
    await (0, module_storage_retire_harness_js_1.failedForGood)(harness, generationId);
    return choice;
}
(0, node_test_1.default)('a stored object changed after a failed go-live is refused with the plain sentence too (round 2)', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('in-flight-altered-object', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const choice = await failedGate(harness, v1);
        const table = (0, module_storage_retire_harness_js_1.masterTarget)(choice).physicalTableName;
        // Nothing is left over; one live column differs from its design.
        await harness.admin.query(`ALTER TABLE north_star_module."${table}" DROP COLUMN "${(0, module_storage_retire_harness_js_1.columnOf)(choice, 'gate')}" CASCADE`);
        const live = (0, module_storage_retire_harness_js_1.masterTarget)(v1).columns[0].physicalName;
        await harness.admin.query(`ALTER TABLE north_star_module."${table}" ALTER COLUMN "${live}" SET DEFAULT 'x'`);
        const check = await liveCheck(harness);
        strict_1.default.doesNotMatch(check, /surplus managed/u);
        strict_1.default.match(check, /altered managed column/u);
        strict_1.default.match(check, /changed stored tables before it failed/u, 'an altered object was refused without naming the failed go-live');
    });
});
