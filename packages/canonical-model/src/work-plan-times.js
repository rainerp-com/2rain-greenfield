/** Steps one plan may take: some 3 s of work; then it says so. */
export const WORK_PLAN_STEPS = 120_000_000;
export class WorkPlanTooLarge extends Error {
    constructor() {
        super('This work plan has more to try than one plan may.');
    }
}
const length = (list) => list.reduce((sum, s) => sum + s.until - s.from, 0);
/** In order, stretches that touch joined. */
function joined(list) {
    const out = [];
    for (const s of [...list].sort((a, b) => a.from - b.from)) {
        const last = out.at(-1);
        if (last && s.from <= last.until)
            out[out.length - 1] = {
                from: last.from,
                until: Math.max(last.until, s.until),
            };
        else
            out.push(s);
    }
    return out;
}
/** The first `seconds` of these stretches, in the order given. */
function firstOf(list, seconds) {
    let open = seconds;
    return list.flatMap((s) => {
        const take = Math.min(open, s.until - s.from);
        open -= take;
        return take > 0 ? [{ from: s.from, until: s.from + take }] : [];
    });
}
const outside = (list, cut) => cut.reduce((left, c) => left.flatMap((s) => c.until <= s.from || c.from >= s.until
    ? [s]
    : [
        { from: s.from, until: Math.max(s.from, c.from) },
        { from: Math.min(s.until, c.until), until: s.until },
    ].filter((x) => x.until > x.from)), list);
