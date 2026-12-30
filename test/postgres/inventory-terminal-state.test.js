"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-inventory
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const empty_application_definition_js_1 = require("../../apps/web/scripts/empty-application-definition.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const index_js_3 = require("../../packages/domain/src/inventory/index.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const assert_composed_inventory_js_1 = require("../helpers/assert-composed-inventory.js");
const postgres_js_1 = require("../helpers/postgres.js");
const migrations = (0, node_path_1.resolve)('db/migrations');
const tenantId = 'aa100000-0000-4000-8000-000000000001';
const environmentId = 'aa200000-0000-4000-8000-000000000002';
const principalId = 'aa300000-0000-4000-8000-000000000003';
const legalEntityId = 'aa400000-0000-4000-8000-000000000004';
const itemId = 'aa500000-0000-4000-8000-000000000005';
const locationId = 'aa600000-0000-4000-8000-000000000006';
const transactionId = 'aa700000-0000-4000-8000-000000000007';
const transactionLineId = 'aa800000-0000-4000-8000-000000000008';
const postedTransactionId = 'aa900000-0000-4000-8000-000000000009';
const reversedTransactionId = 'aaa00000-0000-4000-8000-00000000000a';
const postedTransactionLineId = 'aab00000-0000-4000-8000-00000000000b';
const postedParentTransactionId = 'aac00000-0000-4000-8000-00000000000c';
(0, node_test_1.default)('draft transaction and terminal stock-count evidence is enforced by the real gateway and PostgreSQL interpreter', async () => {
    const definition = inventoryApplicationDefinition();
    const emptyDefinition = (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition);
    const empty = mustCompile(moduleInput(emptyDefinition));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const storage = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const stockCount = requiredEntity(storage, 'stock_count');
    const stockCountLine = requiredEntity(storage, 'stock_count_line');
    const transaction = requiredEntity(storage, 'inventory_transaction');
    const transactionLine = requiredEntity(storage, 'inventory_transaction_line');
    const item = requiredEntity(storage, 'item');
    const location = requiredEntity(storage, 'location');
    const legalEntity = storage.entities.find((entity) => entity.legalEntityMaster !== undefined);
    strict_1.default.ok(legalEntity?.legalEntityMaster);
    const postedSessionId = 'ab100000-0000-4000-8000-000000000001';
    const countingSessionId = 'ab200000-0000-4000-8000-000000000002';
    const reviewedSessionId = 'ab300000-0000-4000-8000-000000000003';
    const correctionSessionId = 'ab400000-0000-4000-8000-000000000004';
    const postedLineId = 'ab500000-0000-4000-8000-000000000005';
    const archivedPostedLineId = 'ab600000-0000-4000-8000-000000000006';
    await (0, postgres_js_1.withEphemeralPostgres)('inventory-terminal-state', async ({ connection, pool }) => {
        await migrateAndProvision(pool, compiled.releaseRoot);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 4,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = await trustedContext();
            const releases = await persistSequence(runtimePool, context, [
                [empty, emptyDefinition],
                [compiled, definition],
            ]);
            await setPointer(pool, releases[0]);
            await grantExecutorAuthority(pool);
            const prepared = await new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool).prepare({
                context,
                expiresAt: '2099-01-01T00:00:00.000Z',
                generationId: (0, node_crypto_1.randomUUID)(),
                initiatedBy: principalId,
                preparationId: (0, node_crypto_1.randomUUID)(),
                targetReleaseId: releases[1],
            });
            strict_1.default.equal(prepared.schemaState, 'APPLIED');
            // WRITE-FENCE-1: a business write refuses under a release that is not
            // live, so the candidate is made live once its storage is applied.
            await setPointer(pool, releases[1]);
            await seedLegalEntityMaster(pool, legalEntity);
            await insertRecord(pool, storage, item, itemId, null, {}, {});
            await insertRecord(pool, storage, location, locationId, null, {}, {});
            await insertRecord(pool, storage, transaction, transactionId, legalEntityId, {
                [fieldId('inventory_transaction_state')]: optionId('inventory_transaction_state_draft'),
            }, {});
            await insertRecord(pool, storage, transactionLine, transactionLineId, legalEntityId, {
                [fieldId('inventory_transaction_line_item_id')]: itemId,
            }, {
                [relationId('inventory_transaction_line_transaction')]: transactionId,
            });
            await insertRecord(pool, storage, transaction, postedTransactionId, legalEntityId, {
                [fieldId('inventory_transaction_number')]: 'POSTED-TRANSACTION',
                [fieldId('inventory_transaction_state')]: optionId('inventory_transaction_state_posted'),
            }, {});
            await insertRecord(pool, storage, transaction, postedParentTransactionId, legalEntityId, {
                [fieldId('inventory_transaction_number')]: 'POSTED-PARENT',
                [fieldId('inventory_transaction_state')]: optionId('inventory_transaction_state_posted'),
            }, {});
            await insertRecord(pool, storage, transactionLine, postedTransactionLineId, legalEntityId, {
                [fieldId('inventory_transaction_line_item_id')]: itemId,
            }, {
                [relationId('inventory_transaction_line_transaction')]: postedParentTransactionId,
            });
            await insertRecord(pool, storage, transaction, reversedTransactionId, legalEntityId, {
                [fieldId('inventory_transaction_number')]: 'REVERSED-TRANSACTION',
                [fieldId('inventory_transaction_state')]: optionId('inventory_transaction_state_reversed'),
            }, {});
            await seedStockCount(pool, storage, stockCount, postedSessionId, 'POSTED-1', 'posted', null);
            await seedStockCount(pool, storage, stockCount, countingSessionId, 'COUNTING-1', 'counting', null);
            await seedStockCount(pool, storage, stockCount, reviewedSessionId, 'REVIEWED-1', 'reviewed', null);
            await seedStockCount(pool, storage, stockCount, correctionSessionId, 'CORRECTION-1', 'counting', postedSessionId);
            await seedStockCountLine(pool, storage, stockCountLine, postedLineId, postedSessionId, 1);
            await seedStockCountLine(pool, storage, stockCountLine, archivedPostedLineId, postedSessionId, 2);
            await pool.query(`UPDATE north_star_module.${quoted(stockCountLine.physicalTableName)}
              SET ${quoted(stockCountLine.archive.archivedAtColumn)} = '2026-07-30T00:00:00.000Z'
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${quoted(stockCountLine.recordIdentity.column)} = $3`, [tenantId, environmentId, archivedPostedLineId]);
            const policy = new AllowPolicy();
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
            const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, interpreter, mediation);
            const pointer = await activePointer(pool);
            const view = await issuedCandidateView(compiled, releases[1], pointer, policy);
            // T1: a draft candidate is admitted. Both non-draft options are then
            // refused so this control distinguishes `equals draft` from the weaker
            // `not equals posted`, which would silently admit a reversed source.
            const admittedTransactionId = (0, node_crypto_1.randomUUID)();
            const draftCreate = await invokeOperation(gateway, mediation, view, 'inventory_transaction_create', {
                legalEntityId,
                recordId: admittedTransactionId,
                relations: {},
                values: requiredOperationValues(transaction, {
                    [fieldId('inventory_transaction_state')]: optionId('inventory_transaction_state_draft'),
                }),
            });
            strict_1.default.equal(draftCreate.outcome, 'succeeded');
            strict_1.default.equal(draftCreate.readBack?.revision, 1);
            strict_1.default.equal(draftCreate.readBack?.values[fieldId('inventory_transaction_state')], optionId('inventory_transaction_state_draft'));
            for (const terminalState of ['posted', 'reversed']) {
                await assertOperationRefused(invokeOperation(gateway, mediation, view, 'inventory_transaction_create', {
                    legalEntityId,
                    recordId: (0, node_crypto_1.randomUUID)(),
                    relations: {},
                    values: requiredOperationValues(transaction, {
                        [fieldId('inventory_transaction_state')]: optionId(`inventory_transaction_state_${terminalState}`),
                    }),
                }));
            }
            // T2: an ordinary draft-to-draft update succeeds, while both terminal
            // projected images refuse. The second refusal is the non-vacuity twin
            // that rules out a merely `not posted` predicate.
            const draftUpdate = await invokeOperation(gateway, mediation, view, 'inventory_transaction_update', {
                expectedRevision: 1,
                // The number is the server's (INVENTORY-PARITY), so the ordinary
                // edit is the narrative.
                patch: {
                    [fieldId('inventory_transaction_reason_narrative')]: 'DRAFT-REWRITE',
                },
                recordId: transactionId,
            });
            strict_1.default.equal(draftUpdate.outcome, 'succeeded');
            strict_1.default.equal(draftUpdate.readBack?.revision, 2);
            for (const terminalState of ['posted', 'reversed']) {
                await assertOperationRefused(invokeOperation(gateway, mediation, view, 'inventory_transaction_update', {
                    expectedRevision: 2,
                    patch: {
                        [fieldId('inventory_transaction_state')]: optionId(`inventory_transaction_state_${terminalState}`),
                    },
                    recordId: transactionId,
                }));
            }
            // T3: archive and restore are visibility lifecycle operations, not
            // draft mutation. They remain admitted for a posted source and preserve
            // its state. Applying the transaction predicate to all four generic
            // operations would make this admission twin red.
            const postedArchive = await invokeOperation(gateway, mediation, view, 'inventory_transaction_archive', { expectedRevision: 1, recordId: postedTransactionId });
            strict_1.default.equal(postedArchive.outcome, 'succeeded');
            strict_1.default.equal(postedArchive.readBack?.archived, true);
            strict_1.default.equal(postedArchive.readBack?.revision, 2);
            strict_1.default.equal(postedArchive.readBack?.values[fieldId('inventory_transaction_state')], optionId('inventory_transaction_state_posted'));
            const postedRestore = await invokeOperation(gateway, mediation, view, 'inventory_transaction_restore', { expectedRevision: 2, recordId: postedTransactionId });
            strict_1.default.equal(postedRestore.outcome, 'succeeded');
            strict_1.default.equal(postedRestore.readBack?.archived, false);
            strict_1.default.equal(postedRestore.readBack?.revision, 3);
            strict_1.default.equal(postedRestore.readBack?.values[fieldId('inventory_transaction_state')], optionId('inventory_transaction_state_posted'));
            // T4: prior-image evaluation refuses attempts to turn either terminal
            // state back into a draft. The projected image is deliberately valid,
            // so removing the prior-image check makes these controls go green for
            // the wrong tree and then fail here.
            for (const [recordId, expectedRevision] of [
                [postedTransactionId, 3],
                [reversedTransactionId, 1],
            ]) {
                await assertOperationRefused(invokeOperation(gateway, mediation, view, 'inventory_transaction_update', {
                    expectedRevision,
                    patch: {
                        [fieldId('inventory_transaction_state')]: optionId('inventory_transaction_state_draft'),
                    },
                    recordId,
                }));
            }
            // T5: transaction lines are parentScopedChild. ADR-0034 resolves the
            // target transaction's UPDATE predicate for every child mutation, so a
            // draft parent's line remains writable and a posted parent's line does
            // not. This is an inherited effect of the transaction guard, not a
            // second predicate authored on the line operations.
            const draftLineUpdate = await invokeOperation(gateway, mediation, view, 'inventory_transaction_line_update', {
                expectedRevision: 1,
                patch: {
                    [fieldId('inventory_transaction_line_quantity')]: '2',
                },
                recordId: transactionLineId,
            });
            strict_1.default.equal(draftLineUpdate.outcome, 'succeeded');
            strict_1.default.equal(draftLineUpdate.readBack?.revision, 2);
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'inventory_transaction_line_update', {
                expectedRevision: 1,
                patch: {
                    [fieldId('inventory_transaction_line_quantity')]: '2',
                },
                recordId: postedTransactionLineId,
            }));
            const draftLineCreate = await invokeOperation(gateway, mediation, view, 'inventory_transaction_line_create', {
                legalEntityId,
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {
                    [relationId('inventory_transaction_line_transaction')]: transactionId,
                },
                values: requiredOperationValues(transactionLine, {
                    [fieldId('inventory_transaction_line_item_id')]: itemId,
                    [fieldId('inventory_transaction_line_line_number')]: '2',
                }),
            });
            strict_1.default.equal(draftLineCreate.outcome, 'succeeded');
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'inventory_transaction_line_create', {
                legalEntityId,
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {
                    [relationId('inventory_transaction_line_transaction')]: postedParentTransactionId,
                },
                values: requiredOperationValues(transactionLine, {
                    [fieldId('inventory_transaction_line_item_id')]: itemId,
                    [fieldId('inventory_transaction_line_line_number')]: '2',
                }),
            }));
            // C1: prior-image evaluation refuses a generic update of posted
            // evidence. The patch un-posts the session deliberately, so the
            // PROJECTED image satisfies not(equals posted) and ONLY the prior-image
            // check can refuse it. Patching an unrelated field instead would leave
            // the projected image posted, and the control would stay red even if
            // prior-image evaluation were removed entirely -- red for the wrong
            // reason, which is what this control was sent back for.
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_update', {
                expectedRevision: 1,
                patch: {
                    [fieldId('stock_count_reason_narrative')]: 'POSTED-REWRITE',
                    [fieldId('stock_count_state')]: optionId('stock_count_state_draft'),
                },
                recordId: postedSessionId,
            }));
            // C2: the identical operation on counting evidence succeeds.
            const countingUpdate = await invokeOperation(gateway, mediation, view, 'stock_count_update', {
                expectedRevision: 1,
                patch: {
                    [fieldId('stock_count_reason_narrative')]: 'COUNTING-REWRITE',
                },
                recordId: countingSessionId,
            });
            strict_1.default.equal(countingUpdate.outcome, 'succeeded');
            strict_1.default.equal(countingUpdate.readBack?.revision, 2);
            // C3: projected and candidate images cannot forge posted state.
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_update', {
                expectedRevision: 1,
                patch: {
                    [fieldId('stock_count_state')]: optionId('stock_count_state_posted'),
                },
                recordId: reviewedSessionId,
            }));
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_create', {
                legalEntityId,
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: requiredOperationValues(stockCount, {
                    [fieldId('stock_count_location_id')]: locationId,
                    [fieldId('stock_count_state')]: optionId('stock_count_state_posted'),
                }),
            }));
            // C4: archive/restore paths evaluate terminal state too.
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_archive', {
                expectedRevision: 1,
                recordId: postedSessionId,
            }));
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_line_restore', { expectedRevision: 1, recordId: archivedPostedLineId }));
            // C5: create resolves and guards a parentScopedChild target.
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_line_create', {
                legalEntityId,
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {
                    [relationId('stock_count_line_session')]: postedSessionId,
                },
                values: requiredOperationValues(stockCountLine, {
                    [fieldId('stock_count_line_item_id')]: itemId,
                    [fieldId('stock_count_line_line_number')]: '3',
                }),
            }));
            // C6: existing child update and archive resolve the stored parent ID.
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_line_update', {
                expectedRevision: 1,
                patch: {
                    [fieldId('stock_count_line_counted_quantity')]: '2',
                },
                recordId: postedLineId,
            }));
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_line_archive', { expectedRevision: 1, recordId: postedLineId }));
            // C7: references are not aggregate ownership. The correction remains
            // writable even though its supersedes reference targets posted evidence.
            const correctionUpdate = await invokeOperation(gateway, mediation, view, 'stock_count_update', {
                expectedRevision: 1,
                patch: {
                    [fieldId('stock_count_reason_narrative')]: 'CORRECTION-REWRITE',
                },
                recordId: correctionSessionId,
            });
            strict_1.default.equal(correctionUpdate.outcome, 'succeeded');
            strict_1.default.equal(correctionUpdate.readBack?.revision, 2);
            // C10 (STOCK-COUNTS C4): reviewed evidence is frozen. The patch sends
            // the count back to counting, so the PROJECTED image passes the guard
            // and only the prior image -- reviewed -- can refuse it.
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_update', {
                expectedRevision: 1,
                patch: {
                    [fieldId('stock_count_state')]: optionId('stock_count_state_counting'),
                },
                recordId: reviewedSessionId,
            }), 'restoring the not-posted guard must let a reviewed count be sent back to counting generically');
            // ...and so are its lines, through the parent guard.
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_line_create', {
                legalEntityId,
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {
                    [relationId('stock_count_line_session')]: reviewedSessionId,
                },
                values: requiredOperationValues(stockCountLine, {
                    [fieldId('stock_count_line_item_id')]: itemId,
                    [fieldId('stock_count_line_line_number')]: '4',
                }),
            }), 'restoring the not-posted guard must let a line join a reviewed count');
            // A count cannot be created already reviewed.
            await assertOperationRefused(invokeOperation(gateway, mediation, view, 'stock_count_create', {
                legalEntityId,
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {},
                values: requiredOperationValues(stockCount, {
                    [fieldId('stock_count_location_id')]: locationId,
                    [fieldId('stock_count_state')]: optionId('stock_count_state_reviewed'),
                }),
            }), 'restoring the not-posted guard must let a count be created reviewed');
            // C11 (STOCK-COUNTS C4): the posting kernel's companions are no
            // generic input. Naming one is refused as an unknown relation before
            // anything is written.
            for (const [operation, relation, values, extra] of [
                [
                    'stock_count_create',
                    'stock_count_transaction',
                    requiredOperationValues(stockCount, {
                        [fieldId('stock_count_location_id')]: locationId,
                    }),
                    {},
                ],
                [
                    'stock_count_line_create',
                    'stock_count_line_transaction_line',
                    requiredOperationValues(stockCountLine, {
                        [fieldId('stock_count_line_item_id')]: itemId,
                        [fieldId('stock_count_line_line_number')]: '5',
                    }),
                    {
                        [relationId('stock_count_line_session')]: countingSessionId,
                    },
                ],
            ]) {
                await strict_1.default.rejects(invokeOperation(gateway, mediation, view, operation, {
                    legalEntityId,
                    recordId: (0, node_crypto_1.randomUUID)(),
                    relations: {
                        ...extra,
                        [relationId(relation)]: relation === 'stock_count_transaction'
                            ? transactionId
                            : transactionLineId,
                    },
                    values,
                }), (error) => {
                    strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
                    strict_1.default.equal(error.code, 'MODULE_RELATION_UNSUPPORTED');
                    strict_1.default.equal(error.subjectId, relationId(relation));
                    return true;
                }, `the ${relation} companion relation must be no generic input`);
            }
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
});
(0, node_test_1.default)('C8 compiler ratchets the exact stock-count terminal guard and required state', () => {
    const baseline = inventoryApplicationDefinition();
    const empty = mustCompile(moduleInput((0, empty_application_definition_js_1.emptyApplicationDefinition)(baseline)));
    const mutants = [
        // Every one of the four generic operations gets its own missing-guard and
        // wrong-option mutant. Mutating only stock_count_update left the other
        // three arms untested: dropping the restore arm from the conformance rule
        // would have compiled silently, and no runtime control covers it either --
        // C4 restores a LINE under a guarded parent, not a session.
        ...['archive', 'create', 'restore', 'update'].flatMap((action) => [
            {
                label: `missing precondition on stock_count_${action}`,
                mutate(definition) {
                    delete operation(definition, `stock_count_${action}`).precondition;
                },
            },
            {
                label: `wrong terminal option on stock_count_${action}`,
                mutate(definition) {
                    // STOCK-COUNTS: the guard refuses reviewed and posted as two
                    // conjuncts; the posted one is the terminal arm.
                    const guard = operation(definition, `stock_count_${action}`)
                        .precondition;
                    const posted = guard.terms.find((term) => term.term.value.value === optionId('stock_count_state_posted'));
                    strict_1.default.ok(posted, `stock_count_${action} refuses posted`);
                    posted.term.value.value = optionId('stock_count_state_draft');
                },
            },
            {
                label: `a non-state conjunct on stock_count_${action}`,
                mutate(definition) {
                    const guard = operation(definition, `stock_count_${action}`)
                        .precondition;
                    guard.terms.push({
                        kind: 'booleanPredicate',
                        schemaVersion: 'v6',
                        value: true,
                    });
                },
            },
        ]),
        {
            label: 'optional state operand',
            mutate(definition) {
                const fields = definition.fields;
                const state = fields.find((field) => field.fieldId === fieldId('stock_count_state'));
                strict_1.default.ok(state);
                state.presence = 'optional';
            },
        },
    ];
    for (const mutant of mutants) {
        const definition = structuredClone(baseline);
        mutant.mutate(definition);
        const result = (0, index_js_2.compileApplication)(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
        strict_1.default.equal(result.status, 'failed', mutant.label);
        strict_1.default.ok(result.diagnostics.some((diagnostic) => diagnostic.code === 'INVENTORY_TERMINAL_GUARD_MISSING'), mutant.label);
    }
});
(0, node_test_1.default)('C9 an unparseable operation precondition still refuses before execution', async () => {
    const definition = inventoryApplicationDefinition();
    const compiled = mustCompile(moduleInput(definition));
    const policy = new AllowPolicy();
    const executor = new RecordingOperationExecutor();
    const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, executor, mediation);
    const operationProjection = runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation);
    const payload = structuredClone(operationProjection.payload);
    assertJsonObject(payload);
    const operations = payload.operations;
    strict_1.default.ok(Array.isArray(operations));
    let corrupted = false;
    const corruptedOperations = operations.map((candidate) => {
        assertJsonObject(candidate);
        if (candidate.operationId !== operationId('stock_count_update')) {
            return candidate;
        }
        corrupted = true;
        return Object.freeze({
            ...candidate,
            precondition: Object.freeze({
                kind: 'notPredicate',
                schemaVersion: compiled.bundle.releaseManifest.languageVersion,
            }),
        });
    });
    strict_1.default.equal(corrupted, true, 'stock_count_update must be present in the operation catalog');
    const corruptedPayload = Object.freeze({
        ...payload,
        operations: Object.freeze(corruptedOperations),
    });
    const view = await issuedCandidateView(compiled, (0, node_crypto_1.randomUUID)(), { fence: 1, pointerId: (0, node_crypto_1.randomUUID)() }, policy, Object.freeze({
        ...operationProjection,
        payload: corruptedPayload,
    }));
    const result = await invokeOperation(gateway, mediation, view, 'stock_count_update', { expectedRevision: 1, patch: {}, recordId: (0, node_crypto_1.randomUUID)() });
    strict_1.default.equal(result.outcome, 'unsupported');
    strict_1.default.equal(result.unsupportedReason, 'operation-precondition-unsupported');
    strict_1.default.equal(executor.calls.length, 0);
    strict_1.default.deepEqual(executor.nonAccepted.map(({ failureCode }) => failureCode), ['SEMANTIC_OPERATION_PRECONDITION_UNSUPPORTED']);
});
class AllowPolicy {
    async authorize(_request) {
        void _request;
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'inventory-terminal-state-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'inventory-terminal-state-policy/v1' };
    }
}
class RecordingOperationExecutor {
    calls = [];
    nonAccepted = [];
    async execute(request) {
        this.calls.push(request);
        return {
            kind: 'semanticOperationResult',
            operationId: request.definition.operationId,
            outcome: 'succeeded',
            readBack: null,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_RESULT_VERSION,
            trust: null,
            unsupportedReason: null,
        };
    }
    async recordNonAccepted(request) {
        this.nonAccepted.push(request);
    }
}
function assertJsonObject(value) {
    strict_1.default.equal(typeof value, 'object');
    strict_1.default.notEqual(value, null);
    strict_1.default.equal(Array.isArray(value), false);
}
async function assertOperationRefused(operationResult, 
// The victim is also the third argument: a control that removes the guard
// makes the operation succeed, and then no validator runs.
victim) {
    await strict_1.default.rejects(operationResult, (error) => {
        strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError, victim);
        strict_1.default.equal(error.code, 'MODULE_OPERATION_PRECONDITION_REFUSED', victim ?? error.subjectId ?? undefined);
        return true;
    }, ...(victim === undefined ? [] : [victim]));
}
async function invokeOperation(gateway, mediation, view, localId, input) {
    const id = operationId(localId);
    const confirmationRequired = view.projections.operation.payload.operations.some((candidate) => candidate.operationId === id &&
        candidate.confirmation === 'humanRequired');
    return gateway.invoke(view, {
        confirmationGrant: confirmationRequired
            ? mediation.issueConfirmationGrant(view, id, input)
            : null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input,
        operationId: id,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, mediation.issueInvocation(view, 'API'));
}
function inventoryApplicationDefinition() {
    const application = (0, builder_js_1.composedApplicationDefinition)();
    // As the product mounts it: with stock documents (INVENTORY-PARITY)
    // and a company's reorder rule (CATALOG-EXTRAS).
    const inventory = (0, index_js_3.inventoryModuleDefinition)(builder_js_1.APPLICATION_NAMESPACE, {
        companyReorderRule: true,
        listPricingPolicy: true,
        documentEntry: true,
    });
    for (const collection of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        const composed = application[collection];
        (0, assert_composed_inventory_js_1.assertComposedInventoryCollection)(collection, composed, inventory[collection], builder_js_1.APPLICATION_NAMESPACE);
    }
    const inventoryModule = inventory.modules[0];
    strict_1.default.ok(inventoryModule);
    strict_1.default.equal(application.modules.filter((candidate) => candidate.moduleId === inventoryModule.moduleId).length, 1, 'composed application must contain the inventory module exactly once');
    return application;
}
function operation(definition, localId) {
    const operations = definition.operations;
    const selected = operations.find((candidate) => candidate.operationId === operationId(localId));
    strict_1.default.ok(selected);
    return selected;
}
function operationId(localId) {
    return `${builder_js_1.APPLICATION_NAMESPACE}:operation.${localId}`;
}
function fieldId(localId) {
    return `${builder_js_1.APPLICATION_NAMESPACE}:field.${localId}`;
}
function relationId(localId) {
    return `${builder_js_1.APPLICATION_NAMESPACE}:relation.${localId}`;
}
function optionId(localId) {
    return `${builder_js_1.APPLICATION_NAMESPACE}:option.${localId}`;
}
function requiredEntity(storage, localId) {
    const entity = storage.entities.find((candidate) => candidate.entityId === `${builder_js_1.APPLICATION_NAMESPACE}:entity.${localId}`);
    strict_1.default.ok(entity, `missing ${localId} storage entity`);
    return entity;
}
function requiredOperationValues(entity, overrides) {
    return Object.fromEntries(entity.columns
        .filter((column) => column.fieldContract.required &&
        // The server assigns a transaction's number (INVENTORY-PARITY) and
        // a count's (STOCK-COUNTS); no request supplies either.
        column.canonicalFieldId !== fieldId('inventory_transaction_number') &&
        column.canonicalFieldId !== fieldId('stock_count_number'))
        .map((column) => [
        column.canonicalFieldId,
        Object.hasOwn(overrides, column.canonicalFieldId)
            ? overrides[column.canonicalFieldId]
            : operationDefaultValue(column),
    ]));
}
function operationDefaultValue(column) {
    switch (column.fieldContract.fieldKind) {
        case 'booleanFieldType':
            return false;
        case 'dateFieldType':
            return '2026-07-30';
        case 'dateTimeFieldType':
            return '2026-07-30T12:00:00.000Z';
        case 'enumFieldType':
            return column.fieldContract.enumOptionIds[0];
        case 'exactDecimalFieldType':
        case 'moneyFieldType':
        case 'quantityFieldType':
            return '1';
        case 'integerFieldType':
            return '1';
        case 'textFieldType': {
            const maximumLength = column.fieldContract.bounds.maximumLength ?? 80;
            return column.physicalName.slice(0, maximumLength);
        }
        case 'timeFieldType':
            return '00:00:00';
    }
}
async function seedStockCount(pool, storage, entity, recordId, number, state, supersedesId) {
    await insertRecord(pool, storage, entity, recordId, legalEntityId, {
        [fieldId('stock_count_location_id')]: locationId,
        [fieldId('stock_count_number')]: number,
        [fieldId('stock_count_state')]: optionId(`stock_count_state_${state}`),
    }, {
        [relationId('stock_count_supersedes')]: supersedesId,
        [relationId('stock_count_transaction')]: transactionId,
    });
}
async function seedStockCountLine(pool, storage, entity, recordId, stockCountId, lineNumber) {
    await insertRecord(pool, storage, entity, recordId, legalEntityId, {
        [fieldId('stock_count_line_item_id')]: itemId,
        [fieldId('stock_count_line_line_number')]: lineNumber,
    }, {
        [relationId('stock_count_line_session')]: stockCountId,
        [relationId('stock_count_line_transaction_line')]: transactionLineId,
    });
}
async function insertRecord(pool, storage, entity, recordId, scopedLegalEntityId, overrides, relationValues) {
    const relations = storage.relations.filter((relation) => relation.sourceEntityId === entity.entityId &&
        relation.relationColumn.origin !== 'field');
    const columns = [
        'tenant_id',
        'environment_id',
        ...(entity.legalEntity ? [entity.legalEntity.column] : []),
        entity.recordIdentity.column,
        ...entity.columns.map((column) => column.physicalName),
        ...relations.map((relation) => relation.relationColumn.physicalName),
    ];
    const values = [
        tenantId,
        environmentId,
        ...(entity.legalEntity ? [scopedLegalEntityId] : []),
        recordId,
        ...entity.columns.map((column) => Object.hasOwn(overrides, column.canonicalFieldId)
            ? overrides[column.canonicalFieldId]
            : databaseDefaultValue(column, recordId)),
        ...relations.map((relation) => {
            const value = relationValues[relation.relationId];
            if (value !== undefined)
                return value;
            strict_1.default.equal(relation.relationColumn.nullable, true, `missing required relation ${relation.relationId}`);
            return null;
        }),
    ];
    await pool.query(`INSERT INTO north_star_module.${quoted(entity.physicalTableName)}
       (${columns.map(quoted).join(', ')})
     VALUES (${values.map((_, index) => `$${String(index + 1)}`).join(', ')})`, values);
}
function databaseDefaultValue(column, recordId) {
    if (!column.fieldContract.required)
        return null;
    switch (column.fieldContract.fieldKind) {
        case 'booleanFieldType':
            return false;
        case 'dateFieldType':
            return '2026-07-30';
        case 'dateTimeFieldType':
            return '2026-07-30T12:00:00.000Z';
        case 'enumFieldType':
            return column.fieldContract.enumOptionIds[0];
        case 'exactDecimalFieldType':
        case 'moneyFieldType':
        case 'quantityFieldType':
            return '1';
        case 'integerFieldType':
            return 1;
        case 'textFieldType': {
            const maximumLength = column.fieldContract.bounds.maximumLength ?? 80;
            return `${column.physicalName}-${recordId.slice(0, 8)}`.slice(0, maximumLength);
        }
        case 'timeFieldType':
            return '00:00:00';
    }
}
async function seedLegalEntityMaster(pool, entity) {
    strict_1.default.ok(entity.legalEntityMaster);
    const master = entity.legalEntityMaster;
    await pool.query(`INSERT INTO north_star_module.${quoted(entity.physicalTableName)} (
       tenant_id,
       environment_id,
       ${quoted(entity.recordIdentity.column)},
       ${quoted(entity.optimisticRevision.column)},
       ${quoted(master.fieldColumns.code)},
       ${quoted(master.fieldColumns.name)},
       ${quoted(master.fieldColumns.status)},
       ${quoted(master.fieldColumns.isDefault)}
     ) VALUES ($1, $2, $3, 1, 'LE-TERM', 'Terminal state entity', $4, false)
     ON CONFLICT (tenant_id, environment_id, ${quoted(entity.recordIdentity.column)})
     DO NOTHING`, [tenantId, environmentId, legalEntityId, master.activeStatusValue]);
}
async function migrateAndProvision(pool, contractReleaseRoot) {
    const client = await pool.connect();
    try {
        const loaded = await (0, migrations_js_1.loadMigrations)(migrations);
        const result = await (0, migrations_js_1.runMigrations)(client, loaded);
        strict_1.default.equal(result.applied.length, loaded.length);
        strict_1.default.equal(result.verified.length, loaded.length);
        await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [tenantId, 'inventory-terminal-state']);
        await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1,$2,'production')`, [tenantId, environmentId]);
        await client.query(`SELECT platform.provision_inventory_scope(
         $1,$2,$3,'LE-TERM','Terminal state entity','UTC','00:00:00',$4,
         1::smallint,'reject',0,'codeOnly','codeOnly','codeOnly','codeOnly',
         'codeOnly',NULL,NULL,NULL,NULL,NULL
       )`, [tenantId, environmentId, legalEntityId, contractReleaseRoot]);
    }
    finally {
        client.release();
    }
}
async function trustedContext() {
    return new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        environmentId,
        principalId,
        tenantId,
    })).enter({ headers: { authorization: 'inventory-terminal-state' } });
}
async function persistSequence(runtimePool, context, entries) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
    const releases = [];
    for (const [compiled, definition] of entries) {
        const revisionId = (0, node_crypto_1.randomUUID)();
        const releaseId = (0, node_crypto_1.randomUUID)();
        const bytes = definitionBytes(definition);
        await repository.storeAppPackageRevision(context, revisionCommand(context, revisionId, bytes));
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
function releaseCommand(context, releaseId, revisionId, verificationEvidenceId, compiledRelease) {
    return {
        appPackageRevisionId: revisionId,
        compiledRelease,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId,
        tenantId: context.tenantId,
        verificationEvidenceId,
    };
}
async function setPointer(pool, releaseId) {
    await pool.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap');
    try {
        const result = await pool.query(`UPDATE platform.active_release_pointers
          SET release_id=$3, fence=fence+1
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
async function activePointer(pool) {
    const result = await pool.query(`SELECT pointer_id, fence::text
       FROM platform.active_release_pointers
      WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId]);
    const row = result.rows[0];
    strict_1.default.ok(row);
    return {
        fence: Number(row.fence),
        pointerId: row.pointer_id,
    };
}
async function issuedCandidateView(compiled, releaseId, pointer, policy, operationProjection = runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation)) {
    const identity = {
        environmentId,
        principalId,
        tenantId,
    };
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), {
        async load() {
            return {
                environmentId,
                pointer,
                projections: {
                    agent: runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent),
                    catalog: runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog),
                    operation: operationProjection,
                    query: runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query),
                    surface: runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface),
                },
                release: { contentHash: compiled.releaseRoot, releaseId },
                tenantId,
            };
        },
    }, policy);
    return entry.run({}, async (view) => view);
}
function humanActorIssuer() {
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
        profile: { ...index_js_2.MODULE_COMPILER_PROFILE },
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
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function runtimeProjection(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    return Object.freeze({
        artifactRoot: reference.artifactRoot,
        familyId,
        instanceId: reference.instanceId,
        payload: projectionPayload(compiled, familyId),
        payloadSchemaVersion: reference.payloadSchemaVersion,
        semanticDigest: reference.semanticDigest,
    });
}
function quoted(identifier) {
    strict_1.default.match(identifier, /^[a-z][a-z0-9_]{0,62}$/u);
    return `"${identifier}"`;
}
