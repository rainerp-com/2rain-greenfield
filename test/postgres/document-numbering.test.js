"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-461 (estimate 285 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const verification_cleanup_order_js_1 = require("../../packages/postgres-provider/src/verification-cleanup-order.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
(0, node_test_1.default)('document numbers are assigned by the server: sequential, concurrent-safe, retry-stable, never typed, never reused', { timeout: 300_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (fixture) => {
        const target = await (0, governed_storage_target_js_1.governedStorageTarget)();
        const order = target.entities.find((value) => value.entityId === `${ns}:entity.sales_order`);
        const numberColumn = (0, fulfillment_js_1.fulfillmentColumn)(order, 'sales_order_number');
        const invoke = (operation, input, key = (0, node_crypto_1.randomUUID)()) => fixture.app.runtime.entry.run({ headers: {} }, (view) => {
            const operationId = `${ns}:operation.${operation}`;
            const definition = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((value) => value.operationId === operationId);
            return fixture.app.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: key,
                confirmationGrant: definition.confirmation === 'humanRequired'
                    ? fixture.app.runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                    : null,
            }, fixture.app.runtime.operationMediation.issueInvocation(view, 'UI'));
        });
        const orderInput = (legalEntityId = fixture.scope, extra = {}) => ({
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId,
            values: {
                [`${ns}:field.sales_order_customer_party_id`]: fixture.customer,
                [`${ns}:field.sales_order_order_date`]: new Date().toISOString(),
                [`${ns}:field.sales_order_currency`]: 'CAD',
                ...extra,
            },
            relations: {},
        });
        const numberOf = (result) => result.readBack?.values[`${ns}:field.sales_order_number`];
        const allNumbers = async () => (await fixture.pool.query(`SELECT "${numberColumn}" AS number FROM ${(0, fulfillment_js_1.fulfillmentTable)(order)}
              WHERE tenant_id = $1 AND environment_id = $2 ORDER BY 1`, [
            fixture.app.runtime.identity.tenantId,
            fixture.app.runtime.identity.environmentId,
        ])).rows.map((row) => row.number);
        // Release verification arranged its own archived orders at activation;
        // they carry `V-` sentinels and never take a real number.
        // Asserted first so a verification that consumed real numbers fails by
        // this message rather than by the absence of its sentinels.
        strict_1.default.deepEqual((await allNumbers()).filter((number) => !number.startsWith('V-')), [], 'release verification must not consume real document numbers');
        strict_1.default.ok((await allNumbers()).some((number) => number.startsWith('V-')), 'release verification arranged sentinel-numbered orders');
        const storedNumbers = async () => (await allNumbers()).filter((number) => !number.startsWith('V-'));
        // The published contract: no writable number, one assignment.
        const contract = await fixture.app.runtime.entry.run({ headers: {} }, (view) => Promise.resolve((0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload)));
        for (const [operation, prefix] of [
            ['sales_order_create', 'SO'],
            ['purchase_order_create', 'PO'],
            ['shipment_create', 'SHP'],
            // PURCHASING-PARITY: a goods receipt is numbered the same way.
            ['goods_receipt_create', 'RCV'],
            // INVENTORY-PARITY: so is a stock document.
            ['inventory_transaction_create', 'STK'],
        ]) {
            const inputContract = contract.find((value) => value.operationId === `${ns}:operation.${operation}`).inputContract;
            const field = `${ns}:field.${operation.replace(/_create$/u, '')}_number`;
            strict_1.default.ok(!inputContract.writableFieldIds.includes(field));
            strict_1.default.deepEqual(inputContract.assignedFields?.map((entry) => [
                entry.fieldId,
                entry.prefix,
                entry.minimumDigits,
            ]), [[field, prefix, 6]]);
        }
        const update = contract.find((value) => value.operationId === `${ns}:operation.sales_order_update`).inputContract;
        strict_1.default.ok(!update.writableFieldIds.includes(`${ns}:field.sales_order_number`));
        // Release verification EXECUTED every scenario of every numbered entity
        // when it admitted this release: the create writes an assigned number,
        // so the number needs no caller input; the probes that search, resolve
        // or compare it read the stored value back; and the number's uniqueness
        // probe is an assigned field's. None was derived for want of a number.
        const numbered = contract.flatMap(({ effect, inputContract }) => {
            if (effect.kind !== 'createRecordEffect')
                return [];
            const entityId = effect.entity.targetId;
            return (inputContract?.assignedFields ?? []).map((field) => ({
                entityId,
                fieldId: field.fieldId,
            }));
        });
        strict_1.default.deepEqual(numbered.map((entry) => entry.fieldId).toSorted(), [
            'customer_credit_number',
            'customer_invoice_number',
            'customer_payment_number',
            'goods_receipt_number',
            'inventory_transaction_number',
            'purchase_order_number',
            'sales_order_number',
            'shipment_number',
            // STOCK-COUNTS: a stock count's CNT number.
            'stock_count_number',
            // PAYABLES: bills, vendor payments and vendor credits.
            'vendor_bill_number',
            'vendor_credit_number',
            'vendor_payment_number',
        ].map((local) => `${ns}:field.${local}`));
        const plan = (await (0, governed_storage_target_js_1.governedProjection)('northstar.compiler:projection-family.verification-plan')).payload;
        const numberedEntityIds = new Set(numbered.map((entry) => entry.entityId));
        const numberedScenarioIds = plan.scenarios
            .filter((scenario) => numberedEntityIds.has(scenario.entityId))
            .map((scenario) => scenario.scenarioId);
        const releaseRoot = await (0, governed_storage_target_js_1.governedReleaseRoot)();
        const executed = new Set((await fixture.pool.query(`SELECT result.scenario_id
               FROM platform.release_verification_results AS result
               JOIN platform.release_verification_evidence AS evidence
                 ON evidence.tenant_id = result.tenant_id
                AND evidence.environment_id = result.environment_id
                AND evidence.verification_evidence_id = result.verification_evidence_id
              WHERE evidence.release_root = $1`, [releaseRoot])).rows.map((row) => row.scenario_id));
        strict_1.default.ok(executed.size > 0, 'the admitted release has executed results');
        strict_1.default.deepEqual(numberedScenarioIds.filter((scenarioId) => !executed.has(scenarioId)), [], 'release verification executed every scenario of a numbered entity');
        strict_1.default.deepEqual(plan.scenarios
            .filter((scenario) => scenario.kind === 'uniquenessFold' &&
            numbered.some((entry) => entry.fieldId === scenario.subjectId))
            .map((scenario) => executed.has(scenario.scenarioId)), Array.from({ length: 12 }, () => true), 'each number’s uniqueness probe executed');
        const derivationCodes = (await fixture.pool.query(`SELECT derivation -> 'reason' ->> 'code' AS code
             FROM platform.release_verification_evidence AS evidence,
                  jsonb_array_elements(
                    coalesce(evidence.impact_analysis_derivation -> 'derivations', '[]'::jsonb)
                  ) AS derivation
            WHERE evidence.release_root = $1`, [releaseRoot])).rows.map((row) => row.code);
        strict_1.default.equal(derivationCodes.includes('VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE'), false, 'no scenario was derived for want of a caller-supplied input');
        // Sequential from SO-000001.
        const first = await invoke('sales_order_create', orderInput());
        const second = await invoke('sales_order_create', orderInput());
        strict_1.default.equal(numberOf(first), 'SO-000001');
        strict_1.default.equal(numberOf(second), 'SO-000002');
        // The change document records the assigned number.
        const documents = await fixture.pool.query(`SELECT changes::text AS changes FROM platform.trust_business_change_documents
          WHERE record_id = $1`, [first.readBack.recordId]);
        strict_1.default.equal(documents.rows.length, 1);
        strict_1.default.match(documents.rows[0].changes, /SO-000001/u);
        // A typed number is refused and writes nothing.
        const before = await storedNumbers();
        await strict_1.default.rejects(invoke('sales_order_create', orderInput(fixture.scope, {
            [`${ns}:field.sales_order_number`]: 'SO-999999',
        })));
        strict_1.default.deepEqual(await storedNumbers(), before);
        // An update cannot change an assigned number.
        await strict_1.default.rejects(invoke('sales_order_update', {
            recordId: first.readBack.recordId,
            expectedRevision: first.readBack.revision,
            patch: { [`${ns}:field.sales_order_number`]: 'SO-000777' },
        }));
        strict_1.default.deepEqual(await storedNumbers(), before);
        // A retry of the same request keeps its record and number.
        const key = (0, node_crypto_1.randomUUID)();
        const retried = orderInput();
        const once = await invoke('sales_order_create', retried, key);
        const again = await invoke('sales_order_create', retried, key);
        strict_1.default.equal(numberOf(once), 'SO-000003');
        strict_1.default.equal(numberOf(again), 'SO-000003');
        strict_1.default.equal(again.readBack?.recordId, once.readBack?.recordId);
        strict_1.default.equal((await storedNumbers()).length, 3);
        // Concurrent creates serialize: ten distinct, consecutive numbers.
        const concurrent = await Promise.all(Array.from({ length: 10 }, () => invoke('sales_order_create', orderInput())));
        strict_1.default.deepEqual(concurrent.map((result) => String(numberOf(result))).sort(), Array.from({ length: 10 }, (_, index) => `SO-${String(index + 4).padStart(6, '0')}`));
        // Archiving keeps the number reserved: archive the order holding the
        // highest number, and the next still follows it.
        const highest = concurrent.find((result) => numberOf(result) === 'SO-000013');
        const archived = await invoke('sales_order_archive', {
            recordId: highest.readBack.recordId,
            expectedRevision: highest.readBack.revision,
        });
        strict_1.default.equal(archived.outcome, 'succeeded');
        const afterArchive = await invoke('sales_order_create', orderInput());
        strict_1.default.equal(numberOf(afterArchive), 'SO-000014');
        // One tenant sequence across companies.
        const company = await fixture.measure('second_company');
        const otherCompany = await invoke('sales_order_create', orderInput(String(company.companyId)));
        strict_1.default.equal(numberOf(otherCompany), 'SO-000015');
        const numbers = await storedNumbers();
        strict_1.default.equal(new Set(numbers).size, numbers.length);
        strict_1.default.equal(numbers.length, 15);
        // A different document type has its own sequence.
        const purchase = await invoke('purchase_order_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: fixture.scope,
            values: {
                [`${ns}:field.purchase_order_supplier_party_id`]: fixture.customer,
                [`${ns}:field.purchase_order_order_date`]: new Date().toISOString(),
                [`${ns}:field.purchase_order_currency`]: 'CAD',
            },
            relations: {},
        });
        strict_1.default.equal(purchase.readBack?.values[`${ns}:field.purchase_order_number`], 'PO-000001');
        // Its receipt draft takes its own number (PURCHASING-PARITY).
        const receipt = await invoke('goods_receipt_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: fixture.scope,
            values: {
                [`${ns}:field.goods_receipt_state`]: `${ns}:option.goods_receipt_state_draft`,
                [`${ns}:field.goods_receipt_kind`]: `${ns}:option.goods_receipt_kind_initial`,
                [`${ns}:field.goods_receipt_effective_at`]: new Date().toISOString(),
                [`${ns}:field.goods_receipt_location_id`]: fixture.location,
                [`${ns}:field.goods_receipt_reason_code`]: 'RECEIVE',
                [`${ns}:field.goods_receipt_reason_narrative`]: 'Numbered receipt',
            },
            relations: {
                [`${ns}:relation.goods_receipt_order`]: purchase.readBack.recordId,
            },
        });
        strict_1.default.equal(receipt.readBack?.values[`${ns}:field.goods_receipt_number`], 'RCV-000001');
        // The scan reads a number of any digit count. Stored numbers are set
        // directly here, as an earlier release or an import could have left
        // them: more than eighteen digits (leading zeros) still sets the next.
        const renumber = (recordId, number) => fixture.pool.query(`UPDATE ${(0, fulfillment_js_1.fulfillmentTable)(order)} SET "${numberColumn}" = $3
            WHERE tenant_id = $1 AND record_id = $2`, [fixture.app.runtime.identity.tenantId, recordId, number]);
        const created = async () => numberOf(await invoke('sales_order_create', orderInput()));
        // Stored values are read the way the unique business key compares them,
        // by full Unicode case fold: `ſO-000016` (long s) folds to `so-000016`,
        // the key's spelling of SO-000016, so the next number is SO-000017.
        await renumber(afterArchive.readBack.recordId, 'ſO-000016');
        strict_1.default.equal(await created(), 'SO-000017');
        // An expanding fold reads the same way. No prefix here contains one, so
        // the installed fold -- the function the stored companion is generated
        // by -- is asked directly: `ß-000001` is `ss-000001`, which the scan's
        // pattern for a prefix `SS` reads as number 1.
        const expanding = await fixture.pool.query(`SELECT (regexp_match(north_star_module.nsm_unicode_case_fold_v1($1), $2))[1] AS digits`, ['ß-000001', `^${(0, index_js_1.unicodeCaseFold)('SS')}-([0-9]+)$`]);
        strict_1.default.equal(expanding.rows[0]?.digits, '000001');
        await renumber(otherCompany.readBack.recordId, 'SO-0000000000000000042');
        strict_1.default.equal(await created(), 'SO-000043');
        // The allocator's own nineteen-digit output is read back next time.
        await renumber(otherCompany.readBack.recordId, 'SO-999999999999999999');
        strict_1.default.equal(await created(), 'SO-1000000000000000000');
        strict_1.default.equal(await created(), 'SO-1000000000000000001');
        // A next number that no longer fits the 60-character field is refused
        // by name, and nothing is written.
        await renumber(otherCompany.readBack.recordId, `SO-${'9'.repeat(57)}`);
        const stored = (await storedNumbers()).length;
        await strict_1.default.rejects(invoke('sales_order_create', orderInput()), (error) => error.code ===
            'MODULE_DOCUMENT_SEQUENCE_EXHAUSTED');
        strict_1.default.equal((await storedNumbers()).length, stored);
    });
});
// A create's read-back is the get its operation names -- a declared projection,
// not the record -- and nothing makes it select an assigned number. Party is
// numbered here three ways: `party_number`, which the create's read-back
// selects; `party_account_number`, which only a second get selects; and the
// role's `party_role_number`, which no get selects at all (the role's list,
// search and resolve do, and the resolve matches it first).
const partyNumber = definition_js_1.PARTY_IDS.fieldIds.number;
const accountNumber = `${definition_js_1.PARTY_IDS.namespace}:field.party_account_number`;
const roleNumber = `${definition_js_1.PARTY_IDS.namespace}:field.party_role_number`;
(0, node_test_1.default)('release verification reads assigned numbers its create read-back omits, and archives every record it creates', { timeout: 300_000 }, async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-assigned-witness', async (runtime) => {
        const party = storageEntity(runtime.storage, definition_js_1.PARTY_IDS.entityIds.party);
        const role = storageEntity(runtime.storage, definition_js_1.PARTY_IDS.entityIds.role);
        const stored = (entity, tenantId, environmentId, fieldIds) => storedRecords(runtime, entity, tenantId, environmentId, fieldIds);
        // The premise: each create's read-back omits a number it assigns.
        const operations = (0, compiler_js_1.projectionPayload)(runtime.compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations;
        const queries = (0, compiler_js_1.projectionPayload)(runtime.compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).queries;
        const selecting = (fieldId, queryType) => queries
            .filter((query) => (queryType === undefined || query.queryType === queryType) &&
            query.selections.some((selection) => selection.fieldId === fieldId))
            .map((query) => query.queryId);
        const readBackOf = (local) => operations.find((operation) => operation.operationId ===
            `${definition_js_1.PARTY_IDS.namespace}:operation.${local}`)?.readBackQueryId;
        strict_1.default.ok(selecting(partyNumber).includes(readBackOf('party_create')));
        strict_1.default.ok(!selecting(accountNumber).includes(readBackOf('party_create')));
        strict_1.default.deepEqual(selecting(accountNumber, 'get'), [
            `${definition_js_1.PARTY_IDS.namespace}:query.party_account_get`,
        ]);
        strict_1.default.ok(!selecting(roleNumber).includes(readBackOf('party_role_create')));
        strict_1.default.deepEqual(selecting(roleNumber, 'get'), []);
        // Activation admitted the release: its verification executed every
        // scenario and derived none, the probes that consume a number included.
        const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(runtime.compiled).plan;
        const probes = plan.scenarios.map((scenario) => `${scenario.kind} ${scenario.subjectId}`);
        for (const probe of [
            `uniquenessFold ${partyNumber}`,
            `uniquenessFold ${accountNumber}`,
            `uniquenessFold ${roleNumber}`,
            `searchableExclusion ${accountNumber}`,
            `resolverAuthority ${definition_js_1.PARTY_IDS.namespace}:query.party_resolve`,
            `resolverAuthority ${definition_js_1.PARTY_IDS.namespace}:query.party_role_resolve`,
        ]) {
            strict_1.default.ok(probes.includes(probe), probe);
        }
        const executedIn = await admittedEvidence(runtime);
        strict_1.default.equal(executedIn.execution_scope, 'FULL', 'nothing was derived');
        strict_1.default.deepEqual(executedIn.scenarioIds, plan.scenarios.map((scenario) => scenario.scenarioId).toSorted(), 'release verification executed every scenario');
        // Every number verification arranged is its record's sentinel -- read
        // back, read through the second get, or (the role's) used unread --
        // and no record it arranged is left live.
        const arranged = [
            [
                party,
                await stored(party, executedIn.executed_tenant_id, executedIn.executed_environment_id, [partyNumber, accountNumber]),
                [partyNumber, accountNumber],
            ],
            [
                role,
                await stored(role, executedIn.executed_tenant_id, executedIn.executed_environment_id, [roleNumber]),
                [roleNumber],
            ],
        ];
        for (const [entity, records, fieldIds] of arranged) {
            strict_1.default.ok(records.length > 0, `verification arranged ${entity.entityId}`);
            for (const record of records) {
                for (const fieldId of fieldIds) {
                    strict_1.default.equal(record.values[fieldId], (0, module_runtime_interpreter_js_1.verificationSentinelNumber)(record.recordId, fieldId, storageColumn(entity, fieldId).fieldContract.bounds
                        .maximumLength));
                }
            }
            strict_1.default.deepEqual(records
                .filter((record) => !record.archived)
                .map((record) => record.recordId), [], `verification left no ${entity.entityId} record live`);
        }
        // A verification whose creates take real numbers stops at its first
        // numbered create: the read-back says `PTY-000001`, not the record's
        // sentinel. The record was registered for archiving before its numbers
        // were read, so it is archived all the same.
        const staged = await stagedInTenantA(runtime);
        await strict_1.default.rejects(new release_verification_service_js_1.PostgresReleaseVerificationService(runtime.runtimePool).executeSemanticCandidateWithExecutor(runtime.contexts.a, staged, new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtime.runtimePool, humanActorIssuer())), (error) => {
            strict_1.default.equal(error.code, 'VERIFICATION_ASSIGNED_VALUE_MISMATCH', String(error));
            return true;
        });
        strict_1.default.deepEqual((await stored(party, runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId, [partyNumber, accountNumber])).map((record) => [
            record.values[partyNumber],
            record.values[accountNumber],
            record.archived,
        ]), [['PTY-000001', 'ACC-000001', true]], 'the record a stopped verification created is archived');
        strict_1.default.deepEqual(await stored(role, runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId, [roleNumber]), []);
    }, numberedPartyDefinition());
});
// A get the compiler admits need not be one the gateway runs: a Q0 get whose
// filter is not the literal `true` is answered `unsupported`, without a read.
// Party is numbered as above, but its `party_account_get` -- the entity's first
// get, ahead of `party_get` -- is filtered `false`; the account number is also
// selected by `party_z_account_get`, which runs, and the role's number only by
// `party_role_number_get`, filtered `false`.
const partyGet = `${definition_js_1.PARTY_IDS.namespace}:query.party_get`;
const unexecutedAccountGet = `${definition_js_1.PARTY_IDS.namespace}:query.party_account_get`;
const executedAccountGet = `${definition_js_1.PARTY_IDS.namespace}:query.party_z_account_get`;
const unexecutedRoleGet = `${definition_js_1.PARTY_IDS.namespace}:query.party_role_number_get`;
(0, node_test_1.default)('release verification reads numbers and archives records only through gets the gateway executes, and refuses a probe record it cannot read', { timeout: 300_000 }, async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-executed-gets', async (runtime) => {
        const party = storageEntity(runtime.storage, definition_js_1.PARTY_IDS.entityIds.party);
        const role = storageEntity(runtime.storage, definition_js_1.PARTY_IDS.entityIds.role);
        const gets = (predicate) => (0, compiler_js_1.projectionPayload)(runtime.compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog)
            .queries.filter((query) => query.queryType === 'get' && predicate(query))
            .map((query) => query.queryId);
        const selecting = (fieldId) => (query) => query.selections.some((selection) => selection.fieldId === fieldId);
        strict_1.default.deepEqual(gets((query) => query.sourceEntityId === definition_js_1.PARTY_IDS.entityIds.party), [unexecutedAccountGet, partyGet, executedAccountGet]);
        strict_1.default.deepEqual(gets(selecting(accountNumber)), [
            unexecutedAccountGet,
            executedAccountGet,
        ]);
        strict_1.default.deepEqual(gets(selecting(roleNumber)), [unexecutedRoleGet]);
        strict_1.default.deepEqual(gets((query) => query.lifecycle !== 'active' ||
            query.tier !== 'q0' ||
            (0, index_js_1.inspectPredicateForExecution)(query.filter).outcome !== 'accepted'), [unexecutedAccountGet, unexecutedRoleGet]);
        const unexecuted = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_account_get', { recordId: (0, node_crypto_1.randomUUID)() });
        strict_1.default.deepEqual([unexecuted.outcome, unexecuted.unsupportedReason], ['unsupported', 'query-filter-unsupported']);
        // Activation admitted the release and executed every scenario: no
        // number read as missing, the account number read through the get
        // that runs and the role's used unread, as its sentinel; and cleanup
        // archived every record, although the party's first get does not run.
        const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(runtime.compiled).plan;
        const executedIn = await admittedEvidence(runtime);
        strict_1.default.equal(executedIn.execution_scope, 'FULL', 'nothing was derived');
        strict_1.default.deepEqual(executedIn.scenarioIds, plan.scenarios.map((scenario) => scenario.scenarioId).toSorted(), 'release verification executed every scenario');
        for (const [entity, fieldIds] of [
            [party, [partyNumber, accountNumber]],
            [role, [roleNumber]],
        ]) {
            const records = await storedRecords(runtime, entity, executedIn.executed_tenant_id, executedIn.executed_environment_id, fieldIds);
            strict_1.default.ok(records.length > 0, `verification arranged ${entity.entityId}`);
            for (const record of records) {
                for (const fieldId of fieldIds) {
                    strict_1.default.equal(record.values[fieldId], (0, module_runtime_interpreter_js_1.verificationSentinelNumber)(record.recordId, fieldId, storageColumn(entity, fieldId).fieldContract.bounds
                        .maximumLength));
                }
            }
            strict_1.default.deepEqual(records
                .filter((record) => !record.archived)
                .map((record) => record.recordId), [], `verification left no ${entity.entityId} record live`);
        }
        // A probe record the cleanup get cannot read is refused by name, not
        // skipped, after every record that can be read is archived. Here
        // `party_get` is answered as the interpreter answers a get whose
        // pinned contract it does not support: `unsupported`, with no record.
        const executor = new UnsupportedGetExecutor(runtime, partyGet);
        const staged = await stagedInTenantA(runtime);
        let refusal = '';
        await strict_1.default.rejects(new release_verification_service_js_1.PostgresReleaseVerificationService(runtime.runtimePool).executeSemanticCandidateWithExecutor(runtime.contexts.a, staged, executor), (error) => {
            strict_1.default.equal(error.code, 'VERIFICATION_PROBE_RECORD_UNREADABLE', String(error));
            refusal = String(error);
            return true;
        });
        strict_1.default.ok(executor.queryIds.has(executedAccountGet), 'the account number was read through the get that runs');
        const roles = await storedRecords(runtime, role, runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId, [roleNumber]);
        strict_1.default.ok(roles.length > 0, 'the stopped verification arranged roles');
        strict_1.default.deepEqual(roles
            .filter((record) => !record.archived)
            .map((record) => record.recordId), [], 'every record cleanup could read is archived');
        const liveParties = (await storedRecords(runtime, party, runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId, [partyNumber])).filter((record) => !record.archived);
        strict_1.default.ok(liveParties.length > 0, 'the records cleanup could not read are left live');
        strict_1.default.deepEqual(liveParties
            .map((record) => record.recordId)
            .filter((recordId) => !refusal.includes(`${recordId} of ${definition_js_1.PARTY_IDS.entityIds.party} through ${partyGet} (unsupported: query-contract-unsupported)`)), [], 'the refusal names every record it leaves live');
    }, numberedPartyDefinition({ unexecutedGets: true }));
});
// A search the gateway executes need not be Q0: the gateway runs a Q1 query
// through its compiled filter plan, and the search probe's positive read
// needs the record back. Party's `party_search` is Q1 here with the literal
// `true` filter, keeping its id and sorting first; `party_z_search`, a Q0 copy
// filtered `false` with fresh ids, sorts after it. Party's gets and its
// operations' read-backs are unchanged.
const q1Search = `${definition_js_1.PARTY_IDS.namespace}:query.party_search`;
const unexecutedSearch = `${definition_js_1.PARTY_IDS.namespace}:query.party_z_search`;
(0, node_test_1.default)('release verification probes search through an executable Q1 search, ahead of a Q0 search the gateway does not run', { timeout: 300_000 }, async () => {
    const definition = q1SearchPartyDefinition();
    const queries = (0, compiler_js_1.projectionPayload)((0, compiler_js_1.compilePartyFixture)(definition).compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).queries.filter((query) => query.sourceEntityId === definition_js_1.PARTY_IDS.entityIds.party);
    strict_1.default.deepEqual(queries
        .filter((query) => query.queryType === 'search')
        .map((query) => [
        query.queryId,
        query.tier,
        query.filterPlan !== undefined,
        (0, index_js_1.inspectPredicateForExecution)(query.filter).outcome,
    ]), [
        [q1Search, 'q1', true, 'accepted'],
        [unexecutedSearch, 'q0', false, 'rejected'],
    ]);
    strict_1.default.deepEqual(queries
        .filter((query) => query.queryType === 'get')
        .map((query) => query.tier), ['q0']);
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-q1-search', async (runtime) => {
        // The Q1 search reads through the real gateway: it returns a party
        // by its name. The Q0 search is answered without a read.
        const partyId = (0, node_crypto_1.randomUUID)();
        const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: partyId,
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: 'q1@example.test',
                [definition_js_1.PARTY_IDS.fieldIds.name]: 'Quarry Rentals',
                [definition_js_1.PARTY_IDS.fieldIds.number]: 'P-Q1',
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        const found = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_search', { text: 'QUARRY' });
        strict_1.default.ok(found.records.some((record) => record.recordId === partyId), `the Q1 search did not return the party: ${found.outcome}`);
        const unexecuted = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_z_search', { text: 'QUARRY' });
        strict_1.default.deepEqual([unexecuted.outcome, unexecuted.unsupportedReason], ['unsupported', 'query-filter-unsupported']);
        // Activation's full release verification succeeded, executing every
        // scenario, the party's search-exclusion probe included.
        const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(runtime.compiled).plan;
        strict_1.default.ok(plan.scenarios.some((scenario) => scenario.kind === 'searchableExclusion' &&
            scenario.entityId === definition_js_1.PARTY_IDS.entityIds.party), 'the plan probes the party search');
        const executedIn = await admittedEvidence(runtime);
        strict_1.default.equal(executedIn.execution_scope, 'FULL', 'nothing was derived');
        strict_1.default.deepEqual(executedIn.scenarioIds, plan.scenarios.map((scenario) => scenario.scenarioId).toSorted(), 'release verification executed every scenario');
    }, definition);
});
// A Q1 get whose filter is the literal `true` returns any live record by id:
// the gateway executes it through its compiled plan, and the plan restricts
// nothing. Party's only plain get, `party_get`, is such a get here (its id
// kept). The operation gateway reads a write back only through a Q0 get, so
// Party's operations read back through `party_read_back_get`, a Q0 copy of
// `party_get` with a read model, which verification never reads through.
const q1Get = `${definition_js_1.PARTY_IDS.namespace}:query.party_get`;
const readModelGet = `${definition_js_1.PARTY_IDS.namespace}:query.party_read_back_get`;
(0, node_test_1.default)('release verification archives its probe records through a literal-true Q1 get when the entity has no plain Q0 get', { timeout: 300_000 }, async () => {
    const definition = q1GetPartyDefinition();
    const compiled = (0, compiler_js_1.compilePartyFixture)(definition).compiled;
    strict_1.default.deepEqual((0, compiler_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog)
        .queries.filter((query) => query.sourceEntityId === definition_js_1.PARTY_IDS.entityIds.party &&
        query.queryType === 'get')
        .map((query) => [
        query.queryId,
        query.tier,
        query.filterPlan !== undefined,
        (0, index_js_1.inspectPredicateForExecution)(query.filter).outcome,
        query.readModel !== undefined,
    ]), [
        [q1Get, 'q1', true, 'accepted', false],
        [readModelGet, 'q0', false, 'accepted', true],
    ]);
    strict_1.default.deepEqual([
        ...new Set((0, compiler_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog)
            .operations.filter((operation) => /:operation\.party_(create|update|archive|restore)$/u.test(operation.operationId))
            .map((operation) => operation.readBackQueryId)),
    ], [readModelGet]);
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-q1-get', async (runtime) => {
        const party = storageEntity(runtime.storage, definition_js_1.PARTY_IDS.entityIds.party);
        const role = storageEntity(runtime.storage, definition_js_1.PARTY_IDS.entityIds.role);
        // The Q1 get reads a live party by id through the real gateway.
        const partyId = (0, node_crypto_1.randomUUID)();
        const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: partyId,
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: 'q1-get@example.test',
                [definition_js_1.PARTY_IDS.fieldIds.name]: 'Quarry Freight',
                [definition_js_1.PARTY_IDS.fieldIds.number]: 'P-Q1G',
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        const read = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_get', { recordId: partyId });
        strict_1.default.deepEqual([read.outcome, read.records.map((record) => record.recordId)], ['exact', [partyId]]);
        // Activation's release verification succeeded, executing every
        // scenario, and archived every record it arranged.
        const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(runtime.compiled).plan;
        const executedIn = await admittedEvidence(runtime);
        strict_1.default.equal(executedIn.execution_scope, 'FULL', 'nothing was derived');
        strict_1.default.deepEqual(executedIn.scenarioIds, plan.scenarios.map((scenario) => scenario.scenarioId).toSorted(), 'release verification executed every scenario');
        for (const [entity, fieldId] of [
            [party, definition_js_1.PARTY_IDS.fieldIds.name],
            [role, definition_js_1.PARTY_IDS.fieldIds.roleKind],
        ]) {
            const records = await storedRecords(runtime, entity, executedIn.executed_tenant_id, executedIn.executed_environment_id, [fieldId]);
            strict_1.default.ok(records.length > 0, `verification arranged ${entity.entityId}`);
            strict_1.default.deepEqual(records
                .filter((record) => !record.archived)
                .map((record) => record.recordId), [], `verification left no ${entity.entityId} record live`);
        }
    }, definition);
});
// Review round 7: an earlier executable search whose filter excludes the
// record verification arranged must not stand in for a later search that can
// return it. `party_search` is Q1 filtered `false` (its id kept), sorting
// before `party_z_search`, a Q0 copy with the literal `true` filter.
(0, node_test_1.default)("release verification probes search through a later literal-true search when an earlier Q1 search's filter excludes its record", { timeout: 300_000 }, async () => {
    const definition = searchPartyDefinition([
        { filter: literalFilter(false), local: 'party_search', tier: 'q1' },
        { local: 'party_z_search', tier: 'q0' },
    ]);
    strict_1.default.deepEqual(compiledPartySearches(definition).map((search) => search.slice(0, 4)), [
        [q1Search, 'q1', true, 'rejected'],
        [unexecutedSearch, 'q0', false, 'accepted'],
    ]);
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-search-reversed', async (runtime) => {
        // Through the real gateway: the Q1 search returns no party, the Q0
        // search returns one by its name.
        const partyId = await createParty(runtime, 'Quarry Rentals');
        strict_1.default.deepEqual(await searchParty(runtime, 'party_search', 'QUARRY'), []);
        strict_1.default.deepEqual(await searchParty(runtime, 'party_z_search', 'QUARRY'), [partyId]);
        await assertFullVerification(runtime);
    }, definition);
});
// Without a literal-true search, verification tries the executable filtered
// searches in catalog order. `party_search` (Q1, name equals "Quarry
// Rentals") excludes the record verification arranged; `party_t_search` (Q1,
// name not "Quarry Rentals") returns it; `party_z_search` is Q0 filtered
// `false`, which the gateway does not run.
(0, node_test_1.default)('release verification probes search through the first filtered search that returns its record', { timeout: 300_000 }, async () => {
    const definition = searchPartyDefinition([
        {
            filter: nameFilter('equals', 'Quarry Rentals'),
            local: 'party_search',
            tier: 'q1',
        },
        {
            filter: nameFilter('notEquals', 'Quarry Rentals'),
            local: 'party_t_search',
            tier: 'q1',
        },
        { filter: literalFilter(false), local: 'party_z_search', tier: 'q0' },
    ]);
    strict_1.default.deepEqual(compiledPartySearches(definition).map((search) => search.slice(0, 4)), [
        [q1Search, 'q1', true, 'rejected'],
        [`${definition_js_1.PARTY_IDS.namespace}:query.party_t_search`, 'q1', true, 'rejected'],
        [unexecutedSearch, 'q0', false, 'rejected'],
    ]);
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-search-filtered', async (runtime) => {
        // Both filters are satisfiable: a party named "Quarry Rentals" is
        // returned by the first search and not by the second.
        const partyId = await createParty(runtime, 'Quarry Rentals');
        strict_1.default.deepEqual(await searchParty(runtime, 'party_search', 'QUARRY'), [
            partyId,
        ]);
        strict_1.default.deepEqual(await searchParty(runtime, 'party_t_search', 'QUARRY'), []);
        await assertFullVerification(runtime);
    }, definition);
});
// When no search the gateway executes returns the record verification
// arranged, the probe cannot be witnessed, and verification says so by name.
(0, node_test_1.default)('release verification refuses a search probe that no search can witness, naming each search it tried', { timeout: 300_000 }, async () => {
    const definition = searchPartyDefinition([
        {
            filter: nameFilter('equals', 'Quarry Rentals'),
            local: 'party_search',
            tier: 'q1',
        },
        { filter: literalFilter(false), local: 'party_z_search', tier: 'q0' },
    ]);
    strict_1.default.deepEqual(compiledPartySearches(definition).map((search) => search.slice(0, 4)), [
        [q1Search, 'q1', true, 'rejected'],
        [unexecutedSearch, 'q0', false, 'rejected'],
    ]);
    await strict_1.default.rejects((0, runtime_harness_js_1.withRealPartyRuntime)('verification-search-unwitnessed', async () => {
        strict_1.default.fail('activation admitted a release whose search probe has no witness');
    }, definition), (error) => {
        strict_1.default.equal(error.code, 'VERIFICATION_SEARCH_WITNESS_UNCONSTRUCTABLE', String(error));
        strict_1.default.match(String(error), /northstar\.party:query\.party_search by northstar\.party:field\.party_name \(/u);
        strict_1.default.doesNotMatch(String(error), /party_z_search/u);
        return true;
    });
});
// A literal-true search that selects no positive field is not the probe's
// search: the gateway runs it, but the interpreter refuses a search with no
// searchable column (`MODULE_SEARCH_CAPABILITY_UNAVAILABLE`). `party_a_search`
// (Q1, literal `true`, only the contact summary, which the plan excludes from
// search) sorts before the usual `party_search`.
(0, node_test_1.default)('release verification probes search through the first literal-true search with a positive field', { timeout: 300_000 }, async () => {
    const definition = searchPartyDefinition([
        {
            fieldIds: [definition_js_1.PARTY_IDS.fieldIds.contactSummary],
            local: 'party_a_search',
            tier: 'q1',
        },
    ]);
    strict_1.default.deepEqual(compiledPartySearches(definition), [
        [
            `${definition_js_1.PARTY_IDS.namespace}:query.party_a_search`,
            'q1',
            true,
            'accepted',
            [definition_js_1.PARTY_IDS.fieldIds.contactSummary],
        ],
        [
            q1Search,
            'q0',
            false,
            'accepted',
            [
                definition_js_1.PARTY_IDS.fieldIds.number,
                definition_js_1.PARTY_IDS.fieldIds.name,
                definition_js_1.PARTY_IDS.fieldIds.contactSummary,
            ],
        ],
    ]);
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-search-positive-field', async (runtime) => {
        await assertFullVerification(runtime);
    }, definition);
});
// Review round 7's coverage gap: an assigned number that the create's
// read-back omits and that only a literal-true Q1 get selects is read through
// that get, not taken as its sentinel unread.
(0, node_test_1.default)('release verification reads an assigned number through a Q1 get whose filter is the literal true', { timeout: 300_000 }, async () => {
    const definition = q1WitnessPartyDefinition();
    const compiled = (0, compiler_js_1.compilePartyFixture)(definition).compiled;
    strict_1.default.deepEqual((0, compiler_js_1.projectionPayload)(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog)
        .queries.filter((query) => query.queryType === 'get' &&
        query.selections.some((selection) => selection.fieldId === accountNumber))
        .map((query) => [
        query.queryId,
        query.tier,
        query.filterPlan !== undefined,
        (0, index_js_1.inspectPredicateForExecution)(query.filter).outcome,
    ]), [[executedAccountGet, 'q1', true, 'accepted']]);
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-q1-witness', async (runtime) => {
        const party = storageEntity(runtime.storage, definition_js_1.PARTY_IDS.entityIds.party);
        await assertFullVerification(runtime);
        const executedIn = await admittedEvidence(runtime);
        const records = await storedRecords(runtime, party, executedIn.executed_tenant_id, executedIn.executed_environment_id, [accountNumber]);
        strict_1.default.ok(records.length > 0, 'verification arranged parties');
        for (const record of records) {
            strict_1.default.equal(record.values[accountNumber], (0, module_runtime_interpreter_js_1.verificationSentinelNumber)(record.recordId, accountNumber, storageColumn(party, accountNumber).fieldContract.bounds
                .maximumLength));
            strict_1.default.equal(record.archived, true, 'no party is left live');
        }
        // Only the number witness reads through the Q1 get: cleanup, the
        // typed-error probe and the declared evidence read `party_get`.
        const executor = new UnsupportedGetExecutor(runtime);
        await new release_verification_service_js_1.PostgresReleaseVerificationService(runtime.runtimePool).executeSemanticCandidateWithExecutor(runtime.contexts.a, await stagedInTenantA(runtime), executor);
        strict_1.default.ok(executor.queryIds.has(executedAccountGet), 'the witness read the account number through the Q1 get');
    }, definition);
});
// PUBLISH-RETRY-1 (review M2 of PUBLISH-SPEED-3-CLEANUP): batch 246's
// revision read refuses an unreadable record during the scenarios, so the
// test above no longer shows that a record unreadable only at cleanup refuses
// the release. Here `party_get` answers like every other get until the
// cleanup starts (`verificationCleanupFault` marks the first archive), then
// `unsupported`, with no record: the scenarios pass and the release is still
// refused, by name.
(0, node_test_1.default)('a probe record readable during the scenarios but unreadable only at cleanup refuses the release by name', { timeout: 300_000 }, async () => {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-unreadable-at-cleanup', async (runtime) => {
        const executor = new CleanupOnlyUnsupportedGetExecutor(runtime, partyGet);
        const staged = await stagedInTenantA(runtime);
        let outcome = null;
        try {
            outcome = await verification_cleanup_order_js_1.verificationCleanupFault.run(() => {
                executor.atCleanup = true;
            }, () => new release_verification_service_js_1.PostgresReleaseVerificationService(runtime.runtimePool).executeSemanticCandidateWithExecutor(runtime.contexts.a, staged, executor));
        }
        catch (error) {
            outcome = error;
        }
        strict_1.default.ok(executor.atCleanup, 'the cleanup did not start');
        strict_1.default.ok(executor.unsupportedAnswers > 0, 'no get was answered unsupported at cleanup');
        strict_1.default.equal(outcome?.code, 'VERIFICATION_PROBE_RECORD_UNREADABLE', `a record unreadable only at cleanup did not refuse the release: ${String(outcome instanceof Error ? outcome.message : JSON.stringify(outcome)).slice(0, 400)}`);
        // The scenarios passed: the refusal is the cleanup's own.
        strict_1.default.equal(outcome.cleanupError, undefined);
        const message = String(outcome.message);
        strict_1.default.ok(message.includes(`of ${definition_js_1.PARTY_IDS.entityIds.party} through ${partyGet} (unsupported`), message);
    }, q1WitnessPartyDefinition());
});
// Review round 8 (a): a literal-true search capped to one result returns the
// first match by record id, so for a value other records share it can return
// another record. Every arranged party takes the common bucket; R0 has the
// smallest record id. `party_search` (Q0, literal `true`, one result, the
// bucket only) sorts after `party_a_search` (Q1, `not(false)`, the original
// selections), which can return the arranged record by its name.
const bucketField = `${definition_js_1.PARTY_IDS.namespace}:field.party_bucket`;
const commonBucket = `${definition_js_1.PARTY_IDS.namespace}:option.party_bucket_common`;
const earliestPartyId = '00000000-0000-4000-8000-000000000001';
(0, node_test_1.default)('release verification witnesses search through an earlier working search when a capped search returns another record', { timeout: 300_000 }, async () => {
    const definition = cappedBucketPartyDefinition('earlier');
    strict_1.default.deepEqual(compiledPartySearches(definition).map((search) => [
        search[0],
        search[1],
        search[4],
    ]), [
        [
            `${definition_js_1.PARTY_IDS.namespace}:query.party_a_search`,
            'q1',
            [
                definition_js_1.PARTY_IDS.fieldIds.number,
                definition_js_1.PARTY_IDS.fieldIds.name,
                definition_js_1.PARTY_IDS.fieldIds.contactSummary,
            ],
        ],
        [q1Search, 'q0', [bucketField]],
    ]);
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-capped-earlier', async (runtime) => {
        await assertFullVerification(runtime);
        await reverifyWithEarliestBucketParty(runtime);
    }, definition);
});
// The same capped search sorting first among searches with no restricting
// filter: its bucket read returns R0, which is skipped, and the later
// `party_z_search` (Q0, literal `true`, the original selections) returns the
// arranged record by a text field.
(0, node_test_1.default)('release verification skips a capped search that returns another record and witnesses through a later search', { timeout: 300_000 }, async () => {
    const definition = cappedBucketPartyDefinition('later');
    strict_1.default.deepEqual(compiledPartySearches(definition).map((search) => [
        search[0],
        search[1],
        search[4],
    ]), [
        [q1Search, 'q0', [bucketField]],
        [
            unexecutedSearch,
            'q0',
            [
                definition_js_1.PARTY_IDS.fieldIds.number,
                definition_js_1.PARTY_IDS.fieldIds.name,
                definition_js_1.PARTY_IDS.fieldIds.contactSummary,
            ],
        ],
    ]);
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-capped-later', async (runtime) => {
        await assertFullVerification(runtime);
        await reverifyWithEarliestBucketParty(runtime);
    }, definition);
});
// Review round 8 (b): a filter that references no field and is true for every
// row restricts nothing, whether or not it is the literal `true`. Party's
// only plain get is Q1 filtered `not(false)`; its operations read back
// through the Q0 read-model get.
(0, node_test_1.default)('release verification archives through a Q1 get whose filter is a provably true composition', { timeout: 300_000 }, async () => {
    const definition = q1GetPartyDefinition(notFilter(literalFilter(false)));
    await (0, runtime_harness_js_1.withRealPartyRuntime)('verification-q1-get-not-false', async (runtime) => {
        await assertFullVerification(runtime);
        const executedIn = await admittedEvidence(runtime);
        for (const entityId of [
            definition_js_1.PARTY_IDS.entityIds.party,
            definition_js_1.PARTY_IDS.entityIds.role,
        ]) {
            const entity = storageEntity(runtime.storage, entityId);
            const records = await storedRecords(runtime, entity, executedIn.executed_tenant_id, executedIn.executed_environment_id, [
                entityId === definition_js_1.PARTY_IDS.entityIds.party
                    ? definition_js_1.PARTY_IDS.fieldIds.name
                    : definition_js_1.PARTY_IDS.fieldIds.roleKind,
            ]);
            strict_1.default.ok(records.length > 0, `verification arranged ${entityId}`);
            strict_1.default.deepEqual(records
                .filter((record) => !record.archived)
                .map((record) => record.recordId), [], `verification left no ${entityId} record live`);
        }
    }, definition);
});
// A composition of constants that is false for every row still restricts:
// Party's only plain get filtered `all(true, not(true))` can read no record,
// so cleanup has no reader for Party and says so instead of taking an empty
// answer as an archived record.
(0, node_test_1.default)('release verification refuses cleanup through a Q1 get whose filter is a constant false composition', { timeout: 300_000 }, async () => {
    const definition = q1GetPartyDefinition(allFilter(literalFilter(true), notFilter(literalFilter(true))));
    await strict_1.default.rejects((0, runtime_harness_js_1.withRealPartyRuntime)('verification-q1-get-constant-false', async () => {
        strict_1.default.fail('activation admitted a release whose probe records no get can read');
    }, definition), (error) => {
        strict_1.default.equal(error.code, 'VERIFICATION_PROBE_RECORD_UNREADABLE', String(error));
        strict_1.default.match(String(error), /of northstar\.party:entity\.party, which has no get that returns any live record by id/u);
        return true;
    });
});
/** Every record of an entity in one tenant environment, with field values. */
async function storedRecords(runtime, entity, tenantId, environmentId, fieldIds) {
    return (await runtime.adminPool.query(`SELECT ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(entity.recordIdentity.column)}::text AS record_id,
              ${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(entity.archive.archivedAtColumn)} IS NOT NULL AS archived,
              ${fieldIds
        .map((fieldId, index) => `${(0, fulfillment_js_1.quoteFulfillmentIdentifier)(storageColumn(entity, fieldId).physicalName)} AS value_${String(index)}`)
        .join(', ')}
         FROM ${(0, fulfillment_js_1.fulfillmentTable)(entity)}
        WHERE tenant_id = $1 AND environment_id = $2
        ORDER BY 1`, [tenantId, environmentId])).rows.map((row) => ({
        archived: row.archived === true,
        recordId: String(row.record_id),
        values: Object.fromEntries(fieldIds.map((fieldId, index) => [
            fieldId,
            row[`value_${String(index)}`],
        ])),
    }));
}
/**
 * The evidence activation persisted where verification executed, with the
 * scenarios it executed.
 */
