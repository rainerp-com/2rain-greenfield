"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * HAS-NOW-1 beside STEPS-1 and GREEN-TAG-1 (BATCH-263): what stops a record
 * from finishing where one action does a list of steps, or hands on what its
 * record has without a step.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_finish_js_1 = require("../../packages/postgres-provider/src/record-finish.js");
const has_now_words_js_1 = require("../../packages/canonical-model/src/has-now-words.js");
const record_hold_js_1 = require("../../packages/canonical-model/src/record-hold.js");
const [HIRE, UNIT, JOB] = ['x:entity.hire', 'x:entity.unit', 'x:entity.job'];
const [LINK, SECOND, TRAILER, FOR] = [
    'x:relation.u',
    'x:relation.second',
    'x:relation.trailer',
    'x:relation.job',
];
const listed = (steps) => steps.length
    ? {
        linkedSteps: steps.map((one, n) => ({
            stepId: `s${String(n)}`,
            operationId: `x:operation.${one.does}`,
            targetEntityId: one.link === FOR ? JOB : one.link ? UNIT : HIRE,
            ...(one.link && { relationId: one.link }),
            operationKind: one.acts ? 'action' : 'move',
            ...(one.passes && { whenRefused: 'goOn' }),
            ...(one.keeps && { keeps: true }),
        })),
    }
    : {};
