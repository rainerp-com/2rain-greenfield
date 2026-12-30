"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-450 (estimate 294 s)
/**
 * SERVICE-DUE-1: generated histories of a meter with several readings a day,
 * new meters, slips of the pen, reasons, corrections and removals, told to the
 * application in order or late. After each step the use it shows is compared
 * with a model that knows the true moment of every reading: it is right, or it
 * is not known, or the reading was refused; never a wrong figure.
 *
 * A second test holds notes stored before the block was there and first figures
 * on the plan line, and does what the refusals and the page say, to the end.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const due_fixture_js_1 = require("../helpers/due-fixture.js");
const due_histories_js_1 = require("../helpers/due-histories.js");
const due_world_js_1 = require("../helpers/due-world.js");
/** Machines with a history of nine readings each. */
const HISTORIES = 40;
(0, node_test_1.default)('histories of a meter, told by people', { timeout: 900_000 }, async (t) => {
    await (0, due_world_js_1.withDueWorld)('due-histories', async (w) => {
        const { today } = w;
        const seen = { right: 0, unknown: 0, unseen: 0, refused: 0 };
        const one = async (seed) => {
            const { first, told, inOrder } = (0, due_histories_js_1.history)(seed, today);
            const any = (0, due_histories_js_1.seeded)(seed * 7919);
            const m = await w.add('machine', { name: `History ${String(seed)}` });
            const p = await w.add('plan', {
                every_hours: '250',
                last_done: (0, due_world_js_1.plusDays)(today, -60),
                last_hours: String(first),
            }, { machine: m.recordId });
            const stored = new Map();
            const log = [];
            /** Tells one thing; a refusal in words leaves everything as it was. */
            const tell = async (what, act) => {
                const refused = await act().then(() => null, (error) => {
                    if (error.code !== 'MODULE_METER_READING_REFUSED')
                        throw error;
                    return error.message;
                });
                log.push(`${what}${refused === null ? '' : ` REFUSED ${refused}`}`);
                if (refused !== null)
                    seen.refused += 1;
                const use = (0, due_histories_js_1.trueUse)(first, [...stored.keys()]);
                const [row] = (await w.list({ record: { entityId: due_fixture_js_1.DUE.plan, id: p.recordId } })).rows;
                strict_1.default.ok(row);
                if (row.use?.used == null)
                    seen.unknown += stored.size ? 1 : 0;
                else if (use === null)
                    seen.unseen += 1;
                else {
                    strict_1.default.equal(row.use.used, String(use), `a wrong figure, seed ${String(seed)}:\n${log.join('\n')}`);
                    seen.right += 1;
                }
                return refused;
            };
            for (const x of told) {
                const type = x.job ? 'job' : 'reading';
                const begins = x.meter > 0 && ![...stored.keys()].some((s) => s.meter === x.meter);
                // Told late, a meter whose first reading was refused stays untold:
                // nobody marks a later one as its first.
                if (begins && !inOrder && !x.begins)
                    continue;
                const write = async (reason) => {
                    let record = await w.add(type, {
                        [x.job ? 'done_on' : 'read_on']: x.day,
                        hours: String(x.typed),
                        ...(begins && { new_meter: true }),
                        ...(reason && { reason }),
                    }, {
                        machine: m.recordId,
                        ...(x.job && { plan: p.recordId }),
                    });
                    if (x.job) {
                        record = await w.press('custom_job_action_start', record);
                        record = await w.press('custom_job_action_finish', record);
                    }
                    stored.set(x, { type, record });
                };
                const words = `${String(x.at)}: ${type} ${x.day} meter ${String(x.meter)} ${String(x.typed)}${x.typed === x.truth ? '' : ` (really ${String(x.truth)})`}${begins ? ' new' : ''}`;
                const refused = await tell(words, () => write());
                // A person says why only when that is so: the one before it on this
                // meter was typed too high.
                const last = [...stored.keys()]
                    .filter((s) => s.at < x.at && s.meter === x.meter)
                    .sort((a, b) => b.at - a.at)[0];
                if (refused?.includes('Say why') && last && last.typed > x.typed)
                    await tell(`${words} with a reason`, () => write('Typed wrong'));
                const chance = any(6);
                const known = [...stored];
                const [some, at] = known[any(Math.max(1, known.length))] ?? [];
                if (!some || !at)
                    continue;
                if (chance === 0 && some.typed !== some.truth)
                    await tell(`${String(some.at)} corrected`, async () => {
                        at.record = await w.edit(at.type, at.record, {
                            hours: String(some.truth),
                        });
                        some.typed = some.truth;
                    });
                else if (chance === 1 &&
                    // Nobody takes away the reading that says the meter is new
                    // while others of that meter stand, or are told later.
                    (some.meter === 0 ||
                        (inOrder &&
                            !known.some(([s]) => s !== some && s.meter === some.meter))))
                    await tell(`${String(some.at)} taken away`, async () => {
                        await w.press(`custom_${at.type}_archive`, at.record);
                        stored.delete(some);
                    });
            }
        };
        // Machines share nothing, so four are told at a time.
        let next = 1;
        await Promise.all(Array.from({ length: 4 }, async () => {
            while (next <= HISTORIES)
                await one(next++);
        }));
        t.diagnostic(JSON.stringify(seen));
        strict_1.default.ok(seen.right > 2 * seen.unknown && seen.right > HISTORIES * 4, `too little was told to prove anything: ${JSON.stringify(seen)}`);
    });
});
/** Machines with eight notes each, part of them older than the block. */
const OLDER = 48;
(0, node_test_1.default)('histories with older notes and a first figure, by the words of the page', { timeout: 900_000 }, async (t) => {
    await (0, due_world_js_1.withDueWorld)('due-older-histories', async (w) => {
        const { today } = w;
        const { table, column } = await w.tables();
        const seen = {
            right: 0,
            unknown: 0,
            unseen: 0,
            twice: 0,
            firstFigureAsked: 0,
            firstFigureShown: 0,
            ended: 0,
            endedKnown: 0,
        };
        const one = async (seed) => {
            const { notes, lineLast } = (0, due_histories_js_1.olderHistory)(seed, today);
            const start = notes.find((n) => n.start);
            const m = await w.add('machine', { name: `Older ${String(seed)}` });
            // Written first or, on a machine long in use, after its readings.
            let p = await w.add('plan', { every_hours: '250' }, { machine: m.recordId });
            const stored = new Map();
            const log = [];
            const fillIn = async () => {
                p = await w.edit('plan', p, {
                    last_done: start.day,
                    last_hours: String(start.value),
                });
                stored.set(start, null);
                log.push(`plan line ${start.day} meter ${String(start.meter)} ${String(start.value)}`);
            };
            const write = async (n, more = {}) => {
                const type = n.job ? 'job' : 'reading';
                let record = await w.add(type, {
                    [n.job ? 'done_on' : 'read_on']: n.day,
                    hours: String(n.value),
                    ...more,
                }, { machine: m.recordId, ...(n.job && { plan: p.recordId }) });
                if (n.job) {
                    record = await w.press('custom_job_action_start', record);
                    record = await w.press('custom_job_action_finish', record);
                }
                stored.set(n, { type, record });
            };
            /** The words of a refusal, or null when it was stored. */
            const tell = async (what, act) => {
                const words = await act().then(() => null, (error) => {
                    if (error.code !== 'MODULE_METER_READING_REFUSED')
                        throw error;
                    return error.message;
                });
                log.push(`${what}${words === null ? '' : ` REFUSED ${words}`}`);
                return words;
            };
            /** The first figure told as a reading: what both sentences ask for. */
            const tellFirst = async () => {
                const as = { ...start, start: false, old: false, marked: true };
                const words = await tell('the first figure as a new meter', () => write(as, { new_meter: true }));
                strict_1.default.equal(words, null, log.join('\n'));
            };
            const look = async () => {
                const [row] = (await w.list({ record: { entityId: due_fixture_js_1.DUE.plan, id: p.recordId } })).rows;
                strict_1.default.ok(row);
                const use = stored.has(start)
                    ? (0, due_histories_js_1.trueUseSince)([...stored.keys()])
                    : null;
                if (row.use?.used == null)
                    seen.unknown += 1;
                // One change said twice: the page says so and names both days.
                else if (row.newMeterTwice)
                    seen.twice += 1;
                else if (use === null)
                    seen.unseen += 1;
                else {
                    strict_1.default.equal(row.use.used, String(use), `a wrong figure, seed ${String(seed)}:\n${log.join('\n')}`);
                    seen.right += 1;
                }
                return row;
            };
            if (!lineLast)
                await fillIn();
            for (const n of notes) {
                if (n.start)
                    continue;
                const words = `${n.old ? 'older ' : ''}${n.job ? 'job' : 'reading'} ${n.day} meter ${String(n.meter)} ${String(n.value)}`;
                if (n.old) {
                    // A reason nobody gave is taken off again.
                    await write(n, { reason: 'x' });
                    const entity = n.job ? due_fixture_js_1.DUE.job : due_fixture_js_1.DUE.reading;
                    await w.admin.query(`UPDATE ${table(entity)} SET "${column(entity, due_fixture_js_1.DUE.field(`${n.job ? 'job' : 'reading'}_reason`))}" = NULL WHERE record_id = $1`, [stored.get(n).record.recordId]);
                    log.push(words);
                }
                else {
                    let refused = await tell(words, () => write(n));
                    if (refused?.includes('First add a record in')) {
                        seen.firstFigureAsked += 1;
                        await tellFirst();
                        refused = await tell(words, () => write(n));
                    }
                    if (refused?.includes('first reading of a new meter')) {
                        n.marked = true;
                        refused = await tell(`${words} new`, () => write(n, { new_meter: true }));
                    }
                    strict_1.default.equal(refused, null, log.join('\n'));
                }
                await look();
            }
            if (lineLast)
                await fillIn();
            // What the page says is done, as long as it is true of this machine.
            for (let step = 0; step < 12; step += 1) {
                const row = await look();
                const line = [...stored.keys()].sort((a, b) => a.day.localeCompare(b.day));
                const readingOf = (day) => line.find((n) => !n.start && n.day === day);
                const mark = async (n, on) => {
                    const kept = stored.get(n);
                    const refused = await tell(`${n.day} ${on ? 'marked' : 'no longer marked'} new`, async () => {
                        kept.record = await w.edit(kept.type, kept.record, {
                            new_meter: on,
                        });
                        n.marked = on;
                    });
                    return refused;
                };
                const twice = row.newMeterTwice;
                if (twice) {
                    const again = readingOf(twice.again);
                    if (again.meter !== readingOf(twice.first).meter)
                        break;
                    strict_1.default.equal(await mark(again, false), null, log.join('\n'));
                }
                else if (row.gap === 'startLower') {
                    seen.firstFigureShown += 1;
                    await tellFirst();
                }
                else if (row.gap === 'lowerUnexplained') {
                    const low = readingOf(row.gapAt?.day);
                    const refused = await mark(low, true);
                    if (refused?.includes('First add a record in')) {
                        seen.firstFigureAsked += 1;
                        await tellFirst();
                    }
                    else
                        strict_1.default.equal(refused, null, log.join('\n'));
                }
                else {
                    seen.ended += 1;
                    if (row.use?.used != null)
                        seen.endedKnown += 1;
                    break;
                }
            }
        };
        let next = 1;
        await Promise.all(Array.from({ length: 4 }, async () => {
            while (next <= OLDER)
                await one(next++);
        }));
        t.diagnostic(JSON.stringify(seen));
        strict_1.default.ok(seen.right > OLDER * 2 &&
            seen.firstFigureAsked > 2 &&
            seen.firstFigureShown > 5 &&
            seen.endedKnown > OLDER / 2, `too little was told to prove anything: ${JSON.stringify(seen)}`);
    });
});
