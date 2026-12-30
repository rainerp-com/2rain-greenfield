import { billingEvidenceQuery, hasBillingAdvanceTime, BillingListAssignmentSchema, BillingRateTableSchema, } from '../../canonical-model/src/billing.js';
import { billingPricingPlan, normalizeBillingPlan, } from '../../canonical-model/src/billing-normalization.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { runtimeBillingRoles } from '../../canonical-model/src/billing-role-sources.js';
import { resolveTypedEntry } from '../../canonical-model/src/date-time-field.js';
import { dayIn, lastDayIn, priceWords, slotsInOrder, slotUnit, slotWords, } from '../../customization/src/rate-price-words.js';
import { AGREED_FOR_ANOTHER, agreedChanges, agreedOnRecord, AmbiguousPrices, lessPercent, pinnedTables, optionalPriceSlots, selectedValues, selectSince, selectTable, } from '../../canonical-model/src/billing-selection.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { billingPlansIn, billingRoleBindingsIn, pricedTermsOf, } from './billing-quote.js';
import { AGREED_FOR_ALL_OF_IT } from '../../customization/src/rate-price-words.js';
import { pricingOpening } from '../../canonical-model/src/pricing-opening.js';
import { agreedInsideWords } from '../../customization/src/priced-by-words.js';
import { equalPricesWords, listPassedWords, noCloserWords, pricedForWords, } from '../../customization/src/price-source-words.js';
import { pricedNames } from './priced-names.js';
import { checkedRateTable, ratePlanDigest } from './billing-terms.js';
import { readEngineRoles } from './engine-role-reader.js';
import { priceReachWords } from '../../customization/src/pricing-window-words.js';
import { rateSetNotes } from './rate-set-notes.js';
import { withTrustedRequestRead } from './request-context.js';
const plansOf = (view, termsQueryId) => billingPlansIn(view.projections.surface.payload).flatMap((plan) => {
    const b = plan.bindings;
    return b?.termsQueryId === termsQueryId && b.agreedInterval
        ? [{ plan, b, zone: b.agreedInterval.zone }]
        : [];
});
const notesOf = (plan, table) => {
    const notes = rateSetNotes(plan, table.values);
    return notes.length ? { notes } : {};
};
const RECORD_FROM = AGREED_FOR_ALL_OF_IT;
const LATEST = Number.MAX_SAFE_INTEGER;
/** A list's name as it is stored: one spelling, so "gold" is "GOLD". */
const listName = (typed) => typed.normalize('NFKC').trim().replace(/\s+/gu, ' ').toUpperCase();
/** A price of the customer's own, or of the record: before any price list. */
const isCustomersOwn = (best) => ['customer', 'customerItem', 'customerGroup', 'record'].includes(best?.table.selector.kind ?? '');
/** Whether a row is in force at an instant by its own days alone. */
const covers = (row, at) => Date.parse(row.effectiveFrom) <= at &&
    (!row.effectiveEnd || Date.parse(row.effectiveEnd) > at);
const latestFirst = (rows) => [...rows].sort((x, y) => Date.parse(y.effectiveFrom) - Date.parse(x.effectiveFrom) ||
    Date.parse(y.publishedAt) - Date.parse(x.publishedAt));
const sameSelector = (table) => {
    const key = canonicalize(table.selector);
    return (other) => canonicalize(other.selector) === key;
};
/**
 * Which price applies at one instant, and why. The billing engine's own
 * selection decides; this only words its answer.
 */
function chosenAt(terms, at) {
    const { plan, customerId, tables, assignments, opens } = terms;
    let best;
    try {
        // A price agreed inside a period; else the period's own at its opening.
        const inside = opens !== undefined &&
            at > opens &&
            agreedChanges(tables, opens).includes(at);
        const opened = inside ? terms.openedAt(at) : at;
        const thing = opens !== undefined && opened > opens
            ? terms.thing && { ...terms.thing, frozenAt: undefined }
            : terms.thing;
        best =
            opened < at
                ? selectSince(tables, at, customerId, assignments, opened, LATEST, thing)
                : selectTable(tables, customerId, assignments, at, LATEST, thing);
    }
    catch (error) {
        return {
            best: null,
            words: error.message === AGREED_FOR_ANOTHER
                ? 'has a price that was agreed for something else than what is on it now, so nothing can be charged until that price is agreed again or taken back'
                : error instanceof AmbiguousPrices
                    ? `has two prices of equal standing, ${equalPricesWords(error.tables, terms.names)}, so nothing can be charged until a new one follows them`
                    : 'has no price, so nothing can be charged',
        };
    }
    const { selector } = best.table;
    if (terms.thing) {
        const filled = [
            ...(best.fill ? ['what that price leaves out comes from the list'] : []),
            ...passedWords(selector, terms, at),
        ]
            .map((words) => `; ${words}`)
            .join('');
        return {
            best,
            words: `is charged ${priceWords(plan, { values: selectedValues(best) }).join(', ')} (${pricedForWords(selector, terms.names ?? {})}${filled})`,
        };
    }
    return {
        best,
        words: `is charged ${priceWords(plan, best.table).join(', ')}, because ${selector.kind === 'customer'
            ? 'a price of their own comes before any price list and before the price for everyone'
            : selector.kind === 'priceList'
                ? `they have no price of their own and price list ${selector.listId} is the last list given to them that has a price`
                : 'they have no price of their own and no price list with a price, so the price for everyone applies'}`,
    };
}
/** Who the sentences are about: of a rule that prices by something the price
 * is this record's, else its customer's. */
