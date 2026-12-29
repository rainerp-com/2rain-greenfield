/**
 * LINES-AT-ONCE-1: a long piece of work, one at a time for a whole host, so it
 * never takes the connections of the people who save beside it. Whoever comes
 * while another runs waits here, holding nothing, and is told so in time.
 */
export type Waits = (milliseconds: number) => {
  readonly over: Promise<void>;
  readonly stop: () => void;
};
const byTheClock: Waits = (milliseconds) => {
  let stop: () => void = () => undefined;
  const over = new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, milliseconds);
    stop = () => clearTimeout(timer);
  });
  return { over, stop: () => stop() };
};

/** Null: the turn did not come in time, and nothing was begun. */
export type OneAtATime = <T>(work: () => Promise<T>) => Promise<T | null>;

export function oneAtATime(
  patience: number,
  waits: Waits = byTheClock,
): OneAtATime {
  let last: Promise<void> = Promise.resolve();
  let waiting = 0;
  return async (work) => {
    let done: () => void = () => undefined;
    const before = last;
    const mine = new Promise<void>((resolve) => {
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
        if (!came) return null;
      }
      return await work();
    } finally {
      waiting -= 1;
      done();
    }
  };
}
