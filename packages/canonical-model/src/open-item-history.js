import { compareCodeUnits } from './diagnostics.js';
import { ageBand, ageDays, renderDecimal } from './grouped-aggregate-v2.js';
import { bindOpenItemDetail, } from './open-item-detail.js';
import { paidAheadTypes } from './open-item.js';
/**
 * The whole receivable or payable ledger of a release. Null when it declares
 * none. Throws when a declared type has no ordinary, unfiltered list a person
 * could read it by: a total that silently left a type out would be wrong.
 */
export function bindOpenItemLedger(def, direction) {
    const items = (def.openItems ?? []).filter((item) => item.direction === direction);
    if (!items.length)
        return null;
    const listsOf = (entityId) => def.queries
        .filter((q) => q.queryType === 'list' &&
        q.lifecycle === 'active' &&
        q.sourceEntity.targetId === entityId)
        .map((q) => q.queryId);
    const targetOf = (relationId) => {
        const relation = def.relations.find((r) => r.relationId === relationId);
        if (!relation)
            throw new Error('Open-item link unavailable.');
        return relation.targetEntity.targetId;
    };
    const counterparties = [
        ...new Set(items.map((item) => targetOf(item.counterpartyRelationId))),
    ].sort(compareCodeUnits);
    const populations = counterparties.map((counterpartyEntityId) => {
        const own = items.filter((item) => targetOf(item.counterpartyRelationId) === counterpartyEntityId);
        const titles = def.fields
            .filter((f) => f.entity.targetId === counterpartyEntityId &&
            f.fieldType.kind === 'textFieldType' &&
            f.presence === 'required' &&
            f.lifecycle === 'active')
            // A name reads better than a code; then the declared order decides.
            .sort((a, b) => Number(!a.fieldId.endsWith('_name')) -
            Number(!b.fieldId.endsWith('_name')))
            .map((f) => f.fieldId);
        let failure;
        // Each source is chosen on its own, so the search stays linear.
        const bind = (partyQueryId, titleFieldId) => {
            const sourceQueryIds = own.map((item) => {
                const found = listsOf(item.entityId).find((queryId) => {
                    try {
                        bindOpenItemDetail({ ...def, openItems: [item] }, {
                            direction,
                            counterpartyEntityId,
                            titleFieldId,
                            partyQueryId,
                            sourceQueryIds: [queryId],
                        });
                        return true;
                    }
                    catch (error) {
                        failure = error;
                        return false;
                    }
                });
                if (!found)
                    throw failure ?? new Error('Open-item list unavailable.');
                return found;
            });
            return bindOpenItemDetail(def, {
                direction,
                counterpartyEntityId,
                titleFieldId,
                partyQueryId,
                sourceQueryIds,
            });
        };
        for (const partyQueryId of listsOf(counterpartyEntityId))
            for (const titleFieldId of titles)
                try {
                    return bind(partyQueryId, titleFieldId);
                }
                catch (error) {
                    failure = error;
                }
        throw failure ?? new Error('Counterparty list unavailable.');
    });
    const owned = new Set(items.map((item) => item.entityId));
    const applications = (def.openItemApplications ?? []).flatMap((a) => {
        const ends = [
            {
                relationId: a.sourceRelationId,
                entityId: targetOf(a.sourceRelationId),
            },
            {
                relationId: a.targetRelationId,
                entityId: targetOf(a.targetRelationId),
            },
        ];
        if (!ends.some((end) => owned.has(end.entityId)))
            return [];
        const queryId = def.queries.find((q) => q.queryType === 'list' &&
            q.lifecycle === 'active' &&
            q.tier === 'q0' &&
            !q.readModel &&
            q.sourceEntity.targetId === a.entityId &&
            // An earlier day's balance reveals the amount, so the list must too.
            q.selections.some((s) => s.field.targetId === a.amountFieldId) &&
            q.legalEntityScope?.cardinality === 'exactlyOne')?.queryId;
        if (!queryId)
            throw new Error('Open-item application list unavailable.');
        return [
            {
                entityId: a.entityId,
                queryId,
                amountFieldId: a.amountFieldId,
                ends,
            },
        ];
    });
    const posting = new Set((def.openItemPostings ?? []).map((p) => p.openItemEntityId));
    const ahead = paidAheadTypes(def);
    return {
        direction,
        populations,
        applications,
        ahead: items
            .map((item) => item.entityId)
            .filter((entityId) => ahead.has(entityId)),
        unposted: items
            .filter((item) => !posting.has(item.entityId))
            .map((item) => def.entities.find((e) => e.entityId === item.entityId).label),
    };
}
const later = (...days) => days.reduce((a, b) => (compareCodeUnits(a, b) >= 0 ? a : b));
const live = (row, day) => compareCodeUnits(row.from, day) <= 0 &&
    (row.withdrawn === null || compareCodeUnits(row.withdrawn, day) > 0);
