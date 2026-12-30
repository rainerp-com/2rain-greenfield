"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-193 (estimate 432 s)
/**
 * X12-DERIVED-CHAINS on PostgreSQL, through Customize: the chain drafted,
 * approved and activated, and a stored computation refused over committed
 * records on every path that could activate it. Split from
 * derived-chains.test.ts, unchanged, to keep a shard under its time budget.
 * Each assertion names the check whose removal reds it
 * (test/evidence/X12-DERIVED-CHAINS.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const derived_value_admission_js_1 = require("../../packages/postgres-provider/src/derived-value-admission.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const derived_chains_fixture_js_1 = require("../helpers/derived-chains-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
(0, node_test_1.default)('X12 member: a tenant drafts and approves the chain through Customize on empty tables; once records exist a stored computation is refused by name at approval, at activation and at rollback, and a derived total is not', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('derived-member', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)((0, derived_chains_fixture_js_1.chainPatchedAuthored)());
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'derived-member', {
            compiledApplication,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug: 'derived-member',
                compiledApplication: compiledApplication,
            });
            try {
                const service = opened.service;
                // On empty tables the whole chain is admitted, verified and live.
                const drafted = await service.draft(derived_chains_fixture_js_1.DRAFTED_CHAIN, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                await service.activate(drafted.patchId);
                // X12 fix round: a stored computation approved while the tables
                // are still empty ...
                const stored = await service.draft({
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
                    value: { kind: 'createOnly', fieldId: (0, line_totals_fixture_js_1.l)('item') },
                }, 'visualBuilder');
                strict_1.default.ok(stored.status === 'drafted', JSON.stringify(stored));
                await service.approve(stored.patchId);
                const header = await world.invoke('custom_rental_contract_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [(0, line_totals_fixture_js_1.h)('name')]: 'Spring hire', [(0, line_totals_fixture_js_1.h)('currency')]: 'USD' },
                });
                strict_1.default.equal(header.outcome, 'succeeded', JSON.stringify(header));
                const line = await world.invoke('custom_rental_contract_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.l)('line_number')]: '1',
                        [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator',
                        [(0, line_totals_fixture_js_1.l)('days')]: '2',
                        [(0, line_totals_fixture_js_1.l)('daily_rate')]: '10',
                        [(0, line_totals_fixture_js_1.l)('discount')]: '10',
                    },
                    relations: { [line_totals_fixture_js_1.PARENT]: header.readBack.recordId },
                });
                strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                strict_1.default.equal(canonical(line.readBack.values[derived_chains_fixture_js_1.LINE_NET]), '18', 'the chain a tenant drafted does not derive on the live release');
                // With a line stored, a stored computation on the lines refuses.
                await strict_1.default.rejects(service.approve(stored.patchId), (error) => error.code === 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS', 'a stored computation was admitted over existing records');
                // ... and approved before the line was saved under the live rule is
                // refused at activation too (checked again under the swap).
                await strict_1.default.rejects(service.activate(stored.patchId), (error) => error.code === 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS', 'a stored computation approved on empty tables went live over records saved after its approval');
                // A derived total is computed on read, so records do not block it.
                const onRead = await service.draft({
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract`,
                    value: {
                        kind: 'derivedTotal',
                        label: 'Doubled',
                        expression: {
                            kind: 'arithmetic',
                            operator: 'multiply',
                            left: { kind: 'value', label: 'Subtotal' },
                            right: { kind: 'decimalLiteral', value: '2' },
                        },
                        scale: 2,
                    },
                }, 'visualBuilder');
                strict_1.default.ok(onRead.status === 'drafted', JSON.stringify(onRead));
                await service.approve(onRead.patchId);
                // X12 fix round: rolling the chain back would leave the line
                // computed under it beside the base's rule, so it refuses the same
                // way, and the chain stays live.
                await strict_1.default.rejects(service.rollback(), (error) => error.code === 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS', 'a rollback past a stored computation was admitted over live records');
                const after = await world.invoke('custom_rental_contract_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.l)('line_number')]: '2',
                        [(0, line_totals_fixture_js_1.l)('item')]: 'Loader',
                        [(0, line_totals_fixture_js_1.l)('days')]: '1',
                        [(0, line_totals_fixture_js_1.l)('daily_rate')]: '10',
                    },
                    relations: { [line_totals_fixture_js_1.PARENT]: header.readBack.recordId },
                });
                strict_1.default.equal(after.outcome, 'succeeded', JSON.stringify(after));
                strict_1.default.equal(canonical(after.readBack.values[derived_chains_fixture_js_1.LINE_NET]), '10', 'the refused rollback did not leave the chain live');
            }
            finally {
                await opened.close();
            }
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('X12 fix round 2: the kernel swap checks committed rows for a caller that supplies no check, under either swap role, and a table a rolled-back release left behind is checked', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('derived-swap', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const compiledApplication = (0, line_totals_fixture_js_1.rentalApplication)((0, derived_chains_fixture_js_1.chainPatchedAuthored)());
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'derived-swap', {
            compiledApplication,
        });
        const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 2);
        const verifierPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_activation_verifier', 1);
        const refused = (error) => error.code === 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS';
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const opened = await (0, composition_root_js_1.openCustomizeService)({
                databaseUrl,
                tenantSlug: 'derived-swap',
                compiledApplication: compiledApplication,
            });
            try {
                const service = opened.service;
                const system = await (0, composed_application_runtime_js_1.trustedContext)((await (0, composed_application_runtime_js_1.ensureScope)(pool, 'derived-swap', 'production')).system);
                // B3: a record type saved to, then rolled back, leaves its table
                // and rows behind; reintroducing it with a stored computation
                // checks that table although the live release does not store it.
                const added = await service.draft(customization_fixture_js_1.equipment, 'visualBuilder');
                strict_1.default.ok(added.status === 'drafted', JSON.stringify(added));
                await service.approve(added.patchId);
                await service.activate(added.patchId);
                const saved = await world.invoke('custom_equipment_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [`${line_totals_fixture_js_1.NS}:field.custom_equipment_name`]: 'Forklift 3',
                        [`${line_totals_fixture_js_1.NS}:field.custom_equipment_serial_number`]: 'FL-0003',
                    },
                });
                strict_1.default.equal(saved.outcome, 'succeeded', JSON.stringify(saved));
                await service.rollback();
                const reintroduced = await service.draft({
                    kind: 'changeSet',
                    patches: [
                        customization_fixture_js_1.equipment,
                        {
                            kind: 'addDerivedValue',
                            schemaVersion: 'v6',
                            entity: `${line_totals_fixture_js_1.NS}:entity.custom_equipment`,
                            value: {
                                kind: 'createOnly',
                                fieldId: `${line_totals_fixture_js_1.NS}:field.custom_equipment_serial_number`,
                            },
                        },
                    ],
                }, 'visualBuilder');
                strict_1.default.ok(reintroduced.status === 'drafted', JSON.stringify(reintroduced));
                await strict_1.default.rejects(service.approve(reintroduced.patchId), refused, 'a stored computation was admitted over rows a rolled-back release left behind');
                // B2: approved while the lines table is empty ...
                const stored = await service.draft({
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract_lines`,
                    value: { kind: 'createOnly', fieldId: (0, line_totals_fixture_js_1.l)('item') },
                }, 'visualBuilder');
                strict_1.default.ok(stored.status === 'drafted', JSON.stringify(stored));
                const approved = await service.approve(stored.patchId);
                // ... then a line is committed under the live rule.
                const header = await world.invoke('custom_rental_contract_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [(0, line_totals_fixture_js_1.h)('name')]: 'Spring hire', [(0, line_totals_fixture_js_1.h)('currency')]: 'USD' },
                });
                strict_1.default.equal(header.outcome, 'succeeded', JSON.stringify(header));
                const line = await world.invoke('custom_rental_contract_lines_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: {
                        [(0, line_totals_fixture_js_1.l)('line_number')]: '1',
                        [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator',
                        [(0, line_totals_fixture_js_1.l)('days')]: '2',
                        [(0, line_totals_fixture_js_1.l)('daily_rate')]: '10',
                    },
                    relations: { [line_totals_fixture_js_1.PARENT]: header.readBack.recordId },
                });
                strict_1.default.equal(line.outcome, 'succeeded', JSON.stringify(line));
                const live = await (0, customization_fixture_js_1.activeReleaseId)(pool, system.tenantId);
                strict_1.default.ok(live);
                // The swap's own check, on a swap client of the runtime role.
                await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, system, (client) => (0, derived_value_admission_js_1.assertNoLiveRowsUnderSwap)(client, system, live, stored.releaseId)), refused, 'the swap probe did not see the committed line');
                // The staff verifier reads no module table itself; the probe
                // answers it in every store mode (its kernel-table reads are the
                // pilot store's existing grants).
                const probed = await (0, request_context_js_1.withActivationVerifierTransaction)(verifierPool, system, (client) => client.query('SELECT north_star_internal.module_table_holds_live_rows($1, $2) AS held', [
                    (0, storage_js_1.physicalNameFor)('table', `${line_totals_fixture_js_1.NS}:entity.custom_rental_contract_lines`),
                    'archived_at',
                ]));
                strict_1.default.equal(probed.rows[0]?.held, true, 'the staff verifier role cannot see the committed line through the probe');
                // A kernel caller that supplies no check of its own (the staff
                // verifier's shape) is refused inside the swap.
                await strict_1.default.rejects(new release_activation_service_js_1.PostgresReleaseActivationService(runtimePool).activate(system, { activationAttemptId: approved.activationAttemptId }), refused, 'a kernel activation with no caller check went live over committed records');
                strict_1.default.equal(await (0, customization_fixture_js_1.activeReleaseId)(pool, system.tenantId), live, 'the refused swap moved the pointer');
            }
            finally {
                await opened.close();
            }
        }
        finally {
            await verifierPool.end();
            await runtimePool.end();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
