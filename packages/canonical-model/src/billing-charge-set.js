import { hasBillingPriceReached, hasBillingStartedDays, reachedPercentages, } from './billing.js';
import { BillingReviewRefusal, } from './billing-evidence.js';
import { agreedOnRecord, pinnedSet, pinnedTables, } from './billing-selection.js';
import { coverOf, coverSpans, daysWithin, periodKind, runningCover, spansMeet, uncovered, } from './billing-cover.js';
import { canonicalizeAndHash } from './canonicalize.js';
const digest = (v) => canonicalizeAndHash(v).contentHash;
/** The content digest Billing records (the domain's terms digest). */
export const chargeDigest = digest;
/** HIRE-CORRECT-1: whether an issued line billed a booking that was taken back since, and not
 * the one that stands: the record's use has counted on past it. */
export const ofEarlierBooking = (line, since) => !line.released && beforeTakeBack(line, since);
/** BATCH-268: the same of a line that was voided since: whether it billed a
 * hand-over that was taken back, of an earlier booking or of the one that
 * stands (`CorrectedUse.since` and `again`). */
export const beforeTakeBack = (line, ...takenBack) => line.issued &&
    takenBack.some((since) => since !== undefined && BigInt(line.fence.cursor) < BigInt(since));
export const EMPTY_BILLING_COVERAGE = Object.freeze({
    revision: 0,
    termPins: [],
    pinsCustomerId: null,
    chargeSets: [],
    lines: [],
});
/** Whether two quantities, written as numbers, are the same. */
export const sameQuantity = (a, b) => a === b || (a !== undefined && b !== undefined && Number(a) === Number(b));
export function sameFence(a, b) {
    return (a.recordId === b.recordId &&
        a.revision === b.revision &&
        a.cursor === b.cursor &&
        (a.agreed ?? null) === (b.agreed ?? null) &&
        (a.parent?.recordId ?? null) === (b.parent?.recordId ?? null) &&
        (a.parent?.revision ?? null) === (b.parent?.revision ?? null));
}
const key = (componentId, occurrence) => JSON.stringify([componentId, occurrence]);
/** The start of the lines that do not name one: the first of them was drafted
 * from the service's start, so it is the earliest date they carry. */
const agreedStartOf = (lines) => {
    const dates = lines
        .filter((l) => !l.fence?.startedAt && !l.fence?.agreedAt)
        .map((l) => Date.parse(l.periodStart));
    return dates.length ? new Date(Math.min(...dates)).toISOString() : undefined;
};
/** Every start `lines` were counted from and how far time was billed on it, in
 * the order of the lines. `all`: every line ever kept, which together say the
 * start of those that do not name one. */
function billedStarts(lines, all) {
    const unnamed = agreedStartOf(all);
    const starts = new Map();
    for (const line of lines) {
        const at = line.fence.startedAt ?? line.fence.agreedAt ?? unnamed;
        const through = periodKind(line.occurrence) === 'time'
            ? Math.max(Date.parse(line.periodEnd), ...coverSpans(line).map(([, end]) => end))
            : Date.parse(at);
        starts.set(at, Math.max(starts.get(at) ?? through, through));
    }
    return [...starts].map(([at, through]) => ({
        at,
        through: new Date(through).toISOString(),
    }));
}
/**
 * EARLY-OUT-1, review round 2: what a review without the coverage needs when no
 * published price applies at the start of the service: the prices of what is
 * billed, for a start moved to before those prices apply. Null when nothing is
 * billed for this customer: then no price applies, and that is the answer.
 */
export function pricesOfBilled(coverage, customerId) {
    const standing = coverage.lines.filter((line) => !line.released);
    if (!standing.length || coverage.pinsCustomerId !== customerId)
        return null;
    const oldest = [
        ...standing.filter((line) => line.issued),
        ...standing.filter((line) => !line.issued),
    ];
    return {
        termPins: coverage.termPins,
        billedFrom: billedStarts(oldest, coverage.lines),
        pricedAt: oldest.find((l) => l.fence.pricedAt)?.fence.pricedAt,
    };
}
/** What the new lines of a service that starts at `anchor` must keep of it:
 * nothing while the lines say it themselves. */
