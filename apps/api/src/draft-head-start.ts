import { AsyncLocalStorage } from 'node:async_hooks';

/** Releases remembered as started, newest last. */
const REMEMBERED = 8;

/**
 * CUSTOMIZE-OPEN-1: a save first compiles the live release's own changes
 * again, to prove they reproduce it, and only then the new change. The first
 * part depends on the live release alone, and the drafting service keeps it
 * by the digest of everything it read. So it is done once per live release
 * while the author fills in the form, not after "Save draft".
 *
 * It answers nobody and decides nothing: a save repeats every check and finds
 * the compiled steps only if its own inputs are the same bytes. It runs
 * outside the request that asked (none of its snapshot, deadline or
 * evidence) and only while no draft is being worked on; one that met a draft is
 * tried at the next opening. One that FAILED is not tried again for that
 * release in this process: the time limit or a lineage that does not reproduce
 * would hold the one draft slot at every opening. It is logged once, without
 * data, and a save works it out itself.
 */
export function draftHeadStart(options: {
  readonly run: (task: () => Promise<void>) => Promise<void>;
  readonly idle: () => boolean;
  /** Lets the page that asked be answered first. */
  readonly delayMilliseconds?: number;
}) {
  const outsideRequests = AsyncLocalStorage.snapshot();
  const started = new Set<string>();
  /** Never evicted: one short ID per release that failed. */
  const failed = new Set<string>();
  const timers = new Set<NodeJS.Timeout>();
  return {
    start(releaseId: string, task: () => Promise<void>): void {
      if (started.has(releaseId) || failed.has(releaseId)) return;
      started.add(releaseId);
      while (started.size > REMEMBERED)
        started.delete(started.values().next().value!);
      outsideRequests(() => {
        const timer = setTimeout(() => {
          timers.delete(timer);
          if (!options.idle()) return void started.delete(releaseId);
          options.run(task).catch(() => {
            failed.add(releaseId);
            console.error('CUSTOMIZE_HEAD_START_FAILED');
          });
        }, options.delayMilliseconds ?? 500);
        timer.unref();
        timers.add(timer);
      });
    },
    stop(): void {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    },
  };
}
