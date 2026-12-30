"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-167 (estimate 20 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const resolver_harness_js_1 = require("../fixtures/g2/party/resolver-harness.js");
const index_js_2 = require("../../packages/runtime/src/list-behavior/index.js");
(0, node_test_1.default)('Party executes the compiled declared-semantics contract on real PostgreSQL', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('party-walking-slice', async (runtime) => {
        const partyId = (0, node_crypto_1.randomUUID)();
        const hiddenPartyId = (0, node_crypto_1.randomUUID)();
        const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: partyId,
            values: partyValues('P-001', 'Northwind Rentals', 'secret@example.test'),
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        const createdTrust = created.trust;
        strict_1.default.ok(createdTrust);
        strict_1.default.deepEqual(created.readBack?.values, partyValues('P-001', 'Northwind Rentals', 'secret@example.test'));
        await assertLinkedTrust(runtime.adminPool, createdTrust.invocationId);
        await assertInternalEvidence(runtime.adminPool, createdTrust.changeDocumentId);
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.b, 'party_create', {
            recordId: hiddenPartyId,
            values: partyValues('P-001', 'Tenant B Hidden', ''),
        });
        for (const [recordId, number] of [
            [(0, node_crypto_1.randomUUID)(), 'P-002'],
            [(0, node_crypto_1.randomUUID)(), 'P-003'],
        ]) {
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                recordId,
                values: partyValues(number, 'Duplicate Trading', ''),
            });
        }
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: partyValues('P-004', 'Maximum Construction', ''),
        });
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: partyValues('P-005', 'P-004', ''),
        });
        const trustBeforeDuplicate = await trustCount(runtime.adminPool);
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: partyValues('p-001', 'Duplicate number', ''),
        }), (error) => assertTypedError(error, 'MODULE_UNIQUE_VIOLATION', definition_js_1.PARTY_IDS.fieldIds.number));
        strict_1.default.equal(await trustCount(runtime.adminPool), trustBeforeDuplicate + 1);
        const partyStorage = runtime.storage.entities.find((entity) => entity.entityId === definition_js_1.PARTY_IDS.entityIds.party);
        strict_1.default.ok(partyStorage);
        const uniqueNames = [
            ...partyStorage.uniqueKeys.map((unique) => unique.physicalName),
            ...partyStorage.indexes
                .filter((index) => index.indexKind === 'caseInsensitiveUnique')
                .map((index) => index.physicalName),
        ];
        strict_1.default.equal(uniqueNames.length, 2);
        for (const constraint of uniqueNames) {
            assertTypedError((0, module_runtime_interpreter_js_1.translateModuleProviderError)({ code: '23505', constraint }, runtime.storage, definition_js_1.PARTY_IDS.entityIds.party), 'MODULE_UNIQUE_VIOLATION', definition_js_1.PARTY_IDS.fieldIds.number);
        }
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.number]: 'P-MISSING-NAME',
            },
        }), (error) => assertTypedError(error, 'MODULE_REQUIRED_FIELD_MISSING', definition_js_1.PARTY_IDS.fieldIds.name));
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            unexpected: true,
            values: partyValues('P-UNKNOWN-INPUT', 'Unknown input', ''),
        }), (error) => {
            strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
            strict_1.default.equal(error.code, 'MODULE_INPUT_MALFORMED');
            strict_1.default.equal(error.subjectId, null);
            assertNoPhysicalDetails(error);
            return true;
        });
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: partyValues('P-BOUND', 'x'.repeat(241), ''),
        }), (error) => assertTypedError(error, 'MODULE_FIELD_VALUE_INVALID', definition_js_1.PARTY_IDS.fieldIds.name));
        strict_1.default.equal(await trustCount(runtime.adminPool), trustBeforeDuplicate + 4);
        const compatibilityDistinctIds = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: compatibilityDistinctIds[0],
            values: partyValues('Ｐ－１００', 'Fullwidth identifier', ''),
        });
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: compatibilityDistinctIds[1],
            values: partyValues('P-100', 'ASCII identifier', ''),
        });
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Ｐ－１００')).outcome, 'exact');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'P-100')).outcome, 'exact');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'P-001')).outcome, 'exact');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Maximum Construction'))
            .outcome, 'ambiguous');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Duplicate Trading'))
            .outcome, 'ambiguous');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'P-004')).outcome, 'ambiguous');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Maxmium Constructon'))
            .outcome, 'ambiguous');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Missing')).outcome, 'not-found');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Tenant B Hidden'))
            .outcome, 'not-found');
        const tenantAList = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_list', { limit: 100 });
        strict_1.default.equal(tenantAList.records.some((record) => record.recordId === hiddenPartyId), false);
        assertNoPhysicalDetails(tenantAList);
        const confidentialSearch = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', { text: 'secret@example.test' });
        strict_1.default.equal(confidentialSearch.records.length, 0);
        const publicSearch = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', { text: 'NORTHWIND' });
        strict_1.default.equal(publicSearch.records.some((record) => record.recordId === partyId), true);
        const trustBeforeInvalidEnum = await trustCount(runtime.adminPool);
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: partyId },
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.not-declared`,
                [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
            },
        }), (error) => assertTypedError(error, 'MODULE_ENUM_VALUE_INVALID', definition_js_1.PARTY_IDS.fieldIds.roleKind));
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: partyId },
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.not-declared`,
            },
        }), (error) => assertTypedError(error, 'MODULE_ENUM_VALUE_INVALID', definition_js_1.PARTY_IDS.fieldIds.roleStatus));
        strict_1.default.equal(await trustCount(runtime.adminPool), trustBeforeInvalidEnum + 2);
        await assertProviderRejectsInvalidEnum(runtime.adminPool, runtime.storage, partyId);
        const racingPartyId = (0, node_crypto_1.randomUUID)();
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: racingPartyId,
            values: partyValues('P-RACE', 'Archive race', ''),
        });
        const racingRoleId = (0, node_crypto_1.randomUUID)();
        const archiveCreateRace = await Promise.allSettled([
            (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_archive', {
                expectedRevision: 1,
                recordId: racingPartyId,
            }),
            (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                recordId: racingRoleId,
                relations: {
                    [definition_js_1.PARTY_IDS.relationIds.roleParty]: racingPartyId,
                },
                values: {
                    [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                    [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                },
            }),
        ]);
        strict_1.default.equal(archiveCreateRace.filter((result) => result.status === 'fulfilled')
            .length, 1);
        const rejectedRace = archiveCreateRace.find((result) => result.status === 'rejected');
        strict_1.default.ok(rejectedRace);
        strict_1.default.ok(rejectedRace.reason instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
        strict_1.default.ok(['MODULE_ARCHIVE_RESTRICTED', 'MODULE_RELATION_VIOLATION'].includes(rejectedRace.reason.code));
        strict_1.default.equal(rejectedRace.reason.subjectId, definition_js_1.PARTY_IDS.relationIds.roleParty);
        assertNoPhysicalDetails(rejectedRace.reason);
        if (archiveCreateRace[1]?.status === 'fulfilled') {
            const archivedRacingRole = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_archive', { expectedRevision: 1, recordId: racingRoleId });
            strict_1.default.equal(archivedRacingRole.readBack?.archived, true);
        }
        const supplierRoleId = (0, node_crypto_1.randomUUID)();
        const customerRoleId = (0, node_crypto_1.randomUUID)();
        for (const [recordId, role] of [
            [supplierRoleId, `${definition_js_1.PARTY_IDS.namespace}:option.supplier`],
            [customerRoleId, `${definition_js_1.PARTY_IDS.namespace}:option.customer`],
        ]) {
            const roleCreated = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                recordId,
                relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: partyId },
                values: {
                    [definition_js_1.PARTY_IDS.fieldIds.roleKind]: role,
                    [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                },
            });
            strict_1.default.equal(roleCreated.outcome, 'succeeded');
            strict_1.default.ok(roleCreated.trust);
        }
        const roleList = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', { limit: 100 });
        strict_1.default.equal(roleList.records.length, 2);
        const updatedRole = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_update', {
            expectedRevision: 1,
            patch: {
                [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.inactive`,
            },
            recordId: supplierRoleId,
        });
        strict_1.default.equal(updatedRole.readBack?.revision, 2);
        const archivedRole = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_archive', { expectedRevision: 2, recordId: supplierRoleId });
        strict_1.default.equal(archivedRole.readBack?.archived, true);
        strict_1.default.equal((await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_list', {
            limit: 100,
        })).records.length, 1);
        const restoredRole = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_restore', { expectedRevision: 3, recordId: supplierRoleId });
        strict_1.default.equal(restoredRole.readBack?.archived, false);
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_archive', {
            expectedRevision: 1,
            recordId: partyId,
        }), (error) => assertTypedError(error, 'MODULE_ARCHIVE_RESTRICTED', definition_js_1.PARTY_IDS.relationIds.roleParty));
        const trustBeforeCrossTenant = await trustCount(runtime.adminPool);
        for (const targetId of [hiddenPartyId, (0, node_crypto_1.randomUUID)()]) {
            await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: targetId },
                values: {
                    [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                    [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                },
            }), (error) => {
                strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
                strict_1.default.equal(error.code, 'MODULE_RELATION_TARGET_NOT_FOUND');
                strict_1.default.equal(error.message, 'relation target was not found');
                return true;
            });
        }
        strict_1.default.equal(await trustCount(runtime.adminPool), trustBeforeCrossTenant + 2);
        await assertProviderRejectsCrossTenantRelation(runtime.adminPool, runtime.storage, hiddenPartyId);
        const updated = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_update', {
            expectedRevision: 1,
            patch: {
                [definition_js_1.PARTY_IDS.fieldIds.name]: 'Northwind Equipment',
            },
            recordId: partyId,
        });
        strict_1.default.equal(updated.readBack?.revision, 2);
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_archive', {
            expectedRevision: 4,
            recordId: supplierRoleId,
        });
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_archive', {
            expectedRevision: 1,
            recordId: customerRoleId,
        });
        const archived = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_archive', { expectedRevision: 2, recordId: partyId });
        strict_1.default.equal(archived.readBack?.archived, true);
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: partyId },
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
            },
        }), (error) => assertTypedError(error, 'MODULE_RELATION_VIOLATION', definition_js_1.PARTY_IDS.relationIds.roleParty));
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_restore', {
            expectedRevision: 5,
            recordId: supplierRoleId,
        }), (error) => assertTypedError(error, 'MODULE_RELATION_VIOLATION', definition_js_1.PARTY_IDS.relationIds.roleParty));
        strict_1.default.equal((await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_get', {
            recordId: partyId,
        })).outcome, 'not-found');
        strict_1.default.equal((await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_get', {
            includeArchived: true,
            recordId: partyId,
        })).outcome, 'exact');
        await strict_1.default.rejects((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_restore', {
            expectedRevision: 2,
            recordId: partyId,
        }), /revision does not match expectedRevision/i);
        const restored = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_restore', { expectedRevision: 3, recordId: partyId });
        strict_1.default.equal(restored.readBack?.archived, false);
        strict_1.default.equal((await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_restore', { expectedRevision: 5, recordId: supplierRoleId })).readBack?.archived, false);
        const queryDto = (await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_get', {
            recordId: partyId,
        })).records[0];
        strict_1.default.deepEqual(queryDto, restored.readBack);
        const roleSearch = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_search', { text: 'supplier' });
        strict_1.default.equal(roleSearch.outcome, 'exact');
        strict_1.default.equal(roleSearch.records.some((record) => record.recordId === supplierRoleId), true, 'party-role search returns the role through its searchable role-kind authority');
        const agent = (0, compiler_js_1.projectionPayload)(runtime.compiled, index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery);
        strict_1.default.equal(agent.queries.some((query) => query.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_get`), true);
        const agentDto = (await runtime.queryGateway.invoke(runtime.views.a, {
            arguments: { recordId: partyId },
            queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_get`,
            schemaVersion: 'northstar.semantic-query-request/v1',
        })).records[0];
        strict_1.default.deepEqual(agentDto, queryDto);
        const verificationPlan = (0, compiler_js_1.projectionPayload)(runtime.compiled, index_js_1.PROJECTION_FAMILY_IDS.verificationPlan);
        strict_1.default.deepEqual(new Set(verificationPlan.scenarios.map((scenario) => scenario.kind)), new Set([
            'archiveRestrict',
            'declaredEvidence',
            'enumReject',
            'resolverAuthority',
            'searchableExclusion',
            'typedErrorSurface',
            'uniquenessFold',
        ]));
        // The harness compiles Party without Sales master data, so the address
        // book SALES-PARITY adds (`salesMasterData`) is not among its entities.
        for (const entityId of [
            definition_js_1.PARTY_IDS.entityIds.party,
            definition_js_1.PARTY_IDS.entityIds.role,
        ]) {
            strict_1.default.deepEqual(verificationPlan.scenarios
                .filter((scenario) => scenario.kind === 'declaredEvidence' &&
                scenario.entityId === entityId)
                .map((scenario) => scenario.evidenceKind)
                .sort(), [
                'agent',
                'migration',
                'provider',
                'recovery',
                'structure',
                'userInterface',
            ]);
        }
        const verificationBinding = (0, release_verification_service_js_1.releaseVerificationBinding)(runtime.compiled);
        const executedResults = await (0, index_js_1.executeVerificationPlan)(verificationPlan, {
            artifactClosureDigest: verificationBinding.artifactClosureDigest,
            providerRunId: 'party-walking-slice',
            releaseRoot: verificationBinding.releaseRoot,
            verificationPlanArtifactRoot: verificationBinding.verificationPlanArtifactRoot,
            verificationPlanSemanticDigest: verificationBinding.verificationPlanSemanticDigest,
        }, async (scenario) => {
            const party = scenario.entityId === definition_js_1.PARTY_IDS.entityIds.party;
            const localEntity = party ? 'party' : 'party_role';
            const scenarioRecordId = party ? partyId : supplierRoleId;
            if (scenario.kind === 'declaredEvidence') {
                if (scenario.evidenceKind === 'recovery') {
                    const recoveryRecordId = (0, node_crypto_1.randomUUID)();
                    if (party) {
                        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                            recordId: recoveryRecordId,
                            values: partyValues(`R-${recoveryRecordId}`, 'Recovery probe', ''),
                        });
                    }
                    else {
                        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                            recordId: recoveryRecordId,
                            relations: {
                                [definition_js_1.PARTY_IDS.relationIds.roleParty]: partyId,
                            },
                            values: {
                                [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                                [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                            },
                        });
                    }
                    await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, `${localEntity}_archive`, { expectedRevision: 1, recordId: recoveryRecordId });
                    const restored = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, `${localEntity}_restore`, { expectedRevision: 2, recordId: recoveryRecordId });
                    strict_1.default.equal(restored.readBack?.archived, false);
                    return { positiveProbe: restored };
                }
                const invocation = scenario.invocation;
                const result = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, invocation.query.targetId.split(':query.')[1], { recordId: scenarioRecordId });
                strict_1.default.equal(result.outcome, 'exact');
                return { positiveProbe: result };
            }
            if (scenario.kind === 'searchableExclusion') {
                const excludedValue = new Map([
                    [definition_js_1.PARTY_IDS.fieldIds.contactSummary, 'secret@example.test'],
                    [
                        definition_js_1.PARTY_IDS.fieldIds.roleKind,
                        `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                    ],
                    [
                        definition_js_1.PARTY_IDS.fieldIds.roleStatus,
                        `${definition_js_1.PARTY_IDS.namespace}:option.inactive`,
                    ],
                ]).get(scenario.subjectId);
                strict_1.default.ok(excludedValue);
                const excluded = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, `${localEntity}_search`, { text: excludedValue });
                strict_1.default.equal(excluded.records.length, 0);
                const included = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', { text: 'NORTHWIND EQUIPMENT' });
                strict_1.default.equal(included.records.length, 1);
                return { negativeProbe: excluded, positiveProbe: included };
            }
            if (scenario.kind === 'enumReject') {
                const current = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_role_get', { recordId: supplierRoleId });
                const invalid = await rejectedTypedError((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_update', {
                    expectedRevision: current.records[0].revision,
                    patch: {
                        [scenario.subjectId]: `${definition_js_1.PARTY_IDS.namespace}:option.not-declared`,
                    },
                    recordId: supplierRoleId,
                }), 'MODULE_ENUM_VALUE_INVALID', scenario.subjectId);
                const accepted = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_update', {
                    expectedRevision: current.records[0].revision,
                    patch: {
                        [scenario.subjectId]: scenario.subjectId === definition_js_1.PARTY_IDS.fieldIds.roleKind
                            ? `${definition_js_1.PARTY_IDS.namespace}:option.supplier`
                            : `${definition_js_1.PARTY_IDS.namespace}:option.inactive`,
                    },
                    recordId: supplierRoleId,
                });
                return { negativeProbe: invalid, positiveProbe: accepted };
            }
            if (scenario.kind === 'resolverAuthority') {
                const current = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, `${localEntity}_get`, { recordId: scenarioRecordId });
                const text = party
                    ? 'P-001'
                    : String(current.records[0]?.values[definition_js_1.PARTY_IDS.fieldIds.roleKind]);
                const resolved = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, `${localEntity}_resolve`, { text });
                strict_1.default.equal(resolved.outcome, party ? 'exact' : 'ambiguous');
                const missing = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, `${localEntity}_resolve`, { text: `missing-${(0, node_crypto_1.randomUUID)()}` });
                strict_1.default.equal(missing.outcome, 'not-found');
                return { negativeProbe: missing, positiveProbe: resolved };
            }
            if (scenario.kind === 'typedErrorSurface') {
                const read = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, `${localEntity}_get`, { recordId: scenarioRecordId });
                const rejected = party
                    ? await rejectedTypedError((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        values: partyValues('p-001', 'Typed duplicate', ''),
                    }), 'MODULE_UNIQUE_VIOLATION', definition_js_1.PARTY_IDS.fieldIds.number)
                    : await rejectedTypedError((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        relations: {
                            [definition_js_1.PARTY_IDS.relationIds.roleParty]: (0, node_crypto_1.randomUUID)(),
                        },
                        values: {
                            [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                            [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                        },
                    }), 'MODULE_RELATION_TARGET_NOT_FOUND', definition_js_1.PARTY_IDS.relationIds.roleParty);
                return { negativeProbe: rejected, positiveProbe: read };
            }
            if (scenario.kind === 'archiveRestrict') {
                const parentId = (0, node_crypto_1.randomUUID)();
                const dependentId = (0, node_crypto_1.randomUUID)();
                await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                    recordId: parentId,
                    values: partyValues(`R-${parentId}`, 'Restrict parent', ''),
                });
                await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                    recordId: dependentId,
                    relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: parentId },
                    values: {
                        [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                        [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                    },
                });
                const rejected = await rejectedTypedError((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_archive', {
                    expectedRevision: 1,
                    recordId: parentId,
                }), 'MODULE_ARCHIVE_RESTRICTED', scenario.subjectId);
                const accepted = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_archive', { expectedRevision: 1, recordId: dependentId });
                return { negativeProbe: rejected, positiveProbe: accepted };
            }
            const uniqueId = (0, node_crypto_1.randomUUID)();
            const uniqueValue = `V-${uniqueId}`;
            const accepted = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                recordId: uniqueId,
                values: partyValues(uniqueValue, 'Fold probe', ''),
            });
            const rejected = await rejectedTypedError((0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: partyValues(uniqueValue.toLowerCase(), 'Fold duplicate', ''),
            }), 'MODULE_UNIQUE_VIOLATION', scenario.subjectId);
            return { negativeProbe: rejected, positiveProbe: accepted };
        });
        strict_1.default.deepEqual((0, index_js_1.validateExecutedVerificationPlan)(verificationPlan, executedResults), { diagnostics: [], status: 'passed' });
    });
});
function partyValues(number, name, contactSummary) {
    return {
        [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: contactSummary,
        [definition_js_1.PARTY_IDS.fieldIds.name]: name,
        [definition_js_1.PARTY_IDS.fieldIds.number]: number,
    };
}
async function trustCount(pool) {
    const result = await pool.query('SELECT count(*) AS count FROM platform.trust_action_invocations');
    return Number(result.rows[0]?.count ?? 0);
}
async function assertLinkedTrust(pool, invocationId) {
    const result = await pool.query(`SELECT count(*) AS count
       FROM platform.trust_action_invocations AS invocation
       JOIN platform.trust_business_change_documents AS change
         ON change.tenant_id = invocation.tenant_id
        AND change.environment_id = invocation.environment_id
        AND change.invocation_id = invocation.invocation_id
       JOIN platform.trust_domain_events AS event
         ON event.tenant_id = invocation.tenant_id
        AND event.environment_id = invocation.environment_id
        AND event.invocation_id = invocation.invocation_id
       JOIN platform.trust_outbox AS outbox
         ON outbox.tenant_id = invocation.tenant_id
        AND outbox.environment_id = invocation.environment_id
        AND outbox.invocation_id = invocation.invocation_id
      WHERE invocation.invocation_id = $1`, [invocationId]);
    strict_1.default.equal(result.rows[0]?.count, '1');
}
async function assertInternalEvidence(pool, changeDocumentId) {
    const result = await pool.query(`SELECT changes
       FROM platform.trust_business_change_documents
      WHERE change_document_id = $1`, [changeDocumentId]);
    const serialized = JSON.stringify(result.rows[0]?.changes);
    strict_1.default.match(serialized, /Northwind Rentals/);
    strict_1.default.match(serialized, /secret@example\.test/);
    strict_1.default.match(serialized, /P-001/);
    strict_1.default.match(serialized, /INTERNAL/);
    strict_1.default.doesNotMatch(serialized, /REDACTED|SENSITIVE|SECRET/);
}
async function assertProviderRejectsCrossTenantRelation(pool, storage, hiddenPartyId) {
    const role = storage.entities.find((entity) => entity.entityId === definition_js_1.PARTY_IDS.entityIds.role);
    const relation = storage.relations.find((entry) => entry.relationId === definition_js_1.PARTY_IDS.relationIds.roleParty);
    strict_1.default.ok(role);
    strict_1.default.ok(relation);
    const roleKind = role.columns.find((column) => column.canonicalFieldId === definition_js_1.PARTY_IDS.fieldIds.roleKind);
    const roleStatus = role.columns.find((column) => column.canonicalFieldId === definition_js_1.PARTY_IDS.fieldIds.roleStatus);
    strict_1.default.ok(roleKind);
    strict_1.default.ok(roleStatus);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`, [runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId]);
        let providerError;
        try {
            await client.query(`INSERT INTO north_star_module.${quoted(role.physicalTableName)}
          (tenant_id, environment_id, ${quoted(role.recordIdentity.column)},
           ${quoted(roleKind.physicalName)}, ${quoted(roleStatus.physicalName)},
           ${quoted(relation.relationColumn.physicalName)})
         VALUES ($1,$2,$3,$4,$5,$6)`, [
                runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId,
                runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId,
                (0, node_crypto_1.randomUUID)(),
                `${definition_js_1.PARTY_IDS.namespace}:option.supplier`,
                `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                hiddenPartyId,
            ]);
            strict_1.default.fail('cross-tenant relation insert unexpectedly succeeded');
        }
        catch (error) {
            providerError = error;
        }
        assertTypedError((0, module_runtime_interpreter_js_1.translateModuleProviderError)(providerError, storage, definition_js_1.PARTY_IDS.entityIds.role), 'MODULE_RELATION_VIOLATION', definition_js_1.PARTY_IDS.relationIds.roleParty);
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
}
async function assertProviderRejectsInvalidEnum(pool, storage, partyId) {
    const role = storage.entities.find((entity) => entity.entityId === definition_js_1.PARTY_IDS.entityIds.role);
    const relation = storage.relations.find((entry) => entry.relationId === definition_js_1.PARTY_IDS.relationIds.roleParty);
    strict_1.default.ok(role);
    strict_1.default.ok(relation);
    const roleKind = role.columns.find((column) => column.canonicalFieldId === definition_js_1.PARTY_IDS.fieldIds.roleKind);
    const roleStatus = role.columns.find((column) => column.canonicalFieldId === definition_js_1.PARTY_IDS.fieldIds.roleStatus);
    strict_1.default.ok(roleKind);
    strict_1.default.ok(roleStatus);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`, [runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId]);
        await strict_1.default.rejects(client.query(`INSERT INTO north_star_module.${quoted(role.physicalTableName)}
          (tenant_id, environment_id, ${quoted(role.recordIdentity.column)},
           ${quoted(roleKind.physicalName)}, ${quoted(roleStatus.physicalName)},
           ${quoted(relation.relationColumn.physicalName)})
         VALUES ($1,$2,$3,$4,$5,$6)`, [
            runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId,
            runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId,
            (0, node_crypto_1.randomUUID)(),
            `${definition_js_1.PARTY_IDS.namespace}:option.not-declared`,
            `${definition_js_1.PARTY_IDS.namespace}:option.active`,
            partyId,
        ]), /check constraint/i);
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
}
function quoted(value) {
    return `"${value.replaceAll('"', '""')}"`;
}
function assertNoPhysicalDetails(value) {
    strict_1.default.doesNotMatch(JSON.stringify(value), /north_star_module|nsm_[ctik]_|storageClass/);
}
function assertTypedError(error, code, subjectId) {
    strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
    strict_1.default.equal(error.code, code);
    strict_1.default.equal(error.subjectId, subjectId);
    assertNoPhysicalDetails({
        code: error.code,
        message: error.message,
        subjectId: error.subjectId,
    });
    return true;
}
async function rejectedTypedError(promise, code, subjectId) {
    try {
        await promise;
    }
    catch (error) {
        assertTypedError(error, code, subjectId);
        return { code, subjectId };
    }
    strict_1.default.fail(`expected ${code}`);
}
/**
 * RAIN WORKSPACE INTERACTION COMPLETION, milestone A. A related-record filter
 * (parties with an active customer role) narrows the list in SQL before the
 * count and the page window, so a page is a page of the eligible set; search
 * stays inside it, the cursor is bound to it, and tenant scope still applies.
 */