const subjectOf = (terms) => terms.subject ?? (terms.thing ? 'this record' : 'this customer');
const whyWords = (terms, at) => {
    const day = dayIn(new Date(at).toISOString(), terms.zone);
    const { words } = chosenAt(terms, at);
    return terms.opens !== undefined && at > terms.opens
        ? `It counts from ${day}${at === terms.billedThrough ? ', the first time of this record not billed yet' : ''}: from then on it ${words}. ${agreedInsideWords(terms.plan)}`
        : `For a period that starts on ${day}, ${subjectOf(terms)} ${words}.`;
};
/** At most this many later changes are told; then only that there are more. */
const CHANGES_TOLD = 3;
/**
 * What applies after `from`: each later day on which another price takes over,
 * by the same selection. An entry that ends never brings back an older one of
 * its kind (the engine's rule), so that is said where it happens.
 */
function changesAfter(terms, from, who = subjectOf(terms)) {
    const { plan, zone, tables, assignments, unread } = terms;
    const agreed = terms.opens === undefined ? [] : agreedChanges(tables, from);
    const days = terms.begun
        ? agreed
        : [
            ...new Set([...tables, ...assignments, ...(unread ? [unread] : [])].flatMap(({ effectiveFrom, effectiveEnd }) => [
                Date.parse(effectiveFrom),
                ...(effectiveEnd ? [Date.parse(effectiveEnd)] : []),
            ])),
        ]
            .filter((at) => at > from)
            .sort((x, y) => x - y);
    const answer = (at) => {
        const { best, words } = chosenAt(terms, at);
        // A price of the customer's own comes before any list, read or not.
        const open = unread && covers(unread, at) && !isCustomersOwn(best);
        return {
            best,
            words: open
                ? `is charged the price on price list ${unread.listId} if it has one for this rule; if not, this customer ${words}`
                : words,
        };
    };
    const told = [];
    let before = answer(from);
    for (const at of days) {
        const now = answer(at);
        if (now.words === before.words)
            continue;
        const day = dayIn(new Date(at).toISOString(), zone);
        if (told.length === CHANGES_TOLD) {
            told.push(`It changes again from ${day}.`);
            break;
        }
        told.push(agreed.includes(at)
            ? `From ${day} on, ${who} ${now.words}.`
            : `For a period that starts on or after ${day}, ${who} ${now.words}.${before.best ? notRevived(plan, before.best, tables, assignments, at) : ''}`);
        before = now;
    }
    return told.join(' ');
}
/** The older price or list that the one ending at `at` does not bring back. */
function notRevived(plan, ended, tables, assignments, at) {
    const endsHere = (row) => !!row?.effectiveEnd && Date.parse(row.effectiveEnd) === at;
    /** The next older entry still open, unless a new one starts on this day. */
    const older = (rows) => {
        const [next] = latestFirst(rows.filter((row) => covers(row, at)));
        return next && Date.parse(next.effectiveFrom) < at ? next : undefined;
    };
    const price = endsHere(ended.table)
        ? older(tables.filter(sameSelector(ended.table)))
        : undefined;
    const list = endsHere(ended.assignment)
        ? older(assignments.filter((a) => a.listId === ended.assignment.listId))
        : undefined;
    return `${price ? ` The earlier ${priceWords(plan, price).join(', ')} does not come back.` : ''}${list ? ` Having been given price list ${list.listId} earlier does not bring it back.` : ''}`;
}
/**
 * The last day an entry is used: its own, or the day before a later entry of
 * the same series takes over, which no ending undoes. Null for no end.
 */
