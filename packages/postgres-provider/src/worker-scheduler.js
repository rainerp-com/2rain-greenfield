/** Run one pass at a time, and drain the current pass on shutdown. */
export function superviseWorkerPolls(workers, reportFailure, interval = 1_000) {
    let stopped = false;
    let timer;
    async function poll() {
        try {
            for (const worker of workers) {
                try {
                    await worker.poll();
                }
                catch {
                    reportFailure();
                }
            }
        }
        finally {
            if (!stopped)
                timer = setTimeout(() => {
                    active = poll();
                }, interval).unref();
        }
    }
    let active = poll();
    return async () => {
        stopped = true;
        clearTimeout(timer);
        await active;
    };
}
