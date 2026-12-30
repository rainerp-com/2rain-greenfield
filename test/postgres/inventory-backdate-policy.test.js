"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-inventory
const posting_admission_js_1 = require("../helpers/posting-admission.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const empty_application_definition_js_1 = require("../../apps/web/scripts/empty-application-definition.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const contracts_js_1 = require("../../packages/domain/src/inventory/contracts.js");
const inventory_posting_service_js_1 = require("../../packages/postgres-provider/src/inventory-posting-service.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const postgres_js_1 = require("../helpers/postgres.js");
const migrations = (0, node_path_1.resolve)('db/migrations');
const tenantId = '1b000000-0000-4000-8000-000000000001';
const environmentId = '2b000000-0000-4000-8000-000000000002';
const legalSevenDayWindow = '3b000000-0000-4000-8000-000000000003';
const legalClosedWindow = '3b000000-0000-4000-8000-000000000004';
const principalId = '7b000000-0000-4000-8000-000000000007';
const itemId = '4b000000-0000-4000-8000-000000000004';
const locationId = '5b000000-0000-4000-8000-000000000005';
/** Where the forward rule's transfers move stock to. */
const secondLocationId = '5b000000-0000-4000-8000-000000000006';
/**
 * Recorded time is injected, never sampled: the policy under test is arithmetic
 * on the gap between the recorded and the effective business period, so a
 * wall-clock sample would make the verdict depend on the day the suite runs
 * (AGENTS.md section 6).
 */
const recordedAt = '2026-08-04T13:00:00.000Z';
const recordedPeriod = '2026-08-04';
const sevenDayWindow = 7;
const closedWindow = 0;
/** Exactly `sevenDayWindow` days before `recordedPeriod`. */
const atWindowEdgeEffectiveAt = '2026-07-28T09:00:00.000Z';
const atWindowEdgePeriod = '2026-07-28';
/** One day further back than `sevenDayWindow` allows. */
const beyondWindowEffectiveAt = '2026-07-27T09:00:00.000Z';
const beyondWindowPeriod = '2026-07-27';
const sameDayEffectiveAt = '2026-08-04T09:00:00.000Z';
const forwardDatedEffectiveAt = '2026-08-11T09:00:00.000Z';
const forwardDatedPeriod = '2026-08-11';
/**
 * The forward rule's calendar is Calgary's, six hours behind UTC in August: from
 * 18:00 to midnight local time the tenant's business day is still the previous
 * UTC date. Every instant below is named by its Calgary wall-clock time, and the
 * recorded instants are injected like `recordedAt` above.
 */
const calgaryZone = 'America/Edmonton';
const calgaryRecordedPeriod = '2026-08-04';
const calgaryNextPeriod = '2026-08-05';
/** 08:00 on 4 August. */
const calgaryEarlyMorning = '2026-08-04T14:00:00.000Z';
/** 09:00 on 4 August: the first recorded instant. */
const calgaryMorning = '2026-08-04T15:00:00.000Z';
/** 15:00 on 4 August: later than 09:00, on the same business day. */
const calgaryAfternoon = '2026-08-04T21:00:00.000Z';
/** 17:00 on 4 August: the second recorded instant, 4 August in UTC too. */
const calgaryEvening = '2026-08-04T23:00:00.000Z';
/** 19:00 on 4 August, which is already 5 August in UTC. */
const calgaryLaterEvening = '2026-08-05T01:00:00.000Z';
/** 23:00 on 4 August: the third recorded instant, 5 August in UTC. */
const calgaryLateNight = '2026-08-05T05:00:00.000Z';
/** 01:00 on 5 August: the same UTC date as 23:00 the night before. */
const calgaryAfterMidnight = '2026-08-05T07:00:00.000Z';
/** 09:00 on 5 August: the next business day in both calendars. */
const calgaryNextMorning = '2026-08-05T15:00:00.000Z';
const backdateCalendar = {
    locations: [locationId],
    scopes: [
        { id: legalSevenDayWindow, label: '1', window: sevenDayWindow },
        { id: legalClosedWindow, label: '2', window: closedWindow },
    ],
    timeZone: 'UTC',
};
(0, node_test_1.default)('the configured backdate window decides which effective period a posting may carry', { timeout: 600_000 }, async (testContext) => {
    const recordedRefusals = [];
    await (0, postgres_js_1.withEphemeralPostgres)('g3-r3-backdate-policy', async (database) => {
        const harness = await openPostingHarness(database, backdateCalendar);
        try {
            const { actor, binding, context, runtimePool } = harness;
            const service = harness.serviceAt(recordedAt);
            strict_1.default.deepEqual(await configuredBackdateWindows(database.pool), [
                { legalEntityId: legalSevenDayWindow, window: sevenDayWindow },
                { legalEntityId: legalClosedWindow, window: closedWindow },
            ], 'the two scopes must differ only in the dial this test isolates');
            // 1. The dial's own edge is inside the window.
            const edge = adjustmentCommand({
                effectiveAt: atWindowEdgeEffectiveAt,
                legalEntityId: legalSevenDayWindow,
                sourceId: 'backdate-at-window-edge',
            });
            await seedDraft(runtimePool, context, binding, edge);
            const posted = await service.postAdjustment(context, actor, edge, await (0, posting_admission_js_1.liveAdmission)(service, context));
            strict_1.default.equal(posted.replayed, false);
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, edge.sourceId), [{ businessPeriod: atWindowEdgePeriod, quantityDelta: '2' }], `a posting exactly ${String(sevenDayWindow)} days back must be admitted, not merely not-crash`);
            // 2. One day further back is refused, by name, inside the transaction.
            const beyond = adjustmentCommand({
                effectiveAt: beyondWindowEffectiveAt,
                legalEntityId: legalSevenDayWindow,
                sourceId: 'backdate-beyond-window',
            });
            await seedDraft(runtimePool, context, binding, beyond);
            recordedRefusals.push(await recordTypedRefusal({
                code: 'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
                details: {
                    effectivePeriod: beyondWindowPeriod,
                    recordedPeriod,
                },
                message: `INVENTORY_BACKDATE_LIMIT_EXCEEDED: effective period ${beyondWindowPeriod} exceeds the ${String(sevenDayWindow)} day backdate window`,
            }, () => (0, posting_admission_js_1.liveAdmission)(service, context).then((admission) => service.postAdjustment(context, actor, beyond, admission)), 'one day beyond the window must be refused'));
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, beyond.sourceId), [], 'the refusal must leave no movement behind');
            strict_1.default.equal(await transactionState(database.pool, binding, beyond.transactionId), enumOption(field(binding.transaction, 'inventory_transaction_state'), 'draft'), 'the refusal must roll the source document back to draft, not half-post it');
            // 3. The dial bounds only backdating, and a wide window is no licence
            //    to date forward: seven days ahead, inside the seven-day scope, is
            //    refused by the forward rule's own code before anything is written.
            const forward = adjustmentCommand({
                effectiveAt: forwardDatedEffectiveAt,
                legalEntityId: legalSevenDayWindow,
                sourceId: 'forward-dated',
            });
            await seedDraft(runtimePool, context, binding, forward);
            const trustBeforeForward = await trustRowCounts(database.pool);
            recordedRefusals.push(await recordTypedRefusal({
                code: 'INVENTORY_FORWARD_DATE_REFUSED',
                details: {
                    effectivePeriod: forwardDatedPeriod,
                    maximumForwardDateDays: '0',
                    recordedPeriod,
                },
                message: `INVENTORY_FORWARD_DATE_REFUSED: effective period ${forwardDatedPeriod} is after the recorded business day ${recordedPeriod}`,
            }, () => (0, posting_admission_js_1.liveAdmission)(service, context).then((admission) => service.postAdjustment(context, actor, forward, admission)), 'seven days ahead must be refused by the forward rule'));
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, forward.sourceId), [], 'the forward refusal must leave no movement behind');
            strict_1.default.equal(await transactionState(database.pool, binding, forward.transactionId), enumOption(field(binding.transaction, 'inventory_transaction_state'), 'draft'), 'the forward refusal must leave the source document a draft');
            strict_1.default.deepEqual(await trustRowCounts(database.pool), trustBeforeForward, 'the forward refusal must write no trust row');
            // 4. The DIAL is the cause, not the date. The command accepted at (1)
            //    is refused verbatim under a narrower window, and the refusal names
            //    the narrower window.
            const edgeUnderClosedWindow = adjustmentCommand({
                effectiveAt: atWindowEdgeEffectiveAt,
                legalEntityId: legalClosedWindow,
                sourceId: 'backdate-at-window-edge-closed-scope',
            });
            await seedDraft(runtimePool, context, binding, edgeUnderClosedWindow);
            recordedRefusals.push(await recordTypedRefusal({
                code: 'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
                details: {
                    effectivePeriod: atWindowEdgePeriod,
                    recordedPeriod,
                },
                message: `INVENTORY_BACKDATE_LIMIT_EXCEEDED: effective period ${atWindowEdgePeriod} exceeds the ${String(closedWindow)} day backdate window`,
            }, () => (0, posting_admission_js_1.liveAdmission)(service, context).then((admission) => service.postAdjustment(context, actor, edgeUnderClosedWindow, admission)), 'the narrower window must refuse the edge the wider one admitted'));
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, edgeUnderClosedWindow.sourceId), []);
            // 5. ...and a zero-day window still admits the recorded day itself, so
            //    the narrow scope is narrow rather than shut.
            const sameDay = adjustmentCommand({
                effectiveAt: sameDayEffectiveAt,
                legalEntityId: legalClosedWindow,
                sourceId: 'same-day-under-closed-scope',
            });
            await seedDraft(runtimePool, context, binding, sameDay);
            strict_1.default.equal((await service.postAdjustment(context, actor, sameDay, await (0, posting_admission_js_1.liveAdmission)(service, context))).replayed, false);
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, sameDay.sourceId), [{ businessPeriod: recordedPeriod, quantityDelta: '2' }], 'a zero-day window must still admit same-day postings');
        }
        finally {
            await harness.close();
        }
    });
    strict_1.default.equal(recordedRefusals.length, 3);
    for (const refusal of recordedRefusals) {
        testContext.diagnostic(`G3-R3 EXECUTED RED: ${refusal}`);
    }
});
(0, node_test_1.default)('the forward rule refuses the next tenant business day, counted in the tenant calendar and not in UTC', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('posting-forward-date', async (database) => {
        const harness = await openPostingHarness(database, {
            locations: [locationId, secondLocationId],
            scopes: [
                { id: legalSevenDayWindow, label: '1', window: sevenDayWindow },
            ],
            timeZone: calgaryZone,
        });
        try {
            const { actor, binding, context, runtimePool } = harness;
            const draft = enumOption(field(binding.transaction, 'inventory_transaction_state'), 'draft');
            const morning = harness.serviceAt(calgaryMorning);
            const stock = adjustmentCommand({
                effectiveAt: calgaryEarlyMorning,
                legalEntityId: legalSevenDayWindow,
                quantityDelta: '5',
                sourceId: 'forward-rule-stock',
            });
            await seedDraft(runtimePool, context, binding, stock);
            await morning.postAdjustment(context, actor, stock, await (0, posting_admission_js_1.liveAdmission)(morning, context));
            // 1. At 09:00 the next business day is refused -- here for a transfer,
            //    so a second family meets the rule -- before anything is written.
            const nextDay = transferCommand({
                effectiveAt: calgaryNextMorning,
                sourceId: 'forward-rule-next-day',
            });
            await seedTransferDraft(runtimePool, context, binding, nextDay);
            const trustBeforeNextDay = await trustRowCounts(database.pool);
            await recordTypedRefusal({
                code: 'INVENTORY_FORWARD_DATE_REFUSED',
                details: {
                    effectivePeriod: calgaryNextPeriod,
                    maximumForwardDateDays: '0',
                    recordedPeriod: calgaryRecordedPeriod,
                },
                message: `INVENTORY_FORWARD_DATE_REFUSED: effective period ${calgaryNextPeriod} is after the recorded business day ${calgaryRecordedPeriod}`,
            }, () => (0, posting_admission_js_1.liveAdmission)(morning, context).then((admission) => morning.postTransfer(context, actor, nextDay, admission)), 'the next tenant business day must be refused');
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, nextDay.sourceId), [], 'the forward refusal must leave no movement behind');
            strict_1.default.equal(await transactionState(database.pool, binding, nextDay.transactionId), draft, 'the forward refusal must leave the transfer a draft');
            strict_1.default.deepEqual(await trustRowCounts(database.pool), trustBeforeNextDay, 'the forward refusal must write no trust row');
            // 2. ...while 15:00 the same day, six hours after the recorded instant,
            //    is admitted: the rule compares business days, not instants.
            const laterToday = transferCommand({
                effectiveAt: calgaryAfternoon,
                sourceId: 'forward-rule-later-today',
            });
            await seedTransferDraft(runtimePool, context, binding, laterToday);
            strict_1.default.equal((await morning.postTransfer(context, actor, laterToday, await (0, posting_admission_js_1.liveAdmission)(morning, context))).replayed, false);
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, laterToday.sourceId), [
                { businessPeriod: calgaryRecordedPeriod, quantityDelta: '2' },
                { businessPeriod: calgaryRecordedPeriod, quantityDelta: '-2' },
            ], 'a later instant of the recorded business day must be admitted');
            // 3. The day is the tenant's. At 17:00 a posting dated 19:00 the same
            //    evening -- already 5 August in UTC -- is admitted, on 4 August.
            const sameEvening = adjustmentCommand({
                effectiveAt: calgaryLaterEvening,
                legalEntityId: legalSevenDayWindow,
                quantityDelta: '1',
                sourceId: 'forward-rule-same-evening',
            });
            await seedDraft(runtimePool, context, binding, sameEvening);
            strict_1.default.equal((await harness
                .serviceAt(calgaryEvening)
                .postAdjustment(context, actor, sameEvening, await (0, posting_admission_js_1.liveAdmission)(harness.serviceAt(calgaryEvening), context))).replayed, false);
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, sameEvening.sourceId), [{ businessPeriod: calgaryRecordedPeriod, quantityDelta: '1' }], 'a later instant of the tenant day must be admitted although UTC has moved on');
            // 4. ...and at 23:00 a posting dated 01:00 is the same UTC date as the
            //    recorded instant, and is still refused as the next Calgary day.
            const afterMidnight = adjustmentCommand({
                effectiveAt: calgaryAfterMidnight,
                legalEntityId: legalSevenDayWindow,
                quantityDelta: '1',
                sourceId: 'forward-rule-after-midnight',
            });
            await seedDraft(runtimePool, context, binding, afterMidnight);
            await recordTypedRefusal({
                code: 'INVENTORY_FORWARD_DATE_REFUSED',
                details: {
                    effectivePeriod: calgaryNextPeriod,
                    maximumForwardDateDays: '0',
                    recordedPeriod: calgaryRecordedPeriod,
                },
                message: `INVENTORY_FORWARD_DATE_REFUSED: effective period ${calgaryNextPeriod} is after the recorded business day ${calgaryRecordedPeriod}`,
            }, () => (0, posting_admission_js_1.liveAdmission)(harness.serviceAt(calgaryLateNight), context).then((admission) => harness
                .serviceAt(calgaryLateNight)
                .postAdjustment(context, actor, afterMidnight, admission)), 'the next Calgary business day must be refused on the same UTC date');
            strict_1.default.deepEqual(await movementsBySource(database.pool, binding, afterMidnight.sourceId), []);
        }
        finally {
            await harness.close();
        }
    });
});
/**
 * The refusal must be the typed one, with the code, message and details it is
 * declared with. Asserting only that something threw would accept a refusal
 * produced by any of the checks that run before this one. `missingRefusal`
 * names the case when nothing is refused at all.
 */