function lastDayUsed(row, series, zone) {
    const from = Date.parse(row.effectiveFrom);
    const later = series.filter((other) => Date.parse(other.effectiveFrom) > from ||
        (Date.parse(other.effectiveFrom) === from &&
            Date.parse(other.publishedAt) > Date.parse(row.publishedAt)));
    const takeover = Math.min(...later.map((o) => Date.parse(o.effectiveFrom)));
    const end = row.effectiveEnd ? Date.parse(row.effectiveEnd) : Infinity;
    if (takeover === from)
        return 'None, replaced from its first day';
    if (takeover < end)
        return `${lastDayIn(new Date(takeover).toISOString(), zone)}, then replaced`;
    return row.effectiveEnd ? lastDayIn(row.effectiveEnd, zone) : null;
}
/** The last day a price agreed on a record counts, or that it never does. */
function agreedUntil(tables, row, opens, zone) {
    if (row.takenBack)
        return row.effectiveEnd ? lastDayIn(row.effectiveEnd, zone) : null;
    const starts = [opens, ...agreedChanges(tables, opens)];
    const k = starts.findLastIndex((at) => agreedOnRecord(tables, at)?.version === row.version);
    if (k < 0)
        return 'None, it does not count any more';
    const next = starts[k + 1];
    return next === undefined
        ? null
        : lastDayIn(new Date(next).toISOString(), zone);
}
/** The instant a typed calendar day begins, or the sentence to show. */
function dayStart(day, zone, next = false) {
    if (!/^\d{4}-\d{2}-\d{2}$/u.test(day))
        return { refusal: 'Choose the day the price applies from.' };
    let civil = day;
    if (next) {
        const at = Date.parse(`${day}T00:00:00.000Z`);
        if (Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== day)
            return { refusal: 'Choose a last day that exists.' };
        civil = new Date(at + 86_400_000).toISOString().slice(0, 10);
    }
    const at = resolveTypedEntry(`${civil}T00:00`, zone);
    return at.status === 'resolved'
        ? { instant: at.instant }
        : { refusal: at.message };
}
/** What a record's time was billed at: its pinned prices, in words. */
function keptWords(plan, tables, pins, names) {
    const last = pins.at(-1);
    const held = last && pinnedTables(tables, last.version);
    return held
        ? `: ${priceWords(plan, {
            values: selectedValues({
                table: held.table,
                ...(held.fill && { fill: { table: held.fill } }),
            }),
        }).join(', ')} (${pricedForWords(held.table.selector, names)})`
        : '';
}
/** The charges of one record under one rule that stand, and of the issued ones
 * how far they reach and the prices they hold; null when there are none. */
async function issuedUnder(pool, view, company, of) {
    const [row] = await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT term_pins,state FROM platform.billing_charges_page($1,$2,$3,$4)', [company, of.entityId, [of.recordId], [of.planId]])).rows);
    const standing = (row?.state.lines ?? []).filter((line) => !line.released);
    const ends = standing
        .filter((line) => line.issued)
        .map((line) => Date.parse(line.periodEnd));
    return {
        charges: canonicalize(standing.map(({ lineId, issued }) => [lineId, issued])),
        issued: ends.length
            ? {
                through: new Date(Math.max(...ends)).toISOString(),
                pins: [...row.term_pins].sort((a, b) => Date.parse(a.opening) - Date.parse(b.opening)),
            }
            : null,
    };
}
/** The closer prices that were passed over because there are none: why. */
function passedWords(selector, { thing, names, assignments }, at) {
    const lists = [
        ...new Set(assignments.filter((given) => covers(given, at)).map((g) => g.listId)),
    ];
    return [
        ...(['item', 'group', 'base'].includes(selector.kind) && lists.length
            ? [listPassedWords(lists)]
            : []),
        ...(selector.kind === 'base'
            ? [
                noCloserWords({ item: !!thing?.itemId, group: !!thing?.groupId }, names ?? {}),
            ]
            : []),
    ];
}
/** The prices agreed on a record, each with the days it counts for from
 * `from` on, in the order of those days. */
