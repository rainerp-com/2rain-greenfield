"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HAS-NOW-1: what stops a record from finishing, decided from the release
 * alone: only what a person can still give back. And the page's own words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const has_now_words_js_1 = require("../../packages/canonical-model/src/has-now-words.js");
const record_finish_js_1 = require("../../packages/postgres-provider/src/record-finish.js");
const record_hold_js_1 = require("../../packages/canonical-model/src/record-hold.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const [HIRE, UNIT, LINK] = ['x:entity.hire', 'x:entity.unit', 'x:relation.u'];
const move = (id, entity, from, to, more = {}) => ({
    operationId: `x:operation.${id}`,
    label: id,
    lifecycle: 'active',
    effect: {
        kind: 'transitionStateEffect',
        entity: { targetId: entity },
        stateFieldId: `${entity}.state`,
        fromStateId: from,
        toStateId: to,
        ...more,
    },
});
const step = (operation, keeps, link = LINK) => ({
    linkedSteps: [
        {
            stepId: 's',
            relationId: link,
            operationKind: 'move',
            operationId: `x:operation.${operation}`,
            targetEntityId: UNIT,
            ...(keeps ? { keeps } : {}),
        },
    ],
});
const engineEffect = (targetId) => ({
    kind: 'registeredCapabilityEffect',
    capability: { targetId },
});
const role = (operation, more = {}) => ({
    operationId: `x:operation.role_${operation}`,
    lifecycle: 'active',
    effect: engineEffect('northstar.booking:capability.commitments'),
    booking: {
        ownerEntity: HIRE,
        resourceEntity: UNIT,
        slotId: 'loader',
        operation,
        resourceBlocks: { fieldId: `${UNIT}.state`, values: ['out'] },
    },
    ...more,
});
const clockOut = {
    operationId: 'x:operation.clock_out',
    lifecycle: 'active',
    effect: engineEffect('northstar.time:capability.entries'),
    timeClock: { entityId: HIRE, blockId: 'block', operation: 'clockOut' },
};
const design = (...more) => [
    move('Hand out', UNIT, 'in', 'out'),
    move('Take back', UNIT, 'out', 'in'),
    move('Start', HIRE, 'open', 'hire', step('Hand out')),
    move('Drop', HIRE, 'hire', 'dropped'),
    ...more,
];
const END = move('End', HIRE, 'hire', 'closed', step('Take back'));
const has = (source, more = {}) => ({
    source,
    by: source === 'clock' ? 'block' : 'loader',
    holder: { entityId: HIRE, recordId: 'h' },
    held: { entityId: UNIT, recordId: 'u' },
    since: '2026-12-22T15:00:00Z',
    part: false,
    canEnd: true,
    forgotten: false,
    ...(source === 'step' ? { relationId: LINK } : {}),
    ...more,
});
const ask = (catalog, label, all) => {
    const writer = catalog.find((one) => one.label === label);
    const { effect } = writer;
    const still = (0, record_finish_js_1.mustGiveBack)(catalog, {
        entityId: effect.entity.targetId,
        stateFieldId: effect.stateFieldId,
        fromStateId: effect.fromStateId,
        toStateId: effect.toStateId,
        recordId: 'h',
    }, writer, all);
    return [
        still.bookings.length,
        still.clocks.length,
        (still.steps?.press ?? []).map((one) => one.replace('x:operation.', '')),
    ];
};
(0, node_test_1.default)('a move finishes a record where no action leads on, of whatever kind', () => {
    const edge = (toStateId) => ({
        entityId: HIRE,
        stateFieldId: `${HIRE}.state`,
        fromStateId: 'open',
        toStateId,
    });
    strict_1.default.equal((0, record_finish_js_1.finishes)(design(END), edge('hire')), false);
    strict_1.default.equal((0, record_finish_js_1.finishes)(design(END), edge('closed')), true);
    const reopened = design(END, move('Reopen', HIRE, 'closed', 'open'));
    strict_1.default.equal((0, record_finish_js_1.finishes)(reopened, edge('closed')), false);
    const retired = {
        ...move('Reopen', HIRE, 'closed', 'open'),
        lifecycle: 'retired',
    };
    strict_1.default.equal((0, record_finish_js_1.finishes)(design(END, retired), edge('closed')), true);
});
(0, node_test_1.default)('what an engine does next is read from the binding it runs: a bill can be issued and settled', () => {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemCustomized)();
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
    strict_1.default.ok(compiled.status === 'compiled');
    const catalog = compiled.bundle.artifacts
        .map(({ canonicalBytes }) => JSON.parse(new TextDecoder().decode(canonicalBytes)))
        .find(({ kind }) => kind === 'operationCatalogPayload').operations;
    const edge = (from, to) => ({
        entityId: open_item_fixture_js_1.NOTE,
        stateFieldId: 'northstar.app:derived_state_field.machine.custom_fee_note',
        fromStateId: `northstar.app:state.custom_fee_note_${from}`,
        toStateId: `northstar.app:state.custom_fee_note_${to}`,
    });
    strict_1.default.equal((0, record_finish_js_1.finishes)(catalog, edge('draft', 'open')), false, 'issuing a bill reads as the end of the record');
    strict_1.default.equal((0, record_finish_js_1.finishes)(catalog, edge('open', 'partially_settled')), false);
    strict_1.default.equal((0, record_finish_js_1.finishes)(catalog, edge('open', 'settled')), false);
    strict_1.default.equal((0, record_finish_js_1.finishes)(catalog, edge('open', 'void')), true);
});
(0, node_test_1.default)('an engine of which nobody says what it moves leads on: a miss, not a lock-out', () => {
    const edge = {
        entityId: HIRE,
        stateFieldId: `${HIRE}.state`,
        fromStateId: 'hire',
        toStateId: 'closed',
    };
    const engine = (entityId, targetId = 'x:capability.new') => ({
        operationId: 'x:operation.engine',
        lifecycle: 'active',
        effect: engineEffect(targetId),
        about: { entityId },
    });
    strict_1.default.equal((0, record_finish_js_1.finishes)(design(END, engine(HIRE)), edge), false);
    strict_1.default.equal((0, record_finish_js_1.finishes)(design(END, engine(UNIT)), edge), true);
    // One that is known to move nothing does not lead on.
    const known = engine(HIRE, 'northstar.booking:capability.commitments');
    strict_1.default.equal((0, record_finish_js_1.finishes)(design(END, known), edge), true);
});
const SECOND = 'x:relation.second';
const both = [
    has('step', { by: 'x:operation.Start' }),
    has('step', { by: 'x:operation.Add', relationId: SECOND }),
];
const two = (...more) => design(role('hold'), move('Add', HIRE, 'hire', 'both', step('Hand out', undefined, SECOND)), ...more);
(0, node_test_1.default)('an action is named as the way back only where it can be pressed and leads to the end', () => {
    // The review's: two ends, each of which gives back one of two units.
    const ends = two(move('End one', HIRE, 'both', 'closed', step('Take back')), move('End two', HIRE, 'both', 'closed', step('Take back', undefined, SECOND)), move('Leave', HIRE, 'both', 'dropped'));
    for (const label of ['End one', 'End two', 'Leave'])
        strict_1.default.deepEqual(ask(ends, label, both), [0, 0, []], 'two ends of a record name each other for ever');
    // One after the other: both are named, in their order, and nothing after.
    const queue = two(move('Back', HIRE, 'both', 'one', step('Take back', undefined, SECOND)), move('Look', HIRE, 'one', 'looked'), move('End', HIRE, 'looked', 'done', step('Take back')), move('File', HIRE, 'done', 'closed'), move('Leave', HIRE, 'both', 'dropped'));
    strict_1.default.deepEqual(ask(queue, 'Leave', both), [0, 0, ['Back', 'Look', 'End']]);
    // The first unit is archived: no step can read it, so only the other counts.
    const archived = [{ ...both[0], canEnd: false }, both[1]];
    strict_1.default.deepEqual(ask(queue, 'Leave', archived), [0, 0, []]);
    strict_1.default.deepEqual(ask(design(END, role('hold')), 'Drop', [has('step', { canEnd: false })]), [0, 0, []], 'a record is told to give back a unit no action can read');
});
/** Small designs at random, walked on a plain account of what is out. */
(0, node_test_1.default)('from every stage of any design the sentence can be followed to the end of the record', () => {
    let seed = 20261223;
    const random = (below) => {
        seed = (seed * 48271) % 2147483647;
        return Math.floor((seed / 2147483647) * below);
    };
    const LINKS = [LINK, SECOND, 'x:relation.third'];
    let refusals = 0;
    let long = 0;
    for (let round = 0; round < 1500; round += 1) {
        const stages = 2 + random(4);
        const moves = Array.from({ length: 2 + random(7) }, (_, n) => ({
            label: `M${String(n)}`,
            from: random(stages),
            to: random(stages),
            link: random(LINKS.length + 1),
            takes: random(3) === 0,
            cancels: random(8) === 0,
        })).filter((one) => one.from !== one.to);
        const catalog = [
            move('Hand out', UNIT, 'in', 'out'),
            move('Take back', UNIT, 'out', 'in'),
            role('hold'),
            ...moves.map((one) => move(one.label, HIRE, String(one.from), String(one.to), {
                ...(LINKS[one.link]
                    ? step(one.takes ? 'Hand out' : 'Take back', undefined, LINKS[one.link])
                    : {}),
                ...(one.cancels ? { cancels: true } : {}),
            })),
        ];
        const archived = random(4) === 0 ? LINKS[0] : undefined;
        const end = (stage) => !moves.some(({ from }) => from === stage);
        const now = (out) => out.map((relationId) => has('step', { relationId, canEnd: relationId !== archived }));
        /** What pressing it leaves out, or null where its own step refuses. */
        const after = (one, out) => {
            const link = LINKS[one.link];
            if (link === undefined)
                return out;
            if (link === archived)
                return null;
            // One it has already it goes on having (`stepOutcome`, `goesOn`).
            if (one.takes)
                return out.includes(link) ? out : [...out, link];
            return out.filter((known) => known !== link);
        };
        const refused = (one, out) => end(one.to) ? ask(catalog, one.label, now(out))[2] : [];
        for (let stage = 0; stage < stages; stage += 1)
            for (let mask = 0; mask < 8; mask += 1) {
                const out = LINKS.filter((_, n) => mask & (1 << n));
                for (const last of moves.filter((one) => one.from === stage && after(one, out) !== null)) {
                    const press = refused(last, out);
                    if (!press.length)
                        continue;
                    refusals += 1;
                    if (press.length > 1)
                        long += 1;
                    let [at, left] = [stage, out];
                    for (const label of press) {
                        const one = moves.find((move) => move.label === label);
                        const said = `${label} of ${JSON.stringify({ moves, stage, out, archived })}`;
                        strict_1.default.equal(one.from, at, `cannot be pressed there: ${said}`);
                        strict_1.default.equal(one.cancels, false, `cancels the record: ${said}`);
                        strict_1.default.deepEqual(refused(one, left), [], `refused itself: ${said}`);
                        const next = after(one, left);
                        strict_1.default.ok(next, `its step cannot be done: ${said}`);
                        [at, left] = [one.to, next];
                    }
                    strict_1.default.ok(left.length < out.length, 'nothing came back');
                    // And on from there the record comes to an end that is not refused.
                    const seen = new Set();
                    const walk = [[at, left]];
                    let ended = false;
                    for (const [here, still] of walk) {
                        if (end(here))
                            ended = true;
                        for (const one of moves.filter(({ from }) => from === here)) {
                            // A step on a record it does not have may be stopped by that
                            // one; then it is the owner's own rule, in its own words.
                            const other = LINKS[one.link];
                            const next = other !== undefined &&
                                other === archived &&
                                !out.includes(other)
                                ? still
                                : after(one, still);
                            if (!next || one.cancels || refused(one, still).length)
                                continue;
                            const key = JSON.stringify([one.to, [...next].sort()]);
                            if (!seen.has(key)) {
                                seen.add(key);
                                walk.push([one.to, next]);
                            }
                        }
                    }
                    strict_1.default.ok(ended, `locked in: ${JSON.stringify({ moves, stage, out })}`);
                }
            }
    }
    strict_1.default.ok(refusals > 500, `only ${String(refusals)} refusals were followed`);
    strict_1.default.ok(long > 20, `only ${String(long)} of them had an order`);
});
/**
 * The same with the unit's own stages, steps that keep it or have nothing to
 * do with bookings, and steps on a job, a record that is never held. What a
 * step does to a unit is answered by the function the engine itself asks.
 */