export const agreedStartToKeep = (stored, drafted, anchor) => Date.parse(agreedStartOf([...stored, ...drafted]) ?? anchor) ===
    Date.parse(anchor)
    ? {}
    : { agreedAt: anchor };
/** The live lines of a coverage under the current read, and the stale ones. */
export function liveCoverage(coverage, current) {
    const live = [];
    const stale = [];
    for (const line of coverage.lines) {
        if (line.released)
            continue;
        if (!line.issued && (line.edited || !sameFence(line.fence, current)))
            stale.push(line);
        else
            live.push(line);
    }
    return { live, stale };
}
/**
 * REPEAT-BILL-1: which quantity every invoiced day was charged for. The FIRST
 * invoice ever issued for a day decides, also after it was voided: a changed
 * quantity counts from the first day no invoice was issued for, and a voided
 * period is billed again for what it was billed for. A draft decides nothing,
 * so it is always drafted again for the quantity of now. Nor does an invoice for
 * a hand-over that never took place (HIRE-CORRECT-1): the one that stands is
 * charged from its own first day.
 */
export function billedQuantities(coverage) {
    const order = new Map(coverage.chargeSets.map((set, k) => [set.chargeSetId, k]));
    const issued = coverage.lines
        .filter((line) => line.issued && !line.undone)
        .sort((a, b) => (order.get(a.chargeSetId) ?? 0) - (order.get(b.chargeSetId) ?? 0));
    const known = new Map();
    for (const line of issued) {
        const k = key(line.componentId, line.occurrence);
        const days = known.get(k) ?? [];
        // A line stored without its days says them by its printed period.
        const spans = line.covers?.length
            ? coverSpans(line)
            : [[Date.parse(line.periodStart), Date.parse(line.periodEnd)]];
        const quantity = line.fence.quantity ?? null;
        const taken = days.map(({ start, end }) => [start, end]);
        days.push(...spans.flatMap(([from, to]) => uncovered(from, to, taken).map(([start, end]) => ({
            start,
            end,
            quantity,
        }))));
        known.set(k, days);
    }
    return [...known].flatMap(([k, days]) => {
        const [componentId, occurrence] = JSON.parse(k);
        const joined = [];
        for (const day of days.sort((a, b) => a.start - b.start)) {
            const last = joined.at(-1);
            if (last && last.end === day.start && last.quantity === day.quantity)
                last.end = day.end;
            else
                joined.push({ ...day });
        }
        return joined.map(({ start, end, quantity }) => ({
            componentId,
            occurrence,
            start: new Date(start).toISOString(),
            end: new Date(end).toISOString(),
            quantity,
        }));
    });
}
/**
 * The review's prior state: the checkpoint (the latest live charge set's
 * closed cycle end; the anchor when none), the cents of live lines per
 * occurrence, and every pin. A charge set is live when it drafted nothing
 * (a closed zero cycle) or one of its lines is live.
 */
