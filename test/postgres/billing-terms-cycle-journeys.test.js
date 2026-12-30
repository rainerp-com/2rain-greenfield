"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-62 (estimate 631 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const canonicalize_js_1 = require("../../packages/canonical-model/src/canonicalize.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const archived_billing_probes_js_1 = require("../helpers/archived-billing-probes.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const billing_terms_suite_js_1 = require("../helpers/billing-terms-suite.js");
(0, node_test_1.default)('a period meter reviews the first earned cycle through its company-scoped gateway', async () => {
    const anchor = '2025-01-31T00:00:00.000Z';
    const end = '2025-02-28T00:00:00.000Z';
    const preceding = '1092e14d22890d172ac8e68099fdd78093898339';
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const version = {
            schemaVersion: 'northstar.billing-rate-table/v1',
            version: 'first',
            currency: 'CAD',
            selector: { kind: 'base' },
            planDigest: (0, terms_js_1.compileRatePlan)(billing_terms_suite_js_1.meterPlan).digest,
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
        strict_1.default.equal((await f.invoke('billing_publish', {
            recordId: record.recordId,
            expectedRevision: record.revision,
        })).outcome, 'succeeded');
        const read = (company, recordId = record.recordId) => f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (v) => f.app.runtime.queryGateway.invoke(v, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: billing_terms_suite_js_1.quoteId,
            arguments: {
                recordId,
                [(0, billing_terms_suite_js_1.id)('parameter.sales_order_get_legal_entity_scope')]: company,
            },
        }));
        const result = await read(f.scope);
        strict_1.default.equal(result.outcome, 'exact');
        const review = JSON.parse(String(result.records[0].values[(0, billing_terms_suite_js_1.id)('metric.billing_explanation')]));
        strict_1.default.deepEqual(review.cycle, { start: anchor, end });
        strict_1.default.equal(review.quote.lines[0].differenceCents, '825');
        strict_1.default.equal(review.quote.inputs.evidence.companyId, f.scope);
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(review.quote).resultDigest, review.quote.resultDigest);
        const other = await f.create('legal_entity', {
            code: 'AR-B',
            name: 'Company B',
            status: (0, billing_terms_suite_js_1.id)('option.legal_entity_status_active'),
            is_default: false,
        }, {}, false);
        strict_1.default.equal((await read(other.recordId)).records.length, 0);
        const pending = await f.create('sales_order', {
            ...values,
            closing_reading: null,
        });
        const incomplete = await read(f.scope, pending.recordId);
        strict_1.default.deepEqual(JSON.parse(String(incomplete.records[0].values[(0, billing_terms_suite_js_1.id)('metric.billing_explanation')])), {
            status: 'pendingReadings',
            cycle: { start: anchor, end },
            missing: [billing_terms_suite_js_1.closingReading],
        });
        const recordB = await f.create('sales_order', values, {}, true, (0, node_crypto_1.randomUUID)(), other.recordId);
        strict_1.default.equal((await f.invoke('billing_publish', {
            recordId: recordB.recordId,
            expectedRevision: recordB.revision,
        })).outcome, 'succeeded');
        const inB = await read(other.recordId, recordB.recordId);
        strict_1.default.equal(JSON.parse(String(inB.records[0].values[(0, billing_terms_suite_js_1.id)('metric.billing_explanation')])).quote.inputs.evidence.companyId, other.recordId);
        const principal = await f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, async (v) => [v.tenantId, v.environmentId, v.principalId, f.scope]);
        await f.pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND legal_entity_id IS NULL', principal);
        strict_1.default.equal((await read(f.scope)).records[0].recordId, record.recordId);
        await strict_1.default.rejects(() => read(other.recordId, recordB.recordId), {
            code: 'SEMANTIC_QUERY_POLICY_DENIED',
        });
        await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(preceding, async (run) => {
            strict_1.default.deepEqual(await (0, billing_terms_suite_js_1.probeArchivedBilling)(run, f), {
                outcome: 'refused',
                code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                // X30: the staged-amendment reader is refused first, by name.
                message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER} and this runtime supports 6`,
            });
        });
    }, 'demo', 0, 0, (0, billing_terms_suite_js_1.release)('arrears'));
});
(0, node_test_1.default)('BILLING-G8: rent and metered use on one agreed interval review through the released quote query', async () => {
    const anchor = '2025-01-01T00:00:00.000Z';
    const end = '2025-01-09T00:00:00.000Z';
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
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
                planDigest: (0, terms_js_1.compileRatePlan)(billing_terms_suite_js_1.timeMeterPlan).digest,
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
        await (0, billing_terms_suite_js_1.publishTerms)(f, record);
        const read = async (recordId) => (0, billing_terms_suite_js_1.explanation)(await (0, billing_terms_suite_js_1.readQuote)(f, f.scope, recordId));
        // Eight days at 30 a day or 100 a week: 130.00; 15.5 copies over the
        // 10 included at 1.50: 8.25. Both lines on one review.
        const review = await read(record.recordId);
        strict_1.default.equal(review.status, 'due');
        strict_1.default.deepEqual(review.quote.lines.map((l) => [
            l.componentId,
            l.differenceCents,
        ]), [
            ['time', '13000'],
            ['overage', '825'],
        ]);
        // The readings as the scoped get returns them (the field's scale), at
        // the billed record's revision: publishing terms does not write it.
        strict_1.default.deepEqual(review.quote.inputs.evidence.meterReadings, [
            {
                id: billing_terms_suite_js_1.closingReading,
                revision: String(record.revision),
                streamId: 'copies',
                unit: billing_terms_suite_js_1.meterUnit,
                at: end,
                reading: '115.50',
            },
            {
                id: billing_terms_suite_js_1.openingReading,
                revision: String(record.revision),
                streamId: 'copies',
                unit: billing_terms_suite_js_1.meterUnit,
                at: anchor,
                reading: '100.00',
            },
        ]);
        strict_1.default.deepEqual(review.quote.pendingReadings, []);
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(review.quote).resultDigest, review.quote.resultDigest);
        // Without the return reading the meter is pending; rent still bills.
        const pending = await f.create('sales_order', {
            ...values,
            closing_reading: null,
        });
        // The company's terms are already published from the first record
        // (the same plan and version); publishing them again is a duplicate.
        const partial = await read(pending.recordId);
        strict_1.default.deepEqual(partial.quote.lines.map((l) => l.componentId), ['time']);
        strict_1.default.deepEqual(partial.quote.pendingReadings, [
            { componentId: 'overage', start: anchor, end },
        ]);
    }, 'demo', 0, 0, (0, billing_terms_suite_js_1.release)('meterReadings'));
});
(0, node_test_1.default)('an agreed-interval contract reviews its closed cycle through the released quote query', async () => {
    const anchor = '2025-01-01T00:00:00.000Z';
    const end = '2025-01-09T00:00:00.000Z';
    const intervalPlan = {
        ...billing_terms_suite_js_1.plan,
        bindings: { ...billing_terms_suite_js_1.plan.bindings, arrearsSource: { kind: 'agreedInterval' } },
    };
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const record = await f.create('sales_order', (0, billing_terms_suite_js_1.serviceValues)(f, anchor, end, (0, billing_terms_suite_js_1.termsFor)(intervalPlan, anchor)));
        await (0, billing_terms_suite_js_1.publishTerms)(f, record);
        const review = (0, billing_terms_suite_js_1.explanation)(await (0, billing_terms_suite_js_1.readQuote)(f, f.scope, record.recordId));
        strict_1.default.equal(review.status, 'due');
        strict_1.default.deepEqual(review.cycle, { start: anchor, end });
        strict_1.default.equal(review.quote.inputs.evidence.companyId, f.scope);
        strict_1.default.equal(review.quote.inputs.evidence.basis, 'agreed');
        strict_1.default.deepEqual(review.quote.lines.map((l) => l.differenceCents), ['13000']);
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(review.quote).resultDigest, review.quote.resultDigest);
        await (0, billing_terms_suite_js_1.assertCompanyBRefused)(f, record.recordId);
    }, 'demo', 0, 0, (0, billing_terms_suite_js_1.release)('interval'));
});
(0, node_test_1.default)('an equipment hire reviews possession Booking stamped on its production clock through the released quote query', async () => {
    const bookingPlan = {
        ...billing_terms_suite_js_1.plan,
        bindings: {
            ...billing_terms_suite_js_1.plan.bindings,
            arrearsSource: {
                kind: 'bookingActuals',
                queryId: billing_terms_suite_js_1.usageQuery,
                slotId: billing_terms_suite_js_1.trackedSlot,
            },
        },
    };
    // The billed agreement has already ended; the equipment is still out.
    const second = (offset) => new Date(Math.floor((Date.now() + offset) / 1000) * 1000).toISOString();
    const anchor = second(-2 * 3_600_000);
    const agreedEnd = second(-3_600_000);
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const values = (0, billing_terms_suite_js_1.serviceValues)(f, anchor, agreedEnd, (0, billing_terms_suite_js_1.termsFor)(bookingPlan, anchor));
        const hire = await f.create('sales_order', values);
        await (0, billing_terms_suite_js_1.publishTerms)(f, hire);
        const equipment = await f.create('sales_order', values);
        const revision = async () => (await f.app.runtime.entry.run(billing_terms_suite_js_1.buyer, (v) => f.app.runtime.queryGateway.invoke(v, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: billing_terms_suite_js_1.sourceId,
            arguments: { recordId: hire.recordId, [billing_terms_suite_js_1.scopeParameter]: f.scope },
        }))).records[0].revision;
        const book = async (verb, args) => {
            const result = await f.invoke(`${verb}_service`, {
                recordId: hire.recordId,
                expectedRevision: await revision(),
                arguments: args,
            });
            strict_1.default.equal(result.outcome, 'succeeded', verb);
            return result.capabilityResult;
        };
        const until = new Date(Date.now() + 2 * 86_400_000)
            .toISOString()
            .slice(0, 16);
        const held = await book('hold', {
            resourceId: equipment.recordId,
            quantity: '1',
            interval: { kind: 'now', end: until },
        });
        const step = (b) => ({
            bookingId: b.bookingId,
            bookingRevision: b.revision,
        });
        const confirmed = await book('confirm', step(held));
        // No effective instant is entered: Booking stamps clock_timestamp().
        const started = await book('start', step(confirmed));
        strict_1.default.equal(started.state, 'inUse');
        const live = (0, billing_terms_suite_js_1.explanation)(await (0, billing_terms_suite_js_1.readQuote)(f, f.scope, hire.recordId));
        strict_1.default.equal(live.status, 'notDue', 'a live hire past its end is open');
        const returned = await book('return', step(started));
        strict_1.default.equal(returned.state, 'returned');
        const stored = await f.pool.query(`SELECT to_jsonb(effective_start)#>>'{}' AS start, to_jsonb(effective_end)#>>'{}' AS end
           FROM platform.booking_use_revisions WHERE booking_id=$1 ORDER BY revision DESC LIMIT 1`, [held.bookingId]);
        const leg = stored.rows[0];
        const review = (0, billing_terms_suite_js_1.explanation)(await (0, billing_terms_suite_js_1.readQuote)(f, f.scope, hire.recordId));
        strict_1.default.equal(review.status, 'due', JSON.stringify(review));
        const evidence = review.quote.inputs.evidence;
        strict_1.default.deepEqual(evidence.bands[0].intervals.map((i) => [
            i.start,
            i.end,
        ]), [[(0, booking_js_1.truncateBookingInstant)(leg.start), (0, booking_js_1.truncateBookingInstant)(leg.end)]]);
        // Possession ran past the agreed end, so the service ends at the return.
        strict_1.default.equal(evidence.serviceEnd, (0, booking_js_1.truncateBookingInstant)(leg.end));
        strict_1.default.deepEqual(review.cycle, {
            start: anchor,
            end: (0, booking_js_1.truncateBookingInstant)(leg.end),
        });
        strict_1.default.equal(evidence.basis, 'actual');
        strict_1.default.equal(evidence.companyId, f.scope);
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(review.quote).resultDigest, review.quote.resultDigest);
        await (0, billing_terms_suite_js_1.assertCompanyBRefused)(f, hire.recordId);
    }, 'demo', 0, 0, (0, billing_terms_suite_js_1.release)('booking'));
});
(0, node_test_1.default)('an advance fee bills its opened cycles on the agreed interval through the released quote query, and an early return keeps them', async () => {
    // Agreed from 36 hours ago for five more days at CAD 30 a day in advance.
    // The first cycle closed 12 hours ago; the second opened then.
    const second = (offset) => new Date(Math.floor((Date.now() + offset) / 1000) * 1000).toISOString();
    const anchor = second(-36 * 3_600_000);
    const opened = new Date(Date.parse(anchor) + 86_400_000).toISOString();
    const agreedEnd = second(5 * 86_400_000);
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const values = (0, billing_terms_suite_js_1.serviceValues)(f, anchor, agreedEnd, (0, billing_terms_suite_js_1.termsFor)(billing_terms_suite_js_1.advancePlan, anchor, { daily: '30' }));
        const hire = await f.create('sales_order', values);
        await (0, billing_terms_suite_js_1.publishTerms)(f, hire);
        const equipment = await f.create('sales_order', values);
        const revision = async () => (await f.app.runtime.entry.run(billing_terms_suite_js_1.buyer, (v) => f.app.runtime.queryGateway.invoke(v, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: billing_terms_suite_js_1.sourceId,
            arguments: { recordId: hire.recordId, [billing_terms_suite_js_1.scopeParameter]: f.scope },
        }))).records[0].revision;
        const book = async (verb, args) => {
            const result = await f.invoke(`${verb}_service`, {
                recordId: hire.recordId,
                expectedRevision: await revision(),
                arguments: args,
            });
            strict_1.default.equal(result.outcome, 'succeeded', verb);
            return result.capabilityResult;
        };
        const until = new Date(Date.now() + 2 * 86_400_000)
            .toISOString()
            .slice(0, 16);
        const held = await book('hold', {
            resourceId: equipment.recordId,
            quantity: '1',
            interval: { kind: 'now', end: until },
        });
        const step = (b) => ({
            bookingId: b.bookingId,
            bookingRevision: b.revision,
        });
        const started = await book('start', step(await book('confirm', step(held))));
        strict_1.default.equal(started.state, 'inUse');
        const cents = (review) => review.quote.lines.map((l) => l.differenceCents);
        // Out now: both opened cycles are billed whole on the agreed interval.
        const live = (0, billing_terms_suite_js_1.explanation)(await (0, billing_terms_suite_js_1.readQuote)(f, f.scope, hire.recordId));
        strict_1.default.equal(live.status, 'due', JSON.stringify(live));
        strict_1.default.equal(live.quote.algorithm, billing_js_1.BILLING_TIMING_CALCULATION);
        strict_1.default.deepEqual(live.advance.map((c) => c.start), [anchor, opened]);
        strict_1.default.deepEqual(cents(live), ['3000', '3000']);
        strict_1.default.equal(live.quote.inputs.evidence.agreedEnd, agreedEnd);
        // Returned inside the second cycle (actualEnd): it stays whole and no
        // third cycle opens.
        const returned = await book('return', step(started));
        strict_1.default.equal(returned.state, 'returned');
        const stored = await f.pool.query(`SELECT to_jsonb(effective_end)#>>'{}' AS end
           FROM platform.booking_use_revisions WHERE booking_id=$1 ORDER BY revision DESC LIMIT 1`, [held.bookingId]);
        const review = (0, billing_terms_suite_js_1.explanation)(await (0, billing_terms_suite_js_1.readQuote)(f, f.scope, hire.recordId));
        strict_1.default.equal(review.status, 'due', JSON.stringify(review));
        const evidence = review.quote.inputs.evidence;
        strict_1.default.equal(evidence.basis, 'actual');
        strict_1.default.equal(evidence.serviceEnd, (0, booking_js_1.truncateBookingInstant)(stored.rows[0].end));
        strict_1.default.equal(evidence.agreedEnd, agreedEnd);
        strict_1.default.deepEqual(review.cycle, { start: anchor, end: opened });
        strict_1.default.deepEqual(cents(review), ['3000', '3000']);
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(review.quote).resultDigest, review.quote.resultDigest);
    }, 'demo', 0, 0, (0, billing_terms_suite_js_1.release)('advance'));
});
(0, node_test_1.default)('the preceding cycle reader answers an item query on the persisted release without arrears', async () => {
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)('1092e14d22890d172ac8e68099fdd78093898339', async (run) => {
        const base = await (0, billing_terms_suite_js_1.archivedBase)(run);
        const application = await (0, billing_terms_suite_js_1.archivedBillingRelease)('bound', base);
        const { bytes, permissions } = (0, billing_terms_suite_js_1.billingFixture)('bound', base);
        const oldDigest = await run(archived_billing_probes_js_1.archivedBillingReleaseBytes, {
            definition: Buffer.from(bytes).toString('utf8'),
            permissions: permissions.map((p) => ({
                permissionId: p.permissionId,
                resource: p.resource.targetId,
                action: p.action,
            })),
        });
        strict_1.default.equal((0, canonicalize_js_1.canonicalizeAndHash)(application.applications.at(-1)).contentHash, oldDigest);
        await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
            strict_1.default.deepEqual(await (0, billing_terms_suite_js_1.probeArchivedBilling)(run, f), {
                outcome: 'exact',
                recordIds: [f.item],
            });
        }, 'demo', 0, 0, application);
    });
});
