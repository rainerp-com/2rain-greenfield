import { bookingLosses } from './booking-losses.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { BillingPlansSchema, BillingListAssignmentSchema, BILLING_INTERVAL_READER, BILLING_ARREARS_READER, BILLING_RULES_READER, BILLING_TIMING_READER, BILLING_PRICING_READER, BILLING_ADVANCE_TIME_READER, BILLING_ROLE_SOURCE_READER, BILLING_METER_READINGS_READER, billingEvidenceQuery, hasBillingMeterReadings, hasBillingRules, hasBillingServiceTerm, hasBillingAdvanceTime, hasBillingAmountDiscount, hasBillingPriceReached, hasBillingPricing, hasBillingTiming, } from '../../canonical-model/src/billing.js';
import { engagementsWithUse, SERVICE_USE_EARLIEST, serviceUseProvider, } from '../../canonical-model/src/service-evidence.js';
import { BillingRoleBindingsSchema, readsBeyondRecord, runtimeBillingRoles, } from '../../canonical-model/src/billing-role-sources.js';
import { isPlainRoleSource } from '../../canonical-model/src/engine-role-source.js';
import { readEngineRoles } from './engine-role-reader.js';
import { BillingQuoteEvidenceSchema, BillingReviewRefusal, } from '../../canonical-model/src/billing-evidence.js';
import { beforeTakeBack, billedQuantities, ofEarlierBooking, pricesOfBilled, } from '../../canonical-model/src/billing-charge-set.js';
import { wayToEdit } from '../../runtime/src/way-to-edit.js';
import { billingAnswer, pricedItemMissing, QUANTITY_INVALID, withIssuedStart, withWayToEdit, } from '../../canonical-model/src/billing-refusals.js';
import { quoteBillingService } from '../../domain/src/billing/quote.js';
import { canonicalize, canonicalizeAndHash, } from '../../canonical-model/src/canonicalize.js';
import { billingPricingPlan, declaredPlan, } from '../../canonical-model/src/billing-normalization.js';
import { settledPlan } from '../../canonical-model/src/settled-plan.js';
import { compileRatePlan } from '../../domain/src/billing/terms.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { serviceUseFence } from './service-use-fence.js';
import { dueArrearsCycle, reviewArrearsCharges, } from '../../domain/src/billing/arrears.js';
import { bandsWithoutCalledOff, billedBeforeCalledOff, calledOffSince, calledOffSpans, } from '../../canonical-model/src/called-off.js';
import { withTrustedRequestCheck, withTrustedRequestRead, } from './request-context.js';
import { pageBatchedRead, readingPage, rowRead } from './charge-page.js';
import { planByRhythm } from './billing-rhythm.js';
import { calledOffOf } from './called-off-times.js';
import { letGoLines } from './let-go.js';
/** B7: the agreed band's commercial quantity is the record's own quantity
 * field (seats, desks, units) when the plan binds one, else 1. A missing or
 * non-numeric value is undefined, and the caller refuses; the evidence schema
 * then requires an exact nonnegative decimal. */
export function agreedQuantity(values, quantityFieldId) {
    if (quantityFieldId === undefined)
        return '1';
    const value = values[quantityFieldId];
    return typeof value === 'string' || typeof value === 'number'
        ? String(value)
        : undefined;
}
/** A quantity the evidence carries exactly (its schema's own shape). */
const EXACT_QUANTITY = /^(0|[1-9]\d{0,17})(\.\d{1,9})?$/u;
/** The parent a billed line's roles were read from, as a draft fences it. */
function parentOf(parent) {
    return {
        queryId: parent.queryId,
        recordId: parent.record.recordId,
        revision: parent.record.revision,
    };
}
/** G1: the surface manifest's compiled role reads (absent: plain values). */
export function billingRoleBindingsIn(payload) {
    if (!payload ||
        typeof payload !== 'object' ||
        !('billingRoleSources' in payload))
        return [];
    return BillingRoleBindingsSchema.parse(payload.billingRoleSources);
}
export function billingPlansIn(payload) {
    if (!payload || typeof payload !== 'object' || !('billingPlans' in payload))
        return [];
    if (!Object.isFrozen(payload))
        return BillingPlansSchema.parse(payload.billingPlans);
    // CHARGE-FAST-1: a request view's payload is frozen through and through, so
    // its plans are read once, not once for each record of a page.
    const known = plansOfPayload.get(payload);
    if (known)
        return known;
    const plans = BillingPlansSchema.parse(payload.billingPlans);
    plans.forEach(settledPlan);
    plansOfPayload.set(payload, plans);
    return plans;
}
const plansOfPayload = new WeakMap();
/** A plan's compiled digest (s3b: a charge set records it). */
export function billingPlanDigest(plan) {
    // RHYTHM-CUSTOMER-1: whatever answer was put on it, it is one plan.
    const compiled = declaredPlan(compileRatePlan(plan).plan);
    if (!compiled.bindings?.drafts?.prepared)
        return canonicalizeAndHash(compiled).contentHash;
    // REPEAT-BILL-1: the same plan, whoever presses Generate charges.
    const drafts = { ...compiled.bindings.drafts };
    delete drafts.prepared;
    return canonicalizeAndHash({
        ...compiled,
        bindings: { ...compiled.bindings, drafts },
    }).contentHash;
}
/**
 * RATE-CARD-1: what one unit of invented time costs at these prices, by the
 * calculation that charges real time. It reads and stores nothing. The time
 * starts a month of 31 days, the longest, in a zone without clock changes.
 */