export function coverageEvidence(coverage, current, anchor, customerId) {
    const { live, stale } = liveCoverage(coverage, current);
    // Another customer starts with no pins; a live issued line was sent to the
    // earlier customer, so it must be voided first (design read fix 3).
    const sameCustomer = coverage.pinsCustomerId === null || coverage.pinsCustomerId === customerId;
    if (!sameCustomer && live.some((line) => line.issued))
        throw new BillingReviewRefusal('billing.customerChanged', 'The service has issued charges for another customer');
    const termPins = sameCustomer ? coverage.termPins : [];
    const linesOf = new Map();
    for (const line of coverage.lines)
        linesOf.set(line.chargeSetId, [
            ...(linesOf.get(line.chargeSetId) ?? []),
            line,
        ]);
    const liveIds = new Set(live.map((line) => line.lineId));
    let periodStart = anchor;
    for (const set of coverage.chargeSets) {
        const lines = linesOf.get(set.chargeSetId) ?? [];
        const isLive = lines.length === 0 || lines.some((line) => liveIds.has(line.lineId));
        if (isLive &&
            set.cycleEnd !== null &&
            Date.parse(set.cycleEnd) > Date.parse(periodStart))
            periodStart = set.cycleEnd;
    }
    // Time already billed keeps its prices when a start is corrected (ADR-0083:
    // under the original rates), however often. Issued lines decide, the oldest
    // first; a draft that is still current was charged at the same prices.
    const setOrder = new Map(coverage.chargeSets.map((set, k) => [set.chargeSetId, k]));
    const order = (line) => (line.issued ? 0 : coverage.chargeSets.length + 1) +
        (setOrder.get(line.chargeSetId) ?? 0);
    const oldest = [...live].sort((a, b) => order(a) - order(b));
    const pricedAt = oldest.find((l) => l.fence.pricedAt)?.fence.pricedAt;
    const starts = billedStarts(oldest, coverage.lines);
    // Nothing moved: nothing is carried, and the review is what it always was.
    const billedFrom = starts.some(({ at }) => Date.parse(at) !== Date.parse(anchor))
        ? starts
        : undefined;
    const cents = new Map();
    for (const line of live) {
        const k = key(line.componentId, line.occurrence);
        cents.set(k, (cents.get(k) ?? 0n) + BigInt(line.cents));
    }
    const allocations = [...cents.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([k, value]) => {
        const [componentId, occurrence] = JSON.parse(k);
        return {
            componentId,
            occurrence,
            allocatedCents: String(value),
            reservedCents: '0',
        };
    });
    const stateDigest = digest({
        revision: coverage.revision,
        periodStart,
        allocations,
        stale: stale.map((line) => line.lineId).sort(),
        termPins,
        customerId,
        ...(pricedAt && { pricedAt }),
        ...(billedFrom && { billedFrom }),
    });
    return {
        periodStart,
        allocations,
        termPins,
        pricedAt,
        billedFrom,
        billedQuantities: billedQuantities(coverage),
        billed: live,
        stale: stale.map((line) => line.lineId).sort(),
        revision: coverage.revision,
        digest: stateDigest,
    };
}
/**
 * The components an advance-only review rates (no cycle closed): advance
 * fees and time, and percentages of them. Allocations of the others are not
 * the review's to match.
 */
export function advanceComponentIds(plan) {
    // Advance fees (recurring fixed) and advance time, as the domain's
    // isAdvanceFee and isAdvanceTime read them.
    const ids = new Set(plan.components
        .filter((c) => (c.kind === 'fixed' &&
        c.occurrence.kind === 'recurring' &&
        c.timing?.when === 'advance') ||
        (c.kind === 'time' && c.timing?.when === 'advance'))
        .map((c) => c.id));
    for (const c of plan.components)
        if (c.kind === 'percentage' && ids.has(c.base.componentId))
            ids.add(c.id);
    return ids;
}
/**
 * The charge set of one review against the coverage it was given. Lines are
 * the positive differences only: a negative difference is a credit (s4a),
 * never a negative line, so it refuses the whole Generate and stays visible.
 * Nothing positive and no closed cycle means nothing is written.
 * BILL-AT-CAP-1: `overBilled` says the review states itself how much too much
 * is billed. That is shown and nothing is refused, so other charges go on.
 */
