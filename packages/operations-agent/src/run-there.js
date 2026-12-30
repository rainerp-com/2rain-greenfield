/**
 * AI-BASE-1: whether somebody is in a chat. The one place that says it: for the
 * limits "only when nobody is in the chat", for a question to a person, for a
 * routine.
 *
 * Somebody is there when a page of that person asked for this chat within the
 * last minute. A page asks only while the chat is open on it and can be seen,
 * so one that was closed, or a computer that went to sleep, is gone after that
 * minute. How the work came about (`RunState.chain`) says nothing of it.
 *
 * It is kept in memory. After a restart, and for a worker without pages,
 * nobody is there until a page asks again: in doubt a limit holds.
 */
export const THERE_MILLISECONDS = 60_000;
export class SomebodyThere {
    clock;
    #asked = new Map();
    /** The clock only goes forward. */
    constructor(clock = () => performance.now()) {
        this.clock = clock;
    }
    /** A page of the run's own person asked for it, now. */
    asked(runId) {
        const now = this.clock();
        for (const [one, at] of this.#asked)
            if (now - at > THERE_MILLISECONDS)
                this.#asked.delete(one);
        this.#asked.set(runId, now);
    }
    in(runId) {
        const at = this.#asked.get(runId);
        return at !== undefined && this.clock() - at <= THERE_MILLISECONDS;
    }
}