export function quoteInventedTime(plan, values, milliseconds) {
    const compiled = compileRatePlan(plan);
    const { currency, serviceUnit } = compiled.plan;
    const from = '2025-01-01T00:00:00.000Z';
    const until = new Date(Date.parse(from) + milliseconds).toISOString();
    const id = '00000000-0000-4000-8000-000000000001';
    return quoteBillingService(plan, {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        tenantId: id,
        environmentId: id,
        companyId: id,
        serviceId: id,
        sourceQueryId: 'example',
        sourceRevision: '1',
        cursor: '1',
        release: 'example',
        customerId: 'example',
        currency,
        serviceUnit,
        zone: 'UTC',
        anchor: from,
        periodStart: from,
        serviceEnd: until,
        asOf: until,
        basis: 'agreed',
        bands: [
            {
                id: 'example',
                quantity: '1',
                intervals: [{ id: 'example', revision: '1', start: from, end: until }],
            },
        ],
        pauses: [],
        usage: [],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                version: 'example',
                planDigest: compiled.digest,
                currency,
                effectiveFrom: from,
                selector: { kind: 'base' },
                values,
                publishedAt: from,
            },
        ],
        assignments: [],
        allocations: [],
    });
}
export function billingQuoteReadModel(pool) {
    return async (request) => {
        const { result } = request;
        if (result.outcome !== 'exact' ||
            !result.records.length ||
            onlyTheRecord.getStore())
            return result;
        const reviewed = await billingServiceReview(pool, request);
        return reviewed.result;
    };
}
const onlyTheRecord = new AsyncLocalStorage();
/** GOING-OUT-1: a quote asked in `read` answers with the record alone, without
 * what is due by now: one whose agreed start is over and that never went out
 * has nothing due, and still has a price for the dates it is planned for. */
export const askingTheRecordOnly = (read) => onlyTheRecord.run(true, read);
const comesTo = new AsyncLocalStorage();
/** The reviews made in `read` also say what the time until now comes to
 * (`soFar`), as if `price` were published. Nothing is. */
export const askingWhatItComesTo = (price, read) => comesTo.run({ price }, read);
/**
 * RUNNING-CHARGE-2: on a page, a row's first review is the one its quote just
 * made (no prior coverage, the same evidence), so it is made once. Outside a
 * page every review is made, as before.
 */
