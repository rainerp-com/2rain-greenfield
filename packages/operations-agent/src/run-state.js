/**
 * AI-BASE-1: what a run of the AI is, and what comes next in it.
 *
 * A run is a list of events. Its state is folded from them, so whoever picks
 * it up after a restart knows exactly what the one before knew. This file
 * decides which event may follow (`applyRunEvent`) and what a worker does now
 * (`nextRunAct`). It is fixed code: no model, no database, no clock of its own.
 *
 * It names no tool, trade, record type or AI service. The store keeps the
 * events; the worker calls the model and the gateways. What it guarantees:
 *
 * - A step is written down, with its key, BEFORE it is done. The key comes from
 *   the run and the step number alone, so a second try can never become a
 *   second deed.
 * - After a restart every write that was under way is looked up first. Not
 *   known is told to a person, never assumed.
 * - One worker holds a run. One that was thought dead and comes back is
 *   refused (`fence`).
 * - A yes counts for exactly the plan that was shown, and each deed of that
 *   plan is begun under it once: no second time after a restart either.
 * - Helpers may do what the lead may, unless a limit says that they only look.
 *   Their money is taken out of the lead's.
 * - A chat is a run that rests between two words. It goes on with nobody
 *   looking, can be stopped at any time, and is taken up again by a word.
 * - Chats may write to each other. That is never the word of a person, and a
 *   talk that only chats keep going, with no work in it, ends by itself.
 * - A run is not done while a line of its work list is open, a helper works,
 *   an answer is awaited or something a person said is unread.
 */
import { createHash } from 'node:crypto';
/**
 * None of these ends a run because it is long, large or has many helpers. A
 * run goes on for as long as the work needs.
 */
export const RUN_LIMITS = Object.freeze({
    /**
     * Messages from chat to chat, one leading to the next, with no work done in
     * between: then they only answer each other.
     */
    chain: 50,
    /** Tool calls in a row that brought nothing new: it is told so. */
    same: 4,
    /** And when it still goes round after that, the person is asked. */
    circle: 8,
    /** A worker that has said nothing for this long is taken for dead. */
    silentMilliseconds: 60_000,
});
/**
 * Goes up when an older saved state would not be read right any more. It is
 * then left aside, and the events are folded from the first.
 */
