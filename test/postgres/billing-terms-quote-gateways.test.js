"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-310 (estimate 122 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const billing_terms_suite_js_1 = require("../helpers/billing-terms-suite.js");
(0, node_test_1.default)('governed terms and scoped source facts produce a quote through the installed semantic gateways', async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const actor = { headers: { cookie: 'northstar-demo-actor=buyer' } };
        const ids = await f.app.runtime.entry.run(actor, async (v) => ({
            tenantId: v.tenantId,
            environmentId: v.environmentId,
            principalId: v.principalId,
            releaseId: v.release.releaseId,
            release: v.release.contentHash,
        }));
        const anchor = '2025-01-01T00:00:00.000Z', end = '2025-01-09T00:00:00.000Z';
        const create = async (notes, recordId = (0, node_crypto_1.randomUUID)(), currency = 'CAD', company = f.scope, proposal) => {
            const values = {
                customer_party_id: f.customer,
                order_date: anchor,
                requested_date: end,
                currency,
                notes: JSON.stringify(notes),
                ...(proposal === undefined
                    ? {}
                    : { billing_proposal: JSON.stringify(proposal) }),
                ship_to_name: 'Service desk',
                ship_to_street: '100 Industrial Way',
                ship_to_city: 'Calgary',
                ship_to_region: 'AB',
                ship_to_postal_code: 'T2P 0A1',
                ship_to_country: 'Canada',
            };
            const created = await f.invoke('sales_order_create', {
                recordId,
                legalEntityId: company,
                relations: {},
                values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                    (0, billing_terms_suite_js_1.id)('field.sales_order_' + key),
                    value,
                ])),
            });
            strict_1.default.ok(created.readBack);
            return created.readBack;
        };
        const version = {
            schemaVersion: 'northstar.billing-rate-table/v1',
            version: 'base1',
            currency: 'CAD',
            selector: { kind: 'base' },
            planDigest: (0, terms_js_1.compileRatePlan)(billing_terms_suite_js_1.plan).digest,
            effectiveFrom: anchor,
            values: { daily: '30', weekly: '100' },
        };
        const propose = (body, company = f.scope) => create({ ...version, values: { daily: '1', weekly: '5' } }, (0, node_crypto_1.randomUUID)(), 'CAD', company, body);
        const proposal = await propose(version);
        const revision = {
            recordId: proposal.recordId,
            expectedRevision: proposal.revision,
        }, key = (0, node_crypto_1.randomUUID)();
        await f.measure('deny', undefined, undefined, 'billing_publish_terms');
        await strict_1.default.rejects(() => f.invoke('billing_publish', revision, key));
        strict_1.default.equal((await f.pool.query('SELECT count(*)::int AS n FROM platform.billing_rate_tables')).rows[0].n, 0);
        await f.measure('allow', undefined, undefined, 'billing_publish_terms');
        const notesOnly = await create(version);
        await strict_1.default.rejects(() => f.invoke('billing_publish', {
            recordId: notesOnly.recordId,
            expectedRevision: notesOnly.revision,
        }), { code: 'BILLING_TERMS_INVALID' });
        const published = await f.invoke('billing_publish', revision, key);
        strict_1.default.equal(published.outcome, 'succeeded');
        const receipt = published.trust;
        strict_1.default.ok(receipt);
        const storedReceipt = await f.pool.query(`SELECT outbox_id FROM platform.trust_outbox
         WHERE tenant_id=$1 AND environment_id=$2 AND invocation_id=$3
           AND change_document_id=$4 AND domain_event_id=$5 AND outbox_id=$6`, [
            ids.tenantId,
            ids.environmentId,
            receipt.invocationId,
            receipt.changeDocumentId,
            receipt.domainEventId,
            receipt.outboxId,
        ]);
        strict_1.default.equal(storedReceipt.rowCount, 1);
        strict_1.default.deepEqual((await f.pool.query('SELECT body FROM platform.billing_rate_tables WHERE invocation_id=$1', [receipt.invocationId])).rows, [{ body: version }]);
        strict_1.default.equal((await f.invoke('billing_publish', revision, key)).trust?.invocationId, receipt.invocationId);
        const archived = await f.invoke('sales_order_archive', revision);
        strict_1.default.equal(archived.outcome, 'succeeded');
        strict_1.default.deepEqual((await f.invoke('billing_publish', revision, key)).trust, receipt, 'exact retry after archive lost its receipt');
        await f.measure('deny', undefined, undefined, 'billing_publish_terms');
        await strict_1.default.rejects(() => f.invoke('billing_publish', revision, key));
        await f.measure('allow', undefined, undefined, 'billing_publish_terms');
        const companyB = (await f.create('legal_entity', {
            code: 'BILL-B',
            name: 'Second company',
            status: (0, billing_terms_suite_js_1.id)('option.legal_entity_status_active'),
            is_default: false,
        }, {}, false)).recordId;
        const bProposal = await propose(version, companyB);
        const bRevision = {
            recordId: bProposal.recordId,
            expectedRevision: bProposal.revision,
        };
        const bPublished = await f.invoke('billing_publish', bRevision);
        strict_1.default.equal(bPublished.outcome, 'succeeded');
        strict_1.default.ok(bPublished.trust);
        const bBody = { ...version, version: 'baseB2' };
        const bSuccessor = await propose(bBody, companyB);
        await f.pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL', [ids.tenantId, ids.environmentId, ids.principalId, f.scope]);
        await strict_1.default.rejects(() => f.invoke('billing_publish', {
            recordId: bSuccessor.recordId,
            expectedRevision: bSuccessor.revision,
        }), { code: 'SEMANTIC_OPERATION_POLICY_DENIED' });
        strict_1.default.equal((await f.pool.query('SELECT count(*)::int n FROM platform.billing_rate_tables WHERE company_id=$1', [companyB])).rows[0].n, 1);
        const db = await f.pool.connect();
        try {
            await db.query('BEGIN');
            // Copy the accepted trust chain for a new exact proposal in company B.
            // The function's receipt check requires it to be written in this transaction.
            const headers = {
                invocation_id: (0, node_crypto_1.randomUUID)(),
                change_document_id: (0, node_crypto_1.randomUUID)(),
                domain_event_id: (0, node_crypto_1.randomUUID)(),
                outbox_id: (0, node_crypto_1.randomUUID)(),
                correlation_id: (0, node_crypto_1.randomUUID)(),
            };
            const requestKey = (0, node_crypto_1.randomUUID)();
            const tableDigest = (0, canonicalize_js_1.canonicalizeAndHash)(bBody).contentHash;
            const metadata = {
                companyId: { classification: 'INTERNAL', value: companyB },
                tableDigest: { classification: 'INTERNAL', value: tableDigest },
            };
            for (const [table, patch] of [
                ['trust_action_invocations', { metadata, policy_inputs: metadata }],
                [
                    'trust_business_change_documents',
                    { record_id: bSuccessor.recordId, revision: bSuccessor.revision },
                ],
                ['trust_domain_events', { payload: metadata }],
                ['trust_outbox', { deduplication_key: requestKey }],
                [
                    'semantic_operation_receipts',
                    {
                        idempotency_key: requestKey,
                        mutation_result: {
                            recordId: bSuccessor.recordId,
                            planDigest: bBody.planDigest,
                        },
                    },
                ],
            ]) {
                const cloned = await db.query(
                // The database gives each change document its own place (0298).
                `INSERT INTO platform.${table}${table === 'trust_business_change_documents' ? ' OVERRIDING USER VALUE' : ''}
            SELECT (jsonb_populate_record(NULL::platform.${table}, to_jsonb(s) || $2::jsonb)).*
            FROM platform.${table} s WHERE s.invocation_id=$1`, [
                    bPublished.trust.invocationId,
                    JSON.stringify({ ...headers, ...patch }),
                ]);
                strict_1.default.equal(cloned.rowCount, 1);
            }
            await db.query('SET LOCAL ROLE north_star_runtime');
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [ids.tenantId, ids.environmentId, ids.principalId]);
            const denied = async (sql, params = []) => {
                await db.query('SAVEPOINT denied');
                await strict_1.default.rejects(() => db.query(sql, params), { code: '42501' });
                await db.query('ROLLBACK TO SAVEPOINT denied');
            };
            for (const table of [
                'billing_rate_tables',
                'billing_list_assignments',
            ]) {
                await denied('SELECT 1 FROM platform.' + table + ' LIMIT 0');
                await denied('INSERT INTO platform.' + table + ' DEFAULT VALUES');
            }
            const query = 'SELECT * FROM platform.billing_quote_terms($1,$2,$3,$4)';
            const readArgs = [
                ids.releaseId,
                f.scope,
                (0, canonicalize_js_1.canonicalize)((0, terms_js_1.compileRatePlan)(billing_terms_suite_js_1.plan).plan),
                f.customer,
            ];
            strict_1.default.equal((await db.query(query, readArgs)).rows[0].tables.length, 1);
            await denied(query, [ids.releaseId, companyB, ...readArgs.slice(2)]);
            const publishSql = 'SELECT platform.billing_publish($1,$2,$3,$4)';
            const publishArgs = [
                (0, billing_terms_suite_js_1.id)('operation.billing_publish'),
                requestKey,
                (0, canonicalize_js_1.canonicalize)(bBody),
                readArgs[2],
            ];
            await denied(publishSql, publishArgs);
            // Restore the grant and run the identical SQL to prove every other check accepts it.
            await db.query('RESET ROLE');
            await db.query('UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)', [ids.tenantId, ids.environmentId, ids.principalId, f.scope]);
            await db.query('SET LOCAL ROLE north_star_runtime');
            await db.query(publishSql, publishArgs);
            await db.query("SELECT set_config('north_star.tenant_id',$1,true)", [
                (0, node_crypto_1.randomUUID)(),
            ]);
            await denied(query, readArgs);
        }
        finally {
            await db.query('ROLLBACK');
            db.release();
        }
        await f.pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)', [ids.tenantId, ids.environmentId, ids.principalId, f.scope]);
        const otherCustomer = (0, node_crypto_1.randomUUID)();
        const override = await propose({
            ...version,
            version: 'other-customer',
            selector: { kind: 'customer', customerId: otherCustomer },
            values: { daily: '1', weekly: '5' },
        });
        const applied = await f.invoke('billing_override', {
            recordId: override.recordId,
            expectedRevision: override.revision,
        });
        strict_1.default.ok(applied.trust);
        const assignment = await propose({
            schemaVersion: 'northstar.billing-list-assignment/v1',
            customerId: f.customer,
            listId: 'standard',
            priority: 1,
            revision: '1',
            effectiveFrom: anchor,
        });
        strict_1.default.equal((await f.invoke('billing_assign', {
            recordId: assignment.recordId,
            expectedRevision: assignment.revision,
        })).outcome, 'succeeded');
        const notes = {
            customerId: otherCustomer,
            currency: 'CAD',
            companyId: (0, node_crypto_1.randomUUID)(),
        };
        const service = await create(notes);
        const get = (recordId) => f.app.runtime.entry.run(actor, (v) => f.app.runtime.queryGateway.invoke(v, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: billing_terms_suite_js_1.quoteId,
            arguments: {
                recordId,
                [(0, billing_terms_suite_js_1.id)('parameter.sales_order_get_legal_entity_scope')]: f.scope,
            },
        }));
        const quote = await get(service.recordId);
        strict_1.default.equal(quote.outcome, 'exact');
        const saved = JSON.parse(String(quote.records[0].values[(0, billing_terms_suite_js_1.id)('metric.billing_explanation')]));
        strict_1.default.equal(saved.inputs.evidence.customerId, f.customer);
        strict_1.default.equal(saved.inputs.evidence.companyId, f.scope);
        strict_1.default.equal(saved.lines[0].differenceCents, '13000');
        const first = (0, quote_js_1.quoteBillingService)(saved.inputs.plan, {
            ...saved.inputs.evidence,
            serviceEnd: '2025-01-05T00:00:00.000Z',
        });
        strict_1.default.equal(first.lines[0].entitlementCents, '10000');
        const usd = await create(notes, (0, node_crypto_1.randomUUID)(), 'USD');
        await strict_1.default.rejects(() => get(usd.recordId), /source identity, currency or interval disagrees/);
        const successor = await propose({
            ...version,
            version: 'base2',
            values: { daily: '10', weekly: '50' },
        });
        await f.invoke('billing_publish', {
            recordId: successor.recordId,
            expectedRevision: successor.revision,
        });
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(saved).resultDigest, saved.resultDigest);
        const next = await get(service.recordId);
        const later = JSON.parse(String(next.records[0].values[(0, billing_terms_suite_js_1.id)('metric.billing_explanation')]));
        strict_1.default.equal(later.inputs.evidence.tables.length, 2);
        strict_1.default.equal(later.lines[0].entitlementCents, '6000');
        const difference = (0, quote_js_1.quoteBillingService)(later.inputs.plan, {
            ...later.inputs.evidence,
            periodStart: '2025-01-05T00:00:00.000Z',
            termPins: first.terms,
            allocations: [
                {
                    componentId: first.lines[0].componentId,
                    occurrence: first.lines[0].occurrence,
                    allocatedCents: first.lines[0].entitlementCents,
                    reservedCents: '0',
                },
            ],
        });
        strict_1.default.equal(difference.lines[0].differenceCents, '3000');
    }, 'demo', 0, 0, (0, billing_terms_suite_js_1.release)());
});