export function billingServiceReview(...input) {
    const [, { view, definition, result, arguments: args }, prior, issued] = input;
    const review = () => reviewService(...input).catch((error) => {
        // BOOKED-STAGES-1: a record its stage locks is first taken back. Said
        // last, so every refusal that asks for an edit names the way.
        const row = result.records[0];
        throw withWayToEdit(billingAnswer(error), () => wayToEdit(view, row.entityId, row.values));
    });
    return prior === undefined &&
        issued === undefined &&
        comesTo.getStore() === undefined
        ? rowRead(`review:${view.requestId}:${definition.queryId}:${String(result.records[0]?.recordId)}:${canonicalize(args)}`, review)
        : review();
}
export async function billingPlannedPrice(pool, request, planned) {
    const answer = { issued: [] };
    await reviewService(pool, request, undefined, undefined, {
        ...planned,
        answer,
    });
    if (answer.cents === undefined || answer.currency === undefined)
        throw new Error('Unbound billing quote');
    return {
        cents: answer.cents,
        currency: answer.currency,
        parts: answer.parts ?? {},
        issued: answer.issued,
        waived: answer.waived ?? new Map(),
    };
}
async function reviewService(pool, { view, definition, result, arguments: args, gateway }, prior, 
/** Generate only (fix round 2 R3): the start the record's issued charges
 * were worked out from, so a refusal names it. Never part of the evidence. */
issuedFrom, planned, 
/** MONEY-ASKS-1: only what the lines that were let go count as billed. */
waived) {
    {
        if (result.outcome !== 'exact' || !result.records.length)
            throw new Error('Unbound billing quote');
        const surface = view.projections.surface;
        const p = billingPlansIn(surface.payload).find((p) => p.bindings?.quoteQueryId === definition.queryId);
        if (!p?.bindings ||
            (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
                (hasBillingMeterReadings(p)
                    ? BILLING_METER_READINGS_READER
                    : hasBillingAdvanceTime(p) || hasBillingAmountDiscount(p)
                        ? BILLING_ADVANCE_TIME_READER
                        : hasBillingPricing(p)
                            ? BILLING_PRICING_READER
                            : hasBillingTiming(p)
                                ? BILLING_TIMING_READER
                                : hasBillingRules(p)
                                    ? BILLING_RULES_READER
                                    : p.bindings.arrearsSource
                                        ? BILLING_ARREARS_READER
                                        : BILLING_INTERVAL_READER) ||
            definition.queryType !== 'get' ||
            result.records.length !== 1 ||
            !args ||
            typeof args !== 'object' ||
            Array.isArray(args))
            throw new Error('Unbound billing quote');
        const b = p.bindings, base = result.records[0], scope = definition.legalEntityScope;
        const source = registeredSemanticQueryFromPinnedView(view, b.evidenceQueryId);
        if (!scope ||
            scope.cardinality !== 'exactlyOne' ||
            !source?.legalEntityScope ||
            source.legalEntityScope.cardinality !== 'exactlyOne' ||
            source.queryType !== 'get' ||
            source.readModel ||
            source.sourceEntityId !== base.entityId ||
            definition.readModel?.queries.evidence?.targetId !== source.queryId)
            throw new Error('Billing evidence requires a scoped exact get');
        const company = args[scope.operand.parameterId];
        if (typeof company !== 'string')
            throw new Error('Billing requires one company');
        const fields = b.agreedInterval;
        const roles = runtimeBillingRoles(p, billingRoleBindingsIn(surface.payload));
        if (!fields || !roles || b.evidenceFieldId)
            throw new Error('BILLING_SOURCE_FIELDS_REQUIRED');
        // G1: a role read beyond the billed record needs the role-source reader.
        // A parent is read only by the quote's own declared parent dependency.
        const parentQuery = definition.readModel?.queries.parent?.targetId;
        if ((readsBeyondRecord(roles) &&
            (surface.requiredRuntimeCapability?.minimumVersion ?? 0) <
                BILLING_ROLE_SOURCE_READER) ||
            Object.values(roles).some((role) => role?.parent && role.parent.queryId !== parentQuery))
            throw new Error('Unbound billing quote');
        // The billed record and, for a billed line, its parent, each read by its
        // declared scoped get under the caller's grants and the same company.
        const read = await rowRead(`roles:${source.queryId}:${base.recordId}:${company}:${canonicalize(roles)}`, () => readEngineRoles(gateway, view, { queryId: source.queryId, recordId: base.recordId, company }, roles));
        const row = read.record;
        if (row.revision !== base.revision)
            throw new Error('Incomplete or stale service evidence');
        const role = (name) => {
            const value = read.values[name];
            if (!value)
                throw new Error('BILLING_SOURCE_FIELDS_REQUIRED');
            return value;
        };
        const lossesOf = (of, scoped) => rowRead(`losses:${of.recordId}:${scoped}`, () => bookingLosses(view, gateway, {
            entityId: of.entityId,
            recordId: of.recordId,
            company: scoped,
        }));
        /** The record's own date, or the one that is asked about instead. */
        const dated = (name) => {
            const source = roles[name];
            return (source && planned?.record[source.sourceId]) ?? role(name).value;
        };
        const customerId = role('customer').value, currency = role('currency').value, anchor = dated('start'), byDates = !b.arrearsSource || b.arrearsSource.kind === 'agreedInterval', 
        // LOST-UNIT-1B: a rule by the record's own dates stops where the last of
        // what it booked was lost.
        lostAt = byDates ? endOfLosses(await lossesOf(base, company)) : undefined, agreedEnd = dated('end'), 
        // What was over by agreement before the loss is owed as agreed.
        cutShort = lostAt !== undefined &&
            !(typeof agreedEnd === 'string' &&
                Date.parse(agreedEnd) <= Date.parse(lostAt)), end = cutShort ? lostAt : agreedEnd;
        if (lostAt !== undefined &&
            typeof anchor === 'string' &&
            Date.parse(lostAt) <= Date.parse(anchor))
            throw new BillingReviewRefusal('billing.startNotAgreed', 'The booked one was lost before the agreed start', 'What it has booked was lost before the start of this record, and this price counts from that start, so there is no time to bill by it. Move the start to when it really went out, then try again.');
        // BILLING-MANY-1 fix round 1 (L5, ruled): with no agreed start there is
        // no service to bill, and the refusal says so.
        if (anchor === null)
            throw new BillingReviewRefusal('billing.startNotAgreed', 'The billed record has no agreed start', 'This record has no agreed start yet, so there is nothing to bill. Enter its start, then generate charges again.');
        const quantity = read.values.quantity
            ? agreedQuantity({ q: read.values.quantity.value }, 'q')
            : '1';
        // A logical start or end is measured in the plan's pinned zone, so its
        // captured zone must be that zone: a wall time typed in another zone
        // would silently move every day and month boundary.
        for (const bound of [
            role('start'),
            role('end'),
            ...[read.values.openingInstant, read.values.closingInstant].filter((v) => v !== undefined),
        ])
            if (bound.zone !== undefined && bound.zone !== fields.zone)
                throw Object.assign(new Error('A billed date-time was captured in another zone than the plan'), { code: 'BILLING_SOURCE_ZONE_MISMATCH' });
        // Both reads attest the same revision, company and commercial identity;
        // a stored value of the billed record is also attested by the quote read.
        const attested = (role, value) => !isPlainRoleSource(roles[role]) ||
            base.values[roles[role].sourceId] === value;
        if (typeof customerId !== 'string' ||
            !customerId ||
            currency !== p.currency ||
            !attested('customer', customerId) ||
            !attested('currency', currency) ||
            typeof anchor !== 'string' ||
            (typeof end !== 'string' && !(b.arrearsSource && end === null)) ||
            quantity === undefined)
            throw new Error('Billing source identity, currency or interval disagrees');
        if (!EXACT_QUANTITY.test(quantity))
            throw new Error(QUANTITY_INVALID);
        const declared = compileRatePlan(p).plan;
        // RUNNING-CHARGE-2: on a page the terms of every row are read in one call
        // (the plan and grant check is the page's, each row's own part is its
        // customer's); a single quote and Generate read alone, as before.
        const pricing = canonicalize(billingPricingPlan(declared));
        // RHYTHM-CUSTOMER-1: from here on the plan is the one this record is billed
        // by: its own answer, or its customer's, on how often and whether ahead.
        const { plan, said: rhythm } = await planByRhythm(pool, view, declared, pricing, { company, recordId: base.recordId, customerId });
        const termsScope = `billing-quote-terms:${view.requestId}:${view.release.releaseId}:${company}:${pricing}`;
        // PRICE-KIND-1: such a plan's prices are the record's own, too.
        const asked = {
            recordId: base.recordId,
            customerId,
            start: anchor,
        };
        const askedKey = pricedReadKey(asked);
        const snapshot = await rowRead(`${termsScope}:${b.pricedBy ? askedKey : customerId}`, () => b.pricedBy
            ? pageBatchedRead(termsScope, askedKey, (keys) => readPricedTerms(pool, view, company, pricing, keys.map((key) => JSON.parse(key))), async () => (await readPricedTerms(pool, view, company, pricing, [asked])).get(askedKey))
            : pageBatchedRead(termsScope, customerId, (customers) => readQuoteTermsPage(pool, view, company, pricing, customers), () => withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
                const result = await client.query('SELECT * FROM platform.billing_quote_terms($1,$2,$3,$4)', [view.release.releaseId, company, pricing, customerId]);
                return result.rows[0];
            })));
        // CANCELLED-CHARGES-1: read after the moment of the review, so a move that
        // comes between ends nothing that is billed here.
        const calledOff = await calledOffOf(pool, view, row, snapshot.as_of.toISOString());
        // A rule that prices what a booking holds never falls to the list price
        // because nothing is booked: nothing is known to be out then.
        if (b.pricedBy?.item?.source.kind === 'booked' && !snapshot.item)
            throw pricedItemMissing();
        // No price was ever published for the plan (an empty list does not parse
        // as evidence); a price that does not reach the date is the domain's.
        if (!snapshot.tables.length)
            throw new Error('No published rate table');
        const supposed = comesTo.getStore()?.price;
        const tables = supposed?.recordId === base.recordId && supposed.planId === p.id
            ? [
                ...snapshot.tables,
                { ...supposed.table, publishedAt: snapshot.as_of.toISOString() },
            ]
            : snapshot.tables;
        const assignments = snapshot.assignments.map((row) => {
            if (!row || typeof row !== 'object' || !('publishedAt' in row))
                throw new Error('Missing assignment publication');
            const { publishedAt, ...body } = row;
            const a = BillingListAssignmentSchema.parse(body);
            if (a.customerId !== customerId)
                throw new Error('Assignment owner mismatch');
            return {
                publishedAt,
                listId: a.listId,
                revision: a.revision,
                priority: a.priority,
                effectiveFrom: a.effectiveFrom,
                ...(a.effectiveEnd ? { effectiveEnd: a.effectiveEnd } : {}),
            };
        });
        // A billed line's parent revision is part of what was read: a header
        // edit moves the source revision even though the line did not change.
        const revision = read.parent
            ? `${String(row.revision)}.${String(read.parent.record.revision)}`
            : String(row.revision);
        // The calculation leaves them out when they are the quantity it charges.
        const evidenceAt = (prices, quantities = prior?.billedQuantities ?? [], earlierQuantities = quantities.filter((days) => days.quantity !== null), billed = prior?.billed ?? []) => {
            const billedAhead = billedBeforeCalledOff(billed, calledOffSpans({ calledOff: [...calledOff] }));
            return BillingQuoteEvidenceSchema.parse({
                schemaVersion: 'northstar.billing-quote-evidence/v1',
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                companyId: company,
                serviceId: row.recordId,
                sourceQueryId: source.queryId,
                sourceRevision: revision,
                // The cursor stays the billed record's own revision: a service-use
                // fence compares it as before.
                cursor: String(row.revision),
                release: view.release.contentHash,
                customerId,
                currency,
                serviceUnit: p.serviceUnit,
                zone: fields.zone,
                anchor,
                periodStart: prior?.periodStart ?? anchor,
                serviceEnd: end,
                ...(cutShort && { noMinimum: true }),
                asOf: snapshot.as_of.toISOString(),
                basis: 'agreed',
                bands: [
                    {
                        id: row.recordId,
                        quantity,
                        intervals: [{ id: row.recordId, revision, start: anchor, end }],
                    },
                ],
                pauses: [],
                ...(calledOff.length && { calledOff: [...calledOff] }),
                ...(billedAhead.length && { billedAhead }),
                ...(b.meterReadings && {
                    meterReadings: meterReadingsOf(b.meterReadings, row.values, revision),
                }),
                usage: [],
                tables,
                assignments,
                ...(b.pricedBy && {
                    priced: {
                        ...(snapshot.item && { itemId: snapshot.item }),
                        ...(snapshot.item_group && { groupId: snapshot.item_group }),
                        ...(snapshot.frozen_at && {
                            frozenAt: snapshot.frozen_at.toISOString(),
                        }),
                    },
                }),
                allocations: prior?.allocations ?? [],
                ...(earlierQuantities.length && {
                    billedQuantities: earlierQuantities,
                }),
                ...(prices?.termPins.length && { termPins: prices.termPins }),
                ...(prices?.pricedAt &&
                    hasBillingServiceTerm(plan) && { pricedAt: prices.pricedAt }),
            });
        };
        if (planned) {
            const stored = await billedCoverageOf(pool, view, [
                company,
                row.entityId,
                row.recordId,
                p.id,
            ]);
            const billed = {
                ...stored,
                lines: stored.lines.filter((l) => !ofEarlierBooking(l, planned.since)),
            };
            const issued = billed.lines.filter((line) => line.issued && !line.released);
            const letGo = issued.length
                ? await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), (client) => letGoLines(client, issued.map((line) => line.lineId)))
                : new Map();
            const ask = letGo.size
                ? {
                    lines: issued.map((line) => ({
                        ...line,
                        waived: letGo.has(line.lineId),
                    })),
                }
                : undefined;
            const { cents, parts } = await plannedPrice({ view, gateway }, plan, 
            // What is billed keeps its prices.
            (prices, until) => ({
                // As Generate reckons it: invoiced days at the quantity they were
                // invoiced for (REPEAT-BILL-1).
                ...evidenceAt(prices ?? undefined, billedQuantities({
                    chargeSets: stored.chargeSets,
                    lines: stored.lines.map((line) => ({
                        ...line,
                        ...(beforeTakeBack(line, planned.since, planned.again) && {
                            undone: true,
                        }),
                    })),
                }), undefined, issued),
                asOf: new Date(Math.max(Date.parse(until), snapshot.as_of.getTime())).toISOString(),
            }), row, billingEvidenceQuery(b.arrearsSource) ?? null, planned.byNow && planned.booked
                ? {
                    ...planned,
                    booked: {
                        ...planned.booked,
                        end: snapshot.as_of.toISOString(),
                    },
                }
                : planned, pricesOfBilled(billed, customerId), startOfIssued(billed.lines), ask);
            planned.answer.issued = issued;
            planned.answer.waived = ask?.counted;
            planned.answer.currency = p.currency;
            planned.answer.cents = cents;
            planned.answer.parts = parts;
            return { kind: 'quote', result };
        }
        let evidence = evidenceAt(prior);
        const target = definition.readModel?.resultFields.explanation;
        if (!target)
            throw new Error('Missing quote explanation binding');
        const arrears = b.arrearsSource;
        if (arrears) {
            // A meter's reading instants as their roles read them (a logical
            // instant arrives as its stored UTC instant).
            const meterRow = {
                ...row,
                values: {
                    ...row.values,
                    ...Object.fromEntries(['openingInstant', 'closingInstant'].flatMap((name) => {
                        const source = roles[name], value = read.values[name];
                        return source && value ? [[source.sourceId, value.value]] : [];
                    })),
                },
            };
            // With prior coverage, periodStart is a checkpoint (s3b fix 1), and
            // a service-use review names the owner cursor it read (fix 2).
            const sideOf = (billedFrom) => ({
                checkpoint: prior !== undefined,
                ...(prior?.withTime && { withTime: prior.withTime }),
                ...(billedFrom && { billedFrom }),
                ...(issuedFrom !== undefined && { issuedFrom }),
                ...(comesTo.getStore() && { soFar: 'asked' }),
                ...(waived && { waived }),
            });
            let side = sideOf(prior?.billedFrom);
            const reviewed = () => readArrearsCycle(pool, { view, gateway }, plan, evidence, meterRow, arrears, side);
            const review = await reviewed().catch(async (error) => {
                // EARLY-OUT-1, review round 2: this review does not know what is
                // billed. A start moved to before its prices apply finds none; what is
                // billed has them, so it is read, only then, and reviewed with it.
                if (prior === undefined &&
                    error instanceof Error &&
                    error.message === 'Missing effective rate table') {
                    const billed = pricesOfBilled(await billedCoverageOf(pool, view, [
                        company,
                        row.entityId,
                        row.recordId,
                        p.id,
                    ]), customerId);
                    if (!billed)
                        throw error;
                    evidence = evidenceAt(billed);
                    side = sideOf(billed.billedFrom);
                    return reviewed();
                }
                // Fix round 3 (confirm2 nit): the quote names the start the issued
                // charges were worked out from, as Generate does, read only when a
                // refusal would name a start.
                throw issuedFrom !== undefined ||
                    !(error instanceof BillingReviewRefusal) ||
                    error.code !== 'billing.possessionBeforeStart'
                    ? error
                    : withIssuedStart(error, await issuedStartOf(pool, view, [
                        company,
                        row.entityId,
                        row.recordId,
                        p.id,
                    ]));
            });
            return {
                kind: 'review',
                plan: b.rhythm ? plan : p,
                ...(rhythm && { rhythm }),
                review,
                evidence,
                use: side.use,
                period: side.period,
                notCharged: side.notCharged,
                minimumDropped: side.minimumDropped,
                owed: side.owed,
                soFar: side.soFar,
                owedUnpaused: side.owedUnpaused,
                source: {
                    entityId: row.entityId,
                    recordId: row.recordId,
                    revision: row.revision,
                    ...(read.parent && {
                        parent: {
                            ...parentOf(read.parent),
                            entityId: read.parent.record.entityId,
                        },
                    }),
                },
                result: {
                    ...result,
                    records: [
                        {
                            ...base,
                            // A billed line's parent is named beside the review, as in a
                            // quote, so a later draft can fence on the header it read.
                            values: {
                                ...base.values,
                                [target]: JSON.stringify(read.parent
                                    ? { ...review, source: { parent: parentOf(read.parent) } }
                                    : review),
                            },
                        },
                    ],
                },
            };
        }
        const over = calledOffSince(evidence);
        if (over !== null) {
            if (over <= Date.parse(evidence.anchor))
                throw new BillingReviewRefusal('billing.startNotAgreed', 'The billed record was cancelled before its start', 'This record was cancelled before its start, so there is nothing to bill.');
            if (evidence.serviceEnd === null ||
                Date.parse(evidence.serviceEnd) > over)
                evidence.serviceEnd = new Date(over).toISOString();
        }
        evidence.bands = bandsWithoutCalledOff(evidence.bands, calledOffSpans(evidence));
        const quote = quoteBillingService(p, evidence);
        return {
            kind: 'quote',
            result: {
                ...result,
                records: [
                    {
                        ...base,
                        values: {
                            ...base.values,
                            [target]: JSON.stringify({
                                ...quote,
                                plan: {
                                    id: p.id,
                                    version: p.version,
                                    digest: quote.planDigest,
                                },
                                source: {
                                    queryId: source.queryId,
                                    recordId: row.recordId,
                                    revision: row.revision,
                                    sourceRevision: evidence.sourceRevision,
                                    cursor: evidence.cursor,
                                    basis: evidence.basis,
                                    ...(read.parent && { parent: parentOf(read.parent) }),
                                },
                                release: evidence.release,
                            }),
                        },
                    },
                ],
            },
        };
    }
}
const pricedReadKey = ({ recordId, customerId, start }) => JSON.stringify({ recordId, customerId, start });
/** `platform.billing_quote_terms_for`: the terms of records of a plan that
 * prices by something, by `pricedReadKey`; the same checks as the others. */