async function admittedEvidence(runtime) {
    const evidence = await runtime.adminPool.query(`SELECT verification_evidence_id, executed_tenant_id,
            executed_environment_id, execution_scope
       FROM platform.release_verification_evidence
      WHERE release_root = $1
        AND tenant_id = executed_tenant_id
        AND environment_id = executed_environment_id`, [runtime.compiled.releaseRoot]);
    strict_1.default.equal(evidence.rows.length, 1);
    const executedIn = evidence.rows[0];
    const executed = await runtime.adminPool.query(`SELECT scenario_id FROM platform.release_verification_results
      WHERE tenant_id = $1 AND environment_id = $2
        AND verification_evidence_id = $3
      ORDER BY scenario_id`, [
        executedIn.executed_tenant_id,
        executedIn.executed_environment_id,
        executedIn.verification_evidence_id,
    ]);
    return {
        ...executedIn,
        scenarioIds: executed.rows.map((row) => row.scenario_id),
    };
}
/** Tenant a's staged candidate, which verification can execute again. */
async function stagedInTenantA(runtime) {
    const staged = await runtime.adminPool.query(`SELECT release_id, verification_evidence_id
       FROM platform.tenant_releases
      WHERE tenant_id = $1 AND environment_id = $2 AND content_hash = $3`, [
        runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId,
        runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId,
        runtime.compiled.releaseRoot,
    ]);
    strict_1.default.equal(staged.rows.length, 1);
    return {
        compiledRelease: runtime.compiled,
        evidenceId: staged.rows[0].verification_evidence_id,
        releaseId: staged.rows[0].release_id,
    };
}
/** Answers one get `unsupported` only once `atCleanup` is set. */
class CleanupOnlyUnsupportedGetExecutor {
    unsupportedQueryId;
    atCleanup = false;
    unsupportedAnswers = 0;
    #interpreter;
    constructor(runtime, unsupportedQueryId) {
        this.unsupportedQueryId = unsupportedQueryId;
        this.#interpreter = module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter.forReleaseVerification(runtime.runtimePool, humanActorIssuer());
    }
    execute(request) {
        if (!('arguments' in request) ||
            !this.atCleanup ||
            request.definition.queryId !== this.unsupportedQueryId)
            return this.#interpreter.execute(request);
        this.unsupportedAnswers++;
        const { infrastructure, ...definition } = request.definition;
        void infrastructure;
        return this.#interpreter.execute({ ...request, definition });
    }
    recordNonAccepted(request) {
        return this.#interpreter.recordNonAccepted(request);
    }
}
/**
 * Verification's interpreter, in sentinel mode, recording every query it runs
 * (the gateway passes it only the queries the gateway executes). Given a get,
 * it answers that get as it answers a get whose pinned contract it does not
 * support (no `infrastructure`): `unsupported`, with no record.
 */