const move = (label, entity, from, to, steps = [], more = {}, effect = {}) => ({
    operationId: `x:operation.${label}`,
    label,
    lifecycle: 'active',
    readBackQueryId: 'x:query.get',
    effect: {
        kind: 'transitionStateEffect',
        entity: { targetId: entity },
        stateFieldId: `${entity}.state`,
        fromStateId: from,
        toStateId: to,
        ...listed(steps),
        ...effect,
    },
    ...more,
});
const engine = (id, capability, more) => ({
    operationId: `x:operation.${id}`,
    label: id,
    lifecycle: 'active',
    effect: {
        kind: 'registeredCapabilityEffect',
        capability: { targetId: capability },
    },
    ...more,
});
const booked = engine('hold', 'northstar.booking:capability.commitments', {
    booking: {
        ownerEntity: HIRE,
        resourceEntity: UNIT,
        slotId: 'loader',
        operation: 'hold',
        resourceBlocks: { fieldId: `${UNIT}.state`, values: ['out', 'park'] },
    },
});
const clockOut = engine('Clock out', 'northstar.time:capability.entries', {
    timeClock: { entityId: HIRE, blockId: 'block', operation: 'clockOut' },
});
const UNITS = {
    'Hand out': ['in', 'out'],
    'Take back': ['out', 'in'],
    Look: ['in', 'seen'],
    Park: ['out', 'park'],
};
const design = (...own) => [
    ...Object.entries(UNITS).map(([label, [from, to]]) => move(label, UNIT, from, to)),
    move('Finish job', JOB, 'plan', 'done'),
    booked,
    clockOut,
    ...own,
];
const has = (more = {}) => ({
    source: 'step',
    by: 'x:operation.Start',
    relationId: LINK,
    holder: { entityId: HIRE, recordId: 'h' },
    held: { entityId: UNIT, recordId: 'u' },
    since: '2026-12-22T15:00:00Z',
    part: false,
    canEnd: true,
    forgotten: false,
    stands: 'out',
    ...more,
});
const clock = (more = {}) => {
    const { holder, held, since, part, canEnd, forgotten } = has();
    const base = { holder, held, since, part, canEnd, forgotten };
    return { ...base, source: 'clock', by: 'block', ...more };
};
const ask = (catalog, label, all, others = {}) => {
    const writer = catalog.find((one) => one.label === label);
    const { effect } = writer;
    return (0, record_finish_js_1.mustGiveBack)(catalog, {
        entityId: effect.entity.targetId,
        stateFieldId: effect.stateFieldId,
        fromStateId: effect.fromStateId,
        toStateId: effect.toStateId,
        recordId: 'h',
    }, writer, all, others);
};
const press = (...of) => (ask(...of).steps?.press ?? []).map((one) => one.replace('x:operation.', ''));
const back = { does: 'Take back', link: LINK };
const done = { does: 'Finish job', link: FOR };
const hire = (...returns) => design(move('Return', HIRE, 'hire', 'closed', returns), move('Write off', HIRE, 'hire', 'off'));
(0, node_test_1.default)('a Return that also moves the job is decided by where the job stands now', () => {
    for (const list of [
        [back, done],
        [done, back],
    ]) {
        for (const stage of ['plan', 'done'])
            strict_1.default.deepEqual(press(hire(...list), 'Write off', [has()], { [FOR]: stage }), ['Return'], 'the hire ends in silence, though Return can be pressed now');
        // Called off meanwhile, or no job named: Return cannot be pressed.
        strict_1.default.deepEqual(press(hire(...list), 'Write off', [has()], { [FOR]: 'off' }), []);
        strict_1.default.deepEqual(press(hire(...list), 'Write off', [has()]), []);
    }
});
(0, node_test_1.default)('a trailer the hire never took does not hide its Return, an empty link does', () => {
    const both = hire(back, { does: 'Take back', link: TRAILER });
    strict_1.default.deepEqual(press(both, 'Write off', [has()], { [TRAILER]: 'in' }), [
        'Return',
    ]);
    strict_1.default.deepEqual(press(both, 'Write off', [has()]), []);
});
(0, node_test_1.default)('a step that may stay undone never makes an action uncertain', () => {
    const optional = hire(back, { ...done, passes: true });
    strict_1.default.deepEqual(press(optional, 'Write off', [has()], { [FOR]: 'off' }), ['Return'], 'a step that never stops its action hides the way back');
    // An empty link stops the action all the same.
    strict_1.default.deepEqual(press(optional, 'Write off', [has()]), []);
    // A slip or a bill beside it may refuse: nothing is promised then.
    const slip = hire(back, { does: 'Make slip', acts: true });
    strict_1.default.deepEqual(press(slip, 'Write off', [has()]), []);
});
(0, node_test_1.default)('a unit that came back and stands elsewhere by hand does not hide its way back', () => {
    const checked = design(move('Return', HIRE, 'hire', 'back', [back]), move('Close', HIRE, 'back', 'closed', [{ does: 'Look', link: LINK }]), move('Again', HIRE, 'hire', 'home', [{ does: 'Park', link: LINK }]), move('File', HIRE, 'home', 'filed'), move('Write off', HIRE, 'hire', 'off'));
    strict_1.default.deepEqual(press(checked, 'Write off', [has()]), ['Return']);
});
(0, node_test_1.default)('the clock the pressing person stops with the same list stops nothing, everybody else’s does', () => {
    const out = { does: 'Clock out', acts: true };
    const catalog = design(move('Close', HIRE, 'hire', 'closed', [out]), move('Drop', HIRE, 'hire', 'off'));
    const stops = (label, ...all) => ask(catalog, label, all).clocks.length;
    strict_1.default.equal(stops('Close', clock({ mine: true })), 0, 'Close is refused for the very clock it is about to stop');
    strict_1.default.equal(stops('Close', clock({ mine: true }), clock()), 1);
    strict_1.default.equal(stops('Drop', clock({ mine: true })), 1);
    // Of another block, or on another record (a line), the list stops nothing.
    strict_1.default.equal(stops('Close', clock({ mine: true, by: 'other' })), 0);
    const line = { entityId: HIRE, recordId: 'line' };
    strict_1.default.equal(stops('Close', clock({ mine: true, holder: line })), 1);
    // An action that waits for the clocks by the owner's own rule asks them
    // there, once, in words that keep the number from who may not know it.
    const conditions = [{ kind: 'clocksStopped', otherwise: 'refuse' }];
    const ruled = design(move('End', HIRE, 'hire', 'closed', [], {}, { conditions }));
    strict_1.default.equal(ask(ruled, 'End', [clock()]).clocks.length, 0);
    // The wait for the clocks asks the same.
    const own = (0, record_finish_js_1.ownClockOuts)(catalog, catalog.find((one) => one.label === 'Close'));
    strict_1.default.deepEqual([...own], ['block']);
    const all = [clock({ mine: true }), clock({ forgotten: true }), clock()];
    strict_1.default.equal((0, record_finish_js_1.clocksToStop)(all, 'h', own).length, 1);
    strict_1.default.equal((0, record_finish_js_1.clocksToStop)(all, 'h', new Set()).length, 2);
});
(0, node_test_1.default)('a clock on a line is said with its line', () => {
    const on = (...lines) => (0, has_now_words_js_1.clockedOn)('this record', lines.map((line) => ({ line })));
    strict_1.default.equal(on(null), 'this record');
    strict_1.default.equal(on('3'), 'line 3 of this record');
    strict_1.default.equal(on('10', '2', '2'), 'lines 2 and 10 of this record');
    strict_1.default.equal(on('3', null, '1', '2'), 'this record and on lines 1, 2 and 3 of it');
    strict_1.default.equal(on(''), 'a line of this record');
});
/** A type a step opens about a unit, with its link copied from the opener. */
const CHECK = 'x:entity.check';
const ABOUT = 'x:relation.about';
const opens = {
    entityId: CHECK,
    header: [{ from: LINK, to: ABOUT }],
    links: [],
};
const checks = (more = {}, ...own) => design(move('Give in', HIRE, 'hire', 'closed', [], { opens }), { ...engine('create', 'x', {}), readBackQueryId: 'x:query.check' }, {
    operationId: 'x:operation.make',
    lifecycle: 'active',
    readBackQueryId: 'x:query.check',
    effect: { kind: 'createRecordEffect', entity: { targetId: CHECK } },
}, move('Start', HIRE, 'open', 'hire', [{ does: 'Hand out', link: LINK }]), move('Return', HIRE, 'hire', 'closed', [back]), move('Pass', CHECK, 'open', 'passed', [{ does: 'Take back', link: ABOUT }]), move('Fail', CHECK, 'open', 'failed', [], more), ...own);
(0, node_test_1.default)('a check a step opened ends without a step, because it lets go of its unit by itself', () => {
    const held = [has({ source: 'opened', relationId: ABOUT })];
    strict_1.default.deepEqual(press(checks(), 'Fail', held), [], 'Fail is refused and told to press Pass');
    strict_1.default.deepEqual(press(checks(), 'Pass', held), []);
});
(0, node_test_1.default)('an end that opens a record about its unit hands the unit on to it', () => {
    strict_1.default.deepEqual(press(checks(), 'Give in', [has()]), [], 'the hire is told to give back what the record it opens takes over');
});
/**
 * Small designs at random whose actions do up to three steps, walked on a
 * plain account of where every unit and the job stand. Both directions:
 * every sentence can be followed and no record is locked in; and where one
 * action gives everything back, no other end is silent.
 */