(0, node_test_1.default)('a related-record filter narrows the Party list before its count and page window', async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('party-related-filter', async (runtime) => {
        const ns = definition_js_1.PARTY_IDS.namespace;
        const party = async (number, name) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                recordId,
                values: partyValues(number, name, ''),
            });
            return recordId;
        };
        const role = (partyId, kind, status = 'active') => (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: partyId },
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${ns}:option.${kind}`,
                [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${ns}:option.${status}`,
            },
        });
        const customers = [];
        for (let index = 1; index <= 25; index++) {
            const id = await party(`C-${index}`, `Customer ${index}`);
            await role(id, 'customer');
            customers.push(id);
        }
        // A dual-role party is a legitimate customer.
        await role(customers[0], 'supplier');
        for (let index = 1; index <= 5; index++)
            await role(await party(`S-${index}`, `Supplier ${index}`), 'supplier');
        for (let index = 1; index <= 3; index++)
            await role(await party(`I-${index}`, `Inactive ${index}`), 'customer', 'inactive');
        for (let index = 1; index <= 4; index++)
            await party(`N-${index}`, `No role ${index}`);
        const eligibility = (kind) => ({
            queryId: `${ns}:query.party_role_list`,
            relationId: definition_js_1.PARTY_IDS.relationIds.roleParty,
            fieldFilters: [
                { fieldId: definition_js_1.PARTY_IDS.fieldIds.roleKind, value: `${ns}:option.${kind}` },
                {
                    fieldId: definition_js_1.PARTY_IDS.fieldIds.roleStatus,
                    value: `${ns}:option.active`,
                },
            ],
        });
        const list = (view, cursor, search = '', kind = 'customer') => (0, runtime_harness_js_1.invokePartyQuery)(runtime, view, 'party_list', {
            includeArchived: false,
            list: {
                schemaVersion: index_js_2.SHARED_LIST_QUERY_VERSION,
                cursor,
                pageSize: 20,
                search,
                matchMode: 'substring',
                sort: [],
                relationLabels: [],
                relatedFilter: eligibility(kind),
            },
        });
        const first = await list(runtime.views.a, null);
        strict_1.default.equal(first.listCoverage?.totalCount, 25);
        strict_1.default.equal(first.records.length, 20);
        strict_1.default.equal(first.listCoverage?.hasMore, true);
        strict_1.default.deepEqual(first.listCoverage?.relatedFilter, eligibility('customer'));
        const second = await list(runtime.views.a, first.listCoverage.nextCursor);
        strict_1.default.equal(second.records.length, 5);
        strict_1.default.equal(second.listCoverage?.hasMore, false);
        strict_1.default.deepEqual([...first.records, ...second.records]
            .map((record) => record.recordId)
            .sort(), [...customers].sort());
        // Search runs inside the eligible set only.
        const searched = await list(runtime.views.a, null, 'Customer 1');
        strict_1.default.equal(searched.listCoverage?.totalCount, 11);
        // The other kind: five suppliers plus the dual-role customer.
        strict_1.default.equal((await list(runtime.views.a, null, '', 'supplier')).listCoverage
            ?.totalCount, 6);
        // A cursor minted for customers is not a window over suppliers.
        await strict_1.default.rejects(list(runtime.views.a, first.listCoverage.nextCursor, '', 'supplier'), /cursor/u);
        // Another tenant sees none of these parties.
        strict_1.default.equal((await list(runtime.views.b, null)).listCoverage?.totalCount, 0);
    });
});