async function recordTypedRefusal(expected, run, missingRefusal) {
    let recorded;
    await strict_1.default.rejects(run, (error) => {
        strict_1.default.ok(error instanceof inventory_posting_service_js_1.InventoryPostingError, 'the refusal must be the capability-typed error');
        strict_1.default.equal(error.code, expected.code);
        strict_1.default.equal(error.message, expected.message);
        strict_1.default.deepEqual({ ...error.details }, { ...expected.details });
        recorded = error.message;
        return true;
    }, missingRefusal);
    strict_1.default.ok(recorded);
    return recorded;
}
/**
 * Every trust relation a posting writes in its own transaction, counted. A
 * refusal must leave each count where it was.
 */
async function trustRowCounts(pool) {
    const counts = {};
    for (const relation of [
        'semantic_operation_receipts',
        'trust_action_invocations',
        'trust_business_change_documents',
        'trust_domain_events',
        'trust_outbox',
    ]) {
        const result = await pool.query(`SELECT count(*)::text AS count FROM platform.${quoted(relation)}`);
        counts[relation] = Number(result.rows[0].count);
    }
    return counts;
}
/**
 * Migrates a fresh database, provisions `calendar`, releases the composed
 * inventory definition into it and seeds its masters. Recorded time stays
 * injected: every service comes from `serviceAt`.
 */