class UnsupportedGetExecutor {
    unsupportedQueryId;
    queryIds = new Set();
    #interpreter;
    constructor(runtime, unsupportedQueryId = null) {
        this.unsupportedQueryId = unsupportedQueryId;
        this.#interpreter = module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter.forReleaseVerification(runtime.runtimePool, humanActorIssuer());
    }
    execute(request) {
        if (!('arguments' in request))
            return this.#interpreter.execute(request);
        this.queryIds.add(request.definition.queryId);
        if (request.definition.queryId !== this.unsupportedQueryId) {
            return this.#interpreter.execute(request);
        }
        const { infrastructure, ...definition } = request.definition;
        void infrastructure;
        return this.#interpreter.execute({ ...request, definition });
    }
    recordNonAccepted(request) {
        return this.#interpreter.recordNonAccepted(request);
    }
}
function storageEntity(storage, entityId) {
    const entity = storage.entities.find((candidate) => candidate.entityId === entityId);
    strict_1.default.ok(entity, `the storage target has no ${entityId}`);
    return entity;
}
function storageColumn(entity, fieldId) {
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
    strict_1.default.ok(column, `${entity.entityId} has no column for ${fieldId}`);
    return column;
}
/**
 * Party's own definition, numbered three ways (see `partyNumber` above); with
 * `unexecutedGets`, also the gets the gateway does not run (see
 * `unexecutedAccountGet` above).
 */
