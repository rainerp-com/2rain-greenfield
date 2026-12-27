// postgres-suite: postgres-62 (estimate 631 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { BILLING_TIMING_CALCULATION } from '../../packages/canonical-model/src/billing.js';
import { canonicalizeAndHash } from '../../packages/canonical-model/src/canonicalize.js';
import { replayBillingQuote } from '../../packages/domain/src/billing/quote.js';
import { withArchivedCustomizationRuntime } from '../helpers/archived-runtime-process.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { truncateBookingInstant } from '../../packages/canonical-model/src/booking.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { archivedBillingReleaseBytes } from '../helpers/archived-billing-probes.js';
import { STAGED_CHANGE_WRITER_OPERATION_READER } from '../../packages/canonical-model/src/move-approval.js';
import {
  advancePlan,
  archivedBase,
  archivedBillingRelease,
  assertCompanyBRefused,
  billingFixture,
  buyer,
  closingReading,
  explanation,
  id,
  meterPlan,
  meterUnit,
  openingReading,
  plan,
  probeArchivedBilling,
  publishTerms,
  quoteId,
  readQuote,
  release,
  scopeParameter,
  serviceValues,
  sourceId,
  termsFor,
  timeMeterPlan,
  trackedSlot,
  usageQuery,
} from '../helpers/billing-terms-suite.js';

