/**
 * CURE-1: a fix for a fault of a set-up as it goes from thread to thread and to
 * the page that asks. All of it is data. The thread that works it out reads one
 * design and the changes behind it; it has no account and no database, so what an
 * earlier change becomes (`declareLiveChange`) is worked out by the server, between
 * two rounds.
 */
import { createHash } from 'node:crypto';

import {
  checkedSetUp,
  faultKey,
  isFault,
  toldChange,
  type CheckedSetUp,
} from '../../canonical-model/src/config-told.js';
import {
  readChanges,
  rightProblem,
  storedProblem,
  type CureChanges,
} from './config-cure-changes.js';
import {
  askedOf,
  cureOf,
  inUse,
  type Change,
  type CureGoes,
  type StandingPart,
  type Worked,
} from './config-cure.js';
import type { CustomizationPatch } from './patch.js';
import { authoredOfStored } from './stored-design.js';
import type { ReplayOrigin } from './upgrade-diagnostics.js';

export interface CureJob {
  /** What is live, as it is stored. */
  readonly live: Uint8Array;
  readonly chain: readonly CustomizationPatch[];
  readonly origins: readonly ReplayOrigin[];
  readonly standing: readonly StandingPart[];
  /** The change that nobody has approved yet; none: the fault is live. */
  readonly pending: readonly Change[];
  /** `faultKey`. */
  readonly fault: string;
  /** What the server worked out already: as it was asked, and the answer. */
  readonly worked: readonly (readonly [string, Worked])[];
}
/** One fix, with everything it changes. Nobody has compiled it yet. */
export interface FoundCure {
  /** By what it drafts, so that a press asks for what was read. */
  readonly id: string;
  /** One plain sentence. */
  readonly says: string;
  readonly goes: CureGoes;
  readonly change: Change;
  readonly changes: CureChanges;
}
export type CuresFound =
  | { readonly is: 'wants'; readonly wants: readonly Change[] }
  | {
      readonly is: 'found';
      readonly cures: readonly FoundCure[];
      /** It stopped before every way was tried. */
      readonly cut: boolean;
    }
  /** The fault is not there. */
  | { readonly is: 'gone' };

/** What the drafts of some fixes really make, read before anybody is told. */
export interface DraftedJob {
  readonly live: Uint8Array;
  /** The design that the fault was told of: with the open change in it. */
  readonly told: Uint8Array;
  readonly drafted: readonly {
    readonly cure: FoundCure;
    readonly design: Uint8Array;
  }[];
}
/** Each fix as it may be told; null: its draft is not what was found. */
export interface DraftsRead {
  readonly is: 'read';
  readonly cures: readonly (FoundCure | null)[];
}
const cureId = ({ goes, change, changes }: Omit<FoundCure, 'id' | 'says'>) =>
  createHash('sha256')
    .update(JSON.stringify([goes, change, changes]))
    .digest('hex');

/** A change that was recorded or worked out, as it is sent for a new draft: what the
 * server makes of it is made again there, and is refused when it is sent. */
export function asSentAgain(change: Change): Change {
  const made =
    change.kind === 'declareLiveChange'
      ? ['difference', 'leaves', 'with', 'names']
      : change.kind === 'changeSet'
        ? ['reuse', 'reuseReport']
        : [];
  return Object.fromEntries(
    Object.entries(change).filter(([name]) => !made.includes(name)),
  ) as Change;
}

/** One round. Every ending that is not worked out yet is asked for at once. */
export function curesFor(job: CureJob): CuresFound {
  const known = new Map(job.worked);
  const trial = {
    live: authoredOfStored(job.live),
    chain: job.chain,
    origins: job.origins,
    standing: job.standing,
    pending: job.pending,
    work: (sent: Change) => known.get(JSON.stringify(sent)),
  };
  const asked = askedOf(trial);
  const finding = asked.report.findings.find(
    (one) => isFault(one) && faultKey(one) === job.fault,
  );
  if (!finding) return { is: 'gone' };
  const { cures, cut, wants } = cureOf(trial, finding, {}, asked);
  if (wants.length) return { is: 'wants', wants };
  return {
    is: 'found',
    cut,
    cures: cures.map(({ says, goes, change, changes }) => ({
      id: cureId({ goes, change, changes }),
      ...{ says, goes, changes },
      change: asSentAgain(change),
    })),
  };
}

/** What a draft writes into a change is in its design, and not in the copy on
 * which the fix was found. So every rule is asked of the draft once more, and what
 * is told is what the draft changes. A fix that goes live by itself, before the
 * open change, is held against what is live, and tells what both of them do. */