export const RUN_STATE_VERSION = 2;
/** Who may say it hangs on the kind, never on which fields came along. */
const FROM_OUTSIDE = {
    began: true,
    taken: true,
    said: true,
    wasTold: true,
    answered: true,
    timeUp: true,
    helperEnded: true,
    settled: true,
    paused: true,
    goOn: true,
    stopAsked: true,
    named: true,
};
const byTheWorker = (event) => !Object.hasOwn(FROM_OUTSIDE, event.kind);
export class RunRefusal extends Error {
    code;
    constructor(code) {
        super(`This cannot happen in the run now: ${code}.`);
        this.code = code;
        this.name = 'RunRefusal';
    }
}
/** The key of a step: from the run and the number alone (ADR-0095, 2). */
export function runStepKey(runId, no) {
    const hex = createHash('sha256')
        .update(`${runId}\u0000${String(no)}`)
        .digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
export const runEnded = (status) => status === 'done' || status === 'stopped' || status === 'failed';
/** What the message of a chat carries on; give it to `wasTold`. */
export const nextChain = (run) => ({
    chain: run.chain + 1,
    idle: run.idle + 1,
});
/**
 * What is left of the limit, with what helpers may still spend set aside.
 * Without a limit, no end.
 */
export const runLeft = (run) => run.limit === null
    ? Number.POSITIVE_INFINITY
    : run.limit -
        run.spent -
        run.helpers.reduce((sum, h) => sum + (h.state === 'working' ? (h.limit ?? 0) : 0), 0);
/** Tools for talking to other chats and for the list of tasks. */
const TALKING = /^(?:chats?|tasks?)_/u;
/** Waiting is not going round, however often its time runs out. */
const WAITING = 'chat_wait';
/** How far back the same call is looked for. */
const LOOK_BACK = 40;
/** Whether a call brought what an earlier one had brought already. */
export function broughtNothing(run, step, result) {
    if (step.tool === WAITING)
        return false;
    for (let i = run.steps.length - 1, seen = 0; i >= 0 && seen <= LOOK_BACK; i -= 1, seen += 1) {
        const one = run.steps[i];
        // The number, and what was changed in between, do not matter: the answer
        // is the same.
        if (one.no !== step.no &&
            one.result === result &&
            one.tool === step.tool &&
            one.input === step.input)
            return true;
    }
    return false;
}
/** What the model is told then. */
export const goesRound = (same) => `You asked this before and had the same answer: ${String(same)} calls in a row have brought nothing new. Do not ask it again. Try another way, or tell the person what is missing.`;
const amount = (n) => Number.isSafeInteger(n) && n >= 0;
const openWaits = (run) => run.waits.filter((w) => w.state === 'open');
const stepsIn = (run, ...states) => run.steps.filter((s) => states.includes(s.state));
/** Whether the worker of the run may be replaced. */
export const runFree = (run, now) => run.worker === null ||
    now - run.worker.heardAt > RUN_LIMITS.silentMilliseconds;
/** Asleep, and nothing has happened yet that wakes it. */
function sleeping(run) {
    if (!run.asleep || run.unread > 0)
        return false;
    return run.asleep === 'word' || openWaits(run).length > 0;
}
/** The state after one more event, or a refusal. Never a silent no. */
export function applyRunEvent(run, event) {
    const refuse = (code) => {
        throw new RunRefusal(code);
    };
    if (event.kind === 'began') {
        if (run)
            refuse('ended');
        if ((event.limit !== null && !amount(event.limit)) ||
            !Number.isFinite(event.at))
            refuse('badAmount');
        return {
            runId: event.runId,
            leadId: event.leadId,
            status: 'open',
            mayWrite: event.mayWrite,
            limit: event.limit,
            spent: 0,
            steps: [],
            waits: [],
            lines: [],
            helpers: [],
            unread: 0,
            chain: 0,
            idle: 0,
            same: 0,
            cleared: {},
            asleep: null,
            worker: null,
            fence: 0,
            at: event.at,
        };
    }
    if (!run)
        return refuse('notBegun');
    if (!(event.at >= run.at))
        refuse('clockWentBack');
    if (runEnded(run.status) && !reachesEnded(run, event))
        refuse('ended');
    if (byTheWorker(event)) {
        if (!run.worker || event.fence !== run.fence)
            refuse('notTheWorker');
        return {
            ...byWorker(run, event, refuse),
            at: event.at,
            ...(event.kind === 'released' || event.kind === 'ended'
                ? { worker: null }
                : { worker: { id: run.worker.id, heardAt: event.at } }),
        };
    }
    return { ...fromOutside(run, event, refuse), at: event.at };
}
/**
 * What still reaches a run that has ended. A helper's end: money was spent. A
 * new name. A word of a person takes a chat up again, also one they stopped. Another chat
 * does so only where it was done: it never undoes a person's Stop.
 */
const reachesEnded = (run, event) => event.kind === 'helperEnded' ||
    event.kind === 'named' ||
    (run.leadId === null &&
        (event.kind === 'said' ||
            (event.kind === 'wasTold' && run.status === 'done')));
const bothCleared = (one, more) => {
    const all = {};
    for (const cleared of [one, more])
        for (const [limitId, runs] of Object.entries(cleared))
            for (const [runId, upTo] of Object.entries(runs))
                (all[limitId] ??= {})[runId] = Math.max(all[limitId][runId] ?? 0, upTo);
    return all;
};
function fromOutside(run, event, refuse) {
    const endWait = (waitId, state) => {
        const next = {
            ...run,
            waits: run.waits.map((w) => (w.waitId === waitId ? { ...w, state } : w)),
        };
        const stillOpen = next.waits.some((w) => w.state === 'open');
        return run.asleep !== 'all' || !stillOpen
            ? { ...next, asleep: null }
            : next;
    };
    switch (event.kind) {
        case 'taken':
            if (!runFree(run, event.at))
                refuse('heldByAnother');
            return {
                ...run,
                fence: run.fence + 1,
                worker: { id: event.workerId, heardAt: event.at },
            };
        case 'said':
            return {
                ...run,
                status: runEnded(run.status) ? 'open' : run.status,
                unread: run.unread + 1,
                chain: 0,
                idle: 0,
                same: 0,
            };
        case 'wasTold': {
            if (event.fromRunId === run.runId)
                refuse('badWait');
            if (run.status === 'stopping')
                refuse('notOpen');
            for (const count of [event.chain, event.idle])
                if (!amount(count) || count < 1)
                    refuse('badAmount');
            if (event.idle > RUN_LIMITS.chain)
                refuse('chatsOnly');
            const wait = openWaits(run).find((w) => w.for.kind === 'chat' && w.for.runId === event.fromRunId);
            return {
                ...(wait ? endWait(wait.waitId, 'answered') : run),
                status: runEnded(run.status) ? 'open' : run.status,
                unread: run.unread + 1,
                chain: Math.max(run.chain, event.chain),
                idle: Math.max(run.idle, event.idle),
            };
        }
        case 'answered': {
            const wait = run.waits.find((w) => w.waitId === event.waitId);
            if (wait?.state !== 'open')
                return refuse('badWait');
            const asksYes = wait.for.kind === 'yes';
            if (asksYes !== (event.answer !== 'answered'))
                refuse('badWait');
            // The yes is for what the person saw, not for what the plan became.
            if (wait.for.kind === 'yes' && wait.for.plan !== event.plan)
                refuse('otherPlan');
            if (['time', 'helper', 'chat'].includes(wait.for.kind))
                refuse('badWait');
            if (wait.until !== null && event.at >= wait.until)
                refuse('badWait');
            return {
                ...endWait(event.waitId, event.answer),
                same: 0,
                ...(event.answer === 'yes' && wait.for.kind === 'yes'
                    ? { cleared: bothCleared(run.cleared, wait.for.clears ?? {}) }
                    : {}),
            };
        }
        case 'timeUp': {
            const wait = run.waits.find((w) => w.waitId === event.waitId);
            if (wait?.state !== 'open' || wait.until === null)
                return refuse('badWait');
            if (event.at < wait.until)
                refuse('badWait');
            return endWait(event.waitId, 'timeUp');
        }
        case 'helperEnded': {
            const helper = run.helpers.find((h) => h.runId === event.runId);
            if (helper?.state !== 'working')
                return refuse('badHelper');
            if (!amount(event.spent))
                refuse('badAmount');
            const next = {
                ...run,
                // More than its share can only be the last call's; it is counted.
                spent: run.spent + event.spent,
                helpers: run.helpers.map((h) => h.runId === event.runId ? { ...h, state: event.end } : h),
            };
            const wait = openWaits(run).find((w) => w.for.kind === 'helper' && w.for.runId === event.runId);
            return wait
                ? {
                    ...endWait(wait.waitId, 'answered'),
                    spent: next.spent,
                    helpers: next.helpers,
                }
                : { ...next, asleep: run.asleep === 'word' ? null : run.asleep };
        }
        case 'settled': {
            // A person looked at a deed nobody could look up.
            const step = run.steps.find((s) => s.no === event.no);
            if (step?.state !== 'unknown')
                return refuse('badStep');
            return withStep(run, event.no, 'settled');
        }
        case 'paused':
            if (run.status !== 'open')
                refuse('notOpen');
            return { ...run, status: 'paused' };
        case 'goOn':
            if (run.status !== 'paused')
                refuse('notOpen');
            // Raised, or lifted.
            if (event.limit !== null &&
                (!amount(event.limit) || event.limit < (run.limit ?? Infinity)))
                refuse('badAmount');
            return { ...run, status: 'open', limit: event.limit };
        case 'stopAsked':
            // What was said before is stopped with it; what comes after is new.
            return { ...run, status: 'stopping', unread: 0 };
        case 'named':
            return run;
    }
}
const withStep = (run, no, state) => ({
    ...run,
    steps: run.steps.map((s) => (s.no === no ? { ...s, state } : s)),
});
function byWorker(run, event, refuse) {
    // Paused or stopping: only what was begun may be brought to its end.
    const mustBeOpen = () => {
        if (run.status !== 'open')
            refuse('notOpen');
    };
    switch (event.kind) {
        case 'heard':
        case 'released':
            return run;
        case 'read':
            if (!amount(event.count) || event.count > run.unread)
                refuse('badAmount');
            // Woken by a person: it is up until it goes to sleep again.
            return { ...run, unread: run.unread - event.count, asleep: null };
        case 'spent':
            if (!amount(event.amount))
                refuse('badAmount');
            return { ...run, spent: run.spent + event.amount };
        case 'stepBegan':
            return stepBegan(run, event, refuse);
        case 'stepEnded': {
            const step = run.steps.find((s) => s.no === event.no);
            // What did not happen may also be given up: what it was for is over.
            const givenUp = step?.state === 'notDone' && event.how === 'refused';
            if (!step || (step.state !== 'underWay' && !givenUp))
                return refuse('badStep');
            return stepEnded(run, step, event);
        }
        case 'lookedUp': {
            const step = run.steps.find((s) => s.no === event.no);
            if (step?.state !== 'underWay')
                refuse('badStep');
            return withStep(run, event.no, event.found);
        }
        case 'waits':
            mustBeOpen();
            if (run.waits.some((w) => w.waitId === event.waitId) ||
                (event.until !== null && !(event.until > event.at)) ||
                (event.for.kind === 'time' && event.until === null) ||
                (event.for.kind === 'yes' &&
                    !(amount(event.for.deeds) && event.for.deeds > 0)))
                refuse('badWait');
            if (event.for.kind === 'helper') {
                const { runId } = event.for;
                if (!run.helpers.some((h) => h.runId === runId && h.state === 'working'))
                    refuse('badHelper');
            }
            return {
                ...run,
                waits: [
                    ...run.waits,
                    {
                        waitId: event.waitId,
                        for: event.for,
                        until: event.until,
                        state: 'open',
                    },
                ],
            };
        case 'waitDropped':
            if (!openWaits(run).some((w) => w.waitId === event.waitId))
                refuse('badWait');
            return {
                ...run,
                waits: run.waits.map((w) => w.waitId === event.waitId ? { ...w, state: 'dropped' } : w),
            };
        case 'slept':
            mustBeOpen();
            if (event.until === 'word' ? run.unread > 0 : openWaits(run).length === 0)
                refuse('nothingToWaitFor');
            if (stepsIn(run, 'underWay', 'notDone').length > 0)
                refuse('lookUpFirst');
            return { ...run, asleep: event.until };
        case 'told':
            mustBeOpen();
            if (event.toRunId === run.runId)
                refuse('badWait');
            // Two chats that only answer each other would never end by themselves.
            if (run.idle >= RUN_LIMITS.chain)
                refuse('chatsOnly');
            return run;
        case 'linesAdded': {
            mustBeOpen();
            const ids = new Set([
                ...run.lines.map((l) => l.lineId),
                ...event.lineIds,
            ]);
            // The same line twice is a mistake of whoever made the list, said here.
            if (event.lineIds.length === 0 ||
                ids.size !== run.lines.length + event.lineIds.length)
                refuse('badLine');
            return {
                ...run,
                lines: [
                    ...run.lines,
                    ...event.lineIds.map((lineId) => ({
                        lineId,
                        state: 'open',
                    })),
                ],
            };
        }
        case 'lineEnded': {
            const line = run.lines.find((l) => l.lineId === event.lineId);
            if (line?.state !== 'open')
                refuse('badLine');
            return {
                ...run,
                lines: run.lines.map((l) => l.lineId === event.lineId ? { ...l, state: event.how } : l),
            };
        }
        case 'helperBegan':
            mustBeOpen();
            if (run.leadId !== null ||
                run.helpers.some((h) => h.runId === event.runId))
                refuse('badHelper');
            if (event.limit === null) {
                // Without a limit only where the lead has none.
                if (run.limit !== null)
                    refuse('overLimit');
            }
            else {
                if (!amount(event.limit) || event.limit === 0)
                    refuse('badAmount');
                if (event.limit > runLeft(run))
                    refuse('overLimit');
            }
            return {
                ...run,
                helpers: [
                    ...run.helpers,
                    { runId: event.runId, limit: event.limit, state: 'working' },
                ],
            };
        case 'ended':
            if (stepsIn(run, 'underWay').length > 0)
                refuse('lookUpFirst');
            if (run.helpers.some((h) => h.state === 'working'))
                refuse('notFinished');
            if (event.end === 'stopped') {
                if (run.status !== 'stopping')
                    refuse('notOpen');
            }
            else
                mustBeOpen();
            if (event.end === 'done' &&
                (run.unread > 0 ||
                    openWaits(run).length > 0 ||
                    run.lines.some((l) => l.state === 'open') ||
                    stepsIn(run, 'notDone', 'unknown').length > 0))
                refuse('notFinished');
            return {
                ...run,
                // "Stop. Do this instead": the new word is waiting, so it goes on.
                status: event.end === 'stopped' && run.unread > 0 && run.leadId === null
                    ? 'open'
                    : event.end,
                asleep: null,
                // What did not happen before a Stop does not happen after it either,
                // when a new word takes the run up again.
                steps: run.steps.map((s) => s.state === 'notDone' ? { ...s, state: 'refused' } : s),
                // Taken up again later, an old question or an old yes counts no more.
                waits: run.waits.map((w) => w.state === 'open' || w.state === 'yes'
                    ? { ...w, state: 'dropped' }
                    : w),
            };
    }
}
/**
 * A call that brought something new, or a deed that was done, is work: chats
 * that do some between their messages go on, and nothing goes round.
 */
function stepEnded(run, step, { how, result }) {
    const next = {
        ...run,
        steps: run.steps.map((s) => s.no === step.no
            ? { ...s, state: how, ...(result === undefined ? {} : { result }) }
            : s),
    };
    const worked = {
        same: 0,
        idle: TALKING.test(step.tool) ? run.idle : 0,
    };
    if (step.writes)
        return how === 'done' ? { ...next, ...worked } : next;
    if (result === undefined)
        return next;
    if (broughtNothing(run, step, result))
        return { ...next, same: run.same + 1 };
    if (step.tool === WAITING)
        return next;
    return how === 'done' ? { ...next, ...worked } : { ...next, same: 0 };
}
function stepBegan(run, event, refuse) {
    if (run.status !== 'open')
        refuse('notOpen');
    const earlier = run.steps.find((s) => s.no === event.no);
    // A new step takes the next number; an earlier one only if it did not happen.
    if (earlier) {
        if (earlier.state !== 'notDone' ||
            earlier.tool !== event.tool ||
            earlier.input !== event.input ||
            earlier.writes !== event.writes ||
            earlier.yes?.waitId !== event.yes?.waitId ||
            earlier.yes?.deed !== event.yes?.deed)
            refuse('badStep');
    }
    else if (event.no !== run.steps.length + 1)
        refuse('badStep');
    if (event.writes) {
        if (!run.mayWrite)
            refuse('onlyLooks');
        // One write at a time, and none past a deed of which nobody knows.
        if (run.steps.some((s) => s.writes && s.state === 'underWay'))
            refuse('writeUnderWay');
        if (run.steps.some((s) => s.no !== event.no &&
            s.writes &&
            (s.state === 'unknown' || s.state === 'notDone')))
            refuse('lookUpFirst');
        if (event.yes) {
            const { waitId, plan, deed } = event.yes;
            const wait = run.waits.find((w) => w.waitId === waitId);
            if (wait?.for.kind !== 'yes' || wait.state !== 'yes')
                return refuse('noYes');
            if (wait.for.plan !== plan)
                refuse('otherPlan');
            if (!amount(deed) || deed < 1 || deed > wait.for.deeds)
                refuse('noYes');
            if (run.steps.some((s) => s.no !== event.no &&
                s.yes?.waitId === waitId &&
                s.yes.deed === deed))
                refuse('deedDone');
        }
    }
    else if (event.yes)
        refuse('badStep');
    const step = {
        no: event.no,
        tool: event.tool,
        input: event.input,
        writes: event.writes,
        yes: event.yes,
        key: runStepKey(run.runId, event.no),
        state: 'underWay',
        ...(event.moves === undefined ? {} : { moves: event.moves }),
    };
    return {
        ...run,
        steps: earlier
            ? run.steps.map((s) => (s.no === event.no ? step : s))
            : [...run.steps, step],
    };
}
export const foldRun = (events) => events.reduce((run, event) => applyRunEvent(run, event), null);
/**
 * What the worker does now. `workerId` is who asks. The order is the safety:
 * first what may have happened, then what has to end, only then the model.
 */
export function nextRunAct(run, workerId, now) {
    const nothing = (wakeAt = null) => ({
        do: 'nothing',
        wakeAt,
    });
    if (runEnded(run.status))
        return nothing();
    const over = openWaits(run).filter((w) => w.until !== null && w.until <= now);
    if (over.length > 0)
        return { do: 'endWaits', waitIds: over.map((w) => w.waitId) };
    const mine = run.worker?.id === workerId;
    const underWay = stepsIn(run, 'underWay');
    const working = run.helpers.filter((h) => h.state === 'working');
    const nextEnd = openWaits(run).reduce((soonest, { until }) => until !== null && (soonest === null || until < soonest) ? until : soonest, null);
    const stopping = run.status === 'stopping';
    // Nothing to do for it: leave it where it is, without a worker or a cost.
    // Also when a worker still has it, or it would be looked at for nothing once
    // that one has been silent for a minute, and again each time after.
    if (underWay.length === 0 && !stopping) {
        if (run.status === 'paused')
            return nothing(nextEnd);
        if (sleeping(run))
            return nothing(nextEnd);
        // All its money is with its helpers. Said before `take`: a worker that
        // took it could only put it down again, and would find it due at once.
        if (runLeft(run) <= 0 &&
            working.length > 0 &&
            stepsIn(run, 'unknown', 'notDone').length === 0)
            return nothing(nextEnd);
    }
    if (!mine && !runFree(run, now))
        return nothing(run.worker.heardAt + RUN_LIMITS.silentMilliseconds + 1);
    if (!mine)
        return { do: 'take' };
    if (underWay.length > 0)
        return { do: 'lookUp', steps: underWay };
    if (stopping)
        return working.length > 0
            ? { do: 'stopHelpers', runIds: working.map((h) => h.runId) }
            : { do: 'end', end: 'stopped' };
    const unknown = stepsIn(run, 'unknown');
    if (unknown.length > 0)
        return { do: 'askAbout', steps: unknown };
    const again = stepsIn(run, 'notDone');
    if (again.length > 0)
        return { do: 'tryAgain', steps: again };
    if (runLeft(run) <= 0)
        return { do: 'pause' };
    return { do: 'think', unread: run.unread };
}
/**
 * When a worker should look at the run again, for whoever keeps it. `null`:
 * not before something reaches it.
 */
export function runDueAt(run, now) {
    const act = nextRunAct(run, '', now);
    return act.do === 'nothing' ? act.wakeAt : now;
}
/**
 * The state with a sign of life that was kept beside the events. A worker says
 * every few seconds that it is there; as events, two days of work would be
 * mostly that. One of an earlier worker counts for nothing.
 */
export function runHeard(run, heard) {
    if (!run.worker || heard.fence !== run.fence)
        return run;
    return {
        ...run,
        worker: {
            id: run.worker.id,
            heardAt: Math.max(run.worker.heardAt, heard.at),
        },
        at: Math.max(run.at, heard.at),
    };
}
export function runStanding(run) {
    const waiting = (kind) => openWaits(run).some((w) => w.for.kind === kind);
    const now = () => {
        if (run.status !== 'open')
            return run.status;
        if (stepsIn(run, 'unknown').length > 0)
            return 'needsLook';
        // What waits for a person is said first, also while other work goes on.
        if (waiting('yes'))
            return 'needsYes';
        if (!sleeping(run))
            return 'working';
        if (waiting('person'))
            return 'waitsForPerson';
        if (waiting('helper'))
            return 'waitsForHelpers';
        if (waiting('happening'))
            return 'waitsForHappening';
        if (waiting('chat'))
            return 'waitsForChat';
        return waiting('time') ? 'waitsForTime' : 'resting';
    };
    const lines = { open: 0, done: 0, unsure: 0, failed: 0 };
    for (const line of run.lines)
        lines[line.state] += 1;
    return {
        now: now(),
        steps: run.steps.length,
        lines,
        helpers: {
            working: run.helpers.filter((h) => h.state === 'working').length,
            failed: run.helpers.filter((h) => h.state === 'failed').length,
        },
        spent: run.spent,
        limit: run.limit,
    };
}