/** What each live item still had open at the end of `day`. */
export function openItemsAt(history, day) {
    const items = new Map(history.items.map((item) => [item.key, item]));
    const applied = new Map();
    for (const application of history.applications) {
        const ends = application.ends.map((key) => items.get(key));
        // Money cannot settle a document before both of them exist.
        const from = later(application.from, ...ends.flatMap((end) => (end ? [end.from] : [])));
        if (!live({ from, withdrawn: application.withdrawn }, day))
            continue;
        // MOVE-IN-1: a bill of the old system ends on the day it came in on. What
        // was on it for a while stayed open on its other end.
        if (ends.some((end) => end?.withdrawn && end.withdrawn <= day))
            continue;
        for (const key of application.ends)
            applied.set(key, (applied.get(key) ?? 0n) + application.amount);
    }
    return history.items.flatMap((item) => {
        if (!live(item, day))
            return [];
        const open = item.total - (applied.get(item.key) ?? 0n);
        if (open < 0n)
            throw new RangeError('An open item is over-applied.');
        return [{ item, open }];
    });
}
/** BILL-CONTROL-1: money paid to each supplier before the bill, as it stood on
 * its own account at the end of `day`: until its paper is void it is not on the
 * payable account, so no other figure here holds it. */
export function paidAheadAt(history, day, types) {
    const text = (value) => renderDecimal(value, history.scale);
    const currencies = new Map();
    for (const { item, open } of openItemsAt(history, day)) {
        const parties = currencies.get(item.currency) ?? new Map();
        currencies.set(item.currency, parties);
        const party = parties.get(item.partyId) ?? {
            title: item.partyTitle,
            amount: 0n,
            owed: 0n,
        };
        parties.set(item.partyId, party);
        party.owed += item.side === 'credit' ? -open : open;
        if (types.includes(item.entityId))
            party.amount += item.total;
    }
    return [...currencies]
        .sort(([a], [b]) => compareCodeUnits(a ?? '~', b ?? '~'))
        .flatMap(([currency, parties]) => {
        const rows = [...parties]
            .filter(([, party]) => party.amount > 0n)
            .map(([partyId, { title, amount, owed }]) => ({
            partyId,
            partyTitle: title,
            amount: text(amount),
            owed: text(owed),
        }))
            .sort((a, b) => compareCodeUnits(a.partyTitle, b.partyTitle) ||
            compareCodeUnits(a.partyId, b.partyId));
        const total = [...parties.values()].reduce((a, p) => a + p.amount, 0n);
        return rows.length ? [{ currency, rows, amount: text(total) }] : [];
    });
}
/** INTERCO-BILL-1: what these papers still had open at the end of `day`, by
 * currency; one that names no currency is not one of them. A payment or a credit
 * of the same party that is not on a paper yet counts too: of what a party's
 * papers have open, never more stands than that party owes altogether. */
export function openOf(history, day, records) {
    const parties = new Map();
    for (const { item, open } of openItemsAt(history, day)) {
        if (item.currency === null)
            continue;
        const key = JSON.stringify([item.currency, item.partyId]);
        const party = parties.get(key) ?? { open: 0n, owes: 0n };
        party.owes += item.side === 'credit' ? -open : open;
        if (records.has(item.recordId))
            party.open += open;
        parties.set(key, party);
    }
    const sums = new Map();
    for (const [key, { open, owes }] of parties) {
        const [currency] = JSON.parse(key);
        const stands = owes < 0n ? 0n : owes < open ? owes : open;
        if (open > 0n)
            sums.set(currency, (sums.get(currency) ?? 0n) + stands);
    }
    return [...sums].map(([currency, open]) => ({
        currency,
        amount: renderDecimal(open, history.scale),
    }));
}
/** One table per currency; amounts of two currencies never meet. */
export function ageOpenItems(history, day, bands) {
    const blank = () => ({
        bands: Array.from({ length: bands.length + 1 }, () => 0n),
        credits: 0n,
    });
    const add = (sum, side, band, open) => {
        if (side === 'credit')
            sum.credits += open;
        else
            sum.bands[band] += open;
    };
    const text = (value) => renderDecimal(value, history.scale);
    const figures = (sum) => {
        const charges = sum.bands.reduce((a, b) => a + b, 0n);
        return {
            bands: sum.bands.map(text),
            charges: text(charges),
            credits: text(sum.credits),
            net: text(charges - sum.credits),
        };
    };
    const currencies = new Map();
    for (const { item, open } of openItemsAt(history, day)) {
        if (open === 0n)
            continue;
        let currency = currencies.get(item.currency);
        if (!currency)
            currencies.set(item.currency, (currency = { total: blank(), parties: new Map() }));
        let party = currency.parties.get(item.partyId);
        if (!party)
            currency.parties.set(item.partyId, (party = { title: item.partyTitle, sum: blank() }));
        const id = item.dueDate === null ? null : ageBand(bands, ageDays(day, item.dueDate));
        const band = id === null ? bands.length : bands.findIndex((b) => b.bandId === id);
        add(party.sum, item.side, band, open);
        add(currency.total, item.side, band, open);
    }
    return [...currencies]
        .sort(([a], [b]) => compareCodeUnits(a ?? '~', b ?? '~'))
        .map(([currency, { total, parties }]) => ({
        currency,
        rows: [...parties]
            .map(([partyId, party]) => ({
            partyId,
            partyTitle: party.title,
            ...figures(party.sum),
        }))
            .sort((a, b) => compareCodeUnits(a.partyTitle, b.partyTitle) ||
            compareCodeUnits(a.partyId, b.partyId)),
        total: figures(total),
        netUnits: total.bands.reduce((a, b) => a + b, 0n) - total.credits,
    }));
}
/**
 * One counterparty's account from `since` through `day`, one per currency.
 * Matching a payment to a document changes neither side of the account, so it
 * is not a line. The closing balance is read a second way (the open items at
 * `day`), and an account whose lines do not reach it is refused.
 */