function numberedPartyDefinition({ unexecutedGets = false, } = {}) {
    const ns = definition_js_1.PARTY_IDS.namespace;
    const definition = structuredClone((0, definition_js_1.partyModuleDefinition)());
    const numbering = (local, prefix) => ({
        kind: 'documentSequence',
        minimumDigits: 6,
        prefix,
        sequenceId: `${ns}:document_sequence.${local}`,
        start: 1,
    });
    const reference = (kind, targetId) => ({
        kind,
        schemaVersion: 'v6',
        targetId,
    });
    const query = (local) => definition.queries.find((entry) => entry.queryId === `${ns}:query.${local}`);
    const selection = (queryId, fieldId, ordinal) => ({
        field: reference('fieldReference', fieldId),
        kind: 'querySelection',
        orderKey: ordinal * 10,
        schemaVersion: 'v6',
        selectionId: `${queryId.replace(':query.', ':selection.')}_${String(ordinal)}`,
    });
    const number = definition.fields.find((entry) => entry.fieldId === partyNumber);
    number.numbering = numbering('party', 'PTY');
    definition.fields.push({
        ...structuredClone(number),
        fieldId: accountNumber,
        label: 'Account number',
        numbering: numbering('party_account', 'ACC'),
        orderKey: 40,
        searchable: false,
    }, {
        ...structuredClone(number),
        entity: reference('entityReference', definition_js_1.PARTY_IDS.entityIds.role),
        fieldId: roleNumber,
        label: 'Role number',
        numbering: numbering('party_role', 'ROLE'),
        orderKey: 30,
    });
    const accountGet = structuredClone(query('party_get'));
    accountGet.queryId = `${ns}:query.party_account_get`;
    accountGet.selections = [
        selection(accountGet.queryId, accountNumber, 1),
        selection(accountGet.queryId, definition_js_1.PARTY_IDS.fieldIds.name, 2),
    ];
    definition.queries.push(accountGet);
    if (unexecutedGets) {
        const never = {
            kind: 'booleanPredicate',
            schemaVersion: 'v6',
            value: false,
        };
        const executedGet = structuredClone(query('party_get'));
        executedGet.queryId = executedAccountGet;
        executedGet.selections = [
            selection(executedGet.queryId, accountNumber, 1),
            selection(executedGet.queryId, definition_js_1.PARTY_IDS.fieldIds.name, 2),
        ];
        accountGet.filter = never;
        const roleGet = structuredClone(query('party_role_get'));
        roleGet.queryId = unexecutedRoleGet;
        roleGet.filter = never;
        roleGet.selections = [selection(roleGet.queryId, roleNumber, 1)];
        definition.queries.push(executedGet, roleGet);
    }
    for (const local of [
        'party_role_list',
        'party_role_search',
        'party_role_resolve',
    ]) {
        const entry = query(local);
        entry.selections.push(selection(entry.queryId, roleNumber, entry.selections.length + 1));
    }
    const resolve = query('party_role_resolve');
    resolve.resolveMatchKeys = [
        {
            authority: 'identifier',
            field: reference('fieldReference', roleNumber),
            kind: 'resolveMatchKey',
            matchKeyId: `${ns}:resolve-key.party_role_number`,
            orderKey: 10,
            schemaVersion: 'v6',
        },
        ...(resolve.resolveMatchKeys ?? []).map((key) => ({
            ...key,
            orderKey: Number(key.orderKey) + 10,
        })),
    ];
    return definition;
}
/**
 * Party's own definition with its search made Q1 (the literal `true` filter,
 * its id and selections kept) and a later Q0 copy filtered `false` with fresh
 * ids (see `q1Search` above).
 */