async function readPricedTerms(pool, view, company, pricing, asked) {
    const rows = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT * FROM platform.billing_quote_terms_for($1,$2,$3,$4,$5,$6)', [
        view.release.releaseId,
        company,
        pricing,
        asked.map((one) => one.recordId),
        asked.map((one) => one.customerId),
        asked.map((one) => one.start),
    ])).rows);
    const byRecord = new Map(rows.map(({ record, ...terms }) => [record, terms]));
    return new Map(asked.flatMap((one) => {
        const terms = byRecord.get(one.recordId);
        return terms ? [[pricedReadKey(one), terms]] : [];
    }));
}
/** The same for one record of the price form. */
export const pricedTermsOf = async (pool, view, company, pricing, asked) => (await readPricedTerms(pool, view, company, pricing, [asked])).get(pricedReadKey(asked));
/**
 * RUNNING-CHARGE-2: the terms of a page's customers in one read
 * (`platform.billing_quote_terms_page`): the same release, company, plan and
 * viewer as each row's `billing_quote_terms`, verified once.
 */
async function readQuoteTermsPage(pool, view, company, pricing, customers) {
    return withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => {
        const result = await client.query('SELECT * FROM platform.billing_quote_terms_page($1,$2,$3,$4)', [view.release.releaseId, company, pricing, customers]);
        return new Map(result.rows.map(({ customer, ...terms }) => [customer, terms]));
    });
}
/** BILLING-G8: the billed record's cumulative readings. A pair with either
 * value empty is not a reading yet; any other shape refuses. */