(0, node_test_1.default)('where one action gives everything back and the record can end after it, no other end is silent', () => {
    let seed = 20261224;
    const random = (below) => {
        seed = (seed * 48271) % 2147483647;
        return Math.floor((seed / 2147483647) * below);
    };
    const LINKS = [LINK, SECOND];
    const JOB = 'x:relation.job';
    const blocked = new Set(['out', 'park']);
    const STEPS = {
        'Hand out': ['in', 'out'],
        'Take back': ['out', 'in'],
        Look: ['in', 'seen'],
        Park: ['out', 'park'],
        'Finish job': ['plan', 'done'],
    };
    const parked = role('hold');
    parked.booking.resourceBlocks.values.push('park');
    let refusals = 0;
    let asked = 0;
    for (let round = 0; round < 1500; round += 1) {
        const stages = 2 + random(4);
        const moves = Array.from({ length: 2 + random(7) }, (_, n) => {
            const kind = random(10);
            const step = kind < 2
                ? null
                : kind < 3
                    ? 'Hand out'
                    : kind < 6
                        ? 'Take back'
                        : kind < 7
                            ? 'Look'
                            : kind < 8
                                ? 'Park'
                                : 'Finish job';
            return {
                label: `M${String(n)}`,
                from: random(stages),
                to: random(stages),
                step,
                link: step === 'Finish job' ? JOB : LINKS[random(LINKS.length)],
                cancels: random(8) === 0,
            };
        }).filter((one) => one.from !== one.to);
        const catalog = [
            ...Object.entries(STEPS).map(([label, [from, to]]) => move(label, label === 'Finish job' ? 'x:entity.job' : UNIT, from, to)),
            parked,
            ...moves.map((one) => move(one.label, HIRE, String(one.from), String(one.to), {
                ...(one.step
                    ? step(one.step, one.step === 'Park' ? true : undefined, one.link)
                    : {}),
                ...(one.cancels ? { cancels: true } : {}),
            })),
        ];
        const end = (stage) => !moves.some(({ from }) => from === stage);
        const out = (units) => LINKS.filter((link) => units[link].has);
        /** What pressing it leaves, or null where its own step refuses. */
        const after = (one, units) => {
            if (!one.step || one.link === JOB)
                return units;
            const [from, to] = STEPS[one.step];
            const { stage, has: had } = units[one.link];
            const does = (0, record_hold_js_1.stepDoes)({ from, to, keeps: one.step === 'Park' }, one.cancels, blocked);
            const outcome = (0, record_hold_js_1.stepOutcome)(does, { from, to }, blocked, {
                state: stage,
                has: had,
                had,
                others: false,
            });
            if (outcome === 'wrongState' || outcome === 'held')
                return null;
            return {
                ...units,
                [one.link]: {
                    stage: outcome === 'move' ? to : stage,
                    has: does === 'keeps' ? true : does === 'lets' ? false : had,
                },
            };
        };
        const refused = (one, units) => end(one.to)
            ? ask(catalog, one.label, out(units).map((relationId) => has('step', { relationId, stands: units[relationId].stage })))[2]
            : [];
        /**
         * Whether the record comes to an end from here that is not refused.
         * `strict`: by its own actions alone, taking nothing again. Otherwise a
         * unit nobody has may be brought by hand to where a step begins.
         */
        const ends = (stage, from, strict) => {
            const walk = [[stage, from]];
            const seen = new Set();
            for (const [here, units] of walk) {
                if (end(here))
                    return true;
                for (const one of moves.filter(({ from }) => from === here)) {
                    const next = after(one, units) ??
                        (!strict && one.step === 'Look' && !units[one.link].has
                            ? { ...units, [one.link]: { stage: 'seen', has: false } }
                            : null);
                    if (!next || one.cancels || refused(one, units).length)
                        continue;
                    if (strict && out(next).length)
                        continue;
                    const key = JSON.stringify([one.to, next]);
                    if (!seen.has(key)) {
                        seen.add(key);
                        walk.push([one.to, next]);
                    }
                }
            }
            return false;
        };
        const design = JSON.stringify(moves);
        for (let stage = 0; stage < stages; stage += 1)
            for (const first of ['in', 'seen', 'out', 'park'])
                for (const second of ['in', 'out']) {
                    const units = {
                        [LINK]: { stage: first, has: blocked.has(first) },
                        [SECOND]: { stage: second, has: blocked.has(second) },
                    };
                    const here = moves.filter((one) => one.from === stage && after(one, units));
                    for (const last of here.filter(({ to }) => end(to))) {
                        const said = () => `${last.label} at ${String(stage)}, ${first} and ${second}: ${design}`;
                        const press = refused(last, units);
                        if (press.length) {
                            refusals += 1;
                            let [at, left] = [stage, units];
                            for (const label of press) {
                                const one = moves.find((move) => move.label === label);
                                const next = after(one, left);
                                strict_1.default.equal(one.from, at, `not there: ${said()}`);
                                strict_1.default.equal(one.cancels, false, `cancels: ${said()}`);
                                strict_1.default.deepEqual(refused(one, left), [], `refused: ${said()}`);
                                strict_1.default.ok(next, `its step cannot be done: ${said()}`);
                                [at, left] = [one.to, next];
                            }
                            strict_1.default.ok(out(left).length < out(units).length, said());
                            strict_1.default.ok(ends(at, left, false), `locked in: ${said()}`);
                        }
                        else if (!last.cancels &&
                            // What it had and keeps; what the last action itself takes is new.
                            out(units).some((link) => after(last, units)[link].has)) {
                            const way = here.find((one) => {
                                const next = after(one, units);
                                return (!one.cancels && !out(next).length && ends(one.to, next, true));
                            });
                            asked += 1;
                            strict_1.default.equal(way?.label, undefined, `ends in silence: ${said()}`);
                        }
                    }
                }
    }
    strict_1.default.ok(refusals > 500, `only ${String(refusals)} refusals were followed`);
    strict_1.default.ok(asked > 500, `only ${String(asked)} silent ends were looked at`);
});
(0, node_test_1.default)('a step on another record spoils only what is given back after it', () => {
    const JOB = 'x:relation.job';
    const jobs = [
        role('hold'),
        move('Finish job', 'x:entity.job', 'plan', 'done'),
        move('Write off', HIRE, 'hire', 'off'),
    ];
    const job = step('Finish job', undefined, JOB);
    const held = [has('step', { stands: 'out' })];
    // The review's: Return gives the loader back, Close after it moves the job.
    const closes = design(...jobs, move('Return', HIRE, 'hire', 'back', step('Take back')), move('Close', HIRE, 'back', 'closed', job));
    strict_1.default.deepEqual(ask(closes, 'Write off', held), [0, 0, ['Return']], 'the hire ends in silence, though Return can be pressed now');
    // The job first: whether that can be pressed is not known.
    const before = design(...jobs, move('Report', HIRE, 'hire', 'told', job), move('Return', HIRE, 'told', 'closed', step('Take back')));
    strict_1.default.deepEqual(ask(before, 'Write off', held), [0, 0, []]);
    // Of two ends after it, the sure one does not change what is named.
    const either = design(...jobs, move('Return', HIRE, 'hire', 'back', step('Take back')), move('Close', HIRE, 'back', 'closed', job), move('File', HIRE, 'back', 'filed'));
    strict_1.default.deepEqual(ask(either, 'Write off', held), [0, 0, ['Return']]);
});
(0, node_test_1.default)('a step that cannot begin where the unit stands is never named', () => {
    const seen = (from, to, more) => design(role('hold'), move('Look over', UNIT, 'in', 'seen'), move('Check', HIRE, from, 'checked', step('Look over')), move('Return', HIRE, 'checked', to, step('Take back')), ...(more ? [more] : []));
    const held = [has('step', { stands: 'out' })];
    // The loader is out, so nobody can press Check, which looks it over at home.
    strict_1.default.deepEqual(ask(seen('hire', 'closed'), 'Drop', held), [0, 0, []], 'an action is named whose step cannot begin where the unit stands');
    // Once it is back, Check can be pressed, and leads on to the end.
    const first = move('Bring', HIRE, 'hire', 'home', step('Take back'));
    strict_1.default.deepEqual(ask(seen('home', 'closed', first), 'Drop', held), [
        0,
        0,
        ['Bring'],
    ]);
});
(0, node_test_1.default)('an end whose own step still has the unit does not give it back', () => {
    const keeping = design(role('hold', {
        booking: {
            ...role('hold').booking,
            resourceBlocks: { fieldId: `${UNIT}.state`, values: ['out', 'park'] },
        },
    }), move('Park', UNIT, 'out', 'park'), move('Stop', HIRE, 'hire', 'closed', step('Park', true)), move('Return', HIRE, 'hire', 'back', step('Take back')), move('File', HIRE, 'back', 'filed'));
    strict_1.default.deepEqual(ask(keeping, 'Stop', [has('step', { stands: 'out' })]), [0, 0, ['Return']], 'a hire ends and keeps its unit, though Return gives it back');
});
(0, node_test_1.default)('a forgotten clock, and a unit that never comes back, stop nothing', () => {
    const all = design(role('hold'), role('return'), clockOut);
    strict_1.default.deepEqual(ask(all, 'Drop', [has('clock')]), [0, 1, []]);
    strict_1.default.deepEqual(ask(all, 'Drop', [has('clock', { forgotten: true })]), [0, 0, []], 'a clock its person forgot locks the record');
    // Out, from where "Take back" leads on; then a stage nothing leaves.
    const stands = (stage) => [has('booking', { stands: stage })];
    strict_1.default.deepEqual(ask(all, 'Drop', stands('out')), [1, 0, []]);
    const lost = {
        ...role('hold'),
        booking: {
            ...role('hold').booking,
            resourceBlocks: { fieldId: `${UNIT}.state`, values: ['out', 'lost'] },
        },
    };
    strict_1.default.deepEqual(ask(design(lost, role('return')), 'Drop', stands('lost')), [
        0,
        0,
        [],
    ]);
    // A last stage that does not stop bookings says nothing of the kind.
    strict_1.default.deepEqual(ask(all, 'Drop', stands('lost')), [1, 0, []]);
});
(0, node_test_1.default)('what a step took stops only a move beside one that gives it back', () => {
    const held = [has('step')];
    strict_1.default.deepEqual(ask(design(END, role('hold')), 'Drop', held), [
        0,
        0,
        ['End'],
    ]);
    // Its own step gives it back, or the owner said it keeps it.
    strict_1.default.deepEqual(ask(design(END, role('hold')), 'End', held), [0, 0, []]);
    // Nothing gives it back from here: the record is not locked in.
    strict_1.default.deepEqual(ask(design(role('hold')), 'Drop', held), [0, 0, []]);
    // The way back leads nowhere the record can end: neither is it then.
    const circle = [
        move('Pass', HIRE, 'hire', 'round', step('Take back')),
        move('Again', HIRE, 'round', 'round2'),
        move('And again', HIRE, 'round2', 'round'),
    ];
    strict_1.default.deepEqual(ask(design(role('hold'), ...circle), 'Drop', held), [
        0,
        0,
        [],
    ]);
    // Nobody is told to cancel a record in order to close it, nor sent to a
    // stage from which cancelling is the only end.
    const back = { ...step('Take back'), cancels: true };
    strict_1.default.deepEqual(ask(design(role('hold'), move('Call off', HIRE, 'hire', 'off', back)), 'Drop', held), [0, 0, []], 'a person who wants to close a record is told to cancel it');
    const round = [
        move('Pass', HIRE, 'hire', 'round', step('Take back')),
        move('Call off', HIRE, 'round', 'off', { cancels: true }),
    ];
    strict_1.default.deepEqual(ask(design(role('hold'), ...round), 'Drop', held), [
        0,
        0,
        [],
    ]);
    // A cancelled record lets go of it; another record's hold is not asked.
    const cancel = move('Call off', HIRE, 'hire', 'off', { cancels: true });
    strict_1.default.deepEqual(ask(design(END, role('hold'), cancel), 'Call off', held), [
        0,
        0,
        [],
    ]);
    const line = [
        has('step', { holder: { entityId: 'x:entity.line', recordId: 'l' } }),
    ];
    strict_1.default.deepEqual(ask(design(END, role('hold')), 'Drop', line), [0, 0, []]);
});
(0, node_test_1.default)('a booking or a clock stops it only while it can be given back', () => {
    const all = [has('booking'), has('booking', { part: true }), has('clock')];
    strict_1.default.deepEqual(ask(design(role('hold'), role('return'), clockOut), 'Drop', all), [1, 1, []]);
    strict_1.default.deepEqual(ask(design(role('hold')), 'Drop', all), [0, 0, []], 'a role without a Return, or a clock without a Clock out, locks it for good');
    strict_1.default.deepEqual(ask(design(role('return', { lifecycle: 'retired' }), clockOut), 'Drop', [
        has('booking'),
        has('clock', { canEnd: false }),
    ]), [0, 0, []]);
});
(0, node_test_1.default)('an action whose own step gives the booked unit back is not refused for that unit', () => {
    const catalog = design(END, role('hold'), role('return'));
    const both = [has('booking'), has('step')];
    strict_1.default.deepEqual(ask(catalog, 'End', both), [0, 0, []], 'the hire may not give back its unit by its own End');
    // Beside it, an action that gives nothing back is refused for both.
    strict_1.default.deepEqual(ask(catalog, 'Drop', both), [1, 0, ['End']]);
    // Another unit it booked is still out.
    const other = has('booking', { held: { entityId: UNIT, recordId: 'u2' } });
    strict_1.default.deepEqual(ask(catalog, 'End', [other, has('step')]), [1, 0, []]);
    // A step the owner said keeps the unit gives nothing back.
    const keeps = design(move('Park', UNIT, 'out', 'out', {}), move('Stop', HIRE, 'hire', 'closed', step('Park', true)), role('hold'), role('return'));
    strict_1.default.deepEqual(ask(keeps, 'Stop', both), [1, 0, []]);
});
(0, node_test_1.default)('the page names a holder only where it was given one', () => {
    const line = {
        other: { entityId: HIRE, recordId: 'h', name: 'Hire 7' },
        clock: false,
        forgotten: false,
        since: '2026-12-22 08:00',
        until: '2026-12-25 17:00',
    };
    const said = ({ name, rest }) => name + rest;
    strict_1.default.equal(said((0, has_now_words_js_1.whoHasWords)(line)), 'Hire 7 has it since 2026-12-22 08:00, until it is given back (agreed until 2026-12-25 17:00).');
    strict_1.default.equal(said((0, has_now_words_js_1.whoHasWords)({ ...line, other: null, since: null, until: null })), 'A record that is not shown to you has it.');
    strict_1.default.equal(said((0, has_now_words_js_1.hasWords)({ ...line, clock: true, until: null })), 'Hire 7 is clocked in since 2026-12-22 08:00.');
    strict_1.default.equal(said((0, has_now_words_js_1.hasWords)({ ...line, clock: true, until: null, forgotten: true })), 'Hire 7 is clocked in since 2026-12-22 08:00. The clock was left running: the hours of this entry need correcting.');
    strict_1.default.equal(said((0, has_now_words_js_1.hasWords)({ ...line, other: null, clock: true, since: null, until: null })), 'A person who is not shown to you is clocked in.');
    strict_1.default.equal((0, has_now_words_js_1.waitingWords)(0), null);
    strict_1.default.equal((0, has_now_words_js_1.waitingWords)(1), 'One other record has booked it and waits.');
    strict_1.default.equal((0, has_now_words_js_1.waitingWords)(3), '3 other records have booked it and wait.');
});