export function chargeSetOf(lines, closedCycle, coverage, current, service, overBilled = false) {
    const negative = overBilled
        ? []
        : lines.filter((line) => BigInt(line.differenceCents) < 0n);
    if (negative.length)
        return {
            status: 'refused',
            reason: 'billing.negativeDifference',
            lines: negative.map((line) => ({
                componentId: line.componentId,
                occurrence: line.occurrence,
                differenceCents: line.differenceCents,
            })),
        };
    const { live, stale } = liveCoverage(coverage, current);
    const drafted = [];
    const supplements = new Set();
    for (const line of lines) {
        if (BigInt(line.differenceCents) <= 0n)
            continue;
        const prior = live.filter((entry) => entry.componentId === line.componentId &&
            entry.occurrence === line.occurrence);
        const reviewed = Date.parse(line.servicePeriodStart), to = Date.parse(line.servicePeriodEnd);
        // Time is one running total from the service start, so any day since then
        // that no live line covers is a gap, also before the earliest live line
        // (a voided first week). A fee or a meter is for its own period alone.
        const running = periodKind(line.occurrence) === 'time';
        const from = running
            ? Date.parse(service.start)
            : Math.min(reviewed, ...prior.map((entry) => Date.parse(entry.periodStart)));
        const cover = running
            ? runningCover({
                from,
                reviewed,
                to,
                live: prior.map((entry) => ({
                    spans: coverSpans(entry),
                    cents: BigInt(entry.cents),
                })),
                difference: BigInt(line.differenceCents),
                owed: (through) => service.owed(line.componentId, line.occurrence, through),
            })
            : { exact: false, spans: [[reviewed, to]] };
        const printed = () => uncovered(from, to, prior.map((entry) => [
            Date.parse(entry.periodStart),
            Date.parse(entry.periodEnd),
        ]));
        // The difference fills the periods no live line covers: a new period,
        // or a released one (void, withdrawn) re-billed under its OWN label,
        // never the next period's (design read finding 8). With no uncovered
        // period it corrects covered ones: a supplement of the issued documents
        // among them (ADR-0083); on drafts only, it simply joins the draft.
        const gaps = cover.exact ? cover.spans : printed();
        const first = gaps[0], last = gaps.at(-1);
        if (!first || !last)
            for (const entry of prior)
                if (entry.issued)
                    supplements.add(entry.documentId);
        drafted.push({
            componentId: line.componentId,
            occurrence: line.occurrence,
            periodStart: first
                ? new Date(first[0]).toISOString()
                : line.servicePeriodStart,
            periodEnd: last ? new Date(last[1]).toISOString() : line.servicePeriodEnd,
            covers: coverOf(cover.spans),
            cents: line.differenceCents,
            currency: line.currency,
            taxClassification: line.taxClassification,
        });
    }
    if (!drafted.length && (!closedCycle || overBilled) && !stale.length)
        return { status: 'nothingDue' };
    return {
        status: 'draft',
        lines: drafted,
        supplements: [...supplements].sort(),
        withdraw: stale.map((line) => line.lineId).sort(),
    };
}
/**
 * The open draft a Generate may add to (design read fix 4): a draft one of
 * the service's live charge sets names, whose counterparty, currency and
 * company equal the review's. Any other draft is never reused: its lines
 * are stale and the charges go on a new draft.
 */
export function reusableDraft(drafts, review) {
    return drafts.find((d) => d.counterpartyId === review.counterpartyId &&
        d.currency === review.currency &&
        d.companyId === review.companyId)?.documentId;
}
/**
 * Design read fix 6: live coverage of the billed record under a plan id that
 * the active release does not bind to its record type (BILLING-MANY-1 fix
 * round 2: declared is not enough, a rolled back binding leaves its plan
 * declared). A replaced plan would otherwise start with no coverage and bill
 * every period again (ADR-0083: "refuse unknown coverage"). Two plans bound
 * to one record type keep their own coverage. Their charges are read and
 * compared by `chargesBilledAgain` (BILLING-FOLLOWUPS-1): a fee whose rule
 * was rolled back does not stop the record's time.
 */