test('a period meter reviews the first earned cycle through its company-scoped gateway', async () => {
  const anchor = '2025-01-31T00:00:00.000Z';
  const end = '2025-02-28T00:00:00.000Z';
  const preceding = '1092e14d22890d172ac8e68099fdd78093898339';
  await withOrderEntryFixture(
    async (f) => {
      const version = {
        schemaVersion: 'northstar.billing-rate-table/v1',
        version: 'first',
        currency: 'CAD',
        selector: { kind: 'base' },
        planDigest: compileRatePlan(meterPlan).digest,
        effectiveFrom: anchor,
        values: { rate: '1.50', included: '10' },
      };
      const values = {
        customer_party_id: f.customer,
        currency: 'CAD',
        order_date: anchor,
        requested_date: end,
        opening_reading: '100',
        closing_reading: '115.5',
        billing_proposal: JSON.stringify(version),
        ship_to_name: 'Service desk',
        ship_to_street: 'Main',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
      };
      const record = await f.create('sales_order', values);
      assert.equal(
        (
          await f.invoke('billing_publish', {
            recordId: record.recordId,
            expectedRevision: record.revision,
          })
        ).outcome,
        'succeeded',
      );
      const read = (company: string, recordId = record.recordId) =>
        f.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          (v) =>
            f.app.runtime.queryGateway.invoke(v, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: quoteId,
              arguments: {
                recordId,
                [id('parameter.sales_order_get_legal_entity_scope')]: company,
              },
            }),
        );
      const result = await read(f.scope);
      assert.equal(result.outcome, 'exact');
      const review = JSON.parse(
        String(result.records[0]!.values[id('metric.billing_explanation')]),
      );
      assert.deepEqual(review.cycle, { start: anchor, end });
      assert.equal(review.quote.lines[0].differenceCents, '825');
      assert.equal(review.quote.inputs.evidence.companyId, f.scope);
      assert.equal(
        replayBillingQuote(review.quote).resultDigest,
        review.quote.resultDigest,
      );
      const other = await f.create(
        'legal_entity',
        {
          code: 'AR-B',
          name: 'Company B',
          status: id('option.legal_entity_status_active'),
          is_default: false,
        },
        {},
        false,
      );
      assert.equal((await read(other.recordId)).records.length, 0);
      const pending = await f.create('sales_order', {
        ...values,
        closing_reading: null,
      });
      const incomplete = await read(f.scope, pending.recordId);
      assert.deepEqual(
        JSON.parse(
          String(
            incomplete.records[0]!.values[id('metric.billing_explanation')],
          ),
        ),
        {
          status: 'pendingReadings',
          cycle: { start: anchor, end },
          missing: [closingReading],
        },
      );
      const recordB = await f.create(
        'sales_order',
        values,
        {},
        true,
        randomUUID(),
        other.recordId,
      );
      assert.equal(
        (
          await f.invoke('billing_publish', {
            recordId: recordB.recordId,
            expectedRevision: recordB.revision,
          })
        ).outcome,
        'succeeded',
      );
      const inB = await read(other.recordId, recordB.recordId);
      assert.equal(
        JSON.parse(
          String(inB.records[0]!.values[id('metric.billing_explanation')]),
        ).quote.inputs.evidence.companyId,
        other.recordId,
      );
      const principal = await f.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=buyer' } },
        async (v) => [v.tenantId, v.environmentId, v.principalId, f.scope],
      );
      await f.pool.query(
        'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL',
        principal,
      );
      assert.equal((await read(f.scope)).records[0]!.recordId, record.recordId);
      await assert.rejects(() => read(other.recordId, recordB.recordId), {
        code: 'SEMANTIC_QUERY_POLICY_DENIED',
      });
      await withArchivedCustomizationRuntime(preceding, async (run) => {
        assert.deepEqual(await probeArchivedBilling(run, f), {
          outcome: 'refused',
          code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
          // X30: the staged-amendment reader is refused first, by name.
          message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${STAGED_CHANGE_WRITER_OPERATION_READER} and this runtime supports 6`,
        });
      });
    },
    'demo',
    0,
    0,
    release('arrears'),
  );
});

test('BILLING-G8: rent and metered use on one agreed interval review through the released quote query', async () => {
  const anchor = '2025-01-01T00:00:00.000Z';
  const end = '2025-01-09T00:00:00.000Z';
  await withOrderEntryFixture(
    async (f) => {
      const values = {
        customer_party_id: f.customer,
        currency: 'CAD',
        order_date: anchor,
        requested_date: end,
        opening_reading: '100',
        closing_reading: '115.5',
        billing_proposal: JSON.stringify({
          schemaVersion: 'northstar.billing-rate-table/v1',
          version: 'first',
          currency: 'CAD',
          selector: { kind: 'base' },
          planDigest: compileRatePlan(timeMeterPlan).digest,
          effectiveFrom: anchor,
          values: { daily: '30', weekly: '100', rate: '1.50', included: '10' },
        }),
        ship_to_name: 'Service desk',
        ship_to_street: 'Main',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
      };
      const record = await f.create('sales_order', values);
      await publishTerms(f, record);
      const read = async (recordId: string) =>
        explanation(await readQuote(f, f.scope, recordId));
      // Eight days at 30 a day or 100 a week: 130.00; 15.5 copies over the
      // 10 included at 1.50: 8.25. Both lines on one review.
      const review = await read(record.recordId);
      assert.equal(review.status, 'due');
      assert.deepEqual(
        review.quote.lines.map(
          (l: { componentId: string; differenceCents: string }) => [
            l.componentId,
            l.differenceCents,
          ],
        ),
        [
          ['time', '13000'],
          ['overage', '825'],
        ],
      );
      // The readings as the scoped get returns them (the field's scale), at
      // the billed record's revision: publishing terms does not write it.
      assert.deepEqual(review.quote.inputs.evidence.meterReadings, [
        {
          id: closingReading,
          revision: String(record.revision),
          streamId: 'copies',
          unit: meterUnit,
          at: end,
          reading: '115.50',
        },
        {
          id: openingReading,
          revision: String(record.revision),
          streamId: 'copies',
          unit: meterUnit,
          at: anchor,
          reading: '100.00',
        },
      ]);
      assert.deepEqual(review.quote.pendingReadings, []);
      assert.equal(
        replayBillingQuote(review.quote).resultDigest,
        review.quote.resultDigest,
      );
      // Without the return reading the meter is pending; rent still bills.
      const pending = await f.create('sales_order', {
        ...values,
        closing_reading: null,
      });
      // The company's terms are already published from the first record
      // (the same plan and version); publishing them again is a duplicate.
      const partial = await read(pending.recordId);
      assert.deepEqual(
        partial.quote.lines.map((l: { componentId: string }) => l.componentId),
        ['time'],
      );
      assert.deepEqual(partial.quote.pendingReadings, [
        { componentId: 'overage', start: anchor, end },
      ]);
    },
    'demo',
    0,
    0,
    release('meterReadings'),
  );
});

test('an agreed-interval contract reviews its closed cycle through the released quote query', async () => {
  const anchor = '2025-01-01T00:00:00.000Z';
  const end = '2025-01-09T00:00:00.000Z';
  const intervalPlan = {
    ...plan,
    bindings: { ...plan.bindings!, arrearsSource: { kind: 'agreedInterval' } },
  };
  await withOrderEntryFixture(
    async (f) => {
      const record = await f.create(
        'sales_order',
        serviceValues(f, anchor, end, termsFor(intervalPlan, anchor)),
      );
      await publishTerms(f, record);
      const review = explanation(await readQuote(f, f.scope, record.recordId));
      assert.equal(review.status, 'due');
      assert.deepEqual(review.cycle, { start: anchor, end });
      assert.equal(review.quote.inputs.evidence.companyId, f.scope);
      assert.equal(review.quote.inputs.evidence.basis, 'agreed');
      assert.deepEqual(
        review.quote.lines.map(
          (l: { differenceCents: string }) => l.differenceCents,
        ),
        ['13000'],
      );
      assert.equal(
        replayBillingQuote(review.quote).resultDigest,
        review.quote.resultDigest,
      );
      await assertCompanyBRefused(f, record.recordId);
    },
    'demo',
    0,
    0,
    release('interval'),
  );
});

test('an equipment hire reviews possession Booking stamped on its production clock through the released quote query', async () => {
  const bookingPlan = {
    ...plan,
    bindings: {
      ...plan.bindings!,
      arrearsSource: {
        kind: 'bookingActuals',
        queryId: usageQuery,
        slotId: trackedSlot,
      },
    },
  };
  // The billed agreement has already ended; the equipment is still out.
  const second = (offset: number) =>
    new Date(Math.floor((Date.now() + offset) / 1000) * 1000).toISOString();
  const anchor = second(-2 * 3_600_000);
  const agreedEnd = second(-3_600_000);
  await withOrderEntryFixture(
    async (f) => {
      const values = serviceValues(
        f,
        anchor,
        agreedEnd,
        termsFor(bookingPlan, anchor),
      );
      const hire = await f.create('sales_order', values);
      await publishTerms(f, hire);
      const equipment = await f.create('sales_order', values);
      const revision = async () =>
        (
          await f.app.runtime.entry.run(buyer, (v) =>
            f.app.runtime.queryGateway.invoke(v, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: sourceId,
              arguments: { recordId: hire.recordId, [scopeParameter]: f.scope },
            }),
          )
        ).records[0]!.revision;
      const book = async (
        verb: string,
        args: Record<string, ImmutableJsonValue>,
      ) => {
        const result = await f.invoke(`${verb}_service`, {
          recordId: hire.recordId,
          expectedRevision: await revision(),
          arguments: args,
        });
        assert.equal(result.outcome, 'succeeded', verb);
        return result.capabilityResult as {
          bookingId: string;
          revision: number;
          state: string;
        };
      };
      const until = new Date(Date.now() + 2 * 86_400_000)
        .toISOString()
        .slice(0, 16);
      const held = await book('hold', {
        resourceId: equipment.recordId,
        quantity: '1',
        interval: { kind: 'now', end: until },
      });
      const step = (b: { bookingId: string; revision: number }) => ({
        bookingId: b.bookingId,
        bookingRevision: b.revision,
      });
      const confirmed = await book('confirm', step(held));
      // No effective instant is entered: Booking stamps clock_timestamp().
      const started = await book('start', step(confirmed));
      assert.equal(started.state, 'inUse');
      const live = explanation(await readQuote(f, f.scope, hire.recordId));
      assert.equal(live.status, 'notDue', 'a live hire past its end is open');
      const returned = await book('return', step(started));
      assert.equal(returned.state, 'returned');
      const stored = await f.pool.query<{ start: string; end: string }>(
        `SELECT to_jsonb(effective_start)#>>'{}' AS start, to_jsonb(effective_end)#>>'{}' AS end
           FROM platform.booking_use_revisions WHERE booking_id=$1 ORDER BY revision DESC LIMIT 1`,
        [held.bookingId],
      );
      const leg = stored.rows[0]!;
      const review = explanation(await readQuote(f, f.scope, hire.recordId));
      assert.equal(review.status, 'due', JSON.stringify(review));
      const evidence = review.quote.inputs.evidence;
      assert.deepEqual(
        evidence.bands[0].intervals.map((i: { start: string; end: string }) => [
          i.start,
          i.end,
        ]),
        [[truncateBookingInstant(leg.start), truncateBookingInstant(leg.end)]],
      );
      // Possession ran past the agreed end, so the service ends at the return.
      assert.equal(evidence.serviceEnd, truncateBookingInstant(leg.end));
      assert.deepEqual(review.cycle, {
        start: anchor,
        end: truncateBookingInstant(leg.end),
      });
      assert.equal(evidence.basis, 'actual');
      assert.equal(evidence.companyId, f.scope);
      assert.equal(
        replayBillingQuote(review.quote).resultDigest,
        review.quote.resultDigest,
      );
      await assertCompanyBRefused(f, hire.recordId);
    },
    'demo',
    0,
    0,
    release('booking'),
  );
});

test('an advance fee bills its opened cycles on the agreed interval through the released quote query, and an early return keeps them', async () => {
  // Agreed from 36 hours ago for five more days at CAD 30 a day in advance.
  // The first cycle closed 12 hours ago; the second opened then.
  const second = (offset: number) =>
    new Date(Math.floor((Date.now() + offset) / 1000) * 1000).toISOString();
  const anchor = second(-36 * 3_600_000);
  const opened = new Date(Date.parse(anchor) + 86_400_000).toISOString();
  const agreedEnd = second(5 * 86_400_000);
  await withOrderEntryFixture(
    async (f) => {
      const values = serviceValues(
        f,
        anchor,
        agreedEnd,
        termsFor(advancePlan, anchor, { daily: '30' }),
      );
      const hire = await f.create('sales_order', values);
      await publishTerms(f, hire);
      const equipment = await f.create('sales_order', values);
      const revision = async () =>
        (
          await f.app.runtime.entry.run(buyer, (v) =>
            f.app.runtime.queryGateway.invoke(v, {
              schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              queryId: sourceId,
              arguments: { recordId: hire.recordId, [scopeParameter]: f.scope },
            }),
          )
        ).records[0]!.revision;
      const book = async (
        verb: string,
        args: Record<string, ImmutableJsonValue>,
      ) => {
        const result = await f.invoke(`${verb}_service`, {
          recordId: hire.recordId,
          expectedRevision: await revision(),
          arguments: args,
        });
        assert.equal(result.outcome, 'succeeded', verb);
        return result.capabilityResult as {
          bookingId: string;
          revision: number;
          state: string;
        };
      };
      const until = new Date(Date.now() + 2 * 86_400_000)
        .toISOString()
        .slice(0, 16);
      const held = await book('hold', {
        resourceId: equipment.recordId,
        quantity: '1',
        interval: { kind: 'now', end: until },
      });
      const step = (b: { bookingId: string; revision: number }) => ({
        bookingId: b.bookingId,
        bookingRevision: b.revision,
      });
      const started = await book(
        'start',
        step(await book('confirm', step(held))),
      );
      assert.equal(started.state, 'inUse');
      const cents = (review: {
        quote: { lines: { differenceCents: string }[] };
      }) => review.quote.lines.map((l) => l.differenceCents);
      // Out now: both opened cycles are billed whole on the agreed interval.
      const live = explanation(await readQuote(f, f.scope, hire.recordId));
      assert.equal(live.status, 'due', JSON.stringify(live));
      assert.equal(live.quote.algorithm, BILLING_TIMING_CALCULATION);
      assert.deepEqual(
        live.advance.map((c: { start: string }) => c.start),
        [anchor, opened],
      );
      assert.deepEqual(cents(live), ['3000', '3000']);
      assert.equal(live.quote.inputs.evidence.agreedEnd, agreedEnd);
      // Returned inside the second cycle (actualEnd): it stays whole and no
      // third cycle opens.
      const returned = await book('return', step(started));
      assert.equal(returned.state, 'returned');
      const stored = await f.pool.query<{ end: string }>(
        `SELECT to_jsonb(effective_end)#>>'{}' AS end
           FROM platform.booking_use_revisions WHERE booking_id=$1 ORDER BY revision DESC LIMIT 1`,
        [held.bookingId],
      );
      const review = explanation(await readQuote(f, f.scope, hire.recordId));
      assert.equal(review.status, 'due', JSON.stringify(review));
      const evidence = review.quote.inputs.evidence;
      assert.equal(evidence.basis, 'actual');
      assert.equal(
        evidence.serviceEnd,
        truncateBookingInstant(stored.rows[0]!.end),
      );
      assert.equal(evidence.agreedEnd, agreedEnd);
      assert.deepEqual(review.cycle, { start: anchor, end: opened });
      assert.deepEqual(cents(review), ['3000', '3000']);
      assert.equal(
        replayBillingQuote(review.quote).resultDigest,
        review.quote.resultDigest,
      );
    },
    'demo',
    0,
    0,
    release('advance'),
  );
});

test('the preceding cycle reader answers an item query on the persisted release without arrears', async () => {
  await withArchivedCustomizationRuntime(
    '1092e14d22890d172ac8e68099fdd78093898339',
    async (run) => {
      const base = await archivedBase(run);
      const application = await archivedBillingRelease('bound', base);
      const { bytes, permissions } = billingFixture('bound', base);
      const oldDigest = await run(archivedBillingReleaseBytes, {
        definition: Buffer.from(bytes).toString('utf8'),
        permissions: permissions.map((p) => ({
          permissionId: p.permissionId,
          resource: p.resource.targetId,
          action: p.action,
        })),
      });
      assert.equal(
        canonicalizeAndHash(application.applications.at(-1)!).contentHash,
        oldDigest,
      );
      await withOrderEntryFixture(
        async (f) => {
          assert.deepEqual(await probeArchivedBilling(run, f), {
            outcome: 'exact',
            recordIds: [f.item],
          });
        },
        'demo',
        0,
        0,
        application,
      );
    },
  );
});
