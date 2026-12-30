"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-60 (estimate 650 s)
/**
 * WRITE-FENCE-1 on PostgreSQL (docs/design-notes/WRITE-FENCE-1.md). Every
 * business write holds the pointer generation that admitted it FOR SHARE to
 * commit, so a release swap either waits for it or the write refuses by name
 * and stores nothing. Each interleaving is forced by a blocker session that
 * holds the lock the next step needs, never by timing.
 *
 * Rental runtime (a stored computation whose swap the X12 live-row check
 * refuses over records):
 *  (B)  generic writer admitted under the old release, paused before its
 *       fence; the swap commits; the write refuses and stores nothing.
 *  (A)  generic writer holds its fence, paused before commit; the swap waits,
 *       then sees the committed row and refuses.
 *  (C)  ruling A3: an update blocked at its owner-row lock already holds the
 *       fence, so the swap waits for it (pointer before owner row).
 *  (D)  ruling A7: an ordinary replay across a swap returns its receipt and
 *       writes nothing.
 *  (E)  ruling A4: the swap's pool defaults to REPEATABLE READ; the swap still
 *       sees a row committed while it waited for the pointer.
 *  (F)  ruling A8: a swap starved by an in-flight write ends as a retryable
 *       result (Customize: "Waiting for in-flight changes"), not a hang.
 *  (G)  X30 merge ruling 1.6: an approval request holds its fence before its
 *       record lock, so a swap waits for an open request instead of committing past it.
 * The executor, posting and pilot-login families: write-fence-world.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const derived_chains_fixture_js_1 = require("../helpers/derived-chains-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const write_fence_race_js_1 = require("../helpers/write-fence-race.js");
(0, node_test_1.default)('WRITE-FENCE-1: a generic write racing a swap either commits before the swap sees it or refuses after; the swap waits at READ COMMITTED, bounded', { timeout: 1_200_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('write-fence', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)((0, derived_chains_fixture_js_1.chainPatchedAuthored)());
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'write-fence', {
            compiledApplication,
        });
        // Ruling A4: a swap pool whose default isolation is REPEATABLE READ.
        const runtimeUrl = new URL(databaseUrl);
        runtimeUrl.username = 'north_star_runtime';
        const repeatableRead = new pg_1.default.Pool({
            connectionString: runtimeUrl.href,
            max: 2,
            options: '-c default_transaction_isolation=repeatable\\ read',
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug: 'write-fence',
                compiledApplication: compiledApplication,
            });
            const openedRepeatable = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug: 'write-fence',
                compiledApplication: compiledApplication,
                activationKernel: () => new release_activation_service_js_1.PostgresReleaseActivationService(repeatableRead),
            });
            try {
                const service = opened.service;
                const drafted = await service.draft(derived_chains_fixture_js_1.DRAFTED_CHAIN, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                await service.activate(drafted.patchId);
                const createOnly = async (field) => {
                    const change = await service.draft({
                        kind: 'addDerivedValue',
                        schemaVersion: 'v6',
                        entity: `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
                        value: { kind: 'createOnly', fieldId: (0, line_totals_fixture_js_1.l)(field) },
                    }, 'visualBuilder');
                    strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
                    // Approved while the lines table is empty.
                    await service.approve(change.patchId);
                    return change.patchId;
                };
                const headerInput = (name) => ({
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [(0, line_totals_fixture_js_1.h)('name')]: name, [(0, line_totals_fixture_js_1.h)('currency')]: 'USD' },
                });
                const header = await world.invoke('custom_rental_contract_create', headerInput('Spring hire'));
                strict_1.default.equal(header.outcome, 'succeeded', JSON.stringify(header));
                const lineInput = (n) => ({
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.l)('line_number')]: n,
                        [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator',
                        [(0, line_totals_fixture_js_1.l)('days')]: '2',
                        [(0, line_totals_fixture_js_1.l)('daily_rate')]: '10',
                    },
                    relations: { [line_totals_fixture_js_1.PARENT]: header.readBack.recordId },
                });
                const headers = (0, storage_js_1.physicalNameFor)('table', `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract`);
                const lines = (0, storage_js_1.physicalNameFor)('table', `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract_lines`);
                const { tenantId, environmentId } = world.runtime.identity;
                const scope = { tenantId, environmentId };
                // Live rows of the tenant's environment, the kernel probe's own
                // rule: release verification archives the records it arranges.
                const count = async (table, recordId) => Number((await pool.query(`SELECT count(*) AS n FROM north_star_module.${table}
                      WHERE tenant_id = $1 AND environment_id = $2
                        AND ${recordId ? 'record_id = $3' : 'archived_at IS NULL'}`, recordId
                    ? [tenantId, environmentId, recordId]
                    : [tenantId, environmentId])).rows[0]?.n);
                const lineCount = (recordId) => count(lines, recordId);
                // (D) part 1: an ordinary header create under the release (B)
                // swaps away from; replayed after that swap below.
                const replayKey = (0, node_crypto_1.randomUUID)();
                const replayInput = headerInput('Replayed hire');
                const original = await world.invoke('custom_rental_contract_create', replayInput, { idempotencyKey: replayKey });
                strict_1.default.equal(original.outcome, 'succeeded');
                // (B) swap first. The blocker holds the write's idempotency
                // serializer, which the trust service takes before the fence.
                const first = await createOnly('item');
                let racedId = '';
                const key = (0, node_crypto_1.randomUUID)();
                await (0, write_fence_race_js_1.holding)(pool, (blocker) => blocker.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', (0, write_fence_race_js_1.trustKeyLock)(scope, `${line_totals_fixture_js_1.NS}:operation.custom_rental_contract_lines_create`, key)), async (release) => {
                    const raced = lineInput('1');
                    racedId = raced.recordId;
                    const write = (0, write_fence_race_js_1.settle)(world.invoke('custom_rental_contract_lines_create', raced, {
                        idempotencyKey: key,
                    }));
                    strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 1, write), 'the write did not pause at its idempotency serializer');
                    const swapped = await (0, write_fence_race_js_1.settle)(service.activate(first));
                    strict_1.default.ok(swapped.ok, `the swap over an empty table was refused: ${String((0, write_fence_race_js_1.codeOf)(swapped))}`);
                    await release();
                    const late = await write;
                    strict_1.default.equal((0, write_fence_race_js_1.codeOf)(late), 'MODULE_WRITE_RELEASE_MOVED', `a write admitted under the old release was not refused after the swap: ${JSON.stringify(late)}`);
                });
                strict_1.default.equal(await lineCount(racedId), 0, 'a row committed under a release that is no longer live');
                strict_1.default.equal(await lineCount(), 0);
                // (D) part 2: the same request after the swap returns its stored
                // receipt; nothing is written twice and nothing refuses.
                const headersBefore = await count(headers);
                const replayed = await world.invoke('custom_rental_contract_create', replayInput, { idempotencyKey: replayKey });
                strict_1.default.equal(replayed.outcome, 'succeeded', `an ordinary replay across a swap did not return its receipt: ${JSON.stringify(replayed)}`);
                strict_1.default.equal(replayed.trust?.invocationId, original.trust?.invocationId, 'the replay wrote fresh evidence');
                strict_1.default.equal(await count(headers), headersBefore);
                // Every later change is approved now, while the table is empty.
                const second = await createOnly('days');
                const third = await createOnly('daily_rate');
                const fourth = await createOnly('discount');
                const fifth = await createOnly('line_number');
                // (A) write first. The blocker holds the header table, whose row
                // a line write locks after its fence (ADR-0094 obligation 9).
                const holdHeaders = (blocker) => blocker.query(`LOCK TABLE north_star_module.${headers} IN EXCLUSIVE MODE`);
                await (0, write_fence_race_js_1.holding)(pool, holdHeaders, async (release) => {
                    const write = (0, write_fence_race_js_1.settle)(world.invoke('custom_rental_contract_lines_create', lineInput('2')));
                    strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 1, write), 'the write did not pause at the header lock');
                    const swap = (0, write_fence_race_js_1.settle)(service.activate(second));
                    const waited = await (0, write_fence_race_js_1.waiters)(pool, 2, swap);
                    await release();
                    const saved = await write;
                    strict_1.default.ok(saved.ok && saved.value.outcome === 'succeeded', `the fenced write did not commit: ${JSON.stringify(saved)}`);
                    const swapResult = await swap;
                    strict_1.default.ok(waited, 'the swap did not wait for an in-flight write holding its fence');
                    strict_1.default.equal((0, write_fence_race_js_1.codeOf)(swapResult), 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS', 'the swap went live over a row its check could not see');
                });
                strict_1.default.equal(await lineCount(), 1);
                // (C) ruling A3: an update of the header blocked at its owner
                // row already holds its fence, so a swap waits for it.
                const headerId = header.readBack.recordId;
                await (0, write_fence_race_js_1.holding)(pool, (blocker) => blocker.query(`SELECT 1 FROM north_star_module.${headers}
                    WHERE tenant_id = $1 AND environment_id = $2
                      AND record_id = $3 FOR UPDATE`, [tenantId, environmentId, headerId]), async (release) => {
                    const current = await world.read('custom_rental_contract', headerId);
                    const write = (0, write_fence_race_js_1.settle)(world.invoke('custom_rental_contract_update', {
                        recordId: headerId,
                        expectedRevision: current.revision,
                        patch: { [(0, line_totals_fixture_js_1.h)('name')]: 'Spring hire, revised' },
                    }));
                    strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 1, write), 'the update did not pause at its owner row');
                    const swap = (0, write_fence_race_js_1.settle)(service.activate(third));
                    const waited = await (0, write_fence_race_js_1.waiters)(pool, 2, swap);
                    await release();
                    const saved = await write;
                    strict_1.default.ok(saved.ok && saved.value.outcome === 'succeeded', `the update did not commit: ${JSON.stringify(saved)}`);
                    await swap;
                    strict_1.default.ok(waited, 'a write blocked at its owner row did not hold its fence: the fence comes after the owner lock');
                });
                // (E) ruling A4: the same interleaving as (A), the swap on a
                // pool that defaults to REPEATABLE READ.
                await (0, write_fence_race_js_1.holding)(pool, holdHeaders, async (release) => {
                    const write = (0, write_fence_race_js_1.settle)(world.invoke('custom_rental_contract_lines_create', lineInput('3')));
                    strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 1, write));
                    const swap = (0, write_fence_race_js_1.settle)(openedRepeatable.service.activate(fourth));
                    const waited = await (0, write_fence_race_js_1.waiters)(pool, 2, swap);
                    await release();
                    const saved = await write;
                    strict_1.default.ok(saved.ok && saved.value.outcome === 'succeeded');
                    const swapResult = await swap;
                    strict_1.default.ok(waited, 'the REPEATABLE READ swap did not wait');
                    strict_1.default.equal((0, write_fence_race_js_1.codeOf)(swapResult), 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS', `the swap's snapshot predates its pointer wait and missed a committed row: ${JSON.stringify(swapResult)}`);
                });
                // (F) ruling A8: a write that holds its fence past the swap's
                // lock timeout. The swap ends retryable, nothing swapped.
                const pointerBefore = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => Promise.resolve(view.pointer.fence));
                await (0, write_fence_race_js_1.holding)(pool, holdHeaders, async (release) => {
                    const write = (0, write_fence_race_js_1.settle)(world.invoke('custom_rental_contract_lines_create', lineInput('4')));
                    strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 1, write));
                    const swap = (0, write_fence_race_js_1.settle)(service.activate(fifth));
                    const starved = await (0, write_fence_race_js_1.within)(swap, 120_000);
                    await release();
                    strict_1.default.ok(starved !== 'pending', 'the swap waited on an in-flight write without a bound');
                    strict_1.default.equal((0, write_fence_race_js_1.codeOf)(starved), 'CUSTOMIZE_ACTIVATION_WAITING', `a starved swap did not end as a retryable wait: ${JSON.stringify(starved)}`);
                    strict_1.default.match(starved.error.message, /^Waiting for in-flight changes/u);
                    strict_1.default.ok((await write).ok);
                });
                const pointerAfter = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => Promise.resolve(view.pointer.fence));
                strict_1.default.equal(pointerAfter, pointerBefore, 'a starved swap moved');
                // Retried once the write is done, the same change settles.
                const retried = await (0, write_fence_race_js_1.settle)(service.activate(fifth));
                strict_1.default.notEqual((0, write_fence_race_js_1.codeOf)(retried), 'CUSTOMIZE_ACTIVATION_WAITING');
                // (G) X30 merge ruling 1.6: the approval service is a transaction
                // owner. A request paused at its record lock already holds its
                // fence, so the swap waits for it.
                const fenced = `${line_totals_fixture_js_1.NS}:entity.custom_fence_approval`;
                const finish = `${line_totals_fixture_js_1.NS}:operation.custom_fence_approval_action_finish`;
                const declared = await service.draft({
                    kind: 'changeSet',
                    patches: [
                        {
                            kind: 'addRecordType',
                            label: 'Fence approval',
                            companyOwnership: 'entityOwned',
                            fields: [{ label: 'Name', type: 'text' }],
                        },
                        {
                            kind: 'declareLifecycle',
                            entity: fenced,
                            initial: 'Draft',
                            states: [{ label: 'Draft' }, { label: 'Done' }],
                            transitions: [
                                { label: 'Finish', from: 'Draft', to: 'Done' },
                            ],
                        },
                        { kind: 'requireApproval', entity: fenced, action: 'Finish' },
                    ],
                }, 'declarativeEditor');
                strict_1.default.ok(declared.status === 'drafted', JSON.stringify(declared));
                await service.approve(declared.patchId);
                await service.activate(declared.patchId);
                // An unrelated new record type: its swap touches no table the
                // paused request holds, so only the request's fence can hold it.
                const spare = await service.draft({
                    kind: 'addRecordType',
                    label: 'Fence spare',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text' }],
                }, 'declarativeEditor');
                strict_1.default.ok(spare.status === 'drafted', JSON.stringify(spare));
                await service.approve(spare.patchId);
                const record = await world.invoke('custom_fence_approval_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [`${line_totals_fixture_js_1.NS}:field.custom_fence_approval_name`]: 'Fenced',
                    },
                });
                strict_1.default.equal(record.outcome, 'succeeded', JSON.stringify(record));
                const approvalPool = new pg_1.default.Pool({
                    connectionString: runtimeUrl.href,
                    max: 2,
                });
                try {
                    const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(approvalPool);
                    const request = () => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => approvals.request(view, await new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                        tenantId,
                        environmentId,
                        principalId: view.principalId,
                    })).enter({}), {
                        operationId: finish,
                        recordId: record.readBack.recordId,
                        expectedRevision: record.readBack.revision,
                    }));
                    // The blocker holds the record's row, which the request locks
                    // after its fence and before its policy hold and insert.
                    const fencedTable = (0, storage_js_1.physicalNameFor)('table', fenced);
                    await (0, write_fence_race_js_1.holding)(pool, (blocker) => blocker.query(`SELECT 1 FROM north_star_module.${fencedTable}
                      WHERE tenant_id = $1 AND environment_id = $2
                        AND record_id = $3 FOR UPDATE`, [tenantId, environmentId, record.readBack.recordId]), async (release) => {
                        const requested = (0, write_fence_race_js_1.settle)(request());
                        strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 1, requested), 'the approval request did not pause at its record lock');
                        const swap = (0, write_fence_race_js_1.settle)(service.activate(spare.patchId));
                        const waited = await (0, write_fence_race_js_1.waiters)(pool, 2, swap);
                        await release();
                        const stored = await requested;
                        const swapped = await swap;
                        strict_1.default.ok(waited, 'X30 merge approval fence: the swap committed past an open approval request');
                        strict_1.default.ok(stored.ok && typeof stored.value === 'string', `the fenced approval request did not commit: ${JSON.stringify(stored)}`);
                        strict_1.default.ok(swapped.ok, `the swap did not proceed after the request: ${String((0, write_fence_race_js_1.codeOf)(swapped))}`);
                    });
                }
                finally {
                    await approvalPool.end();
                }
            }
            finally {
                await openedRepeatable.close();
                await opened.close();
            }
        }
        finally {
            await repeatableRead.end();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