function meterReadingsOf(declared, values, revision) {
    return declared.flatMap((m) => m.readings.flatMap((r) => {
        const reading = values[r.readingFieldId], at = values[r.instantFieldId];
        if (reading === null || at === null)
            return [];
        if (typeof reading !== 'string' || typeof at !== 'string')
            throw new Error('Incomplete billing meter source');
        return [
            {
                id: r.readingFieldId,
                revision,
                streamId: m.streamId,
                unit: m.unit,
                at,
                reading,
            },
        ];
    }));
}
/** MERGE-RECORDS-1: the civil day, in the plan's zone, on which a reviewed
 * record can next be billed; no day while its end is unknown; null once its
 * service has ended. `evidence` is what its review left. */
export function upcomingCharge(plan, evidence, 
/** BILL-AT-CAP-1: when the running period's price is reached. */
early) {
    const next = dueArrearsCycle(compileRatePlan(plan).plan, evidence, {
        upcoming: true,
    });
    if (!next)
        return null;
    // Billed as soon as its price is reached: only the review knows that day,
    // and there is none while bills stand for more than the time costs.
    const at = hasBillingPriceReached(plan)
        ? (early?.from ?? early?.end ?? null)
        : next.nextBill;
    return {
        day: at &&
            new Intl.DateTimeFormat('en-CA', { timeZone: evidence.zone }).format(new Date(at)),
    };
}
async function readArrearsCycle(pool, { view, gateway, }, plan, evidence, row, arrears, side = { checkpoint: false }) {
    const evidenceQuery = billingEvidenceQuery(arrears);
    if (evidenceQuery)
        return readServiceUseArrearsCycle(pool, { view, gateway }, plan, evidence, row, evidenceQuery, side);
    // An agreed interval reviews its closed cycle and, for an advance fee, its
    // opened cycles (reviewArrearsCharges decides which are due).
    if (arrears.kind === 'periodMeter') {
        // CANCELLED-CHARGES-1: its last cycle ends when it was cancelled, at the
        // full minute, which is how a reading's own moment is entered.
        const since = calledOffSince(evidence);
        if (since !== null) {
            const ended = Math.floor(since / 60_000) * 60_000;
            if (ended <= Date.parse(evidence.anchor))
                return reviewArrearsCharges(plan, evidence, undefined, side);
            evidence.calledOff = evidence.calledOff.map((time) => time.end === null
                ? { ...time, start: new Date(ended).toISOString() }
                : time);
            if (evidence.serviceEnd === null ||
                Date.parse(evidence.serviceEnd) > ended)
                evidence.serviceEnd = new Date(ended).toISOString();
        }
        // A meter plan never bills in advance (refused at parse).
        // A checkpoint is moved before the cycle is chosen (the agreed end is
        // already current here).
        const cycle = dueArrearsCycle(plan, evidence, {
            checkpoint: side.checkpoint,
        });
        if (!cycle)
            return { status: 'notDue' };
        const missing = [
            arrears.openingReadingFieldId,
            arrears.openingInstantFieldId,
            arrears.closingReadingFieldId,
            arrears.closingInstantFieldId,
        ].filter((field) => row.values[field] === null);
        if (missing.length)
            return { status: 'pendingReadings', cycle, missing };
        const reading = (field) => {
            const v = row.values[field];
            if (typeof v !== 'string')
                throw new Error('Incomplete billing meter source');
            return v;
        };
        evidence.bands = [];
        evidence.basis = 'usageOnly';
        evidence.periodMeter = {
            streamId: arrears.streamId,
            unit: arrears.unit,
            opening: {
                at: reading(arrears.openingInstantFieldId),
                reading: reading(arrears.openingReadingFieldId),
            },
            closing: {
                at: reading(arrears.closingInstantFieldId),
                reading: reading(arrears.closingReadingFieldId),
            },
        };
    }
    return reviewArrearsCharges(plan, evidence, undefined, side);
}
/** What is billed for a record under one plan, and at which prices. */
async function billedCoverageOf(pool, view, [company, entityId, recordId, planId]) {
    const held = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT * FROM platform.billing_charges_page($1,$2,$3,$4)', [
        company,
        entityId,
        [recordId],
        [planId],
    ])).rows[0]);
    return {
        termPins: held.term_pins,
        pinsCustomerId: held.pins_customer,
        chargeSets: held.state.sets,
        lines: held.state.lines,
    };
}
/** The earliest period start of the record's issued, unreleased charge
 * lines under one plan (Generate's issued start, fix round 2 R3), or none. */
