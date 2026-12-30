import { BUYING_ORDER_LIST, exactDecimal, exactUnits, } from './buying-orders.js';
import { compareCodeUnits } from './diagnostics.js';
import { itemFlowsOf } from './item-flow.js';
import { STRUCTURE_MAXIMUM_DEPTH, structureBindings } from './structure.js';
/**
 * MADE-PLAN-1: what the open orders of a company still need to be made and
 * bought, through every level of the parts lists. This file is the arithmetic
 * and the declaration's one reader; what is read and written is in
 * `postgres-provider/src/made-plan-read.ts`.
 *
 * Missing = needed for what is made + promised - on hand - on the way - on
 * drafts, never below zero. Only what is missing of a made item is opened into
 * its parts, so stock at every level is taken off once.
 */
export const MADE_PLAN_SURFACE_READER = 232;
export function madePlanDeclared(application) {
    const { surfaces } = (application ?? {});
    const list = surfaces?.find((s) => String(s.surfaceId).endsWith(`:surface.${BUYING_ORDER_LIST}`))?.list;
    return list?.madePlan ?? null;
}
/** The declaration with its flow; null when the release has none. */
export function madePlanOf(application) {
    const declared = madePlanDeclared(application);
    const flow = declared &&
        itemFlowsOf(application).find((f) => f.figureId === declared.figure && f.direction === 'demand');
    return declared && flow ? { ...declared, flow } : null;
}
/** The parts lists that say what they make. */
export const makingLists = (application) => structureBindings(application).filter(({ binding }) => binding.makes !== undefined && binding.item !== undefined);
/** A quantity can have nine places; one that needs more is rounded up. */
const PLACES = 9;
/** A sentence a person reads instead of a plan that would be wrong. */
export class MadePlanRefusal extends Error {
}
/** What thirds leave behind the eighteenth place is no quantity: three thirds
 * are one, on whatever days they fall. */
const settled = (units) => {
    const step = 10n ** 12n;
    return ((units + step / 2n) / step) * step;
};
const gcd = (a, b) => {
    while (b)
        [a, b] = [b, a % b];
    return a < 0n ? -a : a;
};
/** Rounded up to `places`, in units as `exactUnits` counts. */
function up(n, d, places = PLACES) {
    const step = 10n ** BigInt(30 - places) * d;
    return ((n + step - 1n) / step) * 10n ** BigInt(30 - places);
}
/** The parts of one list, every list built inside it opened, summed by item. */
export function partsOfList(lists, listId) {
    const parts = new Map();
    const walk = (id, n, d, path) => {
        const list = lists.get(id);
        if (!list)
            throw new MadePlanRefusal(`“${path.at(-1)?.name ?? 'A parts list'}” names a list that is archived or cannot be read. Restore it, or change that line.`);
        const names = [...path, list].map((l) => l.name).join(' → ');
        if (path.some((l) => l.listId === id))
            throw new MadePlanRefusal(`A parts list contains itself: ${names}.`);
        if (path.length >= STRUCTURE_MAXIMUM_DEPTH)
            throw new MadePlanRefusal(`Parts lists stand more than ${String(STRUCTURE_MAXIMUM_DEPTH)} levels inside each other: ${names}.`);
        const batch = exactUnits(list.batch ?? '1');
        if (batch <= 0n)
            throw new MadePlanRefusal(`“${list.name}” does not say how many it makes. Fill in a number above zero.`);
        for (const line of list.lines) {
            if (line.itemId === null && line.childId === null)
                continue;
            if (line.quantity === null || exactUnits(line.quantity) < 0n)
                throw new MadePlanRefusal(`A line of “${list.name}” has no quantity, or one below zero. Correct it first.`);
            let [top, bottom] = [n * exactUnits(line.quantity), d * batch];
            const common = gcd(top, bottom) || 1n;
            [top, bottom] = [top / common, bottom / common];
            if (line.childId !== null && line.inside) {
                walk(line.childId, top, bottom, [...path, list]);
                continue;
            }
            const itemId = line.itemId ?? lists.get(line.childId)?.makes ?? null;
            if (itemId === null)
                throw new MadePlanRefusal(`A line of “${list.name}” names a list that does not say which item it makes. Say it there, or build that list inside.`);
            const known = parts.get(itemId);
            parts.set(itemId, known
                ? {
                    itemId,
                    n: known.n * bottom + top * known.d,
                    d: known.d * bottom,
                }
                : { itemId, n: top, d: bottom });
        }
    };
    walk(listId, 1n, 1n, []);
    return [...parts.values()].filter((p) => p.n > 0n);
}
/** What `quantity` made by this list takes, each part rounded up once. */
export function partsFor(lists, listId, quantity, places = PLACES) {
    const byId = new Map(lists.map((l) => [l.listId, l]));
    return partsOfList(byId, listId).map(({ itemId, n, d }) => ({
        itemId,
        quantity: exactDecimal(up(exactUnits(quantity) * n, d, places)),
    }));
}
/** A quantity rounded up to what its field can hold. */
export const roundedUp = (quantity, places) => exactDecimal(up(exactUnits(quantity), 1n, Math.min(places, PLACES)));
const before = (day, days) => new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
/** The earliest day first, and what has none last. */
const byDay = (a, b) => a.day === b.day
    ? 0
    : a.day === null
        ? 1
        : b.day === null
            ? -1
            : compareCodeUnits(a.day, b.day);