async function openPostingHarness(database, calendar) {
    const fixture = await compiledFixture();
    const binding = storageBinding(fixture.storage);
    await migrateAndProvision(database.pool, fixture.inventory.releaseRoot, calendar);
    const runtimePool = new pg_1.default.Pool({
        ...database.connection,
        application_name: 'g3-r3-backdate',
        max: 4,
        user: 'north_star_runtime',
    });
    const materializerPool = new pg_1.default.Pool({
        ...database.connection,
        max: 1,
        user: 'north_star_module_materializer',
    });
    const moduleRuntimePool = new pg_1.default.Pool({
        ...database.connection,
        max: 1,
        user: 'north_star_module_runtime',
    });
    const close = async () => {
        await Promise.all([
            runtimePool.end(),
            materializerPool.end(),
            moduleRuntimePool.end(),
        ]);
    };
    try {
        const context = await trustedContext();
        const releases = await persistSequence(runtimePool, context, [
            [fixture.empty, fixture.emptyDefinition],
            [fixture.inventory, fixture.inventoryDefinition],
        ]);
        await setPointer(database.pool, releases[0]);
        await grantExecutorAuthority(database.pool);
        const prepared = await new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, moduleRuntimePool).prepare({
            context,
            expiresAt: '2099-01-01T00:00:00.000Z',
            generationId: (0, node_crypto_1.randomUUID)(),
            initiatedBy: principalId,
            preparationId: (0, node_crypto_1.randomUUID)(),
            targetReleaseId: releases[1],
        });
        strict_1.default.equal(prepared.schemaState, 'APPLIED');
        await setPointer(database.pool, releases[1]);
        await seedFoundation(runtimePool, context, binding, calendar);
        const registration = {
            capabilityId: contracts_js_1.INVENTORY_CONTRACT_V1.capabilityId,
            capabilityVersion: inventory_posting_service_js_1.INVENTORY_POSTING_CAPABILITY_VERSION,
            dependencySetRoot: contracts_js_1.INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
            releaseContentHash: fixture.inventory.releaseRoot,
            releaseId: releases[1],
            storageTarget: fixture.storage,
            storageTargetContentHash: fixture.storageContentHash,
        };
        const actor = await actorIssuer().issue(context);
        return {
            actor,
            binding,
            close,
            context,
            runtimePool,
            serviceAt: (instant) => new inventory_posting_service_js_1.PostgresInventoryPostingService(runtimePool, registration, {
                currentInstant: () => instant,
            }),
        };
    }
    catch (error) {
        await close();
        throw error;
    }
}
async function configuredBackdateWindows(pool) {
    const result = await pool.query(`SELECT legal_entity_id, maximum_backdate_days
       FROM platform.inventory_posting_configurations
      WHERE tenant_id = $1 AND environment_id = $2
      ORDER BY maximum_backdate_days DESC`, [tenantId, environmentId]);
    return result.rows.map((row) => ({
        legalEntityId: row.legal_entity_id,
        window: row.maximum_backdate_days,
    }));
}
async function movementsBySource(pool, binding, sourceId) {
    const result = await pool.query(`SELECT ${quoted(binding.movementBusinessPeriodColumn)} AS business_period,
            ${quoted(field(binding.movement, 'inventory_movement_quantity_delta').physicalName)} AS quantity_delta
       FROM ${table(binding, binding.movement)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(field(binding.movement, 'inventory_movement_source_id').physicalName)} = $3
      ORDER BY ${quoted(field(binding.movement, 'inventory_movement_source_line').physicalName)}`, [tenantId, environmentId, sourceId]);
    return result.rows.map((row) => ({
        businessPeriod: row.business_period.toISOString().slice(0, 10),
        quantityDelta: normalizeDatabaseDecimal(String(row.quantity_delta)),
    }));
}
async function transactionState(pool, binding, transactionId) {
    const result = await pool.query(`SELECT ${quoted(field(binding.transaction, 'inventory_transaction_state').physicalName)} AS state
       FROM ${table(binding, binding.transaction)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.transaction.recordIdColumn)} = $3`, [tenantId, environmentId, transactionId]);
    strict_1.default.equal(result.rowCount, 1);
    return result.rows[0].state;
}
function adjustmentCommand(input) {
    return {
        authorization: {
            decision: 'ALLOW',
            evaluatorVersion: 'g3-r3-evaluator/v1',
            policyVersion: 'g3-r3-policy/v1',
        },
        channel: 'API',
        effectiveAt: input.effectiveAt,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        legalEntityId: input.legalEntityId,
        lines: [
            {
                itemId,
                locationId,
                quantityDelta: input.quantityDelta ?? '2',
                sourceLine: '1',
                transactionLineId: (0, node_crypto_1.randomUUID)(),
                unitId: 'EA',
            },
        ],
        reason: {
            code: 'BACKDATE-POLICY',
            narrative: 'Backdate policy control posting',
        },
        sourceId: input.sourceId,
        sourceRevision: 1,
        sourceType: 'adjustment',
        stockDimensionSetVersion: 'v1',
        transactionId: (0, node_crypto_1.randomUUID)(),
    };
}
/** Two units from the first location to the second, in the seven-day scope. */
function transferCommand(input) {
    return {
        authorization: {
            decision: 'ALLOW',
            evaluatorVersion: 'g3-r3-evaluator/v1',
            policyVersion: 'g3-r3-policy/v1',
        },
        channel: 'API',
        effectiveAt: input.effectiveAt,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        legalEntityId: legalSevenDayWindow,
        lines: [
            {
                fromLocationId: locationId,
                itemId,
                quantity: '2',
                sourceLine: '1',
                toLocationId: secondLocationId,
                transactionLineId: (0, node_crypto_1.randomUUID)(),
                unitId: 'EA',
            },
        ],
        reason: { code: 'FORWARD-RULE', narrative: null },
        sourceId: input.sourceId,
        sourceRevision: 1,
        sourceType: 'transfer',
        stockDimensionSetVersion: 'v1',
        transactionId: (0, node_crypto_1.randomUUID)(),
    };
}
async function seedDraft(pool, context, binding, command) {
    await insertDraft(pool, context, binding, command, 'adjustment', command.lines.map((line) => ({
        fromLocationId: null,
        itemId: line.itemId,
        quantity: line.quantityDelta,
        sourceLine: line.sourceLine,
        toLocationId: line.locationId,
        transactionLineId: line.transactionLineId,
        unitId: line.unitId,
    })));
}
async function seedTransferDraft(pool, context, binding, command) {
    await insertDraft(pool, context, binding, command, 'transfer', command.lines);
}
async function insertDraft(pool, context, binding, command, type, lines) {
    await withModuleRole(pool, context, async (client) => {
        await insertEntity(client, binding, binding.transaction, {
            inventory_transaction_actor_id: principalId,
            inventory_transaction_effective_at: command.effectiveAt,
            inventory_transaction_number: `BD-${command.transactionId.slice(0, 12)}`,
            inventory_transaction_reason_code: command.reason.code,
            inventory_transaction_reason_narrative: command.reason.narrative,
            inventory_transaction_recorded_at: recordedAt,
            inventory_transaction_source_id: command.sourceId,
            inventory_transaction_source_type: command.sourceType,
            inventory_transaction_state: enumOption(field(binding.transaction, 'inventory_transaction_state'), 'draft'),
            inventory_transaction_type: enumOption(field(binding.transaction, 'inventory_transaction_type'), type),
        }, command.transactionId, command.legalEntityId, {});
        for (const line of lines) {
            await insertEntity(client, binding, binding.transactionLine, {
                inventory_transaction_line_from_location_id: line.fromLocationId,
                inventory_transaction_line_item_id: line.itemId,
                inventory_transaction_line_line_number: Number(line.sourceLine),
                inventory_transaction_line_quantity: line.quantity,
                inventory_transaction_line_to_location_id: line.toLocationId,
                inventory_transaction_line_unit_id: line.unitId,
            }, line.transactionLineId, command.legalEntityId, { [binding.transaction.entity.entityId]: command.transactionId });
        }
    });
}
async function seedFoundation(pool, context, binding, calendar) {
    await withModuleRole(pool, context, async (client) => {
        for (const scope of calendar.scopes) {
            const present = await client.query(`SELECT 1 FROM ${table(binding, binding.legalEntity)}
          WHERE tenant_id=$1 AND environment_id=$2
            AND ${quoted(binding.legalEntity.recordIdColumn)}=$3`, [tenantId, environmentId, scope.id]);
            if (present.rowCount === 0) {
                await insertEntity(client, binding, binding.legalEntity, {
                    legal_entity_code: `LE-BD-${scope.label}`,
                    legal_entity_is_default: false,
                    legal_entity_name: `Backdate legal entity ${scope.label}`,
                    legal_entity_status: enumOption(field(binding.legalEntity, 'legal_entity_status'), 'active'),
                }, scope.id, null, {});
            }
        }
        await insertEntity(client, binding, binding.item, {
            item_base_unit: 'EA',
            item_code: 'ITEM-BACKDATE',
            item_name: 'Backdate policy item',
        }, itemId, null, {});
        for (const [index, location] of calendar.locations.entries()) {
            await insertEntity(client, binding, binding.location, {
                location_code: `LOC-BACKDATE-${String(index + 1)}`,
                location_name: `Backdate policy location ${String(index + 1)}`,
            }, location, null, {});
        }
    });
}
let fixturePromise;
async function compiledFixture() {
    fixturePromise ??= buildFixture();
    return fixturePromise;
}
async function buildFixture() {
    const inventoryDefinition = await loadInventoryDefinition();
    const emptyDefinition = (0, empty_application_definition_js_1.emptyApplicationDefinition)(inventoryDefinition);
    const empty = mustCompile(moduleInput(emptyDefinition));
    const inventory = mustCompile(moduleInput(inventoryDefinition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const storage = projectionPayload(inventory, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    return {
        empty,
        emptyDefinition,
        inventory,
        inventoryDefinition,
        storage: storage.payload,
        storageContentHash: storage.contentHash,
    };
}
async function loadInventoryDefinition() {
    const applicationBuilder = await import('../../packages/domain/src/app/builder.js');
    strict_1.default.ok(isRecord(applicationBuilder));
    strict_1.default.equal(typeof applicationBuilder.composedApplicationDefinition, 'function');
    const definition = applicationBuilder.composedApplicationDefinition();
    strict_1.default.ok(isRecord(definition));
    return definition;
}
function definitionBytes(definition) {
    return new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(definition)));
}
function moduleInput(definition, expectedActiveRelease = null) {
    return {
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: definitionBytes(definition),
        profile: profileForNormalizedBytes(definitionBytes(definition)),
    };
}
function mustCompile(input) {
    const result = (0, index_js_2.compileApplication)(input);
    if (result.status !== 'compiled') {
        throw new Error(JSON.stringify(result.diagnostics));
    }
    return result;
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    const manifestArtifact = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === reference.artifactRoot);
    strict_1.default.ok(manifestArtifact);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash);
    strict_1.default.ok(chunk);
    return {
        contentHash: chunk.contentHash,
        payload: JSON.parse(new TextDecoder().decode(chunk.canonicalBytes)),
    };
}
function profileForNormalizedBytes(bytes) {
    const declared = JSON.parse(new TextDecoder().decode(bytes));
    return {
        ...index_js_2.MODULE_COMPILER_PROFILE,
        ...(declared.languageVersion === undefined
            ? {}
            : { languageVersion: declared.languageVersion }),
        ...(declared.normalizationProfileVersion === undefined
            ? {}
            : { normalizationProfileVersion: declared.normalizationProfileVersion }),
    };
}
async function migrateAndProvision(pool, contractReleaseRoot, calendar) {
    const client = await pool.connect();
    try {
        await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(migrations));
        await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [tenantId, 'inventory-backdate-policy']);
        await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1,$2,'production')`, [tenantId, environmentId]);
        for (const scope of calendar.scopes) {
            await client.query(`SELECT platform.provision_inventory_scope(
           $1,$2,$3,$4,$5,$8,'00:00:00',$6,
           1::smallint,'reject',$7,'codeAndNarrative','codeOnly',
           'codeAndNarrative','codeAndNarrative','codeAndNarrative',
           NULL,NULL,NULL,NULL,NULL
         )`, [
                tenantId,
                environmentId,
                scope.id,
                `LE-BD-${scope.label}`,
                `Backdate legal entity ${scope.label}`,
                contractReleaseRoot,
                scope.window,
                calendar.timeZone,
            ]);
        }
    }
    finally {
        client.release();
    }
}
function identity() {
    return { environmentId, principalId, tenantId };
}
async function trustedContext() {
    return new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity()).enter({
        headers: { authorization: 'inventory-backdate-policy' },
    });
}
function actorIssuer() {
    return new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
        async resolve(context) {
            return {
                approvingHumanId: null,
                delegation: null,
                executionPrincipal: {
                    kind: 'HUMAN',
                    principalId: context.principalId,
                },
                initiatingHumanId: context.principalId,
                subject: null,
            };
        },
    });
}
async function persistSequence(runtimePool, context, entries) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
    const releases = [];
    for (const [compiled, definition] of entries) {
        const revisionId = (0, node_crypto_1.randomUUID)();
        const releaseId = (0, node_crypto_1.randomUUID)();
        const desiredState = definitionBytes(definition);
        await repository.storeAppPackageRevision(context, revisionCommand(context, revisionId, desiredState));
        const staged = await repository.stageTenantReleaseCandidate(context, {
            appPackageRevisionId: revisionId,
            compiledRelease: compiled,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId,
            tenantId: context.tenantId,
        });
        if ((0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan.scenarios.length === 0) {
            await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateAndPersist(context, {
                compiledRelease: compiled,
                evidenceId: staged.verificationEvidenceId,
                releaseId,
            });
            await repository.registerTenantRelease(context, releaseCommand(context, releaseId, revisionId, staged.verificationEvidenceId, compiled));
        }
        releases.push(releaseId);
    }
    return releases;
}
function revisionCommand(context, revisionId, desiredState) {
    const normalized = (0, index_js_1.parseNormalizedApplicationPackageJson)(desiredState);
    const digest = (0, index_js_1.canonicalizeAndHash)(normalized);
    return {
        canonicalizationProfileVersion: index_js_1.CANONICALIZATION_PROFILE_VERSION,
        contentHash: digest.contentHash,
        createdBy: context.principalId,
        desiredState,
        hashAlgorithm: index_js_1.CONTENT_HASH_ALGORITHM,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
        parentRevisionId: null,
        provenance: 'firstParty',
        revisionId,
        schemaVersion: normalized.schemaVersion,
        tenantId: context.tenantId,
    };
}
function releaseCommand(context, releaseId, revisionId, evidenceId, compiledRelease) {
    return {
        appPackageRevisionId: revisionId,
        compiledRelease,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId,
        tenantId: context.tenantId,
        verificationEvidenceId: evidenceId,
    };
}
async function setPointer(pool, releaseId) {
    await pool.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap');
    try {
        const result = await pool.query(`UPDATE platform.active_release_pointers SET release_id=$3, fence=fence+1
        WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId, releaseId]);
        strict_1.default.equal(result.rowCount, 1);
    }
    finally {
        await pool.query('ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap');
    }
}
async function grantExecutorAuthority(pool) {
    await pool.query('SELECT platform.set_release_executor_authority($1,$2,true,$2,$3)', [tenantId, principalId, (0, node_crypto_1.randomUUID)()]);
}
async function withModuleRole(pool, context, run) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('lock_timeout',$1,true)", ['3s']);
        await client.query(`SELECT set_config('north_star.tenant_id',$1,true),
              set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true),
              set_config('north_star.request_id',$4,true)`, [
            context.tenantId,
            context.environmentId,
            context.principalId,
            context.requestId,
        ]);
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        const value = await run(client);
        await client.query('COMMIT');
        return value;
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
}
async function insertEntity(client, binding, entity, overrides, recordId, scopedLegalEntityId, relationIds) {
    const relationColumns = binding.storageTarget.relations.filter((relation) => relation.sourceEntityId === entity.entity.entityId &&
        relation.relationColumn.origin !== 'field');
    const columns = [
        'tenant_id',
        'environment_id',
        ...(entity.legalEntityColumn ? [entity.legalEntityColumn] : []),
        entity.recordIdColumn,
        ...entity.entity.columns.map((column) => column.physicalName),
        ...relationColumns.map((relation) => relation.relationColumn.physicalName),
    ];
    const values = [
        tenantId,
        environmentId,
        ...(entity.legalEntityColumn ? [scopedLegalEntityId] : []),
        recordId,
        ...entity.entity.columns.map((column) => Object.hasOwn(overrides, localField(column))
            ? overrides[localField(column)]
            : defaultFieldValue(column, recordId)),
        ...relationColumns.map((relation) => {
            const value = relationIds[relation.targetEntityId];
            if (value)
                return value;
            strict_1.default.equal(relation.relationColumn.nullable, true, `missing required relation ${relation.relationId}`);
            return null;
        }),
    ];
    await client.query(`INSERT INTO ${table(binding, entity)} (${columns.map(quoted).join(',')})
     VALUES (${values.map((_, index) => `$${String(index + 1)}`).join(',')})`, values);
}
function storageBinding(target) {
    const bind = (suffix) => {
        const entity = target.entities.find((candidate) => candidate.entityId.endsWith(`:entity.${suffix}`));
        strict_1.default.ok(entity, `missing ${suffix}`);
        return {
            entity,
            fields: new Map(entity.columns.map((column) => [localField(column), column])),
            legalEntityColumn: entity.legalEntity?.column ?? null,
            recordIdColumn: entity.recordIdentity.column,
            tableName: entity.physicalTableName,
        };
    };
    const movement = bind('inventory_movement');
    strict_1.default.ok(movement.entity.factStorage);
    return {
        item: bind('item'),
        legalEntity: bind('legal_entity'),
        location: bind('location'),
        movement,
        movementBusinessPeriodColumn: movement.entity.factStorage.businessPeriod.column,
        schemaName: target.providerAbi.managedSchema,
        storageTarget: target,
        transaction: bind('inventory_transaction'),
        transactionLine: bind('inventory_transaction_line'),
    };
}
function field(entity, localId) {
    const value = entity.fields.get(localId);
    strict_1.default.ok(value, `missing field ${localId}`);
    return value;
}
function enumOption(column, suffix) {
    const options = column.fieldContract.enumOptionIds.filter((option) => option.endsWith(`_${suffix}`));
    strict_1.default.equal(options.length, 1, `missing enum option ${suffix}`);
    return options[0];
}
function defaultFieldValue(column, recordId) {
    if (!column.fieldContract.required)
        return null;
    switch (column.fieldContract.fieldKind) {
        case 'booleanFieldType':
            return false;
        case 'dateFieldType':
            return '2026-08-04';
        case 'dateTimeFieldType':
            return recordedAt;
        case 'enumFieldType':
            return (column.fieldContract.enumOptionIds.find((option) => option.endsWith('_active')) ?? column.fieldContract.enumOptionIds[0]);
        case 'exactDecimalFieldType':
        case 'moneyFieldType':
        case 'quantityFieldType':
            return '1';
        case 'integerFieldType':
            return 1;
        case 'textFieldType': {
            const maximum = column.fieldContract.bounds.maximumLength ?? 80;
            return `${localField(column)}-${recordId.slice(-8)}`.slice(0, maximum);
        }
        case 'timeFieldType':
            return '00:00:00';
    }
}
function localField(column) {
    return column.canonicalFieldId.split(':field.').at(-1);
}
function table(binding, entity) {
    return `${quoted(binding.schemaName)}.${quoted(entity.tableName)}`;
}
function quoted(identifier) {
    strict_1.default.match(identifier, /^[a-z][a-z0-9_]{0,62}$/u);
    return `"${identifier}"`;
}
function normalizeDatabaseDecimal(value) {
    if (!value.includes('.'))
        return value;
    const trimmed = value.replace(/0+$/u, '').replace(/\.$/u, '');
    return trimmed === '-0' ? '0' : trimmed;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