function q1SearchPartyDefinition() {
    const definition = structuredClone((0, definition_js_1.partyModuleDefinition)());
    const search = definition.queries.find((entry) => entry.queryId === q1Search);
    const unexecuted = structuredClone(search);
    unexecuted.queryId = unexecutedSearch;
    unexecuted.selections = unexecuted.selections.map((selection) => ({
        ...selection,
        selectionId: String(selection.selectionId).replace('.party_search_', '.party_z_search_'),
    }));
    unexecuted.filter = {
        kind: 'booleanPredicate',
        schemaVersion: 'v6',
        value: false,
    };
    search.tier = 'q1';
    definition.queries.push(unexecuted);
    return definition;
}
/**
 * Party's own definition with its plain get made Q1 (the literal `true`
 * filter unless another is given, its id and selections kept) and Party's
 * operations reading back through a Q0 copy with a read model (see `q1Get`
 * above).
 */
function q1GetPartyDefinition(filter) {
    const definition = structuredClone((0, definition_js_1.partyModuleDefinition)());
    const get = definition.queries.find((entry) => entry.queryId === q1Get);
    const readBack = structuredClone(get);
    readBack.queryId = readModelGet;
    readBack.selections = readBack.selections.map((selection) => ({
        ...selection,
        selectionId: String(selection.selectionId).replace('.party_get_', '.party_read_back_get_'),
    }));
    readBack.readModel = {
        binding: `${definition_js_1.PARTY_IDS.namespace}:binding.party_read_back`,
        capability: {
            kind: 'capabilityReference',
            schemaVersion: 'v6',
            targetId: `${definition_js_1.PARTY_IDS.namespace}:capability.standard_surface_content`,
        },
        queries: {},
        resultFields: {},
    };
    get.tier = 'q1';
    if (filter)
        get.filter = filter;
    definition.queries.push(readBack);
    for (const operation of definition.operations) {
        if (operation.effect.entity?.targetId !== definition_js_1.PARTY_IDS.entityIds.party) {
            continue;
        }
        operation.readBack = {
            kind: 'queryReference',
            schemaVersion: 'v6',
            targetId: readModelGet,
        };
    }
    return definition;
}
/** A comparison of the party's name with a text literal, as a query filter. */
function nameFilter(operator, value) {
    return {
        field: {
            kind: 'fieldReference',
            schemaVersion: 'v6',
            targetId: definition_js_1.PARTY_IDS.fieldIds.name,
        },
        kind: 'fieldComparisonPredicate',
        operator,
        schemaVersion: 'v6',
        value: { kind: 'textValue', schemaVersion: 'v6', value },
    };
}
function literalFilter(value) {
    return { kind: 'booleanPredicate', schemaVersion: 'v6', value };
}
/**
 * Party's own definition with its searches as listed: `party_search` itself,
 * or a copy of it with fresh ids, with the given tier and, when given, filter
 * and selected fields.
 */
