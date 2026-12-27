// postgres-suite: postgres-310 (estimate 122 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { QueryResult } from 'pg';
import {
  canonicalize,
  canonicalizeAndHash,
} from '../../packages/canonical-model/src/canonicalize.js';
import {
  quoteBillingService,
  replayBillingQuote,
} from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { id, plan, quoteId, release } from '../helpers/billing-terms-suite.js';

test('governed terms and scoped source facts produce a quote through the installed semantic gateways', async () => {
  await withOrderEntryFixture(
    async (f) => {
      const actor = { headers: { cookie: 'northstar-demo-actor=buyer' } };
      const ids = await f.app.runtime.entry.run(actor, async (v) => ({
        tenantId: v.tenantId,
        environmentId: v.environmentId,
        principalId: v.principalId,
        releaseId: v.release.releaseId,
        release: v.release.contentHash,
      }));
      const anchor = '2025-01-01T00:00:00.000Z',
        end = '2025-01-09T00:00:00.000Z';
      const create = async (
        notes: unknown,
        recordId: string = randomUUID(),
        currency = 'CAD',
        company: string = f.scope,
        proposal?: unknown,
      ) => {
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
          values: Object.fromEntries(
            Object.entries(values).map(([key, value]) => [
              id('field.sales_order_' + key),
              value,
            ]),
          ),
        });
        assert.ok(created.readBack);
        return created.readBack;
      };
      const version = {
        schemaVersion: 'northstar.billing-rate-table/v1',
        version: 'base1',
        currency: 'CAD',
        selector: { kind: 'base' },
        planDigest: compileRatePlan(plan).digest,
        effectiveFrom: anchor,
        values: { daily: '30', weekly: '100' },
      };
      const propose = (body: unknown, company: string = f.scope) =>
        create(
          { ...version, values: { daily: '1', weekly: '5' } },
          randomUUID(),
          'CAD',
          company,
          body,
        );
      const proposal = await propose(version);
      const revision = {
          recordId: proposal.recordId,
          expectedRevision: proposal.revision,
        },
        key = randomUUID();
      await f.measure('deny', undefined, undefined, 'billing_publish_terms');
      await assert.rejects(() => f.invoke('billing_publish', revision, key));
      assert.equal(
        (
          await f.pool.query(
            'SELECT count(*)::int AS n FROM platform.billing_rate_tables',
          )
        ).rows[0].n,
        0,
      );
      await f.measure('allow', undefined, undefined, 'billing_publish_terms');
      const notesOnly = await create(version);
      await assert.rejects(
        () =>
          f.invoke('billing_publish', {
            recordId: notesOnly.recordId,
            expectedRevision: notesOnly.revision,
          }),
        { code: 'BILLING_TERMS_INVALID' },
      );
      const published = await f.invoke('billing_publish', revision, key);
      assert.equal(published.outcome, 'succeeded');
      const receipt = published.trust;
      assert.ok(receipt);
      const storedReceipt = await f.pool.query(
        `SELECT outbox_id FROM platform.trust_outbox
         WHERE tenant_id=$1 AND environment_id=$2 AND invocation_id=$3
           AND change_document_id=$4 AND domain_event_id=$5 AND outbox_id=$6`,
        [
          ids.tenantId,
          ids.environmentId,
          receipt.invocationId,
          receipt.changeDocumentId,
          receipt.domainEventId,
          receipt.outboxId,
        ],
      );
      assert.equal(storedReceipt.rowCount, 1);
      assert.deepEqual(
        (
          await f.pool.query(
            'SELECT body FROM platform.billing_rate_tables WHERE invocation_id=$1',
            [receipt.invocationId],
          )
        ).rows,
        [{ body: version }],
      );
      assert.equal(
        (await f.invoke('billing_publish', revision, key)).trust?.invocationId,
        receipt.invocationId,
      );
      const archived = await f.invoke('sales_order_archive', revision);
      assert.equal(archived.outcome, 'succeeded');
      assert.deepEqual(
        (await f.invoke('billing_publish', revision, key)).trust,
        receipt,
        'exact retry after archive lost its receipt',
      );
      await f.measure('deny', undefined, undefined, 'billing_publish_terms');
      await assert.rejects(() => f.invoke('billing_publish', revision, key));
      await f.measure('allow', undefined, undefined, 'billing_publish_terms');
      const companyB = (
        await f.create(
          'legal_entity',
          {
            code: 'BILL-B',
            name: 'Second company',
            status: id('option.legal_entity_status_active'),
            is_default: false,
          },
          {},
          false,
        )
      ).recordId;
      const bProposal = await propose(version, companyB);
      const bRevision = {
        recordId: bProposal.recordId,
        expectedRevision: bProposal.revision,
      };
      const bPublished = await f.invoke('billing_publish', bRevision);
      assert.equal(bPublished.outcome, 'succeeded');
      assert.ok(bPublished.trust);
      const bBody = { ...version, version: 'baseB2' };
      const bSuccessor = await propose(bBody, companyB);
      await f.pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL',
        [ids.tenantId, ids.environmentId, ids.principalId, f.scope],
      );
      await assert.rejects(
        () =>
          f.invoke('billing_publish', {
            recordId: bSuccessor.recordId,
            expectedRevision: bSuccessor.revision,
          }),
        { code: 'SEMANTIC_OPERATION_POLICY_DENIED' },
      );
      assert.equal(
        (
          await f.pool.query(
            'SELECT count(*)::int n FROM platform.billing_rate_tables WHERE company_id=$1',
            [companyB],
          )
        ).rows[0].n,
        1,
      );
      const db = await f.pool.connect();
      try {
        await db.query('BEGIN');
        // Copy the accepted trust chain for a new exact proposal in company B.
        // The function's receipt check requires it to be written in this transaction.
        const headers = {
          invocation_id: randomUUID(),
          change_document_id: randomUUID(),
          domain_event_id: randomUUID(),
          outbox_id: randomUUID(),
          correlation_id: randomUUID(),
        };
        const requestKey = randomUUID();
        const tableDigest = canonicalizeAndHash(bBody).contentHash;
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
        ] as const) {
          const cloned: QueryResult = await db.query(
            // The database gives each change document its own place (0298).
            `INSERT INTO platform.${table}${table === 'trust_business_change_documents' ? ' OVERRIDING USER VALUE' : ''}
            SELECT (jsonb_populate_record(NULL::platform.${table}, to_jsonb(s) || $2::jsonb)).*
            FROM platform.${table} s WHERE s.invocation_id=$1`,
            [
              bPublished.trust.invocationId,
              JSON.stringify({ ...headers, ...patch }),
            ],
          );
          assert.equal(cloned.rowCount, 1);
        }
        await db.query('SET LOCAL ROLE north_star_runtime');
        await db.query(
          "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
          [ids.tenantId, ids.environmentId, ids.principalId],
        );
        const denied = async (sql: string, params: unknown[] = []) => {
          await db.query('SAVEPOINT denied');
          await assert.rejects(() => db.query(sql, params), { code: '42501' });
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
          canonicalize(compileRatePlan(plan).plan),
          f.customer,
        ];
        assert.equal(
          (await db.query(query, readArgs)).rows[0].tables.length,
          1,
        );
        await denied(query, [ids.releaseId, companyB, ...readArgs.slice(2)]);
        const publishSql = 'SELECT platform.billing_publish($1,$2,$3,$4)';
        const publishArgs = [
          id('operation.billing_publish'),
          requestKey,
          canonicalize(bBody),
          readArgs[2],
        ];
        await denied(publishSql, publishArgs);
        // Restore the grant and run the identical SQL to prove every other check accepts it.
        await db.query('RESET ROLE');
        await db.query(
          'UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)',
          [ids.tenantId, ids.environmentId, ids.principalId, f.scope],
        );
        await db.query('SET LOCAL ROLE north_star_runtime');
        await db.query(publishSql, publishArgs);
        await db.query("SELECT set_config('north_star.tenant_id',$1,true)", [
          randomUUID(),
        ]);
        await denied(query, readArgs);
      } finally {
        await db.query('ROLLBACK');
        db.release();
      }
      await f.pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)',
        [ids.tenantId, ids.environmentId, ids.principalId, f.scope],
      );
      const otherCustomer = randomUUID();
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
      assert.ok(applied.trust);
      const assignment = await propose({
        schemaVersion: 'northstar.billing-list-assignment/v1',
        customerId: f.customer,
        listId: 'standard',
        priority: 1,
        revision: '1',
        effectiveFrom: anchor,
      });
      assert.equal(
        (
          await f.invoke('billing_assign', {
            recordId: assignment.recordId,
            expectedRevision: assignment.revision,
          })
        ).outcome,
        'succeeded',
      );
      const notes = {
        customerId: otherCustomer,
        currency: 'CAD',
        companyId: randomUUID(),
      };
      const service = await create(notes);
      const get = (recordId: string) =>
        f.app.runtime.entry.run(actor, (v) =>
          f.app.runtime.queryGateway.invoke(v, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: quoteId,
            arguments: {
              recordId,
              [id('parameter.sales_order_get_legal_entity_scope')]: f.scope,
            },
          }),
        );
      const quote = await get(service.recordId);
      assert.equal(quote.outcome, 'exact');
      const saved = JSON.parse(
        String(quote.records[0]!.values[id('metric.billing_explanation')]),
      ) as ReturnType<typeof quoteBillingService>;
      assert.equal(saved.inputs.evidence.customerId, f.customer);
      assert.equal(saved.inputs.evidence.companyId, f.scope);
      assert.equal(saved.lines[0]!.differenceCents, '13000');
      const first = quoteBillingService(saved.inputs.plan, {
        ...saved.inputs.evidence,
        serviceEnd: '2025-01-05T00:00:00.000Z',
      });
      assert.equal(first.lines[0]!.entitlementCents, '10000');
      const usd = await create(notes, randomUUID(), 'USD');
      await assert.rejects(
        () => get(usd.recordId),
        /source identity, currency or interval disagrees/,
      );
      const successor = await propose({
        ...version,
        version: 'base2',
        values: { daily: '10', weekly: '50' },
      });
      await f.invoke('billing_publish', {
        recordId: successor.recordId,
        expectedRevision: successor.revision,
      });
      assert.equal(replayBillingQuote(saved).resultDigest, saved.resultDigest);
      const next = await get(service.recordId);
      const later = JSON.parse(
        String(next.records[0]!.values[id('metric.billing_explanation')]),
      ) as typeof saved;
      assert.equal(later.inputs.evidence.tables.length, 2);
      assert.equal(later.lines[0]!.entitlementCents, '6000');
      const difference = quoteBillingService(later.inputs.plan, {
        ...later.inputs.evidence,
        periodStart: '2025-01-05T00:00:00.000Z',
        termPins: first.terms,
        allocations: [
          {
            componentId: first.lines[0]!.componentId,
            occurrence: first.lines[0]!.occurrence,
            allocatedCents: first.lines[0]!.entitlementCents,
            reservedCents: '0',
          },
        ],
      });
      assert.equal(difference.lines[0]!.differenceCents, '3000');
    },
    'demo',
    0,
    0,
    release(),
  );
});