export function unknownCoveragePlans(livePlanIds, boundPlanIds) {
    return [...new Set(livePlanIds)].filter((id) => !boundPlanIds.has(id)).sort();
}
/**
 * BILLING-FOLLOWUPS-1: whether `next` bills the work a live charge of another
 * plan already bills. It is the rule two bindings of one record type are held
 * to when they are bound (`billedTwiceProblem`): time beside time, the same
 * meter stream, or a fixed fee with the same component ID; a percentage
 * follows its base. What a charge billed is read from its own stored
 * occurrence, which never changes, because the plan that drafted it may be
 * rolled back or its ID used again for other work. `source` is the charge's
 * plan while Generate still drafts it; without it a meter's stream is not
 * known, so any meter counts. An occurrence this does not know always counts.
 */
function billsAgain(charge, source, next) {
    let parts;
    try {
        parts = JSON.parse(charge.occurrence);
    }
    catch {
        return true;
    }
    const [kind, base] = Array.isArray(parts) ? parts : [];
    const own = source?.components.find((c) => c.id === charge.componentId);
    switch (kind) {
        case 'time':
            return next.components.some((c) => c.kind === 'time');
        case 'meter': {
            const stream = own?.kind === 'meter' ? own.streamId : undefined;
            return next.components.some((c) => c.kind === 'meter' && (stream === undefined || c.streamId === stream));
        }
        case 'fee':
        case 'serviceStart':
        case 'serviceEnd':
            return next.components.some((c) => c.kind === 'fixed' && c.id === charge.componentId);
        case 'pct': {
            if (typeof base !== 'string')
                return true;
            if (own?.kind === 'percentage')
                return billsAgain({ componentId: own.base.componentId, occurrence: base }, source, next);
            // The base's component is not known: any percentage of a fee counts.
            return (billsAgain({ componentId: '', occurrence: base }, undefined, next) ||
                next.components.some((c) => c.kind === 'percentage' &&
                    next.components.some((b) => b.id === c.base.componentId && b.kind === 'fixed')));
        }
        default:
            return true;
    }
}
/**
 * The live charges a Generate drafting `drafted` would bill
 * again, and the drafted plans that would. Every live charge of the record
 * is given, also those of plans it drafts: a plan ID used again for other
 * work keeps its earlier charges, which its own review may never compare.
 */
export function chargesBilledAgain(charges, drafted) {
    const again = new Set(), by = new Set();
    for (const charge of charges) {
        const source = drafted.find((p) => p.id === charge.planId);
        for (const next of drafted)
            if (next.id !== charge.planId && billsAgain(charge, source, next)) {
                again.add(charge);
                by.add(next.id);
            }
    }
    return again.size ? { charges: [...again], by: [...by].sort() } : null;
}
/**
 * BATCH-251L (review B1): the live lines whose component the plan version now
 * drafted does not have. Coverage is kept per plan ID, so an ID used again for
 * other work finds the old charges, but a review compares them only when it
 * rates something: "not due" ends before them, and an advance-only review
 * drops them. Another plan would then bill the same days again. A newer
 * version that keeps its components has none. A component ID used again for
 * another KIND of charge is not seen here; `chargesBilledAgain` and
 * `periodBilledBefore` read the kind from the charge itself.
 */
export function unaccountedLines(live, plan) {
    const rated = new Set(plan.components.map((c) => c.id));
    return live.filter((line) => !rated.has(line.componentId));
}
/**
 * EARLY-OUT-1: the unreleased lines counted from the other kind of start than
 * the rule now drafted counts from. A rule that was rolled back and made again
 * under its own name with the other choice finds the old charges, and would
 * count their time again from another moment, at prices chosen anew: treated as
 * `otherFormLines` are. In normal use every line of a rule that charges from
 * the hand-over says its start and no other line does.
 */
export const countedFromOtherStart = (lines, fromHandOver) => lines.filter((line) => !line.released && (line.fence.startedAt !== undefined) !== fromHandOver);
/** Whether a standing charge for days, time or a recurring fee, is one that no
 * drafted plan bills any more. */