export function draftsRead({ live, told, drafted }: DraftedJob): DraftsRead {
  const [liveAuthored, askedAuthored] = [
    authoredOfStored(live),
    authoredOfStored(told),
  ];
  const [isLive, asked] = [inUse(liveAuthored), inUse(askedAuthored)];
  let checkedLive: CheckedSetUp | undefined;
  let checkedAsked: CheckedSetUp | undefined;
  return {
    is: 'read',
    cures: drafted.map(({ cure, design }) => {
      const first = cure.goes === 'first';
      const from = first ? isLive : asked;
      const madeAuthored = authoredOfStored(design);
      const made = inUse(madeAuthored);
      if (storedProblem(isLive, from, made) ?? rightProblem(from, made))
        return null;
      // What the actual draft makes unknown is no proven cure. Compare the
      // authored designs here: the stored form includes compiler-derived
      // details that the setup checker does not always follow. An old unknown
      // remains an unknown, not a new fault or a reason to hide another fix.
      const before = first
        ? (checkedLive ??= checkedSetUp(liveAuthored))
        : (checkedAsked ??= checkedSetUp(askedAuthored));
      const compared = toldChange(before, checkedSetUp(madeAuthored));
      if (compared.cannotFollow.length) return null;
      const now = readChanges(from, made);
      const changes = first
        ? (Object.fromEntries(
            Object.entries(now).map(([kind, all]: [string, string[]]) => [
              kind,
              [
                ...new Set([
                  ...all,
                  ...cure.changes[kind as keyof CureChanges],
                ]),
              ],
            ]),
          ) as unknown as CureChanges)
        : now;
      return { ...cure, changes, id: cureId({ ...cure, changes }) };
    }),
  };
}
/** What the thread is asked: to look for fixes, or to read their drafts. */
export const cureWork = (job: CureJob | DraftedJob): CuresFound | DraftsRead =>
  'drafted' in job ? draftsRead(job) : curesFor(job);

const texts = (value: unknown): boolean =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');
const isChange = (value: unknown): boolean =>
  typeof (value as { kind?: unknown } | null)?.kind === 'string';
const isCure = (one: Partial<FoundCure> | null): boolean => {
  const { drops, reaches, opens, money, returns, closes, touches } =
    one?.changes ?? {};
  return (
    /^[0-9a-f]{64}$/u.test(String(one?.id)) &&
    typeof one?.says === 'string' &&
    ['with', 'first'].includes(String(one.goes)) &&
    isChange(one.change) &&
    [drops, reaches, opens, money, returns, closes, touches].every(texts)
  );
};
/** So many drafts were sent, and each came back read. */
export const isDraftsRead = (
  value: unknown,
  sent: number,
): value is DraftsRead => {
  const said = value as Partial<DraftsRead> | null;
  return (
    said?.is === 'read' &&
    Array.isArray(said.cures) &&
    said.cures.length === sent &&
    said.cures.every((one: FoundCure | null) => one === null || isCure(one))
  );
};
/** Whether what came back from a thread is an answer this code knows. */
export function isCuresFound(value: unknown): value is CuresFound {
  const said = value as Partial<Record<string, unknown>> | null;
  if (said?.is === 'gone') return true;
  if (said?.is === 'wants')
    return Array.isArray(said.wants) && said.wants.every(isChange);
  return (
    said?.is === 'found' &&
    typeof said.cut === 'boolean' &&
    Array.isArray(said.cures) &&
    said.cures.every(isCure)
  );
}

/** What may be read of the fixes for one fault. */
export type ToldCures =
  | {
      readonly state: 'found';
      /** The fault, as the review tells it. */
      readonly fault: string;
      /** None: no fix is known. */
      readonly cures: readonly FoundCure[];
      readonly cut: boolean;
    }
  /** It is still worked out, behind whoever asked. */
  | { readonly state: 'looking' }
  /** It broke, or took longer than it may. */
  | { readonly state: 'notLooked' }
  /** Others are being worked out. */
  | { readonly state: 'busy' }
  /** The fault is not there, or what is live is another by now. */
  | { readonly state: 'gone' };

/** As it stands by itself: it begins with a capital and ends with a full stop. */
export const asSentence = (words: string): string =>
  words.replace(/^[“"]?\p{Ll}/u, (first) => first.toUpperCase()) +
  (/[.!?]$/u.test(words) ? '' : '.');
/** C3: what is asked before a fix is drafted. What nobody asks for any more, and
 * a stage that is reached round a check, stand in the question itself. */
export function cureQuestion({ says, changes }: FoundCure): string {
  const lets = [...changes.reaches, ...changes.drops].map(asSentence);
  return lets.length
    ? `${says} ${lets.join(' ')} Write it as a draft all the same?`
    : `${says} Write it as a draft?`;
}
/** How a fix stands to the change that is open. */
export const CURE_GOES: Readonly<Record<CureGoes, string>> = Object.freeze({
  with: 'The draft holds your change and this fix together, in the place of the change you are reading.',
  first:
    'The draft holds this fix alone. Make it live first, and then make the change you are reading once more.',
});
/** What a fix changes, by what it means for people, the weightiest first. */
export const CURE_TELLS = Object.freeze([
  ['reaches', 'A stage that is reached without a check that stood before it'],
  ['drops', 'What is not asked, shown or done any more'],
  ['opens', 'What somebody may do that nobody could'],
  ['returns', 'What comes back'],
  ['closes', 'What is refused from then on'],
  ['money', 'Record types of money or stock that it touches'],
  ['touches', 'Everything that is different in the set-up'],
] as const satisfies readonly (readonly [keyof CureChanges, string])[]);