async function issuedStartOf(pool, view, key) {
    const state = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT platform.billing_coverage_state($1,$2,$3,$4) AS state', [
        ...key,
    ])).rows[0].state);
    return startOfIssued(state.lines);
}
function startOfIssued(lines) {
    const starts = lines
        .filter((line) => line.issued && !line.released)
        .map((line) => Date.parse(line.periodStart));
    return starts.length
        ? new Date(Math.min(...starts)).toISOString()
        : undefined;
}
/** LOST-UNIT-1B: when a record of which something is lost had the last of what
 * it booked; undefined without a loss, or while something of it goes on. */
function endOfLosses(losses) {
    if (losses.some(({ othersUntil }) => othersUntil === 'infinity'))
        return;
    const ends = losses.flatMap(({ until, othersUntil }) => [until, ...(othersUntil ? [othersUntil] : [])].map((at) => Date.parse(at)));
    return ends.length ? new Date(Math.max(...ends)).toISOString() : undefined;
}
/** LOST-UNIT-1B: a use that ended because the booked one was lost ends its
 * charges with it, whatever the rule bills of an early return. */
async function endedByLoss({ view, gateway }, row, company, source, evidence) {
    const losses = await rowRead(`losses:${row.recordId}:${company}`, () => bookingLosses(view, gateway, {
        entityId: row.entityId,
        recordId: row.recordId,
        company,
    }));
    if (!losses.some(({ slotId }) => slotId === source.subjectId))
        return source;
    // No minimum binds either (the owner's rule: rent up to that day).
    evidence.noMinimum = true;
    return {
        ...source,
        earlyReturn: { ...source.earlyReturn, bill: 'actualEnd' },
    };
}
/** The use one rule bills by, under the caller's own read of it. */
async function readServiceUse({ view, gateway, }, evidence, row, source) {
    const found = registeredSemanticQueryFromPinnedView(view, source.queryId);
    const usage = found?.queryType === 'get' ? found : undefined;
    const provider = serviceUseProvider(usage?.readModel?.binding);
    const field = provider && usage?.readModel?.resultFields[provider.resultKey];
    const fence = provider && serviceUseFence(provider.binding);
    if (!usage ||
        !provider ||
        !field ||
        !fence ||
        usage.sourceEntityId !== row.entityId ||
        usage.legalEntityScope?.cardinality !== 'exactlyOne')
        throw new Error('Billing requires scoped service-use evidence');
    const useArguments = {
        recordId: row.recordId,
        [usage.legalEntityScope.operand.parameterId]: evidence.companyId,
        // Use is read through the review instant, so a hire kept past its
        // agreed end keeps earning cycles (ADR-0083, calculation v3), and
        // with no lower bound, so possession wholly before the anchor reaches
        // serviceUseRefusal (fix round 2 R2). The clamp at the anchor stands.
        ...provider.window(SERVICE_USE_EARLIEST, evidence.asOf),
    };
    const read = await rowRead(`use:${usage.queryId}:${canonicalize(useArguments)}`, () => gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: usage.queryId,
        arguments: useArguments,
    }));
    const owner = read.records[0];
    if (read.outcome !== 'exact' ||
        read.records.length !== 1 ||
        owner?.recordId !== row.recordId ||
        owner.entityId !== row.entityId ||
        owner.archived ||
        owner.revision !== row.revision)
        throw new Error('Incomplete or stale service-use owner');
    const snapshot = provider.decode(owner.values[field]);
    return { snapshot, usage, fence, owner, binding: provider.binding };
}
/** RENT-STOPS-1: the time that is not charged with one moment put right, or
 * taken back; down time that it had ended ends with it, or with the next. */
