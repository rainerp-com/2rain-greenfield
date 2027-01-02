/**
 * CURE-1: a fix for a fault of a set-up as it goes from thread to thread and to
 * the page that asks. All of it is data. The thread that works it out reads one
 * design and the changes behind it; it has no account and no database, so what an
 * earlier change becomes (`declareLiveChange`) is worked out by the server, between
 * two rounds.
 */
import { createHash } from 'node:crypto';

import { faultKey, isFault } from '../../canonical-model/src/config-told.js';
import type { CureChanges } from './config-cure-changes.js';
import {
  askedOf,
  cureOf,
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
      id: createHash('sha256')
        .update(JSON.stringify([goes, change, changes]))
        .digest('hex'),
      ...{ says, goes, changes },
      change: asSentAgain(change),
    })),
  };
}

const texts = (value: unknown): boolean =>
  Array.isArray(value) && value.every((one) => typeof one === 'string');
const isChange = (value: unknown): boolean =>
  typeof (value as { kind?: unknown } | null)?.kind === 'string';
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
    said.cures.every((one: Partial<FoundCure> | null) => {
      const { drops, reaches, opens, money, returns, closes, touches } =
        one?.changes ?? {};
      return (
        /^[0-9a-f]{64}$/u.test(String(one?.id)) &&
        typeof one?.says === 'string' &&
        ['with', 'instead', 'first'].includes(String(one.goes)) &&
        isChange(one.change) &&
        [drops, reaches, opens, money, returns, closes, touches].every(texts)
      );
    })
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
  instead:
    'The draft says all that your change says, and takes its place. Leave the change you are reading.',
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