export function goneForDays(charge, drafted) {
    const kind = periodKind(charge.occurrence);
    if (kind === 'other' || charge.releasedAt)
        return false;
    const plan = drafted.find((p) => p.id === charge.planId);
    if (!plan)
        return true;
    const own = plan.components.find((c) => c.id === charge.componentId);
    if (own === undefined)
        return false;
    return own.kind === 'percentage'
        ? !charge.occurrence.startsWith('["pct"')
        : own.kind === 'fixed'
            ? kind !== 'fee' || own.occurrence.kind !== 'recurring'
            : own.kind !== kind;
}
/**
 * BILLING-FOLLOWUPS-1 (review B1): the live charges for days, time or a
 * recurring fee, that no drafted plan bills any more, and that a new charge
 * for some of the same days, of whatever kind, would bill again. A flat weekly
 * price that replaced a daily one shares no work with it by `billsAgain`, yet
 * would bill the week twice. A charge is gone when its plan is not drafted, or
 * when its component is now of another kind; a component its plan no longer
 * has is `unaccountedLines`' to refuse. A component whose own charge for days
 * of the gone one stood while that one stood was billed beside it, so both are
 * owed and it may go on: also when its line was withdrawn or voided since
 * (round 2, B2), but never when it was released before the gone charge came
 * (it was then replaced by it). One press that drafted both shows the same
 * (round 3, N1): a fee billed in advance is always ahead of the time beside
 * it, so the two may share no day yet, and a press may have found no time to
 * add (`presses`). A line this Generate withdraws bills
 * nothing any more, so it is never the gone charge.
 *
 * Round 3, B1: a gone charge for a day the record no longer runs on (its start
 * or hand-over was corrected since), or for another quantity than it has now,
 * counts for EVERY day until it is voided.
 * The rule that drafted it may have set the amount against other days since,
 * which is stored nowhere. So does such a standing charge of a drafted plan
 * itself: its total now sets that amount against the days it runs on, also
 * when nothing is left to draft. `moved` are the gone charges that share no
 * day with what would be drafted.
 */
export function periodBilledBefore(stored, drafted, next, withdrawn = () => false) {
    const meet = (a, b) => spansMeet(coverSpans(a), coverSpans(b));
    const stoodBeside = (line, charge) => !line.releasedAt ||
        Date.parse(line.releasedAt) > Date.parse(charge.suppliedAt ?? '');
    const samePress = (line, charge) => line.pressId !== undefined && line.pressId === charge.pressId;
    /** A percentage follows its base, which is held to this itself. */
    const forDays = (line) => periodKind(line.occurrence) !== 'other' &&
        !line.occurrence.startsWith('["pct"');
    const billing = next.flatMap(({ planId, lines, runs, quantity, presses }) => {
        /** Whether the charge is still for days and a quantity the record has. */
        const ran = (line) => daysWithin(coverSpans(line), runs) &&
            sameQuantity(line.quantity, quantity);
        return [
            ...lines.map((line) => ({
                line: { ...line, planId },
                ran,
                presses,
                due: true,
            })),
            ...stored
                .filter((l) => l.planId === planId &&
                !l.releasedAt &&
                !withdrawn(l) &&
                !goneForDays(l, drafted))
                .map((line) => ({ line, ran, presses, due: false })),
        ].filter(({ line }) => forDays(line));
    });
    const charges = [];
    const moved = [];
    let by;
    for (const charge of stored.filter((c) => goneForDays(c, drafted) && !withdrawn(c))) {
        const again = billing.find(({ line, ran, presses, due }) => ((due && meet(charge, line)) || !ran(charge) || (!due && !ran(line))) &&
            !(charge.pressId !== undefined && presses?.has(charge.pressId)) &&
            !stored.some((l) => l.planId === line.planId &&
                l.componentId === line.componentId &&
                periodKind(l.occurrence) === periodKind(line.occurrence) &&
                (samePress(l, charge) ||
                    (meet(charge, l) && stoodBeside(l, charge)))));
        if (!again)
            continue;
        charges.push(charge);
        if (!billing.some(({ line, due }) => due && meet(charge, line)))
            moved.push(charge);
        by ??= again.line.planId;
    }
    return by === undefined ? null : { charges, moved, by };
}
/**
 * BILLING-FOLLOWUPS-1 round 2: the ONE answer to "is any of this billed
 * already?", asked by Generate, its preview and the charge so far. `stored` is
 * every charge the record ever had, released ones too, under whatever plan;
 * `drafted` the plans one Generate drafts together. Before they are reviewed
 * it compares the work; with what they would draft (`due`) also the days.
 */