function putRight(pauses, { id, start, stop }) {
    const was = pauses.find((p) => p.id === id);
    if (!was)
        return [...pauses];
    const other = pauses.find((p) => p.id !== id &&
        p.end === was.end &&
        (p.reason === 'collected' || p.reason === 'operatorRequested'));
    const until = start ?? stop ?? other?.start ?? was.end;
    const standing = pauses.flatMap((p) => p.id === id
        ? start === null
            ? []
            : [{ ...p, start }]
        : p.reason === 'serviceInterrupted' && p.end === was.start
            ? [{ ...p, end: until !== null && until < p.start ? p.start : until }]
            : [p]);
    // The stop that this moment, or a return, had taken off.
    return stop === undefined
        ? standing
        : [
            ...standing,
            {
                ...was,
                id: 'planned.stop',
                revision: '1',
                start: stop,
                reason: 'operatorRequested',
            },
        ];
}
/** The whole price of a service as it is planned (`PlannedDates`). */
async function plannedPrice(reads, plan, evidenceAt, row, source, { booked, use: planned, moment, }, billed, issuedFrom, waived) {
    // It never was out: nothing of a rule that bills by use is owed.
    if (source && planned === null)
        return { cents: '0', parts: {} };
    const corrected = planned && { start: planned.start, end: planned.end };
    const first = evidenceAt(billed ?? undefined, SERVICE_USE_EARLIEST);
    const until = !source
        ? first.serviceEnd
        : corrected?.end && booked && corrected.end > booked.end
            ? corrected.end
            : booked?.end;
    if (typeof until !== 'string')
        throw new BillingReviewRefusal('billing.endNotAgreed', 'The billed record has no agreed end', 'This record has no agreed end yet, so no price can be worked out for it.');
    const evidence = evidenceAt(billed ?? undefined, until);
    let use;
    if (source && booked) {
        const { snapshot, owner } = await readServiceUse(reads, { companyId: evidence.companyId, asOf: first.asOf }, row, source);
        source = await endedByLoss(reads, row, evidence.companyId, source, evidence);
        const [begun] = engagementsWithUse(snapshot, source.subjectId);
        const ends = (leg) => leg.end ?? (leg.start > until ? leg.start : until);
        const last = begun?.legs.reduce((a, b) => (a.start > b.start ? a : b));
        // Down time that the return ended ends when it is said to end now.
        const moved = (one) => corrected && last && one.end === last.end && last.end !== null
            ? { ...one, end: corrected.end }
            : one;
        const engagements = begun
            ? snapshot.engagements.map((e) => e.id === begun.id
                ? {
                    ...e,
                    agreedEnd: booked.end,
                    legs: e.legs
                        .map((leg) => corrected && leg === last ? { ...leg, ...corrected } : leg)
                        .map((leg) => ({ ...leg, end: ends(leg) })),
                    pauses: [
                        ...(moment ? putRight(e.pauses, moment) : e.pauses),
                        // The stop that the corrected return had taken off.
                        ...(planned?.stop
                            ? [
                                {
                                    id: 'planned.stop',
                                    revision: '1',
                                    start: planned.stop,
                                    end: null,
                                    reason: 'operatorRequested',
                                },
                            ]
                            : []),
                    ]
                        .map(moved)
                        .map((p) => ({ ...p, end: ends(p) }))
                        .flatMap((p) => {
                        // Down time of the use as it is priced, and no other.
                        if (!corrected)
                            return [p];
                        const start = p.start > corrected.start ? p.start : corrected.start;
                        const end = corrected.end && corrected.end < p.end
                            ? corrected.end
                            : p.end;
                        return start < end ? [{ ...p, start, end }] : [];
                    }),
                }
                : e)
            : [
                {
                    id: 'planned',
                    subjectId: source.subjectId,
                    mode: 'actual',
                    unit: evidence.serviceUnit,
                    agreedEnd: until,
                    legs: [
                        {
                            id: 'planned.use',
                            revision: '1',
                            // GOING-OUT-1: one that goes out late counts from then.
                            start: planned?.start ?? booked.start,
                            end: until,
                            quantity: '1',
                            unit: evidence.serviceUnit,
                        },
                    ],
                    pauses: [],
                },
            ];
        use = {
            snapshot: { ...snapshot, asOf: evidence.asOf, engagements },
            subjectId: source.subjectId,
            ...(source.earlyReturn && { earlyReturn: source.earlyReturn }),
            ...(source.earlyHandOver && { earlyHandOver: source.earlyHandOver }),
            // With charges issued, the way out of a refusal is another one.
            ...(issuedFrom !== undefined && { issuedFrom }),
            owner: {
                entityId: owner.entityId,
                recordId: owner.recordId,
                companyId: evidence.companyId,
            },
        };
    }
    // The review itself: where the service starts and ends under this rule, and
    // the calculation that bills it.
    const whole = { until };
    reviewArrearsCharges(plan, evidence, use, {
        whole,
        ...(waived && { waived }),
        ...(billed?.billedFrom && { billedFrom: billed.billedFrom }),
    });
    if (whole.cents === undefined)
        throw new Error('Unbound billing quote');
    return { cents: whole.cents, parts: whole.parts ?? {} };
}
async function readServiceUseArrearsCycle(pool, { view, gateway, }, plan, evidence, row, source, side = { checkpoint: false }) {
    // Charged from an early hand-over, it may be due before the agreed start:
    // the review itself then says from when.
    if (source.earlyHandOver !== 'handOver' &&
        Date.parse(evidence.asOf) <= Date.parse(evidence.anchor))
        return { status: 'notDue' };
    const { snapshot, usage, fence, owner, binding } = await readServiceUse({ view, gateway }, evidence, row, source);
    source = await endedByLoss({ view, gateway }, row, evidence.companyId, source, evidence);
    const agreedEnd = evidence.agreedEnd ?? evidence.serviceEnd;
    const use = {
        snapshot,
        subjectId: source.subjectId,
        ...(source.earlyReturn && { earlyReturn: source.earlyReturn }),
        ...(source.earlyHandOver && { earlyHandOver: source.earlyHandOver }),
        ...(side.issuedFrom !== undefined && { issuedFrom: side.issuedFrom }),
        owner: {
            entityId: owner.entityId,
            recordId: owner.recordId,
            companyId: evidence.companyId,
        },
    };
    const review = reviewArrearsCharges(plan, evidence, use, side);
    // Read after the review accepted the use, so it holds one engagement.
    const engaged = snapshot.engagements.filter((e) => e.subjectId === source.subjectId && e.legs.length);
    const legs = engaged.flatMap((e) => e.legs);
    const notCharged = {
        pauses: engaged.flatMap((e) => e.pauses),
        takenBack: engaged.flatMap((e) => e.pausesTakenBack ?? []),
    };
    if (notCharged.pauses.length || notCharged.takenBack.length)
        side.notCharged = notCharged;
    if (legs.length)
        side.period = {
            start: legs.map((leg) => leg.start).reduce((a, b) => (a < b ? a : b)),
            end: legs.some((leg) => leg.end === null)
                ? null
                : legs.map((leg) => leg.end).reduce((a, b) => (a > b ? a : b)),
            agreedEnd,
        };
    side.use = {
        binding,
        queryId: usage.queryId,
        entityId: owner.entityId,
        recordId: owner.recordId,
        cursor: snapshot.cursor,
    };
    // The fence holds the use still for the write that follows. A page writes
    // nothing and reads one snapshot, where the use cannot move.
    if (review.status !== 'due' || readingPage())
        return review;
    await withTrustedRequestCheck(pool, trustedContextForRequestRuntimeView(view), (client) => fence(client, view.release.releaseId, view.pointer.fence, [
        {
            queryId: usage.queryId,
            entityId: owner.entityId,
            recordId: owner.recordId,
            cursor: evidence.cursor,
        },
    ]));
    return review;
}