function searchPartyDefinition(searches) {
    const definition = structuredClone((0, definition_js_1.partyModuleDefinition)());
    const original = definition.queries.find((entry) => entry.queryId === q1Search);
    const source = structuredClone(original);
    for (const search of searches) {
        let query = original;
        if (search.local !== 'party_search') {
            query = structuredClone(source);
            query.queryId = `${definition_js_1.PARTY_IDS.namespace}:query.${search.local}`;
            query.selections = query.selections.map((selection) => ({
                ...selection,
                selectionId: String(selection.selectionId).replace('.party_search_', `.${search.local}_`),
            }));
            definition.queries.push(query);
        }
        query.tier = search.tier;
        if (search.filter)
            query.filter = search.filter;
        if (search.fieldIds) {
            const fieldIds = search.fieldIds;
            query.selections = query.selections.filter((selection) => fieldIds.includes(String(selection.field.targetId)));
        }
    }
    return definition;
}
/**
 * `numberedPartyDefinition`, with the account number selected only by
 * `party_z_account_get`, a Q1 get with the literal `true` filter sorting
 * after the read-back `party_get` (see `executedAccountGet`).
 */
function q1WitnessPartyDefinition() {
    const definition = numberedPartyDefinition();
    const get = definition.queries.find((entry) => entry.queryId === unexecutedAccountGet);
    get.queryId = executedAccountGet;
    get.selections = get.selections.map((selection) => ({
        ...selection,
        selectionId: String(selection.selectionId).replace('.party_account_get_', '.party_z_account_get_'),
    }));
    get.tier = 'q1';
    return definition;
}
/** The party's searches as compiled: id, tier, plan, fence outcome, fields. */
function compiledPartySearches(definition) {
    return (0, compiler_js_1.projectionPayload)((0, compiler_js_1.compilePartyFixture)(definition).compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog)
        .queries.filter((query) => query.sourceEntityId === definition_js_1.PARTY_IDS.entityIds.party &&
        query.queryType === 'search')
        .map((query) => [
        query.queryId,
        query.tier,
        query.filterPlan !== undefined,
        (0, index_js_1.inspectPredicateForExecution)(query.filter).outcome,
        query.selections.map((selection) => selection.fieldId),
    ]);
}
/**
 * Activation's release verification executed every scenario, the party's
 * search-exclusion probe included, with nothing derived.
 */
