/**
 * CURE-1: fixes for one fault of a set-up, for a person who asked for them. They
 * are looked for in a thread of their own (`setup-cure-worker.ts`), and each one
 * that is found is then tried as an ordinary draft is, by today's compiler and
 * everything else a draft is asked, up to the moment where it would be saved. The
 * design that comes out is checked once more. Only what passes all that is told.
 *
 * It writes nothing. Nobody waits for it longer than they say: it goes on behind
 * them, and its answer is kept in the memory of the server for the next look.
 */
import {
  faultKey,
  isFault,
  toldChange,
} from '../../canonical-model/src/config-told.js';
import {
  curesFor,
  isCuresFound,
  type CureJob,
  type CuresFound,
  type FoundCure,
  type ToldCures,
} from '../../customization/src/config-cure-told.js';
import type { Change, Worked } from '../../customization/src/config-cure.js';
import {
  requestDeadline,
  withinTime,
} from '../../runtime/src/request-deadline.js';
import { inThread, type SetUpChecker } from './setup-check.js';

/** One is looked for at a time by one server, and so many more may wait. */
const WAITING = 3;
const LONGEST_MS = 60_000;
const KEPT = 24;
/** All of it, for one person: the thread, and every fix as a draft. */
const ALL_MS = 240_000;
/** So many times what an earlier change becomes is worked out and asked again. */
const ROUNDS = 3;
/** So many are tried as a draft, and so many shown. */
const TRIED = 5;
const SHOWN = 3;

export type Tried =
  /** The design that the draft would make, as it is stored. */
  { readonly design: Uint8Array } | { readonly refused: string };
/** What the server does for one person who asks. Every part of it reads as that
 * person, and is refused what they are refused. */
export interface CureAsked {
  /** Who asks, about what, on which live design. */
  readonly key: string;
  readonly job: () => Promise<Omit<CureJob, 'worked'> | null>;
  readonly work: (sent: Change) => Promise<Worked>;
  readonly may: (change: Change) => boolean;
  /** Null: too many others are being tried. */
  readonly tries: (change: Change) => Promise<Tried | null>;
  /** The design that the fault was told of: with the open change in it. */
  readonly told: () => Promise<Uint8Array>;
}
type Answer = Exclude<ToldCures, { state: 'looking' } | { state: 'found' }>;
type Found =
  | Answer
  | {
      readonly state: 'found';
      readonly cures: readonly FoundCure[];
      readonly cut: boolean;
    };
export type SetUpCures = (
  asked: CureAsked,
  waitMs: number,
) => Promise<Found | { readonly state: 'looking' }>;

export function setUpCures({
  check,
  digest,
  broke,
  run = (job, longestMs) => inThread(job, longestMs, 'setup-cure-worker'),
}: {
  readonly check: SetUpChecker;
  readonly digest: (design: Uint8Array) => string;
  /** Told of what broke, and of a fix that was found and cannot be drafted. */
  readonly broke: (error: unknown) => void;
  /** Test seam: one round, in the place of the thread. */
  readonly run?: (job: CureJob, longestMs: number) => Promise<unknown>;
}): SetUpCures {
  const kept = new Map<string, Found>();
  const under = new Map<string, Promise<Found>>();
  let last: Promise<unknown> = Promise.resolve();
  const keep = (key: string, said: Found) => {
    kept.delete(key);
    kept.set(key, said);
    for (const old of kept.keys()) {
      if (kept.size <= KEPT) break;
      kept.delete(old);
    }
  };
  const checked = async (design: Uint8Array) => {
    const said = await check(
      digest(design),
      () => Promise.resolve(design),
      LONGEST_MS,
    );
    if (said.is !== 'checked')
      throw new Error(`A fix could not be checked: ${said.is}.`);
    return said.design;
  };
  const look = async (asked: CureAsked): Promise<Found> => {
    const job = await asked.job();
    if (!job) return { state: 'gone' };
    const worked = new Map<string, Worked>();
    let found: CuresFound;
    for (let round = 0; ; round += 1) {
      const said = await run({ ...job, worked: [...worked] }, LONGEST_MS);
      if (!isCuresFound(said))
        throw new Error('The look for a fix gave an answer nobody knows.');
      found = said;
      if (found.is !== 'wants') break;
      if (round === ROUNDS)
        throw new Error('The look for a fix asked for more every time.');
      for (const sent of found.wants)
        worked.set(JSON.stringify(sent), await asked.work(sent));
    }
    if (found.is === 'gone') return { state: 'gone' };
    const before = found.cures.length
      ? await checked(await asked.told())
      : undefined;
    const live =
      before && job.pending.length ? await checked(job.live) : before;
    const cures: FoundCure[] = [];
    let tried = 0;
    let closed = false;
    for (const cure of found.cures) {
      if (tried === TRIED || cures.length === SHOWN) break;
      if (!asked.may(cure.change)) {
        closed = true;
        continue;
      }
      tried += 1;
      const made = await asked.tries(cure.change);
      if (!made) return { state: 'busy' };
      if ('refused' in made) {
        broke(new Error(`A fix that was found is refused: ${made.refused}`));
        continue;
      }
      // What a draft writes into a change is in this design, and not in the copy
      // on which the fix was found.
      const after = await checked(made.design);
      const from = cure.goes === 'first' ? live! : before!;
      if (
        toldChange(from, after).brings.length ||
        after.findings.some(
          (one) => isFault(one) && faultKey(one) === job.fault,
        )
      )
        continue;
      cures.push(cure);
    }
    return {
      state: 'found',
      cures,
      // That there is another way is said, and nothing else of it.
      cut: found.cut || closed || (cures.length < SHOWN && tried === TRIED),
    };
  };
  const inTurn = (asked: CureAsked): Promise<Found> => {
    // It goes on behind whoever asked, so their own time does not end it.
    const mine = last.then(() => {
      const end = performance.now() + ALL_MS;
      return requestDeadline.run(
        () => Math.max(1, Math.floor(end - performance.now())),
        () => look(asked),
      );
    });
    last = mine.catch(() => undefined);
    return mine
      .catch((error: unknown): Found => {
        broke(error);
        return { state: 'notLooked' };
      })
      .then((said) => {
        // What broke or found no room is looked for anew when somebody asks.
        if (said.state !== 'busy') keep(asked.key, said);
        return said;
      });
  };
  return async (asked, waitMs) => {
    const known = kept.get(asked.key);
    if (known) {
      if (known.state === 'notLooked') kept.delete(asked.key);
      return known;
    }
    let mine = under.get(asked.key);
    if (!mine) {
      if (under.size > WAITING) return { state: 'busy' };
      mine = inTurn(asked).finally(() => under.delete(asked.key));
      under.set(asked.key, mine);
    }
    const waited = mine;
    return (await withinTime(waitMs, () => waited)) ?? { state: 'looking' };
  };
}
/** For a test, or wherever no thread is wanted. */
export const curesHere = (job: CureJob): Promise<unknown> =>
  Promise.resolve(curesFor(structuredClone(job)));