/** The free time of one resource: stretches in order, each with its places. */
class Free {
    gaps;
    budget;
    dayAt;
    count;
    constructor(gaps, budget, dayAt, count) {
        this.gaps = gaps;
        this.budget = budget;
        this.dayAt = dayAt;
        this.count = count;
    }
    /** The first stretch that ends after `t`. */
    at(t) {
        let [low, high] = [0, this.gaps.length];
        while (low < high) {
            this.count();
            const middle = (low + high) >> 1;
            if (this.gaps[middle].until > t)
                high = middle;
            else
                low = middle + 1;
        }
        return low;
    }
    /** Seconds that the day of `t` still gives. */
    gives(t) {
        return this.budget?.get(this.dayAt(t)) ?? (this.budget ? 0 : Infinity);
    }
    /** Until when this many places stay free from `t` on; null: not free then.
     * `used`: what the same work had of this day already. */
    until(t, places = 1, used = 0) {
        let n = this.at(t);
        let end = null;
        for (; n < this.gaps.length; n += 1) {
            this.count();
            const g = this.gaps[n];
            if (g.places < places || g.from > (end ?? t))
                break;
            end = g.until;
            // The next day has hours of its own.
            if (this.budget)
                break;
        }
        if (end === null || !this.budget)
            return end;
        const last = Math.min(end, t + this.gives(t) - used);
        return last > t ? last : null;
    }
    /** The first moment from `t` on with this many places; null: never. */
    next(t, places = 1, used = 0) {
        for (let n = this.at(t); n < this.gaps.length; n += 1) {
            this.count();
            const g = this.gaps[n];
            const from = Math.max(t, g.from);
            const had = this.budget && this.dayAt(from) === this.dayAt(t) ? used : 0;
            if (g.places >= places && this.gives(from) > had)
                return from;
        }
        return null;
    }
    /** The first stretch that begins after `t`: only there can more be free. */
    change(t) {
        let n = this.at(t);
        if (n < this.gaps.length && this.gaps[n].from <= t)
            n += 1;
        return this.gaps[n]?.from ?? null;
    }
    /** Whether one place is free in all of these stretches. */
    covers(list) {
        const days = new Map();
        for (const s of list) {
            let t = s.from;
            for (let n = this.at(t); t < s.until; n += 1) {
                this.count();
                const g = this.gaps[n];
                if (!g || g.from > t)
                    return false;
                t = g.until;
            }
            const day = this.dayAt(s.from);
            days.set(day, (days.get(day) ?? 0) + s.until - s.from);
        }
        return (this.budget === null ||
            [...days].every(([day, seconds]) => seconds <= this.budget.get(day)));
    }
    spend(list, sign) {
        if (!this.budget)
            return null;
        const budget = new Map(this.budget);
        for (const s of list) {
            const day = this.dayAt(s.from);
            budget.set(day, (budget.get(day) ?? 0) + sign * (s.until - s.from));
        }
        return budget;
    }
    /** One place less in each of these stretches. */
    without(taken) {
        let out = [];
        let n = 0;
        const cuts = joined(taken);
        for (const g of this.gaps) {
            this.count();
            while (n < cuts.length && cuts[n].until <= g.from)
                n += 1;
            let from = g.from;
            for (let m = n; m < cuts.length && cuts[m].from < g.until; m += 1) {
                const c = cuts[m];
                const [a, b] = [Math.max(from, c.from), Math.min(g.until, c.until)];
                if (a > from)
                    out.push({ ...g, from, until: a });
                if (b > a && g.places > 1)
                    out.push({ from: a, until: b, places: g.places - 1 });
                from = Math.max(from, b);
            }
            if (from < g.until)
                out.push({ ...g, from });
        }
        out = out.filter((g) => g.until > g.from);
        return new Free(out, this.spend(taken, -1), this.dayAt, this.count);
    }
    /** With the work's own booked time free as well. */
    with(own) {
        if (!own.length)
            return this;
        const added = own.flatMap((s) => outside([s], this.gaps).map((x) => ({ ...x, places: 1 })));
        return new Free([...this.gaps, ...added].sort((a, b) => a.from - b.from), this.spend(added, 1), this.dayAt, this.count);
    }
}
/** The free stretches of a resource over all days. */
function freeOf(resource, dayAt, count) {
    const gaps = resource.days.flatMap((day) => day.free ?? []);
    const less = resource.days.some((day) => (day.free ?? []).reduce((sum, g) => sum + (g.until - g.from) * g.places, 0) >
        day.left + 1);
    return new Free(gaps, less
        ? new Map(resource.days.map((day, at) => [at, day.left]))
        : null, dayAt, count);
}
const timeOf = (c, run) => c.time ?? firstOf(run, c.place.length);
/** How far the work is, when its clock adds up the hours of these places. */
function progress(done, lengths) {
    let [left, at, running] = [done, 0, lengths.length];
    for (const end of [...lengths].sort((a, b) => a - b)) {
        const step = (end - at) * running;
        if (left < step)
            return at + Math.floor(left / running);
        left -= step;
        at = end;
        running -= 1;
    }
    return at;
}
export function timedPlacer(host, most = WORK_PLAN_STEPS) {
    let steps = 0;
    const count = () => {
        steps += 1;
        if (steps > most)
            throw new WorkPlanTooLarge();
    };
    const { midnights } = host;
    /** The day (0 is today) of a moment. */
    const dayAt = (t) => {
        let [low, high] = [0, midnights.length - 1];
        while (low + 1 < high) {
            const middle = (low + high) >> 1;
            if (midnights[middle] <= t)
                low = middle;
            else
                high = middle;
        }
        return low;
    };
    let free = new Map([...host.resources.values()].map((r) => [r.id, freeOf(r, dayAt, count)]));
    const usable = (id) => host.resources.get(id)?.down === false;
    const bookedOf = (w) => {
        const own = new Map();
        for (const b of w.booked ?? []) {
            const id = b.resourceId ?? w.resourceId;
            if (id === null || b.from === undefined || b.seconds <= 0)
                continue;
            own.set(id, [
                ...(own.get(id) ?? []),
                { from: b.from, until: b.from + b.seconds },
            ]);
        }
        for (const [id, list] of own)
            own.set(id, joined(list));
        return own;
    };
    /** Its places with the seconds each still needs, and how long it all is. */
    const needs = new Map();
    const placesOf = (w) => {
        const known = needs.get(w.id);
        if (known)
            return known;
        const own = bookedOf(w);
        const all = [
            { resourceId: w.resourceId, of: w.of ?? null, needed: w.needed },
            ...(w.also ?? []),
        ].flatMap((p, at) => {
            const seconds = p.needed ?? w.needed;
            // A place with nobody chosen counts only where the plan may choose, and
            // a further one only where its own hours say that it is needed.
            const open = p.resourceId === null &&
                (p.of === null || (at > 0 && p.needed === null));
            return seconds > 0 && (at === 0 || !open) ? [{ ...p, at, seconds }] : [];
        });
        const by = host.clockedBy(w);
        const clocked = all.filter((p) => by === 'all' ? true : by === 'also' ? p.at > 0 : p.at === 0);
        const done = progress(w.done, (clocked.length ? clocked : all.slice(0, 1)).map((p) => p.seconds));
        const names = all.flatMap((p) => (p.resourceId ? [p.resourceId] : []));
        // Whom the work itself booked is the one it means.
        const taken = new Set(names);
        const places = all.map((p) => {
            let named = p.resourceId;
            if (named === null) {
                named = p.of.find((id) => own.has(id) && !taken.has(id)) ?? null;
                if (named !== null)
                    taken.add(named);
            }
            return {
                at: p.at,
                named,
                of: [],
                length: Math.max(0, p.seconds - done),
            };
        });
        const result = places.map((p, n) => p.named === null
            ? { ...p, of: all[n].of.filter((id) => usable(id) && !taken.has(id)) }
            : p);
        needs.set(w.id, result);
        return result;
    };
    const openPlaces = (w) => placesOf(w).filter((p) => p.length > 0);
    const remaining = (w) => Math.max(0, ...placesOf(w).map((p) => p.length));
    /** Each open place to somebody of its own, or null: Kuhn's matching. */
    const matched = (places) => {
        const holder = new Map();
        const give = (n, seen) => places[n].some((id) => {
            count();
            if (seen.has(id))
                return false;
            seen.add(id);
            const other = holder.get(id);
            if (other !== undefined && !give(other, seen))
                return false;
            holder.set(id, n);
            return true;
        });
        places.forEach((_, n) => give(n, new Set()));
        const out = places.map(() => null);
        for (const [id, n] of holder)
            out[n] = id;
        return out;
    };
    /** How often each machine or person is named in one piece of work. */
    const times = (chosen, id, at) => chosen.filter((c) => c.id === id && c.place.length > at).length;
    /** Goes on from `t` while all it still needs are free together. */
    const runFrom = (chosen, roomOf, t, whole) => {
        const ends = [...new Set(chosen.map((c) => c.place.length))].sort((a, b) => a - b);
        const run = [];
        let [at, done] = [t, 0];
        let [day, today] = [dayAt(t), 0];
        for (const end of ends) {
            const ids = [
                ...new Set(chosen.filter((c) => c.place.length > done).map((c) => c.id)),
            ];
            const need = ids.map((id) => [roomOf(id), times(chosen, id, done)]);
            while (done < end) {
                let until = Infinity;
                let moved = at;
                for (const [room, places] of need) {
                    const stop = room.until(at, places, today);
                    if (stop !== null) {
                        until = Math.min(until, stop);
                        continue;
                    }
                    const next = room.next(at, places, today);
                    if (next === null)
                        return null;
                    moved = Math.max(moved, next);
                }
                if (moved > at) {
                    // It begins at `t` or not at all, and `whole` has no break.
                    if (!run.length || whole)
                        return null;
                    at = moved;
                    if (dayAt(at) !== day)
                        [day, today] = [dayAt(at), 0];
                    continue;
                }
                const stop = Math.min(until, at + end - done);
                run.push({ from: at, until: stop });
                done += stop - at;
                today += stop - at;
                at = stop;
                if (dayAt(at) !== day)
                    [day, today] = [dayAt(at), 0];
            }
        }
        return joined(run);
    };
    /** Everybody the work needs from exactly `t` on, or null. */
    const startAt = (places, t, whole, roomOf = (id) => free.get(id)) => {
        const ready = (id, seconds, n = 1) => {
            const until = roomOf(id).until(t, n);
            return until !== null && (!whole || until >= t + seconds);
        };
        let chosen = places.flatMap((place) => place.named === null ? [] : [{ place, id: place.named }]);
        if (!chosen.every((c) => ready(c.id, c.place.length, times(chosen, c.id, 0))))
            return null;
        // The longest first: whoever can stay longest is not given a short part.
        const open = places
            .filter((p) => p.named === null)
            .sort((a, b) => b.length - a.length || a.at - b.at);
        let able = open.map((p) => p.of.filter((id) => ready(id, p.length)));
        if (matched(able).includes(null))
            return null;
        for (const [n, place] of open.entries()) {
            let best = null;
            for (const id of able[n]) {
                // Only one who leaves enough people for the places after this one.
                const rest = able
                    .slice(n + 1)
                    .map((list) => list.filter((x) => x !== id));
                if (matched(rest).includes(null))
                    continue;
                const run = runFrom([...chosen, { place, id }], roomOf, t, whole);
                const end = run?.at(-1)?.until;
                if (end !== undefined && (!best || end < best.end))
                    best = { id, end };
                // Nobody can be ready before the work alone is long.
                if (best && best.end === t + place.length && chosen.length === 0)
                    break;
            }
            if (!best)
                return null;
            const { id } = best;
            chosen = [...chosen, { place, id }];
            able = able.map((list) => list.filter((x) => x !== id));
        }
        const run = runFrom(chosen, roomOf, t, whole);
        return run && { start: t, chosen, run };
    };
    const take = (id, stretches) => {
        if (stretches.length)
            free.set(id, free.get(id).without(stretches));
    };
    const reserve = (found) => {
        for (const one of found.chosen)
            take(one.id, timeOf(one, found.run));
    };
    const daysOf = (stretches) => {
        const days = new Map();
        for (const s of stretches)
            for (let from = s.from; from < s.until;) {
                const at = dayAt(from);
                const until = Math.min(s.until, midnights[at + 1] ?? Infinity);
                days.set(at, (days.get(at) ?? 0) + until - from);
                from = until > from ? until : s.until;
            }
        return [...days]
            .map(([at, seconds]) => ({ at, seconds }))
            .sort((a, b) => a.at - b.at);
    };
    const report = (w, found, more, moment) => {
        const first = found.chosen.find((c) => c.place.at === 0);
        const mainId = first?.id ?? w.resourceId ?? found.chosen[0].id;
        const mainTime = first ? timeOf(first, found.run) : [];
        const own = bookedOf(w);
        /** The part of a place's time that is the work's own booking of it. */
        const mine = (id, time) => daysOf(outside(time, outside(time, own.get(id) ?? [])));
        const wasNamed = (at) => at === 0 ? w.resourceId !== null : w.also[at - 1].resourceId !== null;
        const ends = joined(found.run).at(-1).until;
        host.finish(w, {
            resourceId: mainId,
            days: daysOf(mainTime),
            first: dayAt(found.start),
            last: dayAt(ends - 1),
            booked: mine(mainId, mainTime),
            promised: more.booked?.length ? dayAt(found.start) : null,
            remaining: remaining(w),
            places: {
                starts: found.start,
                ends,
                chosen: !wasNamed(0),
                also: found.chosen
                    .filter((c) => c !== first)
                    .sort((a, b) => a.place.at - b.place.at)
                    .map((c) => ({
                    resourceId: c.id,
                    chosen: !wasNamed(c.place.at),
                    days: daysOf(timeOf(c, found.run)),
                    booked: mine(c.id, timeOf(c, found.run)),
                })),
                waited: more.waited ?? false,
                heldBy: more.heldBy ?? [],
                missing: more.missing ?? [],
                short: more.short ?? 0,
            },
        }, moment);
    };
    const held = new Map();
    const holdBooked = (w) => {
        const known = held.get(w.id);
        if (known !== undefined)
            return known;
        const own = bookedOf(w);
        const places = openPlaces(w);
        const leading = places.find((p) => p.named !== null && own.has(p.named));
        let result = null;
        if (leading) {
            const booked = firstOf(own.get(leading.named), remaining(w));
            const during = (id, place) => free
                .get(id)
                .covers(outside(firstOf(booked, place.length), own.get(id) ?? []));
            const chosen = [];
            const missing = [];
            for (const place of places) {
                if (place.named === null)
                    continue;
                if (place === leading ||
                    (during(place.named, place) &&
                        !chosen.some((c) => c.id === place.named)))
                    chosen.push({ place, id: place.named });
                else
                    missing.push(place);
            }
            const open = places.filter((p) => p.named === null);
            const got = matched(open.map((p) => p.of.filter((id) => during(id, p))));
            open.forEach((place, n) => {
                if (got[n])
                    chosen.push({ place, id: got[n] });
                else
                    missing.push(place);
            });
            for (const { id, place } of chosen)
                take(id, outside(firstOf(booked, place.length), own.get(id) ?? []));
            result = { booked, chosen, missing };
        }
        held.set(w.id, result);
        return result;
    };
    const placeBooked = (w, floor) => {
        const h = holdBooked(w);
        const start = h.booked[0].from;
        const done = length(h.booked);
        const own = bookedOf(w);
        // Behind the beginning of its booking the work needs all its places again:
        // the rest of those who were there, and all the hours of whoever was not.
        const there = h.chosen.map((c) => ({
            ...c,
            time: firstOf(h.booked, c.place.length),
        }));
        const names = new Set(h.chosen.map((c) => c.id));
        const open = [
            ...h.chosen.map((c) => ({
                ...c.place,
                named: c.id,
                length: c.place.length - done,
            })),
            ...h.missing.map((p) => ({
                ...p,
                of: p.of.filter((id) => !names.has(id)),
            })),
        ].filter((p) => p.length > 0);
        let rest = null;
        if (open.length) {
            const roomOf = (id) => free.get(id).with(outside(own.get(id) ?? [], h.booked));
            rest = firstStart(open, Math.max(start, floor), false, roomOf);
            if (!rest) {
                host.refuse(w.id, open.length > 1 ? 'placesNever' : 'noRoom');
                return;
            }
        }
        const chosen = [
            ...there.map((c) => {
                const later = rest?.chosen.find((x) => x.place.at === c.place.at);
                return later
                    ? { ...c, time: [...c.time, ...timeOf(later, rest.run)] }
                    : c;
            }),
            ...(rest?.chosen ?? [])
                .filter((x) => !there.some((c) => c.place.at === x.place.at))
                .map((x) => ({ ...x, time: timeOf(x, rest.run) })),
        ];
        for (const c of rest?.chosen ?? [])
            take(c.id, outside(timeOf(c, rest.run), own.get(c.id) ?? []));
        report(w, { start, chosen, run: [...h.booked, ...(rest?.run ?? [])] }, {
            booked: h.booked,
            missing: h.missing.flatMap((p) => (p.named === null ? [] : [p.named])),
            short: h.missing.filter((p) => p.named === null).length,
        }, null);
    };
    /** Why the work cannot be placed at all, whatever the time. */
    function refusalOf(w) {
        if (w.needed === null)
            return 'noHours';
        if (w.resourceId === null && !w.of)
            return 'noResource';
        const places = openPlaces(w);
        for (const { named } of places) {
            if (named === null)
                continue;
            if (!host.resources.has(named))
                return 'noResource';
            if (!usable(named))
                return 'resourceDown';
        }
        const names = places.flatMap((p) => (p.named ? [p.named] : []));
        if (names.some((id) => names.filter((x) => x === id).length > host.resources.get(id).atOnce))
            return 'sameTwice';
        return matched(places.filter((p) => p.named === null).map((p) => p.of)).includes(null)
            ? 'nobodyCan'
            : null;
    }
    /** The first moment from `t` at which one of these alone could begin. */
    const alone = (place, whole, t, roomOf = (id) => free.get(id)) => {
        let best = null;
        for (const id of place.named === null ? place.of : [place.named]) {
            const room = roomOf(id);
            let at = room.next(t);
            while (at !== null && whole && room.until(at) < at + place.length) {
                const later = room.change(at);
                at = later === null ? null : room.next(later);
            }
            if (at !== null && (best === null || at < best))
                best = at;
        }
        return best;
    };
    /** The next moment after `t` at which any of these has more free time. */
    const nextChange = (rooms, t) => {
        let next = null;
        for (const room of rooms) {
            const change = room.change(t);
            if (change !== null && (next === null || change < next))
                next = change;
        }
        return next;
    };
    const whoOf = (places) => [
        ...new Set(places.flatMap((p) => (p.named === null ? p.of : [p.named]))),
    ];
    /** The first moment from `t` at which all of these places begin together. */
    const firstStart = (places, from, whole, roomOf) => {
        const rooms = new Map(whoOf(places).map((id) => [id, roomOf(id)]));
        const room = (id) => rooms.get(id);
        for (let t = from; t !== null;) {
            const soonest = places.map((p) => alone(p, whole, t, room));
            if (soonest.includes(null))
                return null;
            const sure = Math.max(...soonest.map((x) => x));
            if (sure > t) {
                t = sure;
                continue;
            }
            const found = startAt(places, t, whole, room);
            if (found)
                return found;
            t = nextChange([...rooms.values()], t);
        }
        return null;
    };
    /** Work that begins at one moment: one piece, or several that go together. */
    const place = (all) => {
        const idle = all.filter((w) => remaining(w) === 0);
        const booked = all.filter((w) => !idle.includes(w) && holdBooked(w));
        const open = all.filter((w) => !idle.includes(w) && !booked.includes(w));
        const ids = all.map((w) => w.id);
        for (const w of idle)
            host.finish(w, {
                resourceId: w.resourceId ?? '',
                days: [],
                first: -1,
                last: -1,
                booked: [],
                promised: null,
                remaining: 0,
                places: null,
            }, null);
        for (const w of booked)
            placeBooked(w, Math.max(...host.floorsOf([w], []).map((f) => f.t)));
        if (host.holdBack(ids) || !open.length)
            return;
        const floor = Math.max(...host.floorsOf(open, booked).map((f) => f.t));
        const involved = whoOf(open.flatMap(openPlaces));
        const whole = (w) => w.whole === true;
        // Said afterwards: who of them could not begin as soon as the others.
        const waits = open.map((w) => openPlaces(w).map((p) => ({ p, t: alone(p, whole(w), floor) })));
        const known = waits.flat();
        const owners = open.flatMap((w, n) => waits[n].map(() => w));
        /** No start is possible before everybody was free once. */
        let t = known.some((x) => x.t === null)
            ? null
            : Math.max(...known.map((x) => x.t));
        let found = [];
        while (t !== null) {
            // Nothing is tried before each place alone has somebody.
            const from = t;
            const soonest = known.map(({ p }, n) => alone(p, whole(owners[n]), from));
            if (soonest.includes(null)) {
                t = null;
                break;
            }
            const sure = Math.max(...soonest.map((x) => x));
            if (sure > from) {
                t = sure;
                continue;
            }
            const before = free;
            free = new Map(free);
            found = [];
            for (const w of open) {
                const one = startAt(openPlaces(w), t, whole(w));
                if (!one)
                    break;
                reserve(one);
                found.push(one);
            }
            if (found.length === open.length)
                break;
            free = before;
            t = nextChange(involved.map((id) => free.get(id)), t);
        }
        if (t === null) {
            for (const w of open)
                host.refuse(w.id, open.length > 1
                    ? 'togetherNever'
                    : w.whole === true
                        ? 'noWholeShift'
                        : openPlaces(w).length > 1
                            ? 'placesNever'
                            : 'noRoom', open.length > 1 ? ids.filter((id) => id !== w.id) : undefined);
            host.holdBack(ids);
            return;
        }
        const last = Math.max(...known.map((x) => x.t));
        const early = Math.min(...known.map((x) => x.t));
        const slow = open.filter((_, n) => waits[n].some((x) => (t > last ? true : x.t === last)));
        open.forEach((w, n) => {
            const one = found[n];
            const waited = one.chosen.length > 1 && t > early;
            const heldBy = waited && t === last
                ? one.chosen.flatMap(({ place: p, id }) => waits[n].find((x) => x.p === p).t === last ? [id] : [])
                : [];
            report(w, one, { waited, heldBy }, { t: t, slow: slow.map((x) => x.id) });
        });
    };
    return { refusalOf, place, holdBooked, steps: () => steps };
}
