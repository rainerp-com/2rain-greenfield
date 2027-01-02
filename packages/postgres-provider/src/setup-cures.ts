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
import { faultKey, toldChange } from '../../canonical-model/src/config-told.js';
import {
  cureWork,
  isCuresFound,
  isDraftsRead,
  type CureJob,
  type CuresFound,
  type DraftedJob,
  type FoundCure,
  type ToldCures,
} from '../../customization/src/config-cure-told.js';
import {
  stands,
  type Change,
  type Worked,
} from '../../customization/src/config-cure.js';
import {
  requestDeadline,
  withinTime,
} from '../../runtime/src/request-deadline.js';
import { curesInThread, type SetUpChecker } from './setup-check.js';

/** One is looked for at a time by one server, one for each person, and so many
 * more may wait. */
const WAITING = 3;
const LONGEST_MS = 60_000;
const KEPT = 24;
/** What took longer than that and came to nothing is not begun anew before so
 * long: nobody keeps the server busy by asking. The same where a draft was refused,
 * for what refused it may be another by then. */
const DEAR_MS = 20_000;
const REST_MS = 600_000;
/** All of it, for one person: the thread, and every fix as a draft. */
const ALL_MS = 240_000;
/** So many times what an earlier change becomes is worked out and asked again. */
const ROUNDS = 3;
/** So many are tried as a draft, and so many shown. */
const TRIED = 5;
const SHOWN = 3;

export type Tried =
  /** The design that the draft would make, as it is stored. */
  | { readonly design: Uint8Array }
  /** By its code alone: the words hold names. `moved`: what is live is being
   * changed, or is another by now, so this says nothing of the fix. */
  | { readonly refused: string; readonly moved?: true };
/** What the server does for one person who asks. Every part of it reads as that
 * person, and is refused what they are refused. */
export interface CureAsked {
  /** Who asks, and the same with about what, on which live design. */
  readonly who: string;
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
  run = curesInThread,
  stopped = () => false,
  allMs = ALL_MS,
}: {
  readonly check: SetUpChecker;
  readonly digest: (design: Uint8Array) => string;
  /** Told of what broke, and of a fix that was found and cannot be drafted. */
  readonly broke: (error: unknown) => void;
  /** Test seam: one round, in the place of the thread. */
  readonly run?: (
    job: CureJob | DraftedJob,
    longestMs: number,
  ) => Promise<unknown>;
  /** The server is being closed: what waits is not begun. */
  readonly stopped?: () => boolean;
  readonly allMs?: number;
}): SetUpCures {
  const kept = new Map<string, { said: Found; until: number }>();
  const under = new Map<string, { who: string; said: Promise<Found> }>();
  let last: Promise<unknown> = Promise.resolve();
  const keep = (key: string, said: Found, until: number) => {
    kept.delete(key);
    kept.set(key, { said, until });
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
  const look = async (
    asked: CureAsked,
    left: () => number,
  ): Promise<{ readonly said: Found; readonly brief?: true }> => {
    const ofIt = () => Math.min(LONGEST_MS, left());
    const job = await asked.job();
    if (!job) return { said: { state: 'gone' } };
    const worked = new Map<string, Worked>();
    let found: CuresFound;
    for (let round = 0; ; round += 1) {
      const said = await run({ ...job, worked: [...worked] }, ofIt());
      if (!isCuresFound(said))
        throw new Error('The look for a fix gave an answer nobody knows.');
      found = said;
      if (found.is !== 'wants') break;
      if (round === ROUNDS)
        throw new Error('The look for a fix asked for more every time.');
      for (const sent of found.wants)
        worked.set(JSON.stringify(sent), await asked.work(sent));
    }
    if (found.is === 'gone') return { said: { state: 'gone' } };
    if (!found.cures.length)
      return { said: { state: 'found', cures: [], cut: found.cut } };
    const told = await asked.told();
    const before = await checked(told);
    const live = job.pending.length ? await checked(job.live) : before;
    const drafted: { cure: FoundCure; design: Uint8Array }[] = [];
    let tried = 0;
    let refused = false;
    // That there is another way is said, and nothing else of it.
    let { cut } = found;
    for (const cure of found.cures) {
      if (
        tried === TRIED ||
        drafted.length === SHOWN ||
        !asked.may(cure.change)
      ) {
        cut = true;
        continue;
      }
      tried += 1;
      const made = await asked.tries(cure.change);
      if (!made) return { said: { state: 'busy' } };
      if ('refused' in made) {
        if (made.moved) return { said: { state: 'busy' } };
        broke(new Error(`A fix that was found is refused: ${made.refused}`));
        refused = cut = true;
        continue;
      }
      const after = await checked(made.design);
      if (
        toldChange(cure.goes === 'first' ? live : before, after).brings
          .length ||
        after.findings.some((one) => stands(one) && faultKey(one) === job.fault)
      )
        continue;
      drafted.push({ cure, design: made.design });
    }
    let cures: readonly FoundCure[] = [];
    if (drafted.length) {
      const said = await run({ live: job.live, told, drafted }, ofIt());
      if (!isDraftsRead(said, drafted.length))
        throw new Error('The drafts of some fixes were read by nobody.');
      cures = said.cures.filter((one) => one !== null);
      cut ||= cures.length < drafted.length;
    }
    return {
      said: { state: 'found', cures, cut },
      ...(refused && { brief: true }),
    };
  };
  const inTurn = (asked: CureAsked): Promise<Found> => {
    // It goes on behind whoever asked, so their own time does not end it.
    const mine = last.then(async (): Promise<Found> => {
      if (stopped()) return { state: 'notLooked' };
      const began = performance.now();
      const left = () =>
        Math.max(1, Math.floor(began + allMs - performance.now()));
      try {
        const ended = await requestDeadline.run(left, () =>
          withinTime(allMs, () => look(asked, left)),
        );
        // Whatever it waits for, the next one has its turn.
        if (!ended) throw new Error('The look for a fix took too long.');
        const { said, brief } = ended;
        // What found no room is looked for anew when somebody asks.
        if (said.state !== 'busy')
          keep(asked.key, said, brief ? performance.now() + REST_MS : Infinity);
        return said;
      } catch (error) {
        const said = { state: 'notLooked' } as const;
        if (stopped()) return said;
        broke(error);
        // Told once to whoever waited for it, and then looked for anew.
        const now = performance.now();
        keep(asked.key, said, now - began > DEAR_MS ? now + REST_MS : 0);
        return said;
      }
    });
    last = mine;
    return mine;
  };
  return async (asked, waitMs) => {
    const known = kept.get(asked.key);
    if (known) {
      if (known.until > performance.now()) return known.said;
      kept.delete(asked.key);
      if (known.said.state === 'notLooked') return known.said;
    }
    let mine = under.get(asked.key);
    if (!mine) {
      if (
        under.size > WAITING ||
        [...under.values()].some(({ who }) => who === asked.who)
      )
        return { state: 'busy' };
      mine = {
        who: asked.who,
        said: inTurn(asked).finally(() => under.delete(asked.key)),
      };
      under.set(asked.key, mine);
    }
    const { said } = mine;
    return (await withinTime(waitMs, () => said)) ?? { state: 'looking' };
  };
}
/** For a test, or wherever no thread is wanted. */
export const curesHere = (job: CureJob | DraftedJob): Promise<unknown> =>
  Promise.resolve(cureWork(structuredClone(job)));
