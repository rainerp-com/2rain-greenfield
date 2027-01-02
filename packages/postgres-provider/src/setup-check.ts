/**
 * GATE-1: the check of a whole design, in a thread of its own that ends with it.
 * Nobody waits for it longer than they say; it goes on behind them, and its
 * answer is kept by the digest of the design, so that it is worked out once.
 *
 * It is kept in the memory of the server and in no table: a version of ours that
 * knows more of a design starts anew, and no login gets a right for it.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';

import {
  isCheckedSetUp,
  type CheckedSetUp,
} from '../../canonical-model/src/config-told.js';
import type {
  CureJob,
  DraftedJob,
} from '../../customization/src/config-cure-told.js';
import { withinTime } from '../../runtime/src/request-deadline.js';
import type { PeopleJob } from './setup-people.js';

/** Designs checked at once by one server, and how many more may wait. */
const AT_ONCE = 2;
const WAITING = 6;
/** A thread that takes longer hangs, or has a design beyond all others. */
const LONGEST_MS = 30_000;
const KEPT = 24;

/** `tooLong`: kept like an answer, for the same design takes as long again. */
export type SetUpAnswer =
  | { readonly is: 'checked'; readonly design: CheckedSetUp }
  | { readonly is: 'tooLong' | 'broke' | 'busy' };
export interface SetUpChecker {
  /** `design` is read only where no answer is kept. Never throws. */
  (
    digest: string,
    design: () => Promise<Uint8Array>,
    waitMs: number,
  ): Promise<SetUpAnswer | { readonly is: 'notInTime' }>;
}

export interface SetUpCheckerOptions {
  /** Told of a check that broke: for whoever looks after the application. */
  readonly broke: (error: unknown) => void;
  /** Test seam: one check, in the place of the thread. */
  readonly run?: (design: Uint8Array, longestMs: number) => Promise<unknown>;
  readonly longestMs?: number;
}

class TooLong extends Error {}

export function setUpChecker(options: SetUpCheckerOptions): SetUpChecker {
  const { broke, run = inThread, longestMs = LONGEST_MS } = options;
  const kept = new Map<string, SetUpAnswer>();
  const under = new Map<string, Promise<SetUpAnswer>>();
  const waiting: (() => void)[] = [];
  let working = 0;
  const turn = async (): Promise<boolean> => {
    if (working < AT_ONCE) {
      working += 1;
      return true;
    }
    if (waiting.length >= WAITING) return false;
    // Whoever is done hands its place on, so `working` stays as it is.
    await new Promise<void>((resolve) => waiting.push(resolve));
    return true;
  };
  const done = () => {
    const next = waiting.shift();
    if (next) next();
    else working -= 1;
  };
  const check = async (
    digest: string,
    bytes: Uint8Array,
  ): Promise<SetUpAnswer> => {
    if (!(await turn())) return { is: 'busy' };
    try {
      const answer = await run(bytes, longestMs);
      if (!isCheckedSetUp(answer))
        throw new Error('The check of a set-up gave an answer nobody knows.');
      const said = { is: 'checked', design: answer } as const;
      keep(digest, said);
      return said;
    } catch (error) {
      broke(error);
      if (!(error instanceof TooLong)) return { is: 'broke' };
      const said = { is: 'tooLong' } as const;
      keep(digest, said);
      return said;
    } finally {
      done();
    }
  };
  const keep = (digest: string, said: SetUpAnswer) => {
    kept.delete(digest);
    kept.set(digest, said);
    for (const old of kept.keys()) {
      if (kept.size <= KEPT) break;
      kept.delete(old);
    }
  };
  const readAndCheck = async (
    digest: string,
    design: () => Promise<Uint8Array>,
  ): Promise<SetUpAnswer> => {
    let asked = under.get(digest);
    if (!asked) {
      let bytes: Uint8Array;
      try {
        // Read while whoever asks is still there: it is their own read.
        bytes = await design();
      } catch (error) {
        broke(error);
        return { is: 'broke' };
      }
      asked = under.get(digest);
      if (!asked) {
        asked = check(digest, bytes).finally(() => under.delete(digest));
        under.set(digest, asked);
      }
    }
    return asked;
  };
  return async (digest, design, waitMs) => {
    const known = kept.get(digest);
    if (known) {
      keep(digest, known);
      return known;
    }
    return (
      (await withinTime(waitMs, () => readAndCheck(digest, design))) ?? {
        is: 'notInTime',
      }
    );
  };
}

/** One design in a fresh thread. PEOPLE-1 sends anonymous seats with it,
 * without ever passing a staff result through the cache of designs. */
export function inThread(
  design: Uint8Array | PeopleJob,
  longestMs: number,
): Promise<unknown> {
  return threadOf('setup-check-worker', design, longestMs);
}
/** CURE-1: fixes for a fault, or the drafts of some, in a thread of their own. */
export function curesInThread(
  job: CureJob | DraftedJob,
  longestMs: number,
): Promise<unknown> {
  return threadOf('setup-cure-worker', job, longestMs);
}
async function threadOf(
  worker: string,
  design: unknown,
  longestMs: number,
): Promise<unknown> {
  const typescript = import.meta.url.endsWith('.ts');
  const module = new URL(
    `./${worker}.` + (typescript ? 'ts' : 'js'),
    import.meta.url,
  );
  const options = {
    env: {},
    execArgv: [],
    resourceLimits: { maxOldGenerationSizeMb: 768, stackSizeMb: 4 },
    workerData: design,
  };
  // A thread has none of the loaders of its process. From source (tests,
  // development) it needs the one for TypeScript, and built the one with which
  // the server starts, or it finds no package (`scripts/start-production.mjs`).
  const loader = typescript
    ? `import(${JSON.stringify(
        pathToFileURL(createRequire(import.meta.url).resolve('tsx/esm/api'))
          .href,
      )}).then(({ register }) => register())`
    : `import('node:module').then(({ register }) => register(${JSON.stringify(
        new URL('../../../../scripts/production-resolve.mjs', import.meta.url)
          .href,
      )}))`;
  const thread = new Worker(
    `${loader}.then(() => import(${JSON.stringify(module.href)}))`,
    { ...options, eval: true },
  );
  // A server that is being closed does not wait for a warning.
  thread.unref();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<unknown>((resolve, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new TooLong(
              `The check of a set-up was ended after ${String(longestMs)} ms.`,
            ),
          ),
        longestMs,
      );
      timer.unref();
      thread.once('message', resolve);
      thread.once('error', reject);
      thread.once('exit', () =>
        reject(new Error('The check of a set-up ended without an answer.')),
      );
    });
  } finally {
    clearTimeout(timer);
    await thread.terminate();
  }
}