export function chargedBefore(stored, drafted, due) {
    const again = chargesBilledAgain(stored.filter((charge) => !charge.releasedAt), drafted);
    if (again)
        return {
            kind: 'work',
            charges: again.charges,
            by: again.by,
        };
    const before = due &&
        periodBilledBefore(stored, drafted, due.plans, (charge) => due.withdrawn.has(charge.lineId));
    return before
        ? {
            kind: 'days',
            charges: before.charges,
            moved: before.moved,
            by: [before.by],
        }
        : null;
}
/**
 * RATE-START-1 (review B3): the unreleased time lines drafted while this plan
 * ID priced its time in the other form. A line of one continuous window keeps
 * `pricedAt`, a line of any other window never does, so a rule rolled back and
 * made again under its own name is seen here although its plan and component
 * IDs are the same. Its prices are other prices: an issued line refuses, a
 * draft line is drafted again. BILL-AT-CAP-1: a rule that also bills once its
 * price is reached is another form too. It has price lists of its own, and
 * the periods it billed can be shorter than those of the rule without it.
 * FEE-28-1: so is one that charged other percentages on that time: a fee would
 * be worked out on time that was invoiced without it. PRICE-DAYS-1: and one
 * that counts days another way: what is billed never gets a difference by it.
 */
export function otherFormLines(lines, plan) {
    const percentages = reachedPercentages(plan).join();
    const time = new Set(plan.components.filter((c) => c.kind === 'time').map((c) => c.id));
    const reached = hasBillingPriceReached(plan);
    const startedDays = hasBillingStartedDays(plan);
    return lines.filter((line) => !line.released &&
        ((time.has(line.componentId) &&
            !!line.fence.startedDays !== startedDays) ||
            (plan.pricingWindow === 'serviceTerm'
                ? time.has(line.componentId) &&
                    (!line.fence.pricedAt ||
                        !!line.fence.reached !== reached ||
                        (line.fence.percentages ?? []).join() !== percentages)
                : !!line.fence.pricedAt)));
}
/**
 * The pins a review may still use. While a line is live, all of them: they
 * are its prices. With none live, only those of prices this rule has: a pin
 * from before the rule was made again names a price list it cannot read, and
 * would refuse the time for good after its invoice was voided.
 */
export function usablePins(coverage, current, tables) {
    const { live } = liveCoverage(coverage, current);
    // PRICE-KIND-1: a pin holds a price for time an issued line bills. One only
    // a draft left behind never outlives a price agreed on the record since, or
    // one that was agreed and taken back: a person chose otherwise.
    const agreed = tables.some((t) => t.selector.kind === 'record');
    if (live.length && !agreed)
        return coverage.termPins;
    const issuedThrough = Math.max(...live.flatMap((line) => line.issued ? [Date.parse(line.periodEnd)] : []));
    return coverage.termPins.filter((pin) => {
        if (Date.parse(pin.opening) < issuedThrough)
            return true;
        const held = pinnedTables(tables, pin.version);
        if (!held ||
            pin.tableDigest !==
                pinnedSet({
                    table: held.table,
                    assignment: null,
                    ...(held.fill && { fill: { table: held.fill } }),
                }).tableDigest)
            return false;
        const agreed = agreedOnRecord(tables, Date.parse(pin.opening))?.version;
        return agreed === undefined
            ? held.table.selector.kind !== 'record'
            : held.table.version === agreed;
    });
}