/** The list that makes an item: the one marked, else the only one. */
function listOf(lists, itemId) {
    const all = lists.filter((l) => l.makes === itemId);
    const marked = all.filter((l) => l.isDefault === true);
    const chosen = marked.length ? marked : all;
    return chosen.length > 1
        ? { names: chosen.map((l) => l.name).sort() }
        : (chosen[0] ?? null);
}
/** Every item the open orders need or have, the made ones before their parts. */
export function planMade(input) {
    const items = new Map(input.items.map((i) => [i.itemId, i]));
    const lists = new Map(input.lists.map((l) => [l.listId, l]));
    const made = new Map();
    const parts = new Map();
    /** What something needs of an item beside what is promised of it. */
    const needed = new Map();
    const need = (itemId, quantity, day) => needed.set(itemId, [...(needed.get(itemId) ?? []), { quantity, day }]);
    const nameOf = (id) => items.get(id)?.name ?? 'An item';
    // Parents before their parts: only then is all that is needed of a part known.
    const order = [];
    const state = new Map();
    const visit = (itemId, path) => {
        if (state.get(itemId) === 'done')
            return;
        if (state.get(itemId) === 'open')
            throw new MadePlanRefusal(`What is made needs itself: ${[...path.slice(path.indexOf(itemId)), itemId].map(nameOf).join(' → ')}. Correct one of these parts lists.`);
        if (!items.has(itemId))
            throw new MadePlanRefusal(`A parts list${path.length ? ` of ${nameOf(path.at(-1))}` : ''} names an item that is archived or cannot be read. Restore it, or change that line.`);
        state.set(itemId, 'open');
        const list = listOf(input.lists, itemId);
        made.set(itemId, list);
        const own = list && 'listId' in list ? partsOfList(lists, list.listId) : [];
        parts.set(itemId, own);
        for (const part of own)
            visit(part.itemId, [...path, itemId]);
        state.set(itemId, 'done');
        order.unshift(itemId);
    };
    const makes = Map.groupBy(input.makes, (m) => m.itemId);
    const dated = Map.groupBy(input.needs, (n) => n.itemId);
    for (const one of input.items)
        if (exactUnits(one.promised) !== 0n ||
            exactUnits(one.usable) < 0n ||
            makes.has(one.itemId))
            visit(one.itemId, []);
    for (const make of input.makes)
        if (typeof make.parts !== 'string')
            for (const part of make.parts)
                visit(part.itemId, [make.itemId]);
    const start = (item, day) => day === null || item.leadDays === null ? null : before(day, item.leadDays);
    const dayOf = (one) => {
        if (one.makes === undefined)
            return one.day;
        const made = items.get(one.makes);
        return made ? start(made, one.day) : null;
    };
    // Drafts to make something need their parts now; so does an open one that
    // nobody gave any lines.
    const waiting = new Map();
    for (const make of input.makes) {
        const item = items.get(make.itemId);
        if (!item || make.parts === 'promised')
            continue;
        waiting.set(make.itemId, [...(waiting.get(make.itemId) ?? []), make]);
    }
    // `order` puts every item before its parts when read from the front, except
    // where a draft's own lines name something its list does not.
    const rows = [];
    const extra = new Map();
    for (const [itemId, drafts] of waiting)
        for (const draft of drafts)
            if (typeof draft.parts !== 'string')
                for (const part of draft.parts)
                    extra.set(itemId, (extra.get(itemId) ?? new Set()).add(part.itemId));
    for (const itemId of sorted(order, parts, extra, nameOf)) {
        const item = items.get(itemId);
        const list = made.get(itemId) ?? null;
        const own = parts.get(itemId) ?? [];
        const making = (makes.get(itemId) ?? []).reduce((sum, m) => sum + exactUnits(m.left), 0n);
        for (const draft of waiting.get(itemId) ?? []) {
            const day = start(item, draft.day);
            if (typeof draft.parts === 'string')
                for (const part of own)
                    need(part.itemId, up(exactUnits(draft.left) * part.n, part.d), day);
            else
                for (const part of draft.parts)
                    need(part.itemId, exactUnits(part.quantity), day);
        }
        const inside = needed.get(itemId) ?? [];
        const neededTotal = settled(inside.reduce((sum, n) => sum + n.quantity, 0n));
        const promised = exactUnits(item.promised);
        // The days of what is promised; what no line dated has none.
        let open = promised > 0n ? promised : 0n;
        const wanted = [...inside];
        for (const one of [...(dated.get(itemId) ?? [])].sort((a, b) => byDay({ day: dayOf(a) }, { day: dayOf(b) }))) {
            const quantity = min(exactUnits(one.quantity), open);
            if (quantity <= 0n)
                continue;
            wanted.push({ quantity, day: dayOf(one) });
            open -= quantity;
        }
        if (open > 0n)
            wanted.push({ quantity: open, day: null });
        const onTheWay = exactUnits(item.onOrder) + making;
        const drafted = exactUnits(item.drafted);
        let there = exactUnits(item.usable) +
            onTheWay +
            drafted -
            (promised < 0n ? promised : 0n);
        // Less than nothing on the shelf is missing itself.
        if (there < 0n) {
            wanted.push({ quantity: -there, day: null });
            there = 0n;
        }
        const missing = [];
        for (const one of wanted.sort(byDay)) {
            const covered = min(there, one.quantity);
            there -= covered;
            if (one.quantity > covered)
                missing.push({ quantity: one.quantity - covered, day: one.day });
        }
        const unclear = item.stocked === false
            ? { kind: 'notStocked' }
            : item.uncounted !== null
                ? { kind: 'unit', line: item.uncounted }
                : list && 'names' in list
                    ? { kind: 'lists', names: list.names }
                    : null;
        const total = up(settled(missing.reduce((sum, m) => sum + m.quantity, 0n)), 1n);
        if (!unclear) {
            let rounded = 0n;
            let sum = 0n;
            for (const one of missing) {
                // Round what is to be made once, over all its days.
                sum += one.quantity;
                const quantity = up(settled(sum), 1n) - rounded;
                rounded += quantity;
                for (const part of own)
                    need(part.itemId, 
                    // Exact here; a part is rounded up when its own total is known.
                    up(quantity * part.n, part.d, 24), start(item, one.day));
            }
        }
        const [first] = missing.filter((m) => m.day !== null);
        const undated = missing
            .filter((m) => m.day === null)
            .reduce((sum, m) => sum + m.quantity, 0n);
        const latest = first ? start(item, first.day) : null;
        rows.push({
            itemId,
            needed: exactDecimal(up(neededTotal, 1n)),
            promised: exactDecimal(promised),
            onHand: exactDecimal(exactUnits(item.usable)),
            onTheWay: exactDecimal(onTheWay),
            drafted: exactDecimal(drafted),
            missing: exactDecimal(total),
            act: list ? 'make' : 'buy',
            neededBy: first?.day ?? null,
            latest,
            noDay: total === 0n || latest ? null : first ? 'noLead' : 'noNeed',
            undated: exactDecimal(up(settled(undated), 1n)),
            unclear,
            listId: list && 'listId' in list ? list.listId : null,
        });
    }
    return rows;
}
const min = (a, b) => (a < b ? a : b);
/** Parents first, over the lists and what drafts name beside them. */
function sorted(order, parts, extra, nameOf) {
    const under = new Map(order.map((id) => [id, 0]));
    const below = (id) => [
        ...new Set([
            ...(parts.get(id) ?? []).map((p) => p.itemId),
            ...(extra.get(id) ?? []),
        ]),
    ];
    for (const id of order)
        for (const part of below(id))
            under.set(part, under.get(part) + 1);
    const ready = order.filter((id) => under.get(id) === 0);
    const out = [];
    for (let id = ready.shift(); id !== undefined; id = ready.shift()) {
        out.push(id);
        for (const part of below(id)) {
            const left = under.get(part) - 1;
            under.set(part, left);
            if (left === 0)
                ready.push(part);
        }
    }
    if (out.length !== order.length)
        throw new MadePlanRefusal(`A draft takes what it makes: ${order
            .filter((id) => !out.includes(id))
            .map(nameOf)
            .join(', ')}. Correct the lines of that draft.`);
    return out;
}
