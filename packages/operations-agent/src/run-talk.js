import { withoutReasoning } from './turn.js';
/**
 * A plan as text. Its steps often use the same operation, whose definition is
 * long: each is written once.
 */
export function planText(kept) {
    const operations = Object.fromEntries(kept.steps.map(({ operation }) => [operation.operationId, operation]));
    return JSON.stringify({
        operations,
        ...kept,
        steps: kept.steps.map((step) => ({
            ...step,
            operation: step.operation.operationId,
        })),
    });
}
function planOfText(text) {
    const { operations, steps, ...rest } = JSON.parse(text);
    return {
        ...rest,
        steps: steps.map((step) => ({
            ...step,
            operation: operations[step.operation],
        })),
    };
}
const NOT_DONE = JSON.stringify({ error: 'stopped by the person' });
/** Reads into `talk` what it does not have yet, whole events only. */
export async function takeNewWords(talk, read) {
    for (;;) {
        const words = await read(talk.seq, 1000);
        const full = words.length === 1000;
        const last = words.at(-1)?.seq ?? 0;
        // A full page may end in the middle of an event: that one again.
        const whole = full ? words.filter(({ seq }) => seq < last) : words;
        if (full && whole.length === 0)
            throw new Error('an event of a run has too many words');
        talk.take(whole);
        if (!full)
            return;
    }
}
/** Kinds of words that no page shows: what the AI looked up on the way. */
export const NOT_SHOWN = [
    'given',
    'reply',
    'result',
    'deed',
    'deedEnd',
    'planEnd',
    'news',
    'waiting',
    'summed',
    'talk',
];
/** Below the store's own bound for one part. */
const MOST_IN_PART = 400_000;
/** Plans that are over and yet kept with a summary, for Undo and for talk of them. */
const LAST_PLANS = 20;
/** Records whose number the session goes on knowing after a summary. */
const LAST_RECORDS = 5_000;
/** All that was learned, each once, the newest last. */
function newest(all) {
    const identities = new Map();
    const touched = new Map();
    for (const news of all) {
        for (const [key, evidence] of news.identities) {
            identities.delete(key);
            identities.set(key, evidence);
        }
        for (const record of news.touched) {
            touched.delete(record.recordId);
            touched.set(record.recordId, record);
        }
    }
    return {
        identities: [...identities].slice(-LAST_RECORDS),
        currencies: [...new Set(all.flatMap(({ currencies }) => currencies))],
        touched: [...touched.values()].slice(-LAST_RECORDS),
    };
}
export class RunTalk {
    #entries = [];
    /** Which model said an entry: another one cannot read its own notes. */
    #by = new WeakMap();
    #system = null;
    #heard = [];
    #upTo = 0;
    /** What the person said, word for word, since the run began. */
    #words = [];
    /** The newest event of which the words are here. */
    seq = 0;
    /** The tools the last reply asked for, in its order. */
    open = [];
    plans = new Map();
    deeds = new Map();
    #news = [];
    /** What the person sees, from the beginning. */
    shown = [];
    request = '';
    company = '';
    spentBefore = 0;
    /** Calls of the model since something was given to it. */
    calls = 0;
    /** Plans made since then: what they changed belongs to the next answer. */
    since = new Set();
    /** Undone by the person since then; the model is told. */
    undone = [];
    /** What the chat is called. */
    title = '';
    /** Tool calls that wait for another chat, by their id. */
    waiting = new Map();
    /** What the chat that opened this one was called. */
    openedBy = '';
    /** The chat that opened this one has its answer. */
    reported = false;
    /**
     * The person has their answer to what was given last, or read why there is
     * none; nothing is left to say until something new is given.
     */
    answered = true;
    take(words) {
        for (const word of words) {
            this.seq = Math.max(this.seq, word.seq);
            if (word.fromRunId) {
                const { text, from, as, company } = (word.body ?? {});
                if (as === 'opened') {
                    this.openedBy = from ?? '';
                    this.company = company ?? '';
                    this.#words.push(`(The chat that opened you:) ${text ?? ''}`);
                }
                const card = { runId: word.fromRunId, name: from ?? '' };
                this.shown.push({ type: 'heard', ...card, text: text ?? '' });
                this.#hear(word.seq, 'told', text ?? '', null, card);
            }
            else if (word.body !== null)
                this.#take(word.seq, word);
        }
    }
    #hear(seq, kind, text, said = null, from = null) {
        this.#heard.push({ seq, kind, text, said, from });
    }
    #take(seq, word) {
        switch (word.what) {
            case 'said':
                this.shown.push({ type: 'said', text: word.body.text });
                this.#words.push(word.body.text);
                this.#hear(seq, 'said', word.body.text, word.body);
                break;
            case 'undo':
                this.#hear(seq, 'undo', word.body.changeId);
                break;
            case 'card': {
                const card = word.body;
                this.shown.push(card);
                if (card.type === 'answer' || card.type === 'error')
                    this.answered = true;
                if (card.type === 'undo') {
                    // The word that asked for it was carried out.
                    this.#heard = this.#heard.filter((one) => one.kind !== 'undo' || one.text !== card.changeId);
                    if (card.outcome === 'undone')
                        this.undone.push(String(card.text));
                }
                break;
            }
            case 'given':
                this.#closeCalls();
                this.#entries.push({ role: 'user', text: word.body.text });
                this.#upTo = word.body.upTo;
                this.#heard = this.#heard.filter((one) => one.seq > this.#upTo);
                this.request = word.body.request;
                this.company = word.body.company;
                this.spentBefore = word.body.spent;
                this.calls = 0;
                this.answered = false;
                this.reported = false;
                this.since.clear();
                this.undone.length = 0;
                break;
            case 'reply': {
                this.#closeCalls();
                const entry = JSON.parse(word.body.entry);
                this.#entries.push(entry);
                this.#by.set(entry, word.body.by);
                this.#system = word.body.system;
                this.open = entry.toolCalls.map((call) => ({ call, answer: null }));
                this.calls += 1;
                break;
            }
            case 'result': {
                const { callId, content, isError } = word.body;
                const open = this.open.find(({ call }) => call.id === callId);
                if (open)
                    open.answer = { content, isError };
                if (this.open.every(({ answer }) => answer))
                    this.#closeCalls();
                break;
            }
            case 'plan': {
                const kept = planOfText(word.body.plan);
                this.plans.set(kept.planId, {
                    kept,
                    callId: word.body.callId,
                    waitId: word.body.waitId,
                    results: new Map(),
                    over: false,
                    verified: false,
                });
                this.since.add(kept.planId);
                break;
            }
            case 'deed':
                this.deeds.set(word.body.no, word.body);
                break;
            case 'deedEnd': {
                const result = JSON.parse(word.body.result);
                this.plans.get(word.body.planId)?.results.set(result.step, result);
                break;
            }
            case 'planEnd': {
                const plan = this.plans.get(word.body.planId);
                if (plan) {
                    plan.over = true;
                    plan.verified = word.body.verified;
                }
                break;
            }
            case 'news':
                this.#news.push(word.body);
                break;
            case 'title':
                this.title = String(word.body);
                break;
            case 'erased':
                this.#forget();
                break;
            case 'told': {
                const { text, to, toRunId, as } = word.body;
                if (as === 'answer')
                    this.reported = true;
                // The person has just read it as this chat's own answer.
                else
                    this.shown.push({ type: 'told', runId: toRunId, name: to, text, as });
                break;
            }
            case 'waiting':
                this.waiting.set(word.body.callId, word.body);
                break;
            case 'summed':
                this.#entries.splice(0, this.#entries.length - word.body.keep, {
                    role: 'user',
                    text: word.body.text,
                });
                // What is kept was thought after words that are not there any more.
                this.#entries.forEach((entry, i) => {
                    const [bare] = withoutReasoning([entry]);
                    const by = this.#by.get(entry);
                    if (by !== undefined)
                        this.#by.set(bare, by);
                    this.#entries[i] = bare;
                });
                break;
            case 'talk':
                // For whoever begins here (`RunTalk.of`).
                break;
        }
    }
    /** Erased while it was in memory here: as if nothing had been said. */
    #forget() {
        this.#entries.length = 0;
        this.#system = null;
        this.#heard = [];
        this.#words.length = 0;
        this.open = [];
        this.plans.clear();
        this.deeds.clear();
        this.#news.length = 0;
        this.shown.length = 0;
        this.since.clear();
        this.undone.length = 0;
        this.waiting.clear();
        Object.assign(this, {
            ...{ request: '', company: '', title: '', openedBy: '' },
            ...{ calls: 0, reported: false, answered: true },
        });
    }
    /** The conversation as it is kept, for the one who shortens it. */
    get entries() {
        return this.#entries;
    }
    /**
     * What must never be summed up: the person's own words, what waits for them,
     * and what they decided. From the host, not from a model.
     */
    neverSummed(most) {
        const words = [...this.#words];
        // Very long ones, or very many: the first, which say what it is all
        // about, and the newest. The others are in what is summed up.
        const shown = [];
        let room = most;
        for (const text of [words.shift(), ...words.reverse()]) {
            if (text === undefined || text.length > room)
                break;
            room -= text.length;
            shown.push(text);
        }
        const said = [...shown.slice(0, 1), ...shown.slice(1).reverse()];
        const plans = [...this.plans.values()];
        const line = ({ kept, results }) => `${kept.planId}: ${kept.shown.steps.map(({ operationLabel, effect, targetLabel, target }) => [operationLabel ?? effect, targetLabel ?? target].filter(Boolean).join(' of ')).join('; ')} [${[...results.values()].map(({ outcome }) => outcome).join(', ') || 'not done'}]`;
        const open = plans.filter(({ over }) => !over).map(line);
        const over = plans.filter((plan) => plan.over).map(line);
        const waits = [...this.waiting.values()].map(({ name }) => name);
        const part = (title, lines) => lines.length ? [`${title}:`, ...lines.map((one) => `- ${one}`)] : [];
        return [
            ...part(this.#words.length > said.length
                ? `What the person said, word for word (${String(this.#words.length - said.length)} in the middle are left out)`
                : 'All that the person said, word for word', said.map((text) => JSON.stringify(text))),
            ...part('Plans that are not over', open),
            ...part('Plans that are over, the last ones', over.slice(-LAST_PLANS)),
            ...part('Chats you wait for', waits),
        ].join('\n');
    }
    /** The last change and the last answer: of the cards, only they count on. */
    #lastShown() {
        const change = this.shown.findLast((card) => Boolean(card.did ?? card.type === 'undo'));
        const answer = this.shown.findLast(({ type }) => type === 'answer');
        return this.shown.filter((card) => card === change || card === answer);
    }
    /** The talk as it is now, to begin from (`RunTalk.of`). */
    saved() {
        const plans = [...this.plans.values()];
        const last = new Set(plans.slice(-LAST_PLANS));
        const kept = plans.filter((plan) => !plan.over || last.has(plan) || this.since.has(plan.kept.planId));
        const ids = new Set(kept.map((plan) => plan.kept.planId));
        const text = JSON.stringify({
            seq: this.seq,
            entries: this.#entries.map((entry) => [
                entry,
                this.#by.get(entry) ?? null,
            ]),
            system: this.#system,
            heard: this.#heard,
            upTo: this.#upTo,
            words: this.#words,
            open: this.open,
            plans: kept.map(({ kept: plan, results, ...rest }) => ({
                ...rest,
                plan: planText(plan),
                results: [...results.values()],
            })),
            deeds: [...this.deeds.values()].filter(({ planId }) => ids.has(planId)),
            news: newest(this.#news),
            shown: this.#lastShown(),
            request: this.request,
            company: this.company,
            spentBefore: this.spentBefore,
            calls: this.calls,
            since: [...this.since],
            undone: this.undone,
            title: this.title,
            waiting: [...this.waiting.values()],
            openedBy: this.openedBy,
            reported: this.reported,
            answered: this.answered,
            // Letters outside ASCII as their numbers, so that no piece ends inside one.
        }).replace(/[\u007f-\u{10ffff}]/gu, (letter) => [...Array(letter.length).keys()]
            .map((at) => `\\u${letter.charCodeAt(at).toString(16).padStart(4, '0')}`)
            .join(''));
        const of = Math.ceil(text.length / MOST_IN_PART);
        return Array.from({ length: of }, (_, no) => ({
            no,
            of,
            text: text.slice(no * MOST_IN_PART, (no + 1) * MOST_IN_PART),
        }));
    }
    /** The talk that `saved` kept; `null` if a piece is not there any more. */
    static of(words) {
        const parts = words
            .filter(({ what, body }) => what === 'talk' && body !== null)
            .map(({ body }) => body)
            .sort((a, b) => a.no - b.no);
        if (parts.length === 0 || parts.length !== parts[0].of)
            return null;
        const kept = JSON.parse(parts.map(({ text }) => text).join(''));
        const talk = new RunTalk();
        for (const [entry, by] of kept.entries) {
            talk.#entries.push(entry);
            if (by !== null)
                talk.#by.set(entry, by);
        }
        talk.#system = kept.system;
        talk.#heard = kept.heard;
        talk.#upTo = kept.upTo;
        talk.#words.push(...kept.words);
        talk.open = kept.open;
        for (const { plan, results, ...rest } of kept.plans) {
            const known = planOfText(plan);
            talk.plans.set(known.planId, {
                ...rest,
                kept: known,
                results: new Map(results.map((result) => [result.step, result])),
            });
        }
        for (const deed of kept.deeds)
            talk.deeds.set(deed.no, deed);
        talk.#news.push(kept.news);
        talk.shown.push(...kept.shown);
        for (const planId of kept.since)
            talk.since.add(planId);
        talk.undone.push(...kept.undone);
        for (const one of kept.waiting)
            talk.waiting.set(one.callId, one);
        const { seq, request, company, spentBefore, calls } = kept;
        const { title, openedBy, reported, answered } = kept;
        return Object.assign(talk, {
            ...{ seq, request, company, spentBefore, calls },
            ...{ title, openedBy, reported, answered },
        });
    }
    /** Every tool that was asked for has an answer before anything else is said. */
    #closeCalls() {
        if (this.open.length === 0)
            return;
        this.#entries.push({
            role: 'tool',
            results: this.open.map(({ call, answer }) => ({
                id: call.id,
                content: answer?.content ?? NOT_DONE,
                isError: answer?.isError ?? true,
            })),
        });
        this.open = [];
    }
    /**
     * What was said and is not read yet. A Stop takes along what was said before
     * it, which only the state knows: the newest `run.unread` are left.
     */
    unread(run) {
        return run.unread === 0 ? [] : this.#heard.slice(-run.unread);
    }
    /** Said, and then stopped before the AI had read it. */
    stopped(run) {
        return this.#heard
            .slice(0, this.#heard.length - run.unread)
            .flatMap(({ kind, text }) => (kind === 'said' ? [text] : []));
    }
    /**
     * The conversation to replay. A reply goes back unchanged only to the model
     * that gave it, and with its reasoning only after the same system prompt.
     */
    conversation(system, model) {
        const entries = this.#entries.map((entry) => {
            if (entry.role !== 'assistant' || this.#by.get(entry) === model)
                return entry;
            return {
                role: 'assistant',
                text: entry.text || (entry.toolCalls.length ? '' : '(no reply)'),
                toolCalls: entry.toolCalls,
            };
        });
        return this.#system === system ? entries : withoutReasoning(entries);
    }
    /** Gives a new session what the one before it knew. */
    restore(session, run) {
        for (const news of this.#news)
            session.learnNews(news);
        for (const plan of this.plans.values()) {
            const { kept, waitId } = plan;
            const answer = run.waits.find((wait) => wait.waitId === waitId)?.state;
            for (const deed of this.deeds.values())
                if (deed.planId === kept.planId &&
                    !plan.results.has(deed.step) &&
                    run.steps[deed.no - 1]?.state === 'settled')
                    plan.results.set(deed.step, {
                        step: deed.step,
                        operationId: deed.operationId,
                        outcome: 'failed',
                        recordId: null,
                        revision: null,
                        error: 'nobody could find out whether this was done; a person has looked at it',
                    });
            const status = waitId === null || answer === 'yes'
                ? 'approved'
                : answer === 'open'
                    ? 'waiting'
                    : 'declined';
            session.restorePlan(kept, {
                status,
                byPerson: answer === 'yes' || kept.undoes !== undefined,
                results: [...plan.results.values()].sort((a, b) => a.step - b.step),
                over: plan.over,
                verified: plan.verified,
            });
        }
        session.noteRequest(this.request);
    }
    /** What it said last, for the chat that opened it. */
    lastAnswer() {
        const card = this.shown.findLast(({ type }) => type === 'answer');
        return typeof card?.text === 'string' ? card.text : '';
    }
    /** The last change, if the person may still take it back. */
    lastChange() {
        for (const card of [...this.shown].reverse()) {
            if (card.type === 'undo' && card.outcome === 'undone')
                return null;
            if (card.type !== 'answer' && card.type !== 'error')
                continue;
            const did = card.did;
            if (did)
                return did.undoable ? did : null;
        }
        return null;
    }
}
