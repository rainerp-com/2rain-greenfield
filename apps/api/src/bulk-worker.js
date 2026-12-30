import { bulkJobsDue, } from '../../../packages/postgres-provider/src/bulk-jobs.js';
/** Jobs beside each other, and how long one piece of work of a job lasts. */
const JOBS = 2;
const TURN_MILLISECONDS = 2_000;
/** After a fault a job waits, longer each time, and never gives up. */
const RESTS = [1_000, 5_000, 30_000, 120_000];
export function startBulkWorker(options) {
    const { runtime, workerPool } = options;
    const { agentRuns, bulkJobs } = runtime;
    if (!agentRuns || !bulkJobs)
        throw new Error('bulk jobs go on by themselves in the local demo only');
    const poll = options.pollMilliseconds ?? 500;
    const trouble = options.onTrouble ??
        ((error, jobId) => {
            process.stderr.write(`BULK_JOB_FAILED ${jobId ?? '-'} ${error instanceof Error ? error.name : 'unknown'}\n`);
        });
    const closing = new AbortController();
    const people = new Map();
    const cookieOf = async (principalId) => {
        for (const cookie of people.has(principalId) ? [] : options.cookies)
            people.set(await runtime.entry.run({ headers: { cookie } }, (view) => Promise.resolve(view.principalId)), cookie);
        return people.get(principalId);
    };
    const under = new Map();
    const rests = new Map();
    const work = async ({ jobId, companyId, ownerId }) => {
        try {
            const cookie = await cookieOf(ownerId);
            if (cookie === undefined)
                throw new Error('nobody in this demo is the person of this job');
            for (let before = -1; !closing.signal.aborted;) {
                const job = await runtime.entry.run({ headers: { cookie } }, (view) => bulkJobs.advance(view, companyId, jobId, TURN_MILLISECONDS, closing.signal));
                rests.delete(jobId);
                const now = job.done + job.skipped + job.failed;
                // The rest is in other hands: looked at again with the next poll.
                if (job.state !== 'running' || now === before)
                    return;
                before = now;
            }
        }
        catch (error) {
            const times = (rests.get(jobId)?.times ?? 0) + 1;
            rests.set(jobId, {
                times,
                until: Date.now() + RESTS[Math.min(times, RESTS.length) - 1],
            });
            if (!closing.signal.aborted)
                trouble(error, jobId);
        }
    };
    const loop = (async () => {
        while (!closing.signal.aborted) {
            try {
                if (under.size < JOBS)
                    for (const job of await bulkJobsDue(workerPool, agentRuns.scope)) {
                        if (under.size >= JOBS)
                            break;
                        if (under.has(job.jobId) ||
                            (rests.get(job.jobId)?.until ?? 0) > Date.now())
                            continue;
                        under.set(job.jobId, work(job).finally(() => under.delete(job.jobId)));
                    }
            }
            catch (error) {
                if (!closing.signal.aborted)
                    trouble(error, null);
            }
            await new Promise((resolve) => {
                const timer = setTimeout(done, poll);
                function done() {
                    clearTimeout(timer);
                    closing.signal.removeEventListener('abort', done);
                    resolve();
                }
                closing.signal.addEventListener('abort', done);
            });
        }
    })();
    return {
        async close() {
            closing.abort();
            await loop;
            await Promise.all(under.values());
        },
    };
}
