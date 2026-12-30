import { applyRunEvent, nextChain, nextRunAct, runDueAt, runEnded, runFree, runHeard, RunRefusal, RUN_STATE_VERSION, runStanding, } from '../../operations-agent/src/run-state.js';
import { applyTaskEvent, NO_TASKS, } from '../../operations-agent/src/task-list.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { withWorkflowTransaction, } from './workflow-consumer.js';
/** Parts of a run's words that come along when it is taken. */
const MOST_ALONG = 200;
/** It is not there, or not theirs. The two are never told apart. */
export class AgentRunNotThere extends Error {
    name = 'AgentRunNotThere';
    constructor(options) {
        super('This is not there, or not yours.', options);
    }
}
/** Somebody else wrote in between, and nothing was written. Read again. */
export class AgentRunMovedOn extends Error {
    name = 'AgentRunMovedOn';
    constructor(options) {
        super('Somebody else wrote here in the meantime.', options);
    }
}
/** The task still has to be done, so its words are still needed. */
export class AgentTaskNotOver extends Error {
    name = 'AgentTaskNotOver';
    constructor() {
        super('This task is not over yet.');
    }
}
/**
 * The kept events of a run do not fold: never expected, and nothing to try
 * again. `claim` takes its id in `leaveOut`, so that it holds up no other run.
 */