(0, node_test_1.default)('with lists of steps every sentence can be followed, and no end is silent beside a way back', () => {
    let seed = 20261225;
    const random = (below) => {
        seed = (seed * 48271) % 2147483647;
        return Math.floor((seed / 2147483647) * below);
    };
    const blocked = new Set(['out', 'park']);
    let refusals = 0;
    let asked = 0;
    for (let round = 0; round < 1200; round += 1) {
        const stages = 2 + random(3);
        const moves = Array.from({ length: 2 + random(6) }, (_, n) => {
            const steps = [LINK, SECOND, TRAILER, FOR]
                .filter(() => random(5) < 2)
                .slice(0, 3)
                .map((link) => {
                const kind = random(8);
                const does = link === FOR
                    ? 'Finish job'
                    : kind < 5
                        ? 'Take back'
                        : kind < 6
                            ? 'Hand out'
                            : kind < 7
                                ? 'Look'
                                : 'Park';
                return {
                    does,
                    link,
                    passes: random(4) === 0,
                    keeps: does === 'Park',
                };
            });
            return {
                label: `M${String(n)}`,
                from: random(stages),
                to: random(stages),
                steps,
                cancels: random(9) === 0,
            };
        }).filter((one) => one.from !== one.to);
        const catalog = design(...moves.map((one) => move(one.label, HIRE, String(one.from), String(one.to), one.steps, {}, one.cancels ? { cancels: true } : {})));
        const end = (stage) => !moves.some(({ from }) => from === stage);
        const out = (at) => Object.keys(at).filter((link) => at[link].has);
        /** What pressing it leaves, or null where a step of it refuses. */
        const after = (one, start) => {
            let at = start;
            for (const step of one.steps) {
                const { stage, has: had } = at[step.link];
                if (stage === null)
                    return null;
                const [from, to] = step.link === FOR
                    ? ['plan', 'done']
                    : UNITS[step.does];
                const stopped = step.link === FOR ? new Set() : blocked;
                const does = (0, record_hold_js_1.stepDoes)({ from, to, keeps: step.keeps }, one.cancels, stopped);
                const outcome = (0, record_hold_js_1.stepOutcome)(does, { from, to }, stopped, {
                    state: stage,
                    has: had,
                    had,
                    others: !had && blocked.has(stage),
                });
                if (outcome === 'held')
                    return null;
                if (outcome === 'wrongState') {
                    if (step.passes)
                        continue;
                    return null;
                }
                at = {
                    ...at,
                    [step.link]: {
                        stage: outcome === 'move' ? to : stage,
                        has: does === 'keeps' ? true : does === 'lets' ? false : had,
                    },
                };
            }
            return at;
        };
        const refused = (one, at) => end(one.to)
            ? press(catalog, one.label, out(at).map((relationId) => has({ relationId, stands: at[relationId].stage })), Object.fromEntries(Object.entries(at).flatMap(([link, { stage }]) => stage === null ? [] : [[link, stage]])))
            : [];
        /** `strict`: by its own actions alone, and nothing is taken again. Else
         * what nobody has may be brought by hand to where a step begins. */
        const ends = (stage, from, strict) => {
            const walk = [[stage, from]];
            const seen = new Set();
            for (const [here, at] of walk) {
                if (end(here))
                    return true;
                for (const one of moves.filter(({ from }) => from === here)) {
                    const helped = strict
                        ? at
                        : Object.fromEntries(Object.entries(at).map(([link, now]) => {
                            const step = one.steps.find((of) => of.link === link);
                            return !step || now.has
                                ? [link, now]
                                : [
                                    link,
                                    {
                                        has: false,
                                        stage: link === FOR
                                            ? 'plan'
                                            : UNITS[step.does][0],
                                    },
                                ];
                        }));
                    const next = after(one, helped);
                    if (!next || one.cancels || refused(one, at).length)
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
        const text = JSON.stringify(moves);
        for (let stage = 0; stage < stages; stage += 1)
            for (const [first, second, third, job] of [
                ['out', 'in', 'in', 'plan'],
                ['out', 'out', 'in', 'plan'],
                ['out', 'in', null, 'done'],
                ['park', 'out', 'in', null],
                ['in', 'out', 'out', 'off'],
                ['out', 'out', null, 'plan'],
            ]) {
                const at = {
                    [LINK]: { stage: first, has: blocked.has(first) },
                    [SECOND]: { stage: second, has: blocked.has(second) },
                    [TRAILER]: { stage: third, has: false },
                    [FOR]: { stage: job, has: false },
                };
                const here = moves.filter((one) => one.from === stage && after(one, at));
                for (const last of here.filter(({ to }) => end(to))) {
                    const said = () => `${last.label} at ${String(stage)}, ${JSON.stringify(at)}: ${text}`;
                    const way = refused(last, at);
                    if (way.length) {
                        refusals += 1;
                        let [now, left] = [stage, at];
                        for (const label of way) {
                            const one = moves.find((of) => of.label === label);
                            const next = after(one, left);
                            strict_1.default.equal(one.from, now, `not there: ${said()}`);
                            strict_1.default.equal(one.cancels, false, `cancels: ${said()}`);
                            strict_1.default.deepEqual(refused(one, left), [], `refused: ${said()}`);
                            strict_1.default.ok(next, `its step cannot be done: ${said()}`);
                            [now, left] = [one.to, next];
                        }
                        strict_1.default.ok(out(left).length < out(at).length, said());
                        strict_1.default.ok(ends(now, left, false), `locked in: ${said()}`);
                    }
                    else if (!last.cancels &&
                        out(at).some((link) => after(last, at)[link].has)) {
                        asked += 1;
                        const silent = here.find((one) => {
                            const next = after(one, at);
                            return (!one.cancels && !out(next).length && ends(one.to, next, true));
                        });
                        strict_1.default.equal(silent?.label, undefined, `in silence: ${said()}`);
                    }
                }
            }
    }
    strict_1.default.ok(refusals > 300, `only ${String(refusals)} refusals were followed`);
    strict_1.default.ok(asked > 300, `only ${String(asked)} silent ends were looked at`);
});