export function stateOpenItems(history, partyId, since, day) {
    const text = (value) => renderDecimal(value, history.scale);
    const mine = history.items.filter((item) => item.partyId === partyId);
    const closing = new Map();
    for (const { item, open } of openItemsAt(history, day))
        if (item.partyId === partyId)
            closing.set(item.currency, (closing.get(item.currency) ?? 0n) +
                (item.side === 'debit' ? open : -open));
    return [...new Set(mine.map((item) => item.currency))]
        .sort((a, b) => compareCodeUnits(a ?? '~', b ?? '~'))
        .flatMap((currency) => {
        const events = mine
            .filter((item) => item.currency === currency)
            .flatMap((item) => [
            { item, day: item.from, kind: 'issued' },
            ...(item.withdrawn === null
                ? []
                : [{ item, day: item.withdrawn, kind: 'withdrawn' }]),
        ])
            .filter((event) => compareCodeUnits(event.day, day) <= 0)
            .sort((a, b) => compareCodeUnits(a.day, b.day) ||
            compareCodeUnits(a.kind, b.kind) ||
            compareCodeUnits(a.item.number, b.item.number) ||
            compareCodeUnits(a.item.key, b.item.key));
        if (!events.length)
            return [];
        let balance = 0n, charges = 0n, credits = 0n, opening = 0n;
        const lines = [];
        for (const { item, day: on, kind } of events) {
            // Withdrawing a charge takes it off the charge column, and so on.
            const amount = kind === 'issued' ? item.total : -item.total;
            balance += item.side === 'debit' ? amount : -amount;
            if (compareCodeUnits(on, since) < 0) {
                opening = balance;
                continue;
            }
            if (item.side === 'debit')
                charges += amount;
            else
                credits += amount;
            lines.push({
                day: on,
                entityId: item.entityId,
                recordId: item.recordId,
                label: item.label,
                number: item.number,
                dueDate: item.dueDate,
                kind,
                charge: item.side === 'debit' ? text(amount) : null,
                credit: item.side === 'credit' ? text(amount) : null,
                balance: text(balance),
            });
        }
        if (balance !== (closing.get(currency) ?? 0n))
            throw new RangeError('The statement does not reach its open items.');
        return [
            {
                currency,
                opening: text(opening),
                charges: text(charges),
                credits: text(credits),
                closing: text(balance),
                lines,
            },
        ];
    });
}
/** Every currency on either side is compared, also one only the ledger has. */
export function compareWithLedger(ageing, scale, control) {
    const wide = Math.max(scale, ...control.map((c) => c.minorUnit));
    const lift = (value, from) => value * 10n ** BigInt(wide - from);
    const ledger = new Map();
    for (const c of control)
        ledger.set(c.currency, (ledger.get(c.currency) ?? 0n) + lift(c.minor, c.minorUnit));
    const listed = new Map(ageing.map((a) => [a.currency, lift(a.netUnits, scale)]));
    return [...new Set([...listed.keys(), ...ledger.keys()])]
        .sort((a, b) => compareCodeUnits(a ?? '~', b ?? '~'))
        .map((currency) => {
        const ours = listed.get(currency) ?? 0n;
        const books = currency === null ? null : (ledger.get(currency) ?? 0n);
        return {
            currency,
            listed: renderDecimal(ours, wide),
            ledger: books === null ? null : renderDecimal(books, wide),
            difference: books === null ? null : renderDecimal(ours - books, wide),
        };
    });
}
export const DEFAULT_AGEING_DAYS = Object.freeze([
    30, 60, 90,
]);
/** "30, 60, 90": where each band ends. Null when it is not such a list. */
export function parseAgeingDays(value) {
    const parts = value.split(',').map((part) => part.trim());
    if (parts.length > 6 || !parts.every((part) => /^[1-9]\d{0,3}$/u.test(part)))
        return null;
    const days = parts.map(Number);
    return days.every((day, i) => i === 0 || day > days[i - 1]) ? days : null;
}
/** Not yet due (through the due day itself), each band, and everything older. */
export function ageingBands(days) {
    return [
        { bandId: 'not_due', label: 'Not yet due', from: null, through: 0 },
        ...days.map((through, i) => {
            const from = (days[i - 1] ?? 0) + 1;
            return {
                bandId: 'd' + String(through),
                label: `${String(from)}–${String(through)} days late`,
                from,
                through,
            };
        }),
        {
            bandId: 'older',
            label: `Over ${String(days.at(-1))} days late`,
            from: days.at(-1) + 1,
            through: null,
        },
    ];
}
