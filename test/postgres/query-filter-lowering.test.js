"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-177 (estimate 26 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/domain/src/party/index.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const runtime_harness_js_1 = require("../fixtures/g2/party/runtime-harness.js");
const demonstrateMissingIndex = process.env.Q1P1_DEMONSTRATE_MISSING_INDEX === 'foldedEquality';
const demonstrateUnboundedScan = process.env.Q1P1_DEMONSTRATE_UNBOUNDED_SCAN === 'tenant';
const demonstrateRawTotalization = process.env.Q1P1_DEMONSTRATE_RAW_TOTALIZATION === '1';
const demonstrateMissingPolicy = process.env.Q1P1_DEMONSTRATE_MISSING_POLICY === '1';
const demonstrateMissingTenantRls = process.env.Q1P1_DEMONSTRATE_MISSING_TENANT_RLS === '1';
const demonstrateAggregateMissingArchive = process.env.Q1P3B_DEMONSTRATE_MISSING_ARCHIVE === '1';
const demonstrateAggregateMissingIndex = process.env.Q1P3B_DEMONSTRATE_MISSING_INDEX === '1';
const demonstrateAggregateMissingPolicy = process.env.Q1P3B_DEMONSTRATE_MISSING_POLICY === '1';
const differentialRows = [
    {
        contact: null,
        id: 'd1000000-0000-4000-8000-000000000001',
        name: 'Absent contact',
        number: 'Q1-DIFF-1',
    },
    {
        contact: 'Alpha',
        id: 'd1000000-0000-4000-8000-000000000002',
        name: 'Low contact',
        number: 'Q1-DIFF-2',
    },
    {
        contact: 'm',
        id: 'd1000000-0000-4000-8000-000000000003',
        name: 'Equal contact',
        number: 'Q1-DIFF-3',
    },
    {
        contact: 'zulu',
        id: 'd1000000-0000-4000-8000-000000000004',
        name: 'High contact',
        number: 'Q1-DIFF-4',
    },
];
const aggregateIds = Object.freeze({
    amountField: `${definition_js_1.PARTY_IDS.namespace}:field.q1_aggregate_amount`,
    atTimeParameter: `${definition_js_1.PARTY_IDS.namespace}:parameter.q1_aggregate_at_time`,
    effectiveAtField: `${definition_js_1.PARTY_IDS.namespace}:field.q1_aggregate_effective_at`,
    policyQuery: `${definition_js_1.PARTY_IDS.namespace}:query.party_q1_aggregate_policy`,
    query: `${definition_js_1.PARTY_IDS.namespace}:query.party_q1_aggregate_sum`,
    selection: `${definition_js_1.PARTY_IDS.namespace}:selection.party_q1_aggregate_sum`,
    stockField: `${definition_js_1.PARTY_IDS.namespace}:field.q1_aggregate_stock`,
    stockParameter: `${definition_js_1.PARTY_IDS.namespace}:parameter.q1_aggregate_stock`,
});
(0, node_test_1.default)('q1 filters preserve total semantics, cost classes, policy narrowing, and provider conjunctions', async () => {
    const definition = q1PartyDefinition();
    await (0, runtime_harness_js_1.withRealPartyRuntime)('q1-p1-query-filter-lowering', async (runtime) => {
        const party = runtime.storage.entities.find((entity) => entity.entityId === definition_js_1.PARTY_IDS.entityIds.party);
        strict_1.default.ok(party);
        const nameColumn = requiredColumn(party, definition_js_1.PARTY_IDS.fieldIds.name);
        const contactColumn = requiredColumn(party, definition_js_1.PARTY_IDS.fieldIds.contactSummary);
        const nameFolded = party.foldedColumns.find((column) => column.canonicalFieldId === definition_js_1.PARTY_IDS.fieldIds.name);
        strict_1.default.ok(nameFolded);
        const nameIndex = party.indexes.find((index) => index.indexKind === 'foldedAccess' &&
            index.columnNames.includes(nameFolded.physicalName));
        strict_1.default.ok(nameIndex);
        const tenantScopeIndexNames = [
            ...party.uniqueKeys.map((unique) => unique.physicalName),
            ...party.indexes
                .filter((index) => index.indexKind === 'caseInsensitiveUnique')
                .map((index) => index.physicalName),
        ];
        strict_1.default.equal(tenantScopeIndexNames.length, 2, 'the business key must expose both physical uniqueness enforcers');
        for (const row of differentialRows) {
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                recordId: row.id,
                values: {
                    ...(row.contact === null
                        ? {}
                        : { [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: row.contact }),
                    [definition_js_1.PARTY_IDS.fieldIds.name]: row.name,
                    [definition_js_1.PARTY_IDS.fieldIds.number]: row.number,
                },
            });
        }
        const queryCases = [
            'q1_equals',
            'q1_not_equals',
            'q1_less',
            'q1_greater',
            'q1_not_less',
            'q1_all',
            'q1_any',
            'q1_false',
            'q1_true',
        ];
        for (const localId of queryCases) {
            const compiled = compiledQuery(runtime.views.a, localId);
            const actual = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, `party_${localId}`, { limit: 100 });
            const expected = differentialRows
                .filter((row) => evaluate(compiled.filter, row.contact))
                .map((row) => row.id)
                .sort();
            strict_1.default.deepEqual(actual.records
                .map((record) => record.recordId)
                .filter((recordId) => differentialRows.some((row) => row.id === recordId))
                .sort(), expected, localId);
        }
        const totalized = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_q1_not_less', { limit: 100 });
        const rawIds = await rawNegatedLessThan(runtime.runtimePool, runtime.contexts.a, party, contactColumn.physicalName, 'm');
        const totalizedIds = totalized.records
            .map((record) => record.recordId)
            .filter((recordId) => differentialRows.some((row) => row.id === recordId))
            .sort();
        strict_1.default.equal(rawIds.includes(differentialRows[0].id), false);
        strict_1.default.equal(totalizedIds.includes(differentialRows[0].id), true);
        strict_1.default.notDeepEqual(rawIds, totalizedIds);
        if (demonstrateRawTotalization) {
            strict_1.default.deepEqual(rawIds, totalizedIds);
        }
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: 'd1000000-0000-4000-8000-000000000005',
            values: {
                [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: 'zulu',
                [definition_js_1.PARTY_IDS.fieldIds.name]: 'Index Probe',
                [definition_js_1.PARTY_IDS.fieldIds.number]: 'Q1-INDEX-1',
            },
        });
        const indexedResult = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_q1_indexed', { limit: 100 });
        strict_1.default.deepEqual(indexedResult.records.map((record) => record.recordId), ['d1000000-0000-4000-8000-000000000005']);
        await insertPlannerRows(runtime.adminPool, party, nameColumn.physicalName, contactColumn.physicalName);
        await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(party.physicalTableName)}`);
        const observedProbeIds = new Set();
        const indexedPlan = compiledQuery(runtime.views.a, 'q1_indexed').filterPlan;
        strict_1.default.ok(indexedPlan);
        if (demonstrateMissingIndex) {
            await runtime.adminPool.query(`DROP INDEX north_star_module.${quoted(nameIndex.physicalName)}`);
            await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(party.physicalTableName)}`);
        }
        const indexedEvidence = await explainPlans(runtime.runtimePool, runtime.adminPool, runtime.contexts.a, party, [indexedPlan], [nameIndex.physicalName]);
        strict_1.default.equal(indexedEvidence.indexDeltas.get(nameIndex.physicalName), 1n);
        strict_1.default.equal(indexedEvidence.plan.rowsRemoved, 0);
        strict_1.default.ok(indexedEvidence.plan.indexNames.has(nameIndex.physicalName));
        observedProbeIds.add('Q1-P1/indexed-folded-equality');
        const boundedPlan = compiledQuery(runtime.views.a, 'q1_scan').filterPlan;
        strict_1.default.ok(boundedPlan);
        const boundedEvidence = await explainPlans(runtime.runtimePool, runtime.adminPool, runtime.contexts.a, party, [boundedPlan], tenantScopeIndexNames, demonstrateUnboundedScan);
        const usedTenantScopeIndexes = tenantScopeIndexNames.filter((indexName) => boundedEvidence.plan.indexNames.has(indexName) &&
            boundedEvidence.indexDeltas.get(indexName) === 1n);
        console.log(`Q1-P1 tenant probe candidates=${tenantScopeIndexNames.join(',')} observed=${[...boundedEvidence.plan.indexNames].join(',')} sequential=${String(boundedEvidence.plan.sequentialScan)} removed=${String(boundedEvidence.plan.rowsRemoved)} deltas=${tenantScopeIndexNames.map((indexName) => `${indexName}:${String(boundedEvidence.indexDeltas.get(indexName))}`).join(',')}`);
        strict_1.default.equal(usedTenantScopeIndexes.length, 1, 'exactly one physical business-key index must execute as the tenant bound');
        strict_1.default.deepEqual([...boundedEvidence.plan.indexNames], usedTenantScopeIndexes);
        for (const indexName of tenantScopeIndexNames) {
            strict_1.default.equal(boundedEvidence.indexDeltas.get(indexName), usedTenantScopeIndexes.includes(indexName) ? 1n : 0n);
        }
        strict_1.default.equal(boundedEvidence.plan.sequentialScan, false);
        strict_1.default.ok(boundedEvidence.plan.rowsRemoved > 0);
        observedProbeIds.add('Q1-P1/tenant-bounded-scan');
        strict_1.default.deepEqual([...observedProbeIds].sort(), index_js_2.PREDICATE_LOWERING_TABLE.filter((row) => row.providerProbeId.startsWith('Q1-P1/'))
            .map((row) => row.providerProbeId)
            .sort());
        const policyAllowed = 'e1000000-0000-4000-8000-000000000001';
        const policyBlocked = 'e1000000-0000-4000-8000-000000000002';
        const archived = 'e1000000-0000-4000-8000-000000000003';
        const otherTenant = 'e1000000-0000-4000-8000-000000000004';
        const otherEnvironment = 'e1000000-0000-4000-8000-000000000005';
        for (const [view, recordId, number, name, contact] of [
            [
                runtime.views.a,
                policyAllowed,
                'Q1-POLICY-1',
                'Policy Needle',
                'allowed',
            ],
            [
                runtime.views.a,
                policyBlocked,
                'Q1-POLICY-2',
                'Policy Needle',
                'blocked',
            ],
            [
                runtime.views.a,
                archived,
                'Q1-ARCHIVE-1',
                'Mandatory Needle',
                'allowed',
            ],
            [
                runtime.views.b,
                otherTenant,
                'Q1-TENANT-1',
                'Mandatory Needle',
                'allowed',
            ],
        ]) {
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, view, 'party_create', {
                recordId,
                values: {
                    [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: contact,
                    [definition_js_1.PARTY_IDS.fieldIds.name]: name,
                    [definition_js_1.PARTY_IDS.fieldIds.number]: number,
                },
            });
        }
        await insertCrossEnvironmentRow(runtime.adminPool, party, nameColumn.physicalName, contactColumn.physicalName, otherEnvironment);
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_archive', {
            expectedRevision: 1,
            recordId: archived,
        });
        if (demonstrateMissingTenantRls) {
            await runtime.adminPool.query(`ALTER TABLE north_star_module.${quoted(party.physicalTableName)} DISABLE ROW LEVEL SECURITY`);
        }
        const mandatoryDefault = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_q1_mandatory', { limit: 100 });
        strict_1.default.deepEqual(mandatoryDefault.records, []);
        const mandatoryExplicit = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_q1_mandatory', { includeArchived: true, limit: 100 });
        strict_1.default.deepEqual(mandatoryExplicit.records.map((record) => record.recordId), [archived]);
        const base = await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_q1_policy_base', { limit: 100 });
        strict_1.default.deepEqual(base.records.map((record) => record.recordId).sort(), [policyAllowed, policyBlocked].sort());
        const contribution = compiledQuery(runtime.views.a, 'q1_policy_contribution');
        const policyGateway = {
            async narrow() {
                return {
                    filter: contribution.filter,
                    filterPlan: contribution.filterPlan,
                };
            },
        };
        strict_1.default.ok(contribution.filterPlan);
        strict_1.default.equal(contribution.filterPlan.root.kind, 'fieldComparisonPredicate');
        if (contribution.filterPlan.root.kind !== 'fieldComparisonPredicate') {
            strict_1.default.fail('policy contribution must compile to a comparison');
        }
        const mismatchedPlan = {
            ...contribution.filterPlan,
            root: {
                ...contribution.filterPlan.root,
                value: {
                    kind: 'textValue',
                    schemaVersion: contribution.filterPlan.root.value.schemaVersion,
                    value: 'blocked',
                },
            },
        };
        let malformedExecutorCount = 0;
        const malformedGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), {
            async execute() {
                malformedExecutorCount += 1;
                throw new Error('malformed policy plan reached the provider');
            },
        }, undefined, {
            async narrow() {
                return {
                    filter: contribution.filter,
                    filterPlan: mismatchedPlan,
                };
            },
        });
        await strict_1.default.rejects(() => malformedGateway.invoke(runtime.views.a, {
            arguments: { limit: 100 },
            queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_q1_policy_base`,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        }), (error) => error instanceof semantic_query_gateway_js_1.MalformedQueryPolicyNarrowingError);
        strict_1.default.equal(malformedExecutorCount, 0);
        const narrowedGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtime.runtimePool, actorIssuer()), undefined, demonstrateMissingPolicy ? undefined : policyGateway);
        const narrowed = await narrowedGateway.invoke(runtime.views.a, {
            arguments: { limit: 100 },
            queryId: `${definition_js_1.PARTY_IDS.namespace}:query.party_q1_policy_base`,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        });
        strict_1.default.deepEqual(narrowed.records.map((record) => record.recordId), [policyAllowed]);
        const basePlan = compiledQuery(runtime.views.a, 'q1_policy_base').filterPlan;
        strict_1.default.ok(basePlan);
        strict_1.default.ok(contribution.filterPlan);
        const policyEvidence = await explainPlans(runtime.runtimePool, runtime.adminPool, runtime.contexts.a, party, [basePlan, contribution.filterPlan], [nameIndex.physicalName]);
        strict_1.default.ok(policyEvidence.plan.indexNames.has(nameIndex.physicalName));
        strict_1.default.equal(policyEvidence.plan.rowsRemoved, 1);
        console.log(`Q1-P1 provider probes: indexed=${nameIndex.physicalName} delta=${String(indexedEvidence.indexDeltas.get(nameIndex.physicalName))} removed=${String(indexedEvidence.plan.rowsRemoved)} tenant=${usedTenantScopeIndexes[0]} delta=1 removed=${String(boundedEvidence.plan.rowsRemoved)} policy_removed=${String(policyEvidence.plan.rowsRemoved)} raw_absent=${String(rawIds.includes(differentialRows[0].id))} total_absent=${String(totalizedIds.includes(differentialRows[0].id))}`);
    }, definition);
});
(0, node_test_1.default)('q1 required sum executes through the real gateway with typed parameters and provider-owned narrowing', async () => {
    const definition = q1AggregatePartyDefinition();
    await (0, runtime_harness_js_1.withRealPartyRuntime)('q1-p3b-required-sum-lowering', async (runtime) => {
        const party = runtime.storage.entities.find((entity) => entity.entityId === definition_js_1.PARTY_IDS.entityIds.party);
        strict_1.default.ok(party);
        const amountColumn = requiredColumn(party, aggregateIds.amountField);
        const effectiveAtColumn = requiredColumn(party, aggregateIds.effectiveAtField);
        const stockColumn = requiredColumn(party, aggregateIds.stockField);
        const stockFolded = party.foldedColumns.find((column) => column.canonicalFieldId === aggregateIds.stockField);
        strict_1.default.ok(stockFolded);
        const stockIndex = party.indexes.find((index) => index.indexKind === 'foldedAccess' &&
            index.columnNames.includes(stockFolded.physicalName));
        strict_1.default.ok(stockIndex);
        const rls = await runtime.adminPool.query(`SELECT c.relforcerowsecurity AS forced,
                array_agg(p.cmd ORDER BY p.cmd) AS policy_commands
           FROM pg_catalog.pg_class AS c
           JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
           LEFT JOIN pg_catalog.pg_policies AS p
             ON p.schemaname = n.nspname AND p.tablename = c.relname
          WHERE n.nspname = 'north_star_module' AND c.relname = $1
          GROUP BY c.relforcerowsecurity`, [party.physicalTableName]);
        strict_1.default.deepEqual(rls.rows, [
            {
                forced: true,
                policy_commands: [
                    ...runtime.storage.rlsGrantTemplate.policyCommands,
                ].sort(),
            },
        ]);
        const arguments_ = {
            [aggregateIds.atTimeParameter]: '2026-06-01T00:00:00.000Z',
            [aggregateIds.stockParameter]: 'STOCK-A',
        };
        const empty = await runtime.queryGateway.invokeAggregate(runtime.views.b, {
            arguments: arguments_,
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        });
        assertAggregateValue(empty, '0');
        const activeAllowed = [
            ['a3000000-0000-4000-8000-000000000001', '-0.25'],
            ['a3000000-0000-4000-8000-000000000002', '1.000001'],
            ['a3000000-0000-4000-8000-000000000003', '0.000001'],
        ];
        const policyBlocked = 'a3000000-0000-4000-8000-000000000004';
        const archived = 'a3000000-0000-4000-8000-000000000005';
        const later = 'a3000000-0000-4000-8000-000000000006';
        const otherStock = 'a3000000-0000-4000-8000-000000000007';
        for (const [recordId, amount] of activeAllowed) {
            await createAggregateParty(runtime, runtime.views.a, {
                amount,
                contact: 'allowed',
                effectiveAt: '2026-01-01T00:00:00.000Z',
                recordId,
                stock: 'STOCK-A',
            });
        }
        await createAggregateParty(runtime, runtime.views.a, {
            amount: '10',
            contact: 'blocked',
            effectiveAt: '2026-01-01T00:00:00.000Z',
            recordId: policyBlocked,
            stock: 'STOCK-A',
        });
        await createAggregateParty(runtime, runtime.views.a, {
            amount: '100',
            contact: 'allowed',
            effectiveAt: '2026-01-01T00:00:00.000Z',
            recordId: archived,
            stock: 'STOCK-A',
        });
        await createAggregateParty(runtime, runtime.views.a, {
            amount: '1000',
            contact: 'allowed',
            effectiveAt: '2027-01-01T00:00:00.000Z',
            recordId: later,
            stock: 'STOCK-A',
        });
        await createAggregateParty(runtime, runtime.views.a, {
            amount: '2000',
            contact: 'allowed',
            effectiveAt: '2026-01-01T00:00:00.000Z',
            recordId: otherStock,
            stock: 'STOCK-B',
        });
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_archive', {
            expectedRevision: 1,
            recordId: archived,
        });
        await createAggregateParty(runtime, runtime.views.b, {
            amount: '4000',
            contact: 'allowed',
            effectiveAt: '2026-01-01T00:00:00.000Z',
            recordId: 'a3000000-0000-4000-8000-000000000008',
            stock: 'STOCK-A',
        });
        await insertAggregateCrossEnvironmentRow(runtime.adminPool, party, {
            amountColumn: amountColumn.physicalName,
            effectiveAtColumn: effectiveAtColumn.physicalName,
            recordId: 'a3000000-0000-4000-8000-000000000009',
            stockColumn: stockColumn.physicalName,
        });
        await insertAggregatePlannerRows(runtime.adminPool, party, {
            amountColumn: amountColumn.physicalName,
            effectiveAtColumn: effectiveAtColumn.physicalName,
            stockColumn: stockColumn.physicalName,
        });
        await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(party.physicalTableName)}`);
        const compiled = compiledAggregateQuery(runtime.views.a, aggregateIds.query);
        const policy = compiledAggregateQuery(runtime.views.a, aggregateIds.policyQuery);
        const policyGateway = {
            async narrow() {
                return { filter: policy.filter, filterPlan: policy.filterPlan };
            },
        };
        let malformedExecutorCount = 0;
        const malformedGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), {
            async execute() {
                throw new Error('record executor must not receive an aggregate');
            },
            async executeAggregate() {
                malformedExecutorCount += 1;
                throw new Error('malformed parameter reached the provider');
            },
        });
        for (const malformedAtTime of [
            false,
            '2026-02-30T00:00:00.000Z',
            '2026-01-01T24:00:00.000Z',
            '2026-01-01T00:00:00.000+00:00',
            '2026-01-01T00:00:00Z',
        ]) {
            await strict_1.default.rejects(() => malformedGateway.invokeAggregate(runtime.views.a, {
                arguments: {
                    ...arguments_,
                    [aggregateIds.atTimeParameter]: malformedAtTime,
                },
                queryId: aggregateIds.query,
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            }), (error) => error instanceof semantic_query_gateway_js_1.MalformedSemanticQueryRequestError);
        }
        strict_1.default.equal(malformedExecutorCount, 0);
        let malformedCatalogExecutorCount = 0;
        const malformedCatalogGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), {
            async execute() {
                throw new Error('record executor must not receive an aggregate');
            },
            async executeAggregate() {
                malformedCatalogExecutorCount += 1;
                throw new Error('malformed aggregate catalog reached the provider');
            },
        });
        const mismatchedParameterView = await issuedViewWithMutatedAggregateQuery(runtime.views.a, aggregateIds.query, (query) => {
            strict_1.default.ok(Array.isArray(query.parameters));
            const parameter = query.parameters.find((candidate) => isRecord(candidate) &&
                candidate.parameterId === aggregateIds.atTimeParameter);
            strict_1.default.ok(isRecord(parameter));
            parameter.parameterType = {
                kind: 'textFieldType',
                maximumLength: 40,
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            };
        });
        await strict_1.default.rejects(() => malformedCatalogGateway.invokeAggregate(mismatchedParameterView, {
            arguments: {
                ...arguments_,
                [aggregateIds.atTimeParameter]: 'infinity',
            },
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        }), (error) => error instanceof semantic_query_gateway_js_1.MalformedPinnedQueryCatalogError);
        const mismatchedResultView = await issuedViewWithMutatedAggregateQuery(runtime.views.a, aggregateIds.query, (query) => {
            strict_1.default.ok(isRecord(query.aggregate));
            query.aggregate.resultType = {
                baseUnit: {
                    kind: 'unitReference',
                    schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
                    targetId: `${definition_js_1.PARTY_IDS.namespace}:unit.review_mismatch`,
                },
                kind: 'quantityAggregateResultType',
                precision: 38,
                scale: 6,
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            };
        });
        await strict_1.default.rejects(() => malformedCatalogGateway.invokeAggregate(mismatchedResultView, {
            arguments: arguments_,
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        }), (error) => error instanceof semantic_query_gateway_js_1.MalformedPinnedQueryCatalogError);
        const mismatchedMeasureBaseUnitView = await issuedViewWithMutatedAggregateQuery(runtime.views.a, aggregateIds.query, (query) => {
            const declaredBaseUnit = {
                kind: 'unitReference',
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
                targetId: `${definition_js_1.PARTY_IDS.namespace}:unit.declared`,
            };
            const relabelledBaseUnit = {
                kind: 'unitReference',
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
                targetId: `${definition_js_1.PARTY_IDS.namespace}:unit.relabelled`,
            };
            strict_1.default.ok(isRecord(query.aggregate));
            query.aggregate.measureFieldType = {
                baseUnit: declaredBaseUnit,
                kind: 'quantityFieldType',
                precision: 20,
                representation: 'canonicalString',
                scale: 6,
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            };
            query.aggregate.resultType = {
                baseUnit: relabelledBaseUnit,
                kind: 'quantityAggregateResultType',
                precision: 38,
                scale: 6,
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            };
            strict_1.default.ok(isRecord(query.aggregatePlan));
            query.aggregatePlan.sourceFieldType = {
                baseUnit: relabelledBaseUnit,
                kind: 'quantityFieldType',
                precision: 20,
                representation: 'canonicalString',
                scale: 6,
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            };
        });
        await strict_1.default.rejects(() => malformedCatalogGateway.invokeAggregate(mismatchedMeasureBaseUnitView, {
            arguments: arguments_,
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        }), (error) => error instanceof semantic_query_gateway_js_1.MalformedPinnedQueryCatalogError);
        strict_1.default.equal(malformedCatalogExecutorCount, 0);
        const physicalParameterMismatchView = await issuedViewWithMutatedAggregateQuery(runtime.views.a, aggregateIds.query, (query) => {
            strict_1.default.ok(Array.isArray(query.parameters));
            const parameter = query.parameters.find((candidate) => isRecord(candidate) &&
                candidate.parameterId === aggregateIds.atTimeParameter);
            strict_1.default.ok(isRecord(parameter));
            const textType = {
                kind: 'textFieldType',
                maximumLength: 40,
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            };
            parameter.parameterType = textType;
            const comparison = requiredAggregatePlanComparison(query, aggregateIds.effectiveAtField);
            comparison.sourceFieldType = textType;
        });
        await strict_1.default.rejects(() => runtime.queryGateway.invokeAggregate(physicalParameterMismatchView, {
            arguments: {
                ...arguments_,
                [aggregateIds.atTimeParameter]: 'infinity',
            },
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        }), (error) => error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError &&
            error.code === 'MODULE_QUERY_FILTER_PLAN_INVALID');
        const physicalResultMismatchView = await issuedViewWithMutatedAggregateQuery(runtime.views.a, aggregateIds.query, (query) => {
            const baseUnit = {
                kind: 'unitReference',
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
                targetId: `${definition_js_1.PARTY_IDS.namespace}:unit.review_mismatch`,
            };
            strict_1.default.ok(isRecord(query.aggregate));
            const sourceFieldType = {
                baseUnit,
                kind: 'quantityFieldType',
                precision: 20,
                representation: 'canonicalString',
                scale: 6,
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            };
            query.aggregate.measureFieldType = sourceFieldType;
            query.aggregate.resultType = {
                baseUnit,
                kind: 'quantityAggregateResultType',
                precision: 38,
                scale: 6,
                schemaVersion: index_js_1.ADOPTED_LANGUAGE_VERSION,
            };
            strict_1.default.ok(isRecord(query.aggregatePlan));
            query.aggregatePlan.sourceFieldType = sourceFieldType;
        });
        await strict_1.default.rejects(() => runtime.queryGateway.invokeAggregate(physicalResultMismatchView, {
            arguments: arguments_,
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        }), (error) => error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError &&
            error.code === 'MODULE_AGGREGATE_CONTRACT_INVALID');
        const malformedResultValues = [
            'NaN',
            '1e3',
            '0.0000001',
            '999999999999999999999999999999999',
        ];
        for (const malformedValue of malformedResultValues) {
            const malformedResultGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), {
                async execute() {
                    throw new Error('record executor must not receive an aggregate');
                },
                async executeAggregate(request) {
                    return Object.freeze({
                        kind: 'semanticAggregateResult',
                        outcome: 'exact',
                        queryId: request.definition.queryId,
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_AGGREGATE_RESULT_VERSION,
                        value: Object.freeze({
                            kind: 'exactDecimalResult',
                            precision: 38,
                            scale: 6,
                            selectionId: request.definition.aggregate.selectionId,
                            value: malformedValue,
                        }),
                    });
                },
            });
            await strict_1.default.rejects(() => malformedResultGateway.invokeAggregate(runtime.views.a, {
                arguments: arguments_,
                queryId: aggregateIds.query,
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            }), (error) => error instanceof semantic_query_gateway_js_1.MalformedPinnedQueryCatalogError);
        }
        const unexpectedEnvelopeGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), {
            async execute() {
                throw new Error('record executor must not receive an aggregate');
            },
            async executeAggregate(request) {
                return Object.freeze({
                    kind: 'semanticAggregateResult',
                    outcome: 'exact',
                    queryId: request.definition.queryId,
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_AGGREGATE_RESULT_VERSION,
                    unintendedProviderData: 'must-not-escape',
                    value: Object.freeze({
                        kind: 'exactDecimalResult',
                        precision: 38,
                        scale: 6,
                        selectionId: request.definition.aggregate.selectionId,
                        value: '0',
                    }),
                });
            },
        });
        await strict_1.default.rejects(() => unexpectedEnvelopeGateway.invokeAggregate(runtime.views.a, {
            arguments: arguments_,
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        }), (error) => error instanceof semantic_query_gateway_js_1.MalformedPinnedQueryCatalogError);
        const base = await runtime.queryGateway.invokeAggregate(runtime.views.a, {
            arguments: arguments_,
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        });
        assertAggregateValue(base, '10.750002');
        const narrowedGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtime.runtimePool, actorIssuer()), undefined, demonstrateAggregateMissingPolicy ? undefined : policyGateway);
        if (demonstrateAggregateMissingIndex) {
            await runtime.adminPool.query(`DROP INDEX north_star_module.${quoted(stockIndex.physicalName)}`);
            await runtime.adminPool.query(`ANALYZE north_star_module.${quoted(party.physicalTableName)}`);
        }
        await runtime.runtimePool.query('SELECT pg_stat_force_next_flush()');
        const before = await readIndexCounters(runtime.adminPool, [
            stockIndex.physicalName,
        ]);
        const narrowed = await narrowedGateway.invokeAggregate(runtime.views.a, {
            arguments: arguments_,
            queryId: aggregateIds.query,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        });
        await runtime.runtimePool.query('SELECT pg_stat_force_next_flush()');
        const after = await readIndexCounters(runtime.adminPool, [
            stockIndex.physicalName,
        ]);
        const indexDelta = (after.get(stockIndex.physicalName) ?? 0n) -
            (before.get(stockIndex.physicalName) ?? 0n);
        strict_1.default.equal(indexDelta, 1n);
        const ir = (0, index_js_1.evaluateQueryAggregateSemantics)({
            elements: activeAllowed.map(([, value]) => ({
                presence: 'present',
                value,
            })),
            field: {
                fieldId: aggregateIds.amountField,
                kind: 'exactDecimalFieldType',
                precision: 20,
                presence: 'required',
                scale: 6,
            },
            operator: 'sum',
            profileVersion: index_js_1.QUERY_AGGREGATE_PROFILE_VERSION,
        });
        strict_1.default.equal(ir.outcome, 'evaluated');
        assertAggregateValue(narrowed, ir.outcome === 'evaluated' ? ir.result.value : 'unreachable');
        const policyEvidence = await explainAggregatePlans(runtime.runtimePool, runtime.contexts.a, party, amountColumn.physicalName, [compiled.filterPlan, policy.filterPlan], arguments_);
        strict_1.default.ok(policyEvidence.indexNames.has(stockIndex.physicalName));
        strict_1.default.ok(policyEvidence.rowsRemoved > 0);
        const archivedIncluded = await aggregateWithoutArchivePredicate(runtime.runtimePool, runtime.contexts.a, party, amountColumn.physicalName, [compiled.filterPlan, policy.filterPlan], arguments_);
        strict_1.default.equal(archivedIncluded, '100.750002');
        strict_1.default.notEqual(archivedIncluded, aggregateValue(narrowed));
        if (demonstrateAggregateMissingArchive) {
            strict_1.default.equal(archivedIncluded, aggregateValue(narrowed));
        }
        const observedProbeIds = new Set([
            compiled.aggregatePlan.providerProbeId,
            'Q1-P3b/parameterized-comparison-tenant-bounded-scan',
        ]);
        strict_1.default.deepEqual([...observedProbeIds].sort(), index_js_2.PREDICATE_LOWERING_TABLE.filter((row) => row.providerProbeId.startsWith('Q1-P3b/'))
            .map((row) => row.providerProbeId)
            .sort());
        console.log(`Q1-P3b aggregate probe index=${stockIndex.physicalName} delta=${String(indexDelta)} rows_removed=${String(policyEvidence.rowsRemoved)} empty=0 base=${aggregateValue(base)} policy=${aggregateValue(narrowed)} archive_removed=${archivedIncluded} signed_subunit=-0.25 boundary_scale=0.000001 tenant_other=4000 environment_other=8000 forced_rls=true malformed_temporal=5 malformed_catalog=3 physical_catalog=2 malformed_result=4 malformed_envelope=1`);
    }, definition);
});
function q1AggregatePartyDefinition() {
    const definition = structuredClone((0, index_js_3.partyModuleDefinition)());
    const schemaVersion = definition.languageVersion;
    const reference = (kind, targetId) => ({
        kind,
        schemaVersion,
        targetId,
    });
    const fieldBase = (input) => ({
        classification: 'internal',
        collation: input.fieldType.kind === 'textFieldType'
            ? 'unicodeCaseInsensitive'
            : 'binary',
        defaultSemantics: 'none',
        entity: reference('entityReference', definition_js_1.PARTY_IDS.entityIds.party),
        fieldId: input.fieldId,
        fieldType: { ...input.fieldType, schemaVersion },
        kind: 'fieldDefinition',
        label: input.label,
        orderKey: input.orderKey,
        presence: 'required',
        reportable: true,
        schemaVersion,
        searchable: input.searchable,
    });
    definition.fields.push(fieldBase({
        fieldId: aggregateIds.stockField,
        fieldType: { kind: 'textFieldType', maximumLength: 80 },
        label: 'Aggregate stock identity',
        orderKey: 40,
        searchable: true,
    }), fieldBase({
        fieldId: aggregateIds.effectiveAtField,
        fieldType: {
            kind: 'dateTimeFieldType',
            precision: 'millisecond',
            timezoneSemantics: 'utcInstant',
        },
        label: 'Aggregate effective at',
        orderKey: 50,
        searchable: false,
    }), fieldBase({
        fieldId: aggregateIds.amountField,
        fieldType: {
            kind: 'exactDecimalFieldType',
            precision: 20,
            representation: 'canonicalString',
            scale: 6,
        },
        label: 'Aggregate amount',
        orderKey: 60,
        searchable: false,
    }));
    const contact = definition.fields.find((field) => field.fieldId === definition_js_1.PARTY_IDS.fieldIds.contactSummary);
    strict_1.default.ok(contact);
    contact.collation = 'binary';
    const aggregateSelection = (selectionId) => ({
        field: reference('fieldReference', aggregateIds.amountField),
        kind: 'queryAggregateSelection',
        operator: 'sum',
        schemaVersion,
        selectionId,
    });
    const common = {
        kind: 'queryDefinition',
        maximumResultCount: 1,
        module: reference('moduleReference', definition_js_1.PARTY_IDS.moduleId),
        permission: reference('permissionReference', `${definition_js_1.PARTY_IDS.namespace}:permission.party_read`),
        queryType: 'aggregate',
        schemaVersion,
        sourceEntity: reference('entityReference', definition_js_1.PARTY_IDS.entityIds.party),
        tier: 'q1',
    };
    definition.queries.push({
        ...common,
        aggregate: aggregateSelection(aggregateIds.selection),
        filter: {
            kind: 'allPredicate',
            schemaVersion,
            terms: [
                {
                    field: reference('fieldReference', aggregateIds.stockField),
                    kind: 'fieldComparisonPredicate',
                    operator: 'equals',
                    schemaVersion,
                    value: {
                        kind: 'queryParameterReference',
                        parameterId: aggregateIds.stockParameter,
                        schemaVersion,
                    },
                },
                {
                    field: reference('fieldReference', aggregateIds.effectiveAtField),
                    kind: 'fieldComparisonPredicate',
                    operator: 'lessThanOrEqual',
                    schemaVersion,
                    value: {
                        kind: 'queryParameterReference',
                        parameterId: aggregateIds.atTimeParameter,
                        schemaVersion,
                    },
                },
                {
                    field: reference('fieldReference', aggregateIds.amountField),
                    kind: 'fieldComparisonPredicate',
                    operator: 'greaterThanOrEqual',
                    schemaVersion,
                    value: {
                        kind: 'exactDecimalValue',
                        schemaVersion,
                        value: '-0.25',
                    },
                },
            ],
        },
        parameters: [
            {
                kind: 'queryParameterDefinition',
                orderKey: 10,
                parameterId: aggregateIds.stockParameter,
                schemaVersion,
            },
            {
                kind: 'queryParameterDefinition',
                orderKey: 20,
                parameterId: aggregateIds.atTimeParameter,
                schemaVersion,
            },
        ],
        queryId: aggregateIds.query,
    }, {
        ...common,
        aggregate: aggregateSelection(`${definition_js_1.PARTY_IDS.namespace}:selection.party_q1_aggregate_policy`),
        filter: {
            field: reference('fieldReference', definition_js_1.PARTY_IDS.fieldIds.contactSummary),
            kind: 'fieldComparisonPredicate',
            operator: 'equals',
            schemaVersion,
            value: { kind: 'textValue', schemaVersion, value: 'allowed' },
        },
        parameters: [],
        queryId: aggregateIds.policyQuery,
    });
    return definition;
}
async function issuedViewWithMutatedAggregateQuery(source, queryId, mutate) {
    const payload = structuredClone(source.projections.query.payload);
    strict_1.default.ok(isRecord(payload));
    strict_1.default.ok(Array.isArray(payload.queries));
    const query = payload.queries.find((candidate) => isRecord(candidate) && candidate.queryId === queryId);
    strict_1.default.ok(isRecord(query));
    mutate(query);
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => runtime_harness_js_1.PARTY_TEST_SCOPE.a), {
        async load() {
            return {
                environmentId: source.environmentId,
                pointer: source.pointer,
                projections: {
                    ...source.projections,
                    query: {
                        ...source.projections.query,
                        payload: payload,
                    },
                },
                release: source.release,
                tenantId: source.tenantId,
            };
        },
    }, new AllowPolicy());
    return entry.run({}, (view) => view);
}
function requiredAggregatePlanComparison(query, fieldId) {
    strict_1.default.ok(isRecord(query.filterPlan));
    strict_1.default.ok(isRecord(query.filterPlan.root));
    strict_1.default.ok(Array.isArray(query.filterPlan.root.terms));
    const comparison = query.filterPlan.root.terms.find((candidate) => isRecord(candidate) && candidate.fieldId === fieldId);
    strict_1.default.ok(isRecord(comparison));
    return comparison;
}
function compiledAggregateQuery(view, queryId) {
    const payload = view.projections.query.payload;
    strict_1.default.ok(isRecord(payload));
    strict_1.default.ok(Array.isArray(payload.queries));
    const query = payload.queries.find((candidate) => isRecord(candidate) && candidate.queryId === queryId);
    strict_1.default.ok(isRecord(query));
    strict_1.default.ok(isRecord(query.aggregatePlan));
    strict_1.default.ok(isRecord(query.filter));
    strict_1.default.ok(isRecord(query.filterPlan));
    return query;
}
async function createAggregateParty(runtime, view, input) {
    await (0, runtime_harness_js_1.invokePartyOperation)(runtime, view, 'party_create', {
        recordId: input.recordId,
        values: {
            [aggregateIds.amountField]: input.amount,
            [aggregateIds.effectiveAtField]: input.effectiveAt,
            [aggregateIds.stockField]: input.stock,
            [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: input.contact,
            [definition_js_1.PARTY_IDS.fieldIds.name]: `Aggregate ${input.recordId.slice(-4)}`,
            [definition_js_1.PARTY_IDS.fieldIds.number]: `Q1-AGG-${input.recordId.slice(-12)}`,
        },
    });
}
function aggregateValue(result) {
    return result.value.value;
}
function assertAggregateValue(result, expected) {
    strict_1.default.equal(aggregateValue(result), expected);
}
function q1PartyDefinition() {
    const definition = structuredClone((0, index_js_3.partyModuleDefinition)());
    const schemaVersion = definition.languageVersion;
    const compare = (operator, value, fieldId = definition_js_1.PARTY_IDS.fieldIds.contactSummary) => comparison(operator, value, fieldId, schemaVersion);
    const contactField = definition.fields.find((field) => field.fieldId === definition_js_1.PARTY_IDS.fieldIds.contactSummary);
    strict_1.default.ok(contactField);
    contactField.collation = 'binary';
    const template = definition.queries.find((query) => query.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_list`);
    strict_1.default.ok(template);
    const filters = {
        q1_all: {
            kind: 'allPredicate',
            schemaVersion,
            terms: [compare('greaterThan', 'a'), compare('lessThan', 'z')],
        },
        q1_any: {
            kind: 'anyPredicate',
            schemaVersion,
            terms: [compare('equals', 'alpha'), compare('equals', 'zulu')],
        },
        q1_equals: compare('equals', 'm'),
        q1_false: { kind: 'booleanPredicate', schemaVersion, value: false },
        q1_greater: compare('greaterThan', 'm'),
        q1_indexed: compare('equals', 'index probe', definition_js_1.PARTY_IDS.fieldIds.name),
        q1_less: compare('lessThan', 'm'),
        q1_mandatory: compare('equals', 'Mandatory Needle', definition_js_1.PARTY_IDS.fieldIds.name),
        q1_not_equals: compare('notEquals', 'm'),
        q1_not_less: {
            kind: 'notPredicate',
            schemaVersion,
            term: compare('lessThan', 'm'),
        },
        q1_policy_base: compare('equals', 'Policy Needle', definition_js_1.PARTY_IDS.fieldIds.name),
        q1_policy_contribution: compare('equals', 'allowed'),
        q1_scan: compare('notEquals', 'alpha'),
        q1_true: { kind: 'booleanPredicate', schemaVersion, value: true },
    };
    for (const [localId, filter] of Object.entries(filters)) {
        const query = structuredClone(template);
        query.queryId = `${definition_js_1.PARTY_IDS.namespace}:query.party_${localId}`;
        query.tier = 'q1';
        query.filter = filter;
        query.selections = query.selections.map((selection, index) => ({
            ...selection,
            selectionId: `${definition_js_1.PARTY_IDS.namespace}:selection.party_${localId}_${String(index + 1)}`,
        }));
        definition.queries.push(query);
    }
    return definition;
}
function comparison(operator, value, fieldId, schemaVersion) {
    return {
        field: { kind: 'fieldReference', schemaVersion, targetId: fieldId },
        kind: 'fieldComparisonPredicate',
        operator,
        schemaVersion,
        value: { kind: 'textValue', schemaVersion, value },
    };
}
function compiledQuery(view, localId) {
    const payload = view.projections.query.payload;
    strict_1.default.ok(isRecord(payload));
    strict_1.default.ok(Array.isArray(payload.queries));
    const query = payload.queries.find((candidate) => isRecord(candidate) &&
        candidate.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_${localId}`);
    strict_1.default.ok(isRecord(query));
    strict_1.default.ok(isRecord(query.filter));
    strict_1.default.ok(isRecord(query.filterPlan));
    return query;
}
function evaluate(predicate, contact) {
    const receipt = (0, index_js_1.inspectPredicateForExecution)(predicate, {
        bindingPosition: 'queryFilter',
        resolveComparison(comparison_) {
            if (contact === null)
                return { presence: 'absent' };
            strict_1.default.equal(comparison_.value.kind, 'textValue');
            const left = contact;
            const right = comparison_.value.value;
            const result = {
                equals: left === right,
                greaterThan: left > right,
                lessThan: left < right,
                notEquals: left !== right,
            }[comparison_.operator];
            return { presence: 'present', result };
        },
    });
    strict_1.default.equal(receipt.outcome, 'evaluated');
    return receipt.outcome === 'evaluated' && receipt.result;
}
async function insertPlannerRows(pool, entity, nameColumn, contactColumn) {
    const numberColumn = requiredColumn(entity, definition_js_1.PARTY_IDS.fieldIds.number).physicalName;
    await pool.query(`INSERT INTO north_star_module.${quoted(entity.physicalTableName)}
       (tenant_id, environment_id, record_id, revision,
        ${quoted(numberColumn)}, ${quoted(nameColumn)}, ${quoted(contactColumn)})
     SELECT $1::uuid,
            $2::uuid,
            ('f1000000-0000-4000-8000-' || lpad(row_number::text, 12, '0'))::uuid,
            1,
            'Q1-BULK-' || lpad(row_number::text, 5, '0'),
            'Planner row ' || lpad(row_number::text, 5, '0'),
            CASE WHEN row_number % 2 = 0 THEN 'alpha' ELSE 'zulu' END
       FROM generate_series(1, 10000) AS row_number`, [runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId]);
    await pool.query(`INSERT INTO north_star_module.${quoted(entity.physicalTableName)}
       (tenant_id, environment_id, record_id, revision,
        ${quoted(numberColumn)}, ${quoted(nameColumn)}, ${quoted(contactColumn)})
     SELECT ('f2000000-0000-4000-8000-' || lpad(((row_number - 1) % 90 + 1)::text, 12, '0'))::uuid,
            $1::uuid,
            ('f3000000-0000-4000-8000-' || lpad(row_number::text, 12, '0'))::uuid,
            1,
            'Q1-OTHER-' || lpad(row_number::text, 5, '0'),
            'Other tenant row ' || lpad(row_number::text, 5, '0'),
            'other'
       FROM generate_series(1, 30000) AS row_number`, [runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId]);
}
async function insertCrossEnvironmentRow(pool, entity, nameColumn, contactColumn, recordId) {
    const numberColumn = requiredColumn(entity, definition_js_1.PARTY_IDS.fieldIds.number).physicalName;
    await pool.query(`INSERT INTO north_star_module.${quoted(entity.physicalTableName)}
       (tenant_id, environment_id, record_id, revision,
        ${quoted(numberColumn)}, ${quoted(nameColumn)}, ${quoted(contactColumn)})
     VALUES ($1::uuid, $2::uuid, $3::uuid, 1, 'Q1-ENV-1', 'Mandatory Needle', 'allowed')`, [runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.b.environmentId, recordId]);
}
async function insertAggregateCrossEnvironmentRow(pool, entity, columns) {
    const contactColumn = requiredColumn(entity, definition_js_1.PARTY_IDS.fieldIds.contactSummary).physicalName;
    const nameColumn = requiredColumn(entity, definition_js_1.PARTY_IDS.fieldIds.name).physicalName;
    const numberColumn = requiredColumn(entity, definition_js_1.PARTY_IDS.fieldIds.number).physicalName;
    await pool.query(`INSERT INTO north_star_module.${quoted(entity.physicalTableName)}
       (tenant_id, environment_id, record_id, revision,
        ${quoted(numberColumn)}, ${quoted(nameColumn)}, ${quoted(contactColumn)},
        ${quoted(columns.stockColumn)}, ${quoted(columns.effectiveAtColumn)},
        ${quoted(columns.amountColumn)})
     VALUES ($1::uuid, $2::uuid, $3::uuid, 1,
             'Q1-AGG-OTHER-ENV', 'Other environment aggregate', 'allowed',
             'STOCK-A', '2026-01-01T00:00:00.000Z'::timestamptz, 8000::numeric)`, [
        runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId,
        runtime_harness_js_1.PARTY_TEST_SCOPE.b.environmentId,
        columns.recordId,
    ]);
}
async function insertAggregatePlannerRows(pool, entity, columns) {
    const contactColumn = requiredColumn(entity, definition_js_1.PARTY_IDS.fieldIds.contactSummary).physicalName;
    const nameColumn = requiredColumn(entity, definition_js_1.PARTY_IDS.fieldIds.name).physicalName;
    const numberColumn = requiredColumn(entity, definition_js_1.PARTY_IDS.fieldIds.number).physicalName;
    await pool.query(`INSERT INTO north_star_module.${quoted(entity.physicalTableName)}
       (tenant_id, environment_id, record_id, revision,
        ${quoted(numberColumn)}, ${quoted(nameColumn)}, ${quoted(contactColumn)},
        ${quoted(columns.stockColumn)}, ${quoted(columns.effectiveAtColumn)},
        ${quoted(columns.amountColumn)})
     SELECT $1::uuid,
            $2::uuid,
            ('b3000000-0000-4000-8000-' || lpad(row_number::text, 12, '0'))::uuid,
            1,
            'Q1-AGG-BULK-' || lpad(row_number::text, 5, '0'),
            'Aggregate planner row ' || lpad(row_number::text, 5, '0'),
            'allowed',
            'OTHER-STOCK-' || lpad(row_number::text, 5, '0'),
            '2026-01-01T00:00:00.000Z'::timestamptz,
            1::numeric
       FROM generate_series(1, 10000) AS row_number`, [runtime_harness_js_1.PARTY_TEST_SCOPE.a.tenantId, runtime_harness_js_1.PARTY_TEST_SCOPE.a.environmentId]);
}
async function explainAggregatePlans(pool, context, entity, amountColumn, plans, parameterValues) {
    const alias = 'q1_aggregate_source';
    const predicate = (0, module_runtime_interpreter_js_1.buildQueryFilterPredicate)(entity, plans, alias, parameterValues);
    const root = await (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            await client.query('SET LOCAL max_parallel_workers_per_gather = 0');
            return explain(client, `SELECT COALESCE(SUM(${qualified(alias, amountColumn)}), 0)::numeric(38,6)::text
             FROM north_star_module.${quoted(entity.physicalTableName)} AS ${quoted(alias)}
            WHERE ${qualified(alias, entity.archive.archivedAtColumn)} IS NULL
              AND ${predicate.sql}`, predicate.values);
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
    return inspectPlan(root);
}
async function aggregateWithoutArchivePredicate(pool, context, entity, amountColumn, plans, parameterValues) {
    const predicate = (0, module_runtime_interpreter_js_1.buildQueryFilterPredicate)(entity, plans, undefined, parameterValues);
    return (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            const result = await client.query(`SELECT COALESCE(SUM(${quoted(amountColumn)}), 0)::numeric(38,6)::text AS total
           FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE ${predicate.sql}`, [...predicate.values]);
            strict_1.default.equal(result.rowCount, 1);
            return canonicalExactDecimal(result.rows[0].total);
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
}
function canonicalExactDecimal(value) {
    const trimmed = value.includes('.')
        ? value.replace(/0+$/u, '').replace(/\.$/u, '')
        : value;
    return trimmed === '-0' ? '0' : trimmed;
}
async function explainPlans(runtimePool, adminPool, context, entity, plans, expectedIndexes, perturb = false) {
    const predicate = (0, module_runtime_interpreter_js_1.buildQueryFilterPredicate)(entity, plans, 'q1_source');
    await runtimePool.query('SELECT pg_stat_force_next_flush()');
    const before = await readIndexCounters(adminPool, expectedIndexes);
    const root = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            await client.query('SET LOCAL max_parallel_workers_per_gather = 0');
            if (perturb) {
                await client.query('SET LOCAL enable_indexscan = off');
                await client.query('SET LOCAL enable_bitmapscan = off');
            }
            const explained = await explain(client, `SELECT ${qualified('q1_source', entity.recordIdentity.column)}
             FROM north_star_module.${quoted(entity.physicalTableName)} AS ${quoted('q1_source')}
            WHERE ${qualified('q1_source', entity.archive.archivedAtColumn)} IS NULL
              AND ${predicate.sql}`, predicate.values);
            await client.query('SELECT pg_stat_force_next_flush()');
            return explained;
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
    const after = await readIndexCounters(adminPool, expectedIndexes);
    return {
        indexDeltas: new Map(expectedIndexes.map((name) => [
            name,
            (after.get(name) ?? 0n) - (before.get(name) ?? 0n),
        ])),
        plan: inspectPlan(root),
    };
}
async function rawNegatedLessThan(pool, context, entity, physicalColumn, value) {
    return (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (client) => {
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        try {
            const result = await client.query(`SELECT ${quoted(entity.recordIdentity.column)} AS record_id
           FROM north_star_module.${quoted(entity.physicalTableName)}
          WHERE ${quoted(entity.archive.archivedAtColumn)} IS NULL
            AND NOT (
              north_star_module.nsm_unicode_case_fold_v1(${quoted(physicalColumn)}::text) COLLATE "C"
              < north_star_module.nsm_unicode_case_fold_v1($1::text) COLLATE "C"
            )
          ORDER BY ${quoted(entity.recordIdentity.column)}`, [value]);
            return result.rows
                .map((row) => row.record_id)
                .filter((recordId) => differentialRows.some((row) => row.id === recordId));
        }
        finally {
            await client.query('RESET ROLE');
        }
    });
}
async function explain(client, statement, values) {
    const result = await client.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${statement}`, [...values]);
    const envelope = result.rows[0]?.['QUERY PLAN'];
    strict_1.default.ok(Array.isArray(envelope));
    strict_1.default.equal(envelope.length, 1);
    const root = envelope[0];
    strict_1.default.ok(isRecord(root));
    strict_1.default.ok(isRecord(root.Plan));
    return root.Plan;
}
function inspectPlan(root) {
    const indexNames = new Set();
    let rowsRemoved = 0;
    let sequentialScan = false;
    const recognized = new Set([
        'Aggregate',
        'BitmapAnd',
        'Bitmap Heap Scan',
        'Bitmap Index Scan',
        'BitmapOr',
        'Index Only Scan',
        'Index Scan',
        'Result',
        'Seq Scan',
    ]);
    const visit = (node) => {
        strict_1.default.equal(typeof node['Node Type'], 'string');
        strict_1.default.ok(recognized.has(String(node['Node Type'])), `unrecognized executed plan node ${String(node['Node Type'])}`);
        if (node['Node Type'] === 'Seq Scan')
            sequentialScan = true;
        if (node['Index Name'] !== undefined) {
            strict_1.default.equal(typeof node['Index Name'], 'string');
            indexNames.add(String(node['Index Name']));
        }
        if (node['Rows Removed by Filter'] !== undefined) {
            strict_1.default.equal(typeof node['Rows Removed by Filter'], 'number');
            rowsRemoved += Number(node['Rows Removed by Filter']);
        }
        if (node.Plans !== undefined) {
            strict_1.default.ok(Array.isArray(node.Plans));
            for (const child of node.Plans) {
                strict_1.default.ok(isRecord(child));
                visit(child);
            }
        }
    };
    visit(root);
    return { indexNames, rowsRemoved, sequentialScan };
}
async function readIndexCounters(pool, names) {
    const result = await pool.query(`SELECT indexrelname AS index_name, idx_scan::text AS scan_count
       FROM pg_stat_user_indexes
      WHERE schemaname = 'north_star_module'
        AND indexrelname = ANY($1::text[])`, [names]);
    return new Map(result.rows.map((row) => [row.index_name, BigInt(row.scan_count)]));
}
class AllowPolicy {
    async authorize() {
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'q1-p1-policy/v1',
        };
    }
    async readCurrentVersion() {
        return { policyVersion: 'q1-p1-policy/v1' };
    }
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
function requiredColumn(entity, fieldId) {
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
    strict_1.default.ok(column);
    return column;
}
function quoted(value) {
    return `"${value.replaceAll('"', '""')}"`;
}
function qualified(alias, column) {
    return `${quoted(alias)}.${quoted(column)}`;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