export class AgentRunUnreadable extends Error {
    runId;
    name = 'AgentRunUnreadable';
    constructor(runId, options) {
        super('The history of this run cannot be read.', options);
        this.runId = runId;
    }
}
/** One transaction. `company`: the person's; `null` is the worker. */
class Journal {
    client;
    company;
    clock;
    constructor(client, company, clock) {
        this.client = client;
        this.company = company;
        this.clock = clock;
    }
    async #ask(call, values) {
        try {
            const { rows } = await this.client.query(`SELECT platform.${call} AS answer`, values);
            return rows[0].answer;
        }
        catch (error) {
            const said = error instanceof Error ? error.message : '';
            if (said === 'agent.sequence')
                throw new AgentRunMovedOn({ cause: error });
            if (said === 'agent.unavailable' || said === 'agent.notYours')
                throw new AgentRunNotThere({ cause: error });
            throw error;
        }
    }
    async open(runId, { known, locked }) {
        const row = await this.#ask('agent_run_open($1,$2,$3,$4,$5)', [runId, this.company, known?.seq ?? 0, locked, RUN_STATE_VERSION]);
        if (!row)
            throw new AgentRunNotThere();
        let run = row.state ?? known?.run ?? null;
        try {
            for (const event of row.events)
                run = applyRunEvent(run, event);
        }
        catch (error) {
            throw new AgentRunUnreadable(runId, { cause: error });
        }
        if (row.heardAt !== null)
            run = runHeard(run, { fence: row.heardFence, at: row.heardAt });
        return {
            run: run,
            seq: row.seq,
            companyId: row.companyId,
            ownerId: row.ownerId,
            talkFrom: row.talkFrom,
            folded: row.events.length,
            now: Math.max(this.clock(row.now), run.at),
        };
    }
    /** Several at once, always locked in the same order. */
    async openAll(runIds, known) {
        const opened = new Map();
        for (const runId of [...new Set(runIds)].sort())
            opened.set(runId, await this.open(runId, {
                known: runId === known.run.runId ? known : undefined,
                locked: true,
            }));
        return opened;
    }
    /** The fold first; written is what it took, all of it or nothing. */
    async add(before, entries) {
        const run = entries.reduce((state, { event }) => applyRunEvent(state, event), before.run);
        return {
            ...before,
            run,
            seq: await this.#append(run, before.seq, entries),
        };
    }
    async begin(entries) {
        const run = entries.reduce((state, { event }) => applyRunEvent(state, event), null);
        return { run: run, seq: await this.#append(run, 0, entries) };
    }
    /** From one run to another, both locked: sent and arrived in one moment. */
    async tell(from, fence, to, words, at) {
        const { runId } = from.run;
        const after = await this.add(from, [
            {
                event: { kind: 'told', toRunId: to.other.run.runId, fence, at },
                words,
            },
        ]);
        await this.add(to.other, [
            {
                event: {
                    kind: 'wasTold',
                    fromRunId: runId,
                    ...nextChain(after.run),
                    at: to.at,
                },
                from: { runId, seq: after.seq },
            },
        ]);
        return after;
    }
    #append(run, seq, entries) {
        return this.#ask('agent_run_append($1,$2,$3,$4,$5)', [
            run.runId,
            this.company,
            seq,
            JSON.stringify(entries.map(({ event: { kind, at, ...data }, words, from }) => ({
                kind,
                at,
                data,
                contents: words ?? [],
                from,
            }))),
            JSON.stringify({
                status: run.status,
                standing: runStanding(run),
                nextAt: runDueAt(run, run.at),
            }),
        ]);
    }
    async now() {
        const { rows } = await this.client.query('SELECT floor(extract(epoch FROM clock_timestamp())*1000)::bigint AS now');
        return this.clock(Number(rows[0].now));
    }
    due(now, leaveOut) {
        return this.#ask('agent_run_due($1,$2)', [now, leaveOut]);
    }
    heard(run) {
        return this.#ask('agent_run_heard($1,$2,$3,$4)', [
            run.runId,
            run.fence,
            run.at,
            runDueAt(run, run.at),
        ]);
    }
    save({ run, seq }, talkFrom) {
        return this.#ask('agent_run_save($1,$2,$3,$4,$5)', [
            run.runId,
            seq,
            RUN_STATE_VERSION,
            JSON.stringify(run),
            talkFrom,
        ]);
    }
    /** `runId`: whose sister chats, for the worker; the person's are their own. */
    runs(runId, most) {
        return this.#ask('agent_runs_of($1,$2,$3)', [
            this.company,
            runId,
            most,
        ]);
    }
    async words(runId, after, most, leaveOut = []) {
        const words = await this.#ask('agent_run_words($1,$2,$3,$4,$5)', [runId, this.company, after, most, leaveOut]);
        if (!words)
            throw new AgentRunNotThere();
        return words;
    }
    erase(runId) {
        return this.#ask('agent_run_erase($1,$2)', [runId, this.company]);
    }
    lists(runId) {
        return this.#ask('agent_task_lists_of($1,$2)', [
            this.company,
            runId,
        ]);
    }
    async tasks(listId, runId, locked) {
        const row = await this.#ask('agent_tasks_open($1,$2,$3,$4)', [
            listId,
            this.company,
            runId,
            locked,
        ]);
        return (row && {
            tasks: row.events.reduce(applyTaskEvent, NO_TASKS),
            seq: row.seq,
            words: row.words,
        });
    }
    /** A list begins with its first task. */
    async changeTasks(listId, runId, entries) {
        const before = await this.tasks(listId, runId, true);
        const tasks = entries.reduce((list, { event }) => applyTaskEvent(list, event), before?.tasks ?? NO_TASKS);
        await this.#ask('agent_tasks_append($1,$2,$3,$4,$5)', [
            listId,
            this.company,
            runId,
            before?.seq ?? 0,
            JSON.stringify(entries.map(({ event: { kind, ...data }, words }) => ({
                kind,
                data,
                contents: words ?? [],
            }))),
        ]);
        return tasks;
    }
    /** What a run that is over still had is free for others. */
    async freeTasksOf(runId) {
        const lists = await this.#ask('agent_task_lists_worked($1)', [runId]);
        for (const listId of lists) {
            const list = await this.tasks(listId, runId, true);
            if (list?.tasks.some((t) => t.state === 'taken' && t.runId === runId))
                await this.changeTasks(listId, runId, [
                    { event: { kind: 'runEnded', runId } },
                ]);
        }
    }
    eraseTask(listId, taskId) {
        return this.#ask('agent_task_erase($1,$2,$3)', [
            listId,
            this.company,
            taskId,
        ]);
    }
}
const DATABASE_CLOCK = (database) => database;
export class AgentRunsOfPerson {
    pool;
    person;
    companyId;
    clock;
    constructor(pool, person, companyId, clock = DATABASE_CLOCK) {
        this.pool = pool;
        this.person = person;
        this.companyId = companyId;
        this.clock = clock;
    }
    #in(work) {
        return withTrustedRequestTransaction(this.pool, this.person, (client) => work(new Journal(client, this.companyId, this.clock)), 
        // What is read after waiting for a run must be what the other wrote.
        'read committed');
    }
    /** A new chat, with the first thing said in it. */
    begin({ title, ...run }, words) {
        return this.#in(async (journal) => {
            const at = await journal.now();
            await journal.begin([
                {
                    event: { kind: 'began', ...run, leadId: null, at },
                    words: title === undefined ? [] : [{ what: 'title', body: title }],
                },
                { event: { kind: 'said', at }, words },
            ]);
            return journal.open(run.runId, { locked: false });
        });
    }
    /**
     * The person speaks, answers, pauses, stops. What is written may depend on
     * how the run stands at that moment; what `entries` throws, writes nothing.
     */
    add(runId, entries, known) {
        return this.#in(async (journal) => {
            const { now, ...run } = await journal.open(runId, {
                known,
                locked: true,
            });
            return journal.add(run, (typeof entries === 'function' ? entries(run.run) : entries).map(({ event, words }) => ({ event: { ...event, at: now }, words })));
        });
    }
    open(runId, known) {
        return this.#in((journal) => journal.open(runId, { known, locked: false }));
    }
    list(most = 50) {
        return this.#in((journal) => journal.runs(null, most));
    }
    words(runId, after = 0, most = 200, leaveOut = []) {
        return this.#in((journal) => journal.words(runId, after, most, leaveOut));
    }
    /**
     * Of a run that has ended or rests, with its helpers. The number of parts
     * erased. One that rests may go on: who still has its words in memory hears
     * that they are gone.
     */
    erase(runId) {
        return this.#in(async (journal) => {
            const erased = await journal.erase(runId);
            const { now, ...run } = await journal.open(runId, { locked: true });
            if (!runEnded(run.run.status))
                await journal.add(run, [
                    {
                        event: { kind: 'named', at: now },
                        words: [{ what: 'erased', body: true }],
                    },
                ]);
            return erased;
        });
    }
    taskLists() {
        return this.#in((journal) => journal.lists(null));
    }
    tasks(listId) {
        return this.#in((journal) => journal.tasks(listId, null, false));
    }
    changeTasks(listId, entries) {
        return this.#in((journal) => journal.changeTasks(listId, null, signed(entries, null)));
    }
    /** Only of a task that is over: until then a chat may need its words. */
    eraseTask(listId, taskId) {
        return this.#in(async (journal) => {
            const list = await journal.tasks(listId, null, true);
            const task = list?.tasks.find((t) => t.taskId === taskId);
            if (!task)
                throw new AgentRunNotThere();
            if (task.state !== 'done' && task.state !== 'dropped')
                throw new AgentTaskNotOver();
            return journal.eraseTask(listId, taskId);
        });
    }
}
/** Who ends or takes a task is filled in here, never by the caller. */
const signed = (entries, runId) => entries.map(({ event, words }) => ({
    event: (['taken', 'done', 'givenBack', 'dropped'].includes(event.kind)
        ? { ...event, runId }
        : event),
    ...(words ? { words } : {}),
}));
/** By the worker that holds the run, now. */
const workerEntries = (entries, fence, at) => entries.map(({ event, words }) => ({
    event: {
        ...event,
        ...(event.kind === 'paused' ? {} : { fence }),
        at,
    },
    words,
}));
export class AgentRunWorker {
    pool;
    scope;
    workerId;
    clock;
    constructor(
    /**
     * The worker's login (`workerScopes` lists where it may work). Whoever makes
     * the pool calls `survivePoolClientErrors` on it: a connection that is cut would
     * otherwise end the whole process.
     */
    pool, scope, 
    /** Of this process since it started: a new one after every restart. */
    workerId, clock = DATABASE_CLOCK) {
        this.pool = pool;
        this.scope = scope;
        this.workerId = workerId;
        this.clock = clock;
        if (!workerId)
            throw new Error('a worker needs a name of its own');
    }
    #in(work) {
        return withWorkflowTransaction(this.pool, this.scope, (client) => work(new Journal(client, null, this.clock)));
    }
    /**
     * The next run that is due, now held; `null` when there is none. `knownTo`:
     * up to where the caller knows the words of a run. What came after that is
     * given along, if it is no more than `MOST_ALONG` parts.
     */
    async claim(leaveOut = [], knownTo) {
        const seen = [...leaveOut];
        for (;;) {
            const found = await this.#in(async (journal) => {
                const runId = await journal.due(await journal.now(), seen);
                if (runId === null)
                    return null;
                seen.push(runId);
                const { now, ...opened } = await journal.open(runId, { locked: true });
                let run = opened;
                let act = nextRunAct(run.run, this.workerId, now);
                if (act.do === 'endWaits') {
                    run = await journal.add(run, act.waitIds.map((waitId) => ({
                        event: { kind: 'timeUp', waitId, at: now },
                    })));
                    act = nextRunAct(run.run, this.workerId, now);
                }
                if (act.do === 'nothing' || !runFree(run.run, now))
                    return 'next';
                run = await journal.add(run, [
                    { event: { kind: 'taken', workerId: this.workerId, at: now } },
                ]);
                const after = knownTo?.(runId) ?? null;
                const words = 
                // Then the reader begins with the summary, not with the first word.
                after === null || (after === 0 && run.talkFrom !== null)
                    ? null
                    : await journal.words(runId, after, MOST_ALONG + 1);
                return {
                    ...run,
                    folded: opened.folded,
                    fence: run.run.fence,
                    ...(words && words.length <= MOST_ALONG ? { words } : {}),
                };
            });
            if (found !== 'next')
                return found;
        }
    }
    /** Locks the run, and others it takes along, if it is still this worker's. */
    #held(held, others, work) {
        return this.#in(async (journal) => {
            const { runId } = held.run;
            const opened = await journal.openAll([runId, ...others], held);
            const { run, seq, companyId, ownerId, talkFrom, now } = opened.get(runId);
            // Also for what carries no fence of its own, as `paused`.
            if (!run.worker || run.fence !== held.fence)
                throw new RunRefusal('notTheWorker');
            return work(journal, { run, seq, companyId, ownerId, talkFrom, fence: held.fence }, now, opened);
        });
    }
    /**
     * What the AI did. All of it is written, or nothing. When it ends the run,
     * its lead is told and its tasks are free, in the same moment.
     */
    add(held, entries) {
        const { runId, leadId } = held.run;
        const ends = entries.some(({ event }) => event.kind === 'ended');
        return this.#held(held, ends && leadId !== null ? [leadId] : [], async (journal, mine, now, opened) => {
            const after = await journal.add(mine, workerEntries(entries, held.fence, now));
            if (!ends)
                return after;
            if (leadId !== null && runEnded(after.run.status)) {
                const lead = opened.get(leadId);
                await journal.add(lead, [
                    {
                        event: {
                            kind: 'helperEnded',
                            runId,
                            end: after.run.status,
                            spent: after.run.spent,
                            at: lead.now,
                        },
                    },
                ]);
            }
            await journal.freeTasksOf(runId);
            return after;
        });
    }
    /**
     * The same, if `takes` says so when it sees the run with its lead and all the
     * lead's helpers, as they are at that moment. The lead stays locked until it
     * is written, so of two of them only one at a time can ask: what they may do
     * together is never counted twice or not at all. `null`: nothing was written.
     */
    addTogether(held, entries, takes) {
        const { leadId } = held.run;
        return this.#held(held, leadId === null ? [] : [leadId], async (journal, mine, now, opened) => takes(await this.#together(journal, mine.run, leadId === null ? mine.run : opened.get(leadId).run))
            ? journal.add(mine, workerEntries(entries, held.fence, now))
            : null);
    }
    /** The run, its lead and the lead's helpers, to look at. */
    together(held) {
        return this.#in(async (journal) => {
            const { run } = await journal.open(held.run.runId, {
                known: held,
                locked: false,
            });
            return this.#together(journal, run, run.leadId === null
                ? run
                : (await journal.open(run.leadId, { locked: false })).run);
        });
    }
    async #together(journal, run, lead) {
        const runs = [lead];
        for (const { runId } of lead.helpers)
            runs.push(runId === run.runId
                ? run
                : (await journal.open(runId, { locked: false })).run);
        return runs;
    }
    /** Still there. The answer shows what came in meanwhile, a Stop above all. */
    heard(held) {
        return this.#held(held, [], async (journal, mine, now) => {
            const run = applyRunEvent(mine.run, {
                kind: 'heard',
                fence: held.fence,
                at: now,
            });
            await journal.heard(run);
            return { ...mine, run };
        });
    }
    /**
     * Keeps how a long run stands now, so that whoever takes it up does not read
     * it from the first event. `talkFrom`: the event with a new summary.
     */
    save(held, talkFrom = null) {
        return this.#held(held, [], async (journal, mine) => {
            await journal.save(mine, talkFrom);
            return { ...mine, talkFrom: talkFrom ?? mine.talkFrom };
        });
    }
    /** The other chats of its person in its company, and itself. */
    chats(held, most = 200) {
        return this.#in((journal) => journal.runs(held.run.runId, most));
    }
    /**
     * Writes to another chat of the same person in the same company. `then` is
     * written in the same moment, so that it is never told twice.
     */
    tell(held, toRunId, words, then = []) {
        return this.#held(held, [toRunId], async (journal, mine, now, opened) => {
            const other = opened.get(toRunId);
            const after = await journal.tell(mine, held.fence, { other, at: other.now }, words, now);
            return this.#then(journal, after, then, now);
        });
    }
    #then(journal, held, entries, now) {
        return entries.length === 0
            ? Promise.resolve(held)
            : journal.add(held, workerEntries(entries, held.fence, now));
    }
    /**
     * `mayWrite` is never more than the lead's. `first` is what the lead tells
     * it to do, `then` what is written in the lead in the same moment.
     */
    beginHelper(held, helper, words, first = null, then = []) {
        return this.#held(held, [], async (journal, mine, now) => {
            const { runId, limit } = helper;
            const after = await journal.add(mine, [
                {
                    event: {
                        kind: 'helperBegan',
                        runId,
                        limit,
                        fence: held.fence,
                        at: now,
                    },
                },
            ]);
            const begun = await journal.begin([
                {
                    event: {
                        kind: 'began',
                        runId,
                        leadId: held.run.runId,
                        limit,
                        mayWrite: mine.run.mayWrite && helper.mayWrite,
                        at: now,
                    },
                    words,
                },
            ]);
            const told = first === null
                ? after
                : await journal.tell(after, held.fence, { other: { ...after, ...begun }, at: now }, first, now);
            return this.#then(journal, told, then, now);
        });
    }
    /** Asks its helpers to stop; each ends by itself and says so. */
    stopHelpers(held) {
        const working = held.run.helpers.filter((h) => h.state === 'working');
        return this.#held(held, working.map((h) => h.runId), async (journal, mine, _now, opened) => {
            for (const { runId } of working) {
                const helper = opened.get(runId);
                if (runEnded(helper.run.status) || helper.run.status === 'stopping')
                    continue;
                await journal.add(helper, [
                    { event: { kind: 'stopAsked', at: helper.now } },
                ]);
            }
            return mine;
        });
    }
    words(held, after = 0, most = 1000) {
        return this.#in((journal) => journal.words(held.run.runId, after, most));
    }
    taskLists(held) {
        return this.#in((journal) => journal.lists(held.run.runId));
    }
    tasks(held, listId) {
        return this.#in((journal) => journal.tasks(listId, held.run.runId, false));
    }
    /**
     * The run stays locked, so it cannot end while it takes a task. `then` is
     * written in the run in the same moment.
     */
    changeTasks(held, listId, entries, then = []) {
        return this.#held(held, [], async (journal, mine, now) => {
            await journal.changeTasks(listId, held.run.runId, signed(entries, held.run.runId));
            return this.#then(journal, mine, then, now);
        });
    }
}
