const byTheClock = (milliseconds) => {
    let stop = () => undefined;
    const over = new Promise((resolve) => {
        const timer = setTimeout(resolve, milliseconds);
        stop = () => clearTimeout(timer);
    });
    return { over, stop: () => stop() };
};
export function oneAtATime(patience, waits = byTheClock) {
    let last = Promise.resolve();
    let waiting = 0;
    return async (work) => {
        let done = () => undefined;
        const before = last;
        const mine = new Promise((resolve) => {
            done = resolve;
        });
        // One that gave up is passed over: the next still waits for those before.
        last = before.then(() => mine);
        waiting += 1;
        try {
            if (waiting > 1) {
                const wait = waits(patience);
                const came = await Promise.race([
                    before.then(() => true),
                    wait.over.then(() => false),
                ]);
                wait.stop();
                if (!came)
                    return null;
            }
            return await work();
        }
        finally {
            waiting -= 1;
            done();
        }
    };
}