function agreedPrices({ plan, tables, zone }, opens, from) {
    const starts = [from, ...agreedChanges(tables, from)];
    return starts.flatMap((at, k) => {
        const held = agreedOnRecord(tables, at);
        const next = starts[k + 1];
        // Before the record opens nothing is told of days.
        const whole = at <= opens;
        return held
            ? [
                {
                    version: held.version,
                    from: whole ? RECORD_FROM : new Date(at).toISOString(),
                    until: next === undefined ? null : new Date(next).toISOString(),
                    values: held.values,
                    words: `${priceWords(plan, held).join(', ')}, ${whole ? 'for the whole record' : `from ${dayIn(new Date(at).toISOString(), zone)}`}${next === undefined ? '' : ` until ${lastDayIn(new Date(next).toISOString(), zone)}`}`,
                },
            ]
            : [];
    });
}
/** What prices one record can get under a rule that prices by something. */
function pricedRecord(terms, names, opens, issued, { charges, pins }) {
    const { customerId, thing, tables } = terms;
    const { recordId, itemId, groupId } = thing;
    const from = Math.max(opens, issued ? Date.parse(issued.from) : opens);
    const opened = terms.openedAt(from);
    // What the billed part of that period was charged at, else what it opens at.
    const pin = pins.find((p) => Date.parse(p.opening) === opened);
    const held = pin && pinnedTables(tables, pin.version);
    const without = held && held.table.selector.kind !== 'record'
        ? { table: held.table, ...(held.fill && { fill: { table: held.fill } }) }
        : chosenAt({
            ...terms,
            tables: tables.filter((table) => table.selector.kind !== 'record'),
        }, opened).best;
    return {
        billed: issued,
        charges,
        selectors: {
            record: { kind: 'record', recordId: recordId },
            ...(itemId && {
                item: { kind: 'item', itemId },
                customerItem: { kind: 'customerItem', customerId, itemId },
            }),
            ...(groupId && {
                group: { kind: 'group', groupId },
                customerGroup: { kind: 'customerGroup', customerId, groupId },
                // Its list is typed; the form's own name stands until then.
                listGroup: { kind: 'listGroup', listId: '-', groupId },
            }),
        },
        names,
        before: without && selectedValues(without),
        agreed: agreedPrices(terms, opens, from),
    };
}
/** The name of the customer a rule bills, under the person's own rights. */
export function billedCustomerName(view, gateway, plan, customerId, company) {
    const source = runtimeBillingRoles(plan, billingRoleBindingsIn(view.projections.surface.payload))?.customer;
    return source
        ? customerName(view, gateway, source.sourceId, customerId, company)
        : Promise.resolve(null);
}
export function ratePrices(pool) {
    return {
        /** The plans whose prices are published on this record page. */
        plans(view, termsQueryId) {
            return plansOf(view, termsQueryId).map(({ plan, b, zone }) => ({
                planId: plan.id,
                publishOperationId: b.publishOperationId,
                overrideOperationId: b.overrideOperationId,
                assignmentOperationId: b.assignmentOperationId,
                termsFieldId: b.termsFieldId,
                zone,
                reaches: priceReachWords(plan.pricingWindow ?? 'month', plan.components.some((c) => c.kind === 'time')),
                pricedBy: b.pricedBy ? { gaps: b.pricedBy.gaps !== undefined } : null,
                slots: slotsInOrder(plan).map((slot) => ({
                    id: slot.id,
                    ...(optionalPriceSlots(plan).has(slot.id) && {
                        optional: true,
                    }),
                    label: `${slotWords(plan, slot)} (${slotUnit(slot)})`,
                })),
            }));
        },
        /**
         * The prices published for everyone, the one that applies latest first;
         * null when the reader may not read this plan's prices.
         */
        async published(view, termsQueryId, planId, company, 
        /** The record whose page asks: a rule that prices by something is read
         * for one record only. */
        recordId = '') {
            const found = plansOf(view, termsQueryId).find(({ plan }) => plan.id === planId);
            if (!found)
                return null;
            const pricing = canonicalize(billingPricingPlan(normalizeBillingPlan(found.plan)));
            const rows = found.b.pricedBy
                ? (await pricedTermsOf(pool, view, company, pricing, {
                    recordId,
                    customerId: '',
                    start: new Date().toISOString(),
                })).tables
                : await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT tables FROM platform.billing_quote_terms($1,$2,$3,$4)', [view.release.releaseId, company, pricing, ''])).rows[0]?.tables ?? []);
            return rows
                .flatMap((row) => {
                const { publishedAt, ...body } = row;
                const table = BillingRateTableSchema.parse(body);
                return table.selector.kind === 'base'
                    ? [{ table, publishedAt: String(publishedAt) }]
                    : [];
            })
                .sort((a, b) => Date.parse(b.table.effectiveFrom) -
                Date.parse(a.table.effectiveFrom) ||
                Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
                .map(({ table }) => ({
                from: dayIn(table.effectiveFrom, found.zone),
                prices: priceWords(found.plan, table),
            }));
        },
        /** The proposal text for these typed amounts, or the sentence to show. */
        propose(view, termsQueryId, planId, amounts, from, version, scope = { kind: 'base' }, 
        /** The last day it applies; blank for no end. */
        until = '') {
            const found = plansOf(view, termsQueryId).find(({ plan }) => plan.id === planId);
            if (!found)
                return { refusal: 'Choose a listed price rule.' };
            const { plan, zone } = found;
            const list = 'list' in scope ? listName(scope.list) : '';
            if ('list' in scope &&
                !/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,79}$/u.test(list))
                return {
                    refusal: 'Name the price list with letters, digits, spaces, dots or dashes.',
                };
            const priced = scope.kind === 'for' ? scope : null;
            const worked = priced?.off || priced?.end;
            const optional = optionalPriceSlots(plan);
            for (const slot of scope.kind === 'assign' || worked
                ? []
                : slotsInOrder(plan)) {
                const value = amounts[slot.id] ?? '';
                if (value === '' && optional.has(slot.id))
                    continue;
                const places = slot.kind === 'money' ? Math.min(slot.scale, 2) : slot.scale;
                if (!/^(?:0|[1-9]\d{0,14})(?:\.\d+)?$/u.test(value))
                    return {
                        refusal: `Enter the price ${slotWords(plan, slot)} as a number, such as 45.00.`,
                    };
                if ((value.split('.')[1]?.length ?? 0) > places)
                    return {
                        refusal: `Enter the price ${slotWords(plan, slot)} with at most ${String(places)} decimal places.${places < slot.scale ? ` This form takes no more, although this price rule could hold ${String(slot.scale)}.` : ''}`,
                    };
            }
            if (!worked &&
                scope.kind !== 'assign' &&
                optional.size &&
                [...optional].every((slot) => !amounts[slot]))
                return {
                    refusal: 'Enter at least one of these prices. A price you leave empty is not charged.',
                };
            const { off } = priced ?? {};
            if (off &&
                (!/^(?:0|[1-9]\d{0,2})(?:\.\d{1,2})?$/u.test(off.percent) ||
                    !(Number(off.percent) > 0 && Number(off.percent) <= 100)))
                return {
                    refusal: 'Enter the percentage as a number above 0 and up to 100, such as 10 or 12.5.',
                };
            const values = Object.fromEntries(plan.slots.flatMap((slot) => {
                const value = off
                    ? off.before[slot.id] === undefined
                        ? undefined
                        : slot.kind === 'money'
                            ? lessPercent(off.before[slot.id], off.percent, slot.scale)
                            : off.before[slot.id]
                    : amounts[slot.id] || undefined;
                return value === undefined ? [] : [[slot.id, value]];
            }));
            const whole = priced?.selector.kind === 'record';
            const at = whole
                ? {
                    instant: priced.end?.from ?? priced.from ?? RECORD_FROM,
                    refusal: undefined,
                }
                : dayStart(from, zone);
            if (at.refusal !== undefined)
                return { refusal: at.refusal };
            const end = until === '' ? null : dayStart(until, zone, true);
            if (end?.refusal !== undefined)
                return { refusal: end.refusal };
            if (end && end.instant <= at.instant)
                return { refusal: 'The last day is before the first day.' };
            const span = {
                effectiveFrom: at.instant,
                ...(priced?.end
                    ? priced.end.until && { effectiveEnd: priced.end.until }
                    : end && { effectiveEnd: end.instant }),
            };
            try {
                if (scope.kind === 'assign')
                    return {
                        text: canonicalize(BillingListAssignmentSchema.parse({
                            schemaVersion: 'northstar.billing-list-assignment/v1',
                            customerId: scope.customerId,
                            listId: list,
                            revision: version,
                            priority: scope.priority,
                            ...span,
                        })),
                    };
                const table = checkedRateTable(plan, {
                    schemaVersion: 'northstar.billing-rate-table/v1',
                    version,
                    planDigest: ratePlanDigest(plan),
                    currency: plan.currency,
                    ...span,
                    selector: scope.kind === 'for'
                        ? scope.selector
                        : scope.kind === 'base'
                            ? { kind: 'base' }
                            : scope.kind === 'own'
                                ? { kind: 'customer', customerId: scope.customerId }
                                : scope.kind === 'list' && scope.groupId
                                    ? {
                                        kind: 'listGroup',
                                        listId: list,
                                        groupId: scope.groupId,
                                    }
                                    : { kind: 'priceList', listId: list },
                    values,
                    ...(whole &&
                        !priced.end &&
                        priced.thing && { agreedFor: priced.thing }),
                    ...(priced?.end && { takenBack: true }),
                    ...(off && {
                        agreed: { percentOff: off.percent, before: off.before },
                    }),
                });
                return { text: canonicalize(table) };
            }
            catch (error) {
                return {
                    refusal: `This price cannot be published: ${error.message}.`,
                };
            }
        },
        /** What a stored proposal would publish, read back from its text. */
        stored(view, termsQueryId, planId, text) {
            const found = plansOf(view, termsQueryId).find(({ plan }) => plan.id === planId);
            if (!found || typeof text !== 'string')
                return null;
            try {
                const table = checkedRateTable(found.plan, JSON.parse(text));
                return table.selector.kind === 'base'
                    ? {
                        from: dayIn(table.effectiveFrom, found.zone),
                        prices: priceWords(found.plan, table),
                        ...notesOf(found.plan, table),
                    }
                    : null;
            }
            catch {
                return null;
            }
        },
        /** What a stored proposal for a customer or a list would publish. */
        storedScoped(view, termsQueryId, planId, kind, text) {
            const found = plansOf(view, termsQueryId).find(({ plan }) => plan.id === planId);
            if (!found || typeof text !== 'string')
                return null;
            const { plan, zone } = found;
            const span = (row) => ({
                from: row.effectiveFrom === RECORD_FROM
                    ? 'The whole record'
                    : dayIn(row.effectiveFrom, zone),
                until: row.effectiveEnd ? lastDayIn(row.effectiveEnd, zone) : null,
            });
            try {
                const stored = JSON.parse(text);
                if (kind === 'assign') {
                    const given = BillingListAssignmentSchema.parse(stored);
                    return {
                        customerId: given.customerId,
                        list: given.listId,
                        ...span(given),
                        prices: [],
                    };
                }
                const table = checkedRateTable(plan, stored);
                const { selector } = table;
                if (selector.kind !==
                    (kind === 'own' ? 'customer' : kind === 'list' ? 'priceList' : kind))
                    return null;
                return {
                    ...(selector.kind === kind && { selector }),
                    ...(table.takenBack && { takenBack: true }),
                    ...(table.agreed && { percentOff: table.agreed.percentOff }),
                    customerId: 'customerId' in selector ? selector.customerId : null,
                    list: 'listId' in selector ? selector.listId : null,
                    ...span(table),
                    prices: priceWords(plan, table),
                    ...notesOf(plan, table),
                };
            }
            catch {
                return null;
            }
        },
        /**
         * The prices that can apply to one record's customer: the customer is the
         * one the rule itself bills, read as the quote reads it, and the prices
         * are the ones the quote reads for that customer. Null when the person
         * may not read them, or the record names no customer yet.
         */
        async forCustomer(view, gateway, termsQueryId, planId, recordId, company) {
            const found = plansOf(view, termsQueryId).find(({ plan }) => plan.id === planId);
            if (!found)
                return null;
            const { plan, b, zone } = found;
            const roles = runtimeBillingRoles(plan, billingRoleBindingsIn(view.projections.surface.payload));
            const source = roles?.customer;
            if (!source)
                return null;
            const read = await readEngineRoles(gateway, view, { queryId: b.evidenceQueryId, recordId, company }, { customer: source, ...(b.pricedBy && { start: roles.start }) });
            const customerId = read.values.customer?.value;
            if (typeof customerId !== 'string' || !customerId)
                return null;
            const pricing = canonicalize(billingPricingPlan(normalizeBillingPlan(plan)));
            const { value: start } = read.values.start ?? {};
            const startsAt = typeof start === 'string' ? start : new Date().toISOString();
            const own = b.pricedBy
                ? await pricedTermsOf(pool, view, company, pricing, {
                    recordId,
                    customerId,
                    start: startsAt,
                })
                : null;
            const row = own ??
                (await withTrustedRequestRead(pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query('SELECT tables,assignments FROM platform.billing_quote_terms($1,$2,$3,$4)', [view.release.releaseId, company, pricing, customerId])).rows[0]));
            const split = (value) => {
                const { publishedAt, ...body } = value;
                return { body, publishedAt: String(publishedAt) };
            };
            const tables = (row?.tables ?? []).map((value) => {
                const { body, publishedAt } = split(value);
                return { ...BillingRateTableSchema.parse(body), publishedAt };
            });
            const given = (row?.assignments ?? []).map((value) => {
                const { body, publishedAt } = split(value);
                return { ...BillingListAssignmentSchema.parse(body), publishedAt };
            });
            const billedName = await customerName(view, gateway, source.sourceId, customerId, company);
            const thing = own
                ? {
                    recordId,
                    ...(own.item && { itemId: own.item }),
                    ...(own.item_group && { groupId: own.item_group }),
                    ...(own.frozen_at && { frozenAt: own.frozen_at.toISOString() }),
                    ...(b.pricedBy?.gaps && { fill: [...optionalPriceSlots(plan)] }),
                }
                : undefined;
            const standing = thing
                ? await issuedUnder(pool, view, company, {
                    entityId: read.record.entityId,
                    recordId,
                    planId: plan.id,
                })
                : null;
            const issued = standing?.issued ?? null;
            const names = thing && {
                ...(await pricedNames(view, gateway, plan, company, {
                    ...(thing.itemId && { itemId: thing.itemId }),
                    ...(thing.groupId && { groupId: thing.groupId }),
                }, () => Promise.resolve(billedName))),
                customer: billedName,
            };
            // A record priced by what it has is asked about from the moment its bill
            // opens at. Its time counts from the agreed start, or from an earlier
            // hand-over when the rule charges from that. One stretch opens at the
            // first moment that is charged, so at a later hand-over; a period, and
            // time billed ahead, open with the count.
            const out = own?.handed_over?.getTime() ?? Date.parse(startsAt);
            const anchor = billingEvidenceQuery(b.arrearsSource)?.earlyHandOver === 'handOver'
                ? Math.min(Date.parse(startsAt), out)
                : Date.parse(startsAt);
            const opens = !own
                ? Date.now()
                : plan.pricingWindow === 'serviceTerm' && !hasBillingAdvanceTime(plan)
                    ? Math.max(anchor, out)
                    : anchor;
            const begun = plan.pricingWindow === 'serviceTerm' &&
                (b.pricedBy?.item?.source.kind === 'booked'
                    ? !!own?.handed_over
                    : opens <= Date.now());
            const openedAt = (at) => plan.pricingWindow === 'serviceTerm'
                ? opens
                : Math.max(opens, pricingOpening(plan.pricingWindow ?? 'month', zone, anchor, at));
            const terms = (moreTables = [], moreGiven = []) => ({
                plan,
                zone,
                customerId,
                tables: [...tables, ...moreTables],
                assignments: [...given, ...moreGiven],
                ...(thing && { thing, names: names, opens, openedAt, begun }),
                ...(issued && { billedThrough: Date.parse(issued.through) }),
            });
            const said = (...sentences) => sentences.filter(Boolean).join(' ');
            const nowWords = () => {
                const all = terms();
                if (!issued)
                    return said(whyWords(all, opens), changesAfter(all, opens));
                const from = Date.parse(issued.through);
                const agreed = agreedOnRecord(tables, from)?.version !==
                    agreedOnRecord(tables, from - 1)?.version;
                // An agreement for later days that still stands, as after a void.
                const later = thing ? changesAfter({ ...all, begun: true }, from) : '';
                const next = agreed
                    ? `The time after that ${chosenAt(all, from).words}. ${agreedInsideWords(plan)}`
                    : plan.pricingWindow === 'serviceTerm'
                        ? `The rest of this one stretch of time keeps it too${later ? ', until another agreed price counts' : ''}.`
                        : 'The next period takes the price of the day it opens.';
                return `This record is billed through ${lastDayIn(issued.through, zone)}, and billed time keeps its price${keptWords(plan, tables, issued.pins.filter((pin) => Date.parse(pin.opening) < from), names ?? {})}. ${said(next, later)}`;
            };
            /** What a new price that is not the record's own does: to a record for
             * the same thing that has not gone out, and to this one when it has. */
            const others = (then) => thing
                ? {
                    ...then,
                    // Asked about by a day alone, like a record that starts then.
                    opens: undefined,
                    begun: undefined,
                    tables: then.tables.filter((t) => t.selector.kind !== 'record'),
                    thing: { ...thing, frozenAt: undefined },
                    subject: 'a record like this one',
                }
                : then;
            /** What was published since for a record like this one, when it is no
             * price of this record: in a sentence of its own. */
            const forOthers = () => {
                if (!begun)
                    return '';
                const all = terms();
                const like = others(all);
                const mine = chosenAt({ ...all, tables: like.tables }, opens);
                return said(chosenAt(like, opens).words === mine.words
                    ? ''
                    : whyWords(like, opens), changesAfter(like, opens));
            };
            const kept = own?.frozen_at
                ? 'This record went out already and keeps the prices found then.'
                : '';
            return {
                customerId,
                customerName: billedName,
                ...(thing && {
                    priced: pricedRecord(terms(), names, opens, issued && {
                        from: issued.through,
                        through: lastDayIn(issued.through, zone),
                    }, { charges: standing.charges, pins: issued?.pins ?? [] }),
                }),
                rows: [
                    ...latestFirst(tables.filter((table) => table.selector.kind !== 'base')).map((table) => ({
                        whom: table.selector.kind === 'priceList'
                            ? `Price list ${table.selector.listId}`
                            : table.selector.kind === 'customer'
                                ? 'This customer'
                                : pricedForWords(table.selector, names ?? {}),
                        from: table.effectiveFrom === RECORD_FROM
                            ? 'The whole record'
                            : dayIn(table.effectiveFrom, zone),
                        until: table.selector.kind === 'record'
                            ? agreedUntil(tables, table, opens, zone)
                            : lastDayUsed(table, tables.filter(sameSelector(table)), zone),
                        prices: table.takenBack
                            ? 'Taken back'
                            : priceWords(plan, table).join(', '),
                    })),
                    ...latestFirst(given).map((list) => ({
                        whom: `Price list ${list.listId}`,
                        from: dayIn(list.effectiveFrom, zone),
                        until: lastDayUsed(list, given.filter((other) => other.listId === list.listId), zone),
                        prices: tables.some(({ selector }) => 'listId' in selector && selector.listId === list.listId)
                            ? 'Given to this customer'
                            : 'Given to this customer; the list has no price for this rule yet, so it changes nothing',
                    })),
                ],
                lists: [...new Set(given.map((list) => list.listId))],
                nextPriority: Math.max(0, ...given.map((list) => list.priority)) + 1,
                now: nowWords(),
                ...(thing && { others: forOthers() }),
                published(proposalText) {
                    const { revision, version } = JSON.parse(proposalText);
                    return (tables.some((table) => table.version === version) ||
                        given.some((list) => list.revision === revision));
                },
                after(proposalText) {
                    const publishedAt = new Date().toISOString();
                    const body = JSON.parse(proposalText);
                    const parsed = BillingListAssignmentSchema.safeParse(body);
                    if (parsed.success) {
                        const list = { ...parsed.data, publishedAt };
                        const at = Date.parse(list.effectiveFrom);
                        const lastDay = lastDayUsed(list, given.filter((row) => row.listId === list.listId), zone);
                        // The database shows a list's prices once the customer has the
                        // list, so a list new to them is never said to have none.
                        if (given.some((row) => row.listId === list.listId)) {
                            const then = others(terms([], [list]));
                            return {
                                words: said(whyWords(then, at), changesAfter(then, at), kept),
                                lastDay,
                            };
                        }
                        const then = { ...others(terms()), unread: list };
                        const own = isCustomersOwn(chosenAt(then, at).best);
                        return {
                            words: said(own
                                ? whyWords(then, at)
                                : `If price list ${list.listId} has a price for this rule, that price then comes before ${thing ? 'the price for this one, for its kind and' : 'the price'} for everyone. If it has none, nothing changes until it gets one.`, changesAfter(then, at), kept),
                            lastDay,
                        };
                    }
                    const table = { ...checkedRateTable(plan, body), publishedAt };
                    const { selector } = table;
                    // A record's own price has no first day: it is its start that counts.
                    const at = selector.kind === 'record'
                        ? Math.max(opens, Date.parse(table.effectiveFrom))
                        : Date.parse(table.effectiveFrom);
                    const then = selector.kind === 'record'
                        ? terms([table])
                        : others(terms([table]));
                    const series = tables.filter(sameSelector(table));
                    // A list's price concerns whoever holds the list, which this
                    // customer may not, or may not feel behind a price of their own.
                    const holders = selector.kind === 'priceList' && !thing
                        ? said(changesAfter({
                            ...then,
                            tables: [
                                ...then.tables.filter((t) => t.selector.kind === 'base'),
                                ...series,
                                table,
                            ],
                            assignments: [
                                {
                                    listId: selector.listId,
                                    priority: 1,
                                    revision: table.version,
                                    effectiveFrom: table.effectiveFrom,
                                    publishedAt,
                                },
                            ],
                        }, at, 'a customer with only this price list'))
                        : '';
                    return {
                        words: said(whyWords(then, at), changesAfter(then, at), holders, selector.kind === 'record' ? '' : kept),
                        lastDay: lastDayUsed(table, series, zone),
                    };
                },
            };
        },
    };
}
/**
 * The customer's name as the record's own page shows it: the reference a
 * page column declares over the same link, read under the person's grants.
 */
async function customerName(view, gateway, sourceId, customerId, company) {
    const { surfaces } = view.projections.surface.payload;
    const reference = (surfaces ?? [])
        .flatMap((surface) => surface.composition?.fields ?? [])
        .find((column) => column.field === sourceId && column.reference)?.reference;
    const query = reference &&
        registeredSemanticQueryFromPinnedView(view, reference.query.targetId);
    if (!reference || !query)
        return null;
    try {
        const read = await gateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId: customerId,
                ...(query.legalEntityScope && {
                    [query.legalEntityScope.operand.parameterId]: company,
                }),
            },
        });
        const name = read.records[0]?.values[reference.labelField.targetId];
        return typeof name === 'string' && name ? name : null;
    }
    catch {
        return null;
    }
}