async function assertFullVerification(runtime) {
    const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(runtime.compiled).plan;
    strict_1.default.ok(plan.scenarios.some((scenario) => scenario.kind === 'searchableExclusion' &&
        scenario.entityId === definition_js_1.PARTY_IDS.entityIds.party), 'the plan probes the party search');
    const executedIn = await admittedEvidence(runtime);
    strict_1.default.equal(executedIn.execution_scope, 'FULL', 'nothing was derived');
    strict_1.default.deepEqual(executedIn.scenarioIds, plan.scenarios.map((scenario) => scenario.scenarioId).toSorted(), 'release verification executed every scenario');
}
/** Creates a party with the given name in tenant a, through the gateway. */
async function createParty(runtime, name) {
    const partyId = (0, node_crypto_1.randomUUID)();
    const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
        recordId: partyId,
        values: {
            [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: 'search@example.test',
            [definition_js_1.PARTY_IDS.fieldIds.name]: name,
            [definition_js_1.PARTY_IDS.fieldIds.number]: `P-${partyId.slice(0, 8)}`,
        },
    });
    strict_1.default.equal(created.outcome, 'succeeded');
    return partyId;
}
/** The record ids a party search returns for a text, through the gateway. */
async function searchParty(runtime, local, text) {
    const result = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, local, {
        text,
    });
    return result.records.map((record) => record.recordId);
}
function notFilter(term) {
    return { kind: 'notPredicate', schemaVersion: 'v6', term };
}
function allFilter(...terms) {
    return { kind: 'allPredicate', schemaVersion: 'v6', terms };
}
/**
 * Party's own definition with a required searchable enum, `party_bucket`,
 * whose first option every arranged party takes, and `party_search` capped
 * to one result and selecting only that enum. With `earlier`, a Q1 copy of
 * the original search filtered `not(false)` sorts before it
 * (`party_a_search`); otherwise a Q0 copy sorts after it (`party_z_search`).
 */
function cappedBucketPartyDefinition(copy) {
    const ns = definition_js_1.PARTY_IDS.namespace;
    const definition = structuredClone((0, definition_js_1.partyModuleDefinition)());
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'none',
        entity: {
            kind: 'entityReference',
            schemaVersion: 'v6',
            targetId: definition_js_1.PARTY_IDS.entityIds.party,
        },
        fieldId: bucketField,
        fieldType: {
            kind: 'enumFieldType',
            options: [
                [commonBucket, 'Common'],
                [`${ns}:option.party_bucket_rare`, 'Rare'],
            ].map(([optionId, label], index) => ({
                kind: 'enumOption',
                label,
                optionId,
                orderKey: (index + 1) * 10,
                schemaVersion: 'v6',
            })),
            schemaVersion: 'v6',
        },
        kind: 'fieldDefinition',
        label: 'Bucket',
        orderKey: 5,
        presence: 'required',
        reportable: true,
        schemaVersion: 'v6',
        searchable: true,
    });
    const search = definition.queries.find((entry) => entry.queryId === q1Search);
    const local = copy === 'earlier' ? 'party_a_search' : 'party_z_search';
    const other = structuredClone(search);
    other.queryId = `${ns}:query.${local}`;
    other.selections = other.selections.map((selection) => ({
        ...selection,
        selectionId: String(selection.selectionId).replace('.party_search_', `.${local}_`),
    }));
    if (copy === 'earlier') {
        other.tier = 'q1';
        other.filter = notFilter(literalFilter(false));
    }
    definition.queries.push(other);
    search.maximumResultCount = 1;
    search.selections = [
        {
            field: {
                kind: 'fieldReference',
                schemaVersion: 'v6',
                targetId: bucketField,
            },
            kind: 'querySelection',
            orderKey: 10,
            schemaVersion: 'v6',
            selectionId: `${ns}:selection.party_search_bucket`,
        },
    ];
    return definition;
}
/**
 * In tenant a, a live party R0 with the smallest record id and the common
 * bucket, which the capped search returns for that value; then verification
 * runs again there, with R0 in its way.
 */
async function reverifyWithEarliestBucketParty(runtime) {
    const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
        recordId: earliestPartyId,
        values: {
            [bucketField]: commonBucket,
            [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: 'r0@example.test',
            [definition_js_1.PARTY_IDS.fieldIds.name]: 'Earliest Party',
            [definition_js_1.PARTY_IDS.fieldIds.number]: 'P-R0',
        },
    });
    strict_1.default.equal(created.outcome, 'succeeded');
    strict_1.default.deepEqual(await searchParty(runtime, 'party_search', commonBucket), [earliestPartyId], 'the capped search returns R0 for the common bucket');
    await new release_verification_service_js_1.PostgresReleaseVerificationService(runtime.runtimePool).executeSemanticCandidateWithExecutor(runtime.contexts.a, await stagedInTenantA(runtime), new UnsupportedGetExecutor(runtime));
}
function humanActorIssuer() {
    return new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
        async resolve(context) {
            return {
                approvingHumanId: null,
                delegation: null,
                executionPrincipal: { kind: 'HUMAN', principalId: context.principalId },
                initiatingHumanId: context.principalId,
                subject: null,
            };
        },
    });
}
