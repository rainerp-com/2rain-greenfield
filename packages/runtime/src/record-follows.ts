/**
 * RECORD-FOLLOWS-1: what one press does to the records that follow the one it
 * changes. This file decides and words it; the gateway runs it through the
 * ordinary door of each action, and the provider reads. It asks one question
 * of a first record, before and after the press: is its follower needed, and
 * for which day. Where the answer did not change, nothing is done.
 */
import { createHash } from 'node:crypto';

import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import {
  withArticle,
  type BoundFollower,
} from '../../canonical-model/src/record-follower.js';
import type { ImmutableJsonValue } from './request-runtime-view.js';

/** A first record of one entry, as it stands inside the press. */
export interface FollowSource {
  readonly recordId: string;
  readonly revision: number;
  readonly company: string;
  readonly needed: boolean;
  /** The day in its date field, also while it is not needed. */
  readonly day: string | null;
  readonly title: string | null;
  /** It is archived. */
  readonly gone?: true;
  /** RENT-STOPS-1: what it booked is collected or back, so nobody has to be
   * sent for it. `dayOfStop`: its day is that of the stop or the collection. */
  readonly fetched?: true;
  readonly dayOfStop?: true;
}
/** One record that links back to it. */
export interface Follower {
  readonly recordId: string;
  readonly revision: number;
  readonly day: string | null;
  readonly title: string | null;
  readonly calledOff: boolean;
  /** In a stage in which it no longer follows. */
  readonly started: boolean;
  /** The action that calls it off from the stage it is in, if there is one. */
  readonly callOff: string | null;
  readonly billed: boolean;
}
export type FollowAct =
  | { readonly act: 'make' }
  | { readonly act: 'move' | 'takeUp' | 'callOff'; readonly follower: Follower }
  | {
      readonly act: 'leave';
      readonly follower: Follower;
      readonly why: 'started' | 'billed' | 'otherDay' | 'noAction';
    }
  | { readonly act: 'gone'; readonly follower: Follower }
  | { readonly act: 'several'; readonly count: number };

const touched = ({ started, billed }: Follower) =>
  started ? 'started' : billed ? 'billed' : null;

/** RENT-STOPS-1: once it is fetched no record is made or taken up to fetch it,
 * and one that stands moves only to the day it stopped or was collected. */
export const fetchedAlready = (
  { fetched, dayOfStop }: Pick<FollowSource, 'fetched' | 'dayOfStop'>,
  { act }: FollowAct,
): boolean =>
  !!fetched &&
  (act === 'make' || act === 'takeUp' || (act === 'move' && !dayOfStop));

/** Whether the press changed what a first record needs, or for which day. */
export const followChanged = (
  entry: Pick<BoundFollower, 'date'>,
  before: Pick<FollowSource, 'needed' | 'day'> | undefined,
  after: Pick<FollowSource, 'needed' | 'day'>,
): boolean => {
  const was = before?.needed ?? false;
  return (
    was !== after.needed ||
    (was && entry.date !== undefined && before?.day !== after.day)
  );
};

/** What happens to the follower of one first record; null for nothing. */
export function followAct(
  entry: Pick<BoundFollower, 'date' | 'takeUpOperationId'>,
  before: Pick<FollowSource, 'needed' | 'day'> | undefined,
  after: Pick<FollowSource, 'needed' | 'day'>,
  followers: readonly Follower[],
): FollowAct | null {
  const was = before?.needed ?? false;
  const dated = entry.date !== undefined;
  if (!followChanged(entry, before, after)) return null;
  const standing = followers.filter(({ calledOff }) => !calledOff);
  if (standing.length > 1) return { act: 'several', count: standing.length };
  const [one] = standing;
  if (!after.needed) {
    if (!one) return null;
    const why = touched(one) ?? (one.callOff ? null : 'noAction');
    return why
      ? { act: 'leave', follower: one, why }
      : { act: 'callOff', follower: one };
  }
  if (!one) {
    const off = followers.at(-1);
    // Needed all the while and called off: a person did that, by hand.
    if (was && off) return { act: 'gone', follower: off };
    return off && entry.takeUpOperationId
      ? { act: 'takeUp', follower: off }
      : { act: 'make' };
  }
  if (!dated || one.day === after.day) return null;
  const why =
    touched(one) ??
    // It was needed on another day than it stands on: that was changed apart.
    (!was || one.day === null || one.day === before?.day ? null : 'otherDay');
  return why
    ? { act: 'leave', follower: one, why }
    : { act: 'move', follower: one };
}

const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );
/** 2031-06-12 as a person reads it, the same for everybody: 12 June 2031; with
 * its hour where the date has one (`momentText`): 12 June 2031, 09:00. */
export function dayWords(day: string): string {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number);
  const name = MONTHS[(month ?? 0) - 1];
  const hour = /T(\d{2}:\d{2})/u.exec(day)?.[1];
  return name
    ? `${String(date)} ${name} ${String(year)}${hour ? `, ${hour}` : ''}`
    : day;
}

type Words = Pick<BoundFollower, 'label' | 'sourceLabel'> &
  Partial<Pick<BoundFollower, 'date'>>;
/** What the person may read of the two records; a title they may not is null. */
export interface FollowNames {
  readonly source: string | null;
  readonly follower: string | null;
}
const on = (day: string | null) => (day ? ` for ${dayWords(day)}` : '');
const known = (label: string, title: string | null) =>
  title ? `${label} “${title}”` : `The ${label}`;

/** One sentence for one act, before the yes and after it. */
export function followSentence(
  words: Words,
  after: Pick<FollowSource, 'day'>,
  act: FollowAct,
  names: FollowNames,
  /** The first record's day before the press. */
  was: string | null = null,
): string {
  const { label, sourceLabel } = words;
  const of = names.source ? ` (${sourceLabel} “${names.source}”)` : '';
  if (act.act === 'make') return `${label}${on(after.day)} is planned${of}.`;
  if (act.act === 'several')
    return `${String(act.count)} records of the type ${label} belong to this ${sourceLabel}${of}; none of them is changed.`;
  const it = known(label, names.follower);
  const { day } = act.follower;
  switch (act.act) {
    case 'move':
      return `${it} moves ${day ? `from ${dayWords(day)} ` : ''}to ${after.day ? dayWords(after.day) : 'another day'}${of}.`;
    case 'takeUp':
      return `${it} is taken up again${on(after.day)}${of}.`;
    case 'callOff':
      return `${it}${on(day)} is called off${of}.`;
    case 'gone':
      return `${it} was called off, so no ${label} is planned${on(after.day)}${of}.`;
    case 'leave': {
      const why = {
        started: 'is started already',
        billed: 'is billed already',
        noAction: 'has no action that calls it off',
      };
      return act.why === 'otherDay'
        ? `${it} is on ${dayWords(day!)}${was ? `, not on ${dayWords(was)}` : ''}, so it stays there${of}. Change its day on its own page.`
        : `${it} ${why[act.why]}, so it stays as it is${day ? `, on ${dayWords(day)}` : ''}${of}.${
            // RENT-STOPS-1: a stop after the one that was fetched for already.
            words.date?.stopOf && after.day && day !== after.day
              ? ` No other ${label} is planned for ${dayWords(after.day)}: if somebody has to go again, add one by hand in its own list.`
              : ''
          }`;
    }
  }
}

const DOES = {
  make: 'make',
  move: 'change the date of',
  takeUp: 'take up again',
  callOff: 'call off',
} as const;
export type FollowDeed = keyof typeof DOES;
/** The person may not see it. One sentence for a press, the same whatever
 * stands: no type, name, day, stage or number of it. */
export const unseenFollower = (goesOn: boolean): string =>
  `Something that belongs to this record may have to change with it, and you may not see it. ${goesOn ? '' : 'Nothing was saved. '}Ask somebody who may.`;
/**
 * After a press that posts: its yes is given to the figures it posts, so what
 * follows is not done with it. The person reads what is left for them to do.
 */
export function followTodo(
  entry: Pick<BoundFollower, 'label' | 'sourceLabel' | 'buttonLabel'>,
  act: FollowAct,
  day: string | null,
  names: FollowNames,
): string | null {
  const { label, sourceLabel, buttonLabel } = entry;
  const of = names.source ? ` (${sourceLabel} “${names.source}”)` : '';
  switch (act.act) {
    case 'make':
      return `${withArticle(label, true)}${on(day)} is needed now${of}, and is not made by this. Press “${buttonLabel}” on the page of the ${sourceLabel}.`;
    case 'takeUp':
      return `${known(label, names.follower)} is needed again${on(day)}${of}, and is not changed by this. Take it up on its own page.`;
    case 'move':
      return `${known(label, names.follower)} is needed${on(day)}${of}, and is not changed by this. Change its day on its own page.`;
    case 'callOff':
      return `${known(label, names.follower)}${on(act.follower.day)} is no longer needed${of}, and is not changed by this. Call it off on its own page.`;
    default:
      return null;
  }
}
/** What follows could not be read after a press that stands. */
export const FOLLOWS_UNREAD =
  'This is done. What follows this record could not be looked at: open the records that belong to it, and check whether one has to be made, moved or called off.';
/** The person may not do it: the press stops, or goes on and says so. */
export const withoutRightWords = (
  { label, sourceLabel }: Words,
  deed: FollowDeed,
  day: string | null,
  goesOn: boolean,
): string =>
  goesOn
    ? `Not done: you may not ${DOES[deed]} ${withArticle(label)}${on(day)}. Ask somebody who may.`
    : `You may not ${DOES[deed]} ${withArticle(label)}, and this ${sourceLabel} needs that${on(day)}. Nothing was saved. Ask somebody who may.`;

/** One entry of what the person reads, and what the yes binds. */
export interface FollowLine {
  readonly operationId: string;
  /** None for a first record this very press makes: it has no ID yet when the
   * person reads it, and another one at the yes. */
  readonly sourceId: string | null;
  readonly act: FollowAct['act'] | 'noRight' | 'unseen' | 'todo';
  /** The follower as it stood; none for one that is made. */
  readonly followerId: string | null;
  readonly day: string | null;
  readonly text: string;
}
/** Whatever their order: lines that the press itself makes have other IDs each
 * time it is tried, and are read in the order of those. */
export const followDigest = (lines: readonly FollowLine[]): string =>
  createHash('sha256')
    .update(
      lines
        .map((one) =>
          canonicalize(one as unknown as ImmutableJsonValue as never),
        )
        .sort()
        .join('\n'),
    )
    .digest('hex');

/** The press does more than was read: nothing is done until it is. */
export class RecordFollowsReview extends Error {
  override readonly name = 'RecordFollowsReview';
  readonly code = 'RECORD_FOLLOWS_REVIEW' as const;
  readonly sentences: readonly string[];
  readonly digest: string;
  constructor(
    readonly lines: readonly FollowLine[],
    /** The person read something, and it is no longer what would be done. */
    readonly changed: boolean,
  ) {
    super('recordFollows.review');
    this.sentences = Object.freeze(lines.map(({ text }) => text));
    this.digest = followDigest(lines);
  }
}
/** The press cannot be done, in words. */
export class RecordFollowsRefusal extends Error {
  override readonly name = 'RecordFollowsRefusal';
  readonly code = 'RECORD_FOLLOWS_REFUSED' as const;
  constructor(
    readonly sentence: string,
    /** The follower's own refusal, which the page words as it always does. */
    override readonly cause?: unknown,
  ) {
    super('recordFollows.refused');
  }
}
/** At a door that has no page to read it on. */
export const readItWords = (
  lines: readonly FollowLine[],
  channel = 'UI',
): string =>
  `Nothing was saved. This would also change records that follow: ${lines
    .slice(0, 5)
    .map(({ text }) => text)
    .join(
      ' ',
    )}${lines.length > 5 ? ` And ${String(lines.length - 5)} more.` : ''} ${
    channel === 'IMPORT'
      ? 'A file cannot do that. Import records that are open already before a record follows them, or add these on their own pages.'
      : 'Do it on the page of the record itself, where you read this first and say yes.'
  }`;
/** Either error at a door that shows one sentence. */
export const followsRefusalSentence = (error: unknown): string | null =>
  error instanceof RecordFollowsRefusal
    ? error.sentence
    : error instanceof RecordFollowsReview
      ? readItWords(error.lines)
      : null;
export const FOLLOWS_BUSY =
  'Somebody else is changing one of these records at this moment. Nothing was saved. Try again.';
export const FOLLOWS_AGAIN =
  'Something changed since you read this. Read it again.';
/** One press does at most so much to them, read once and done once in the
 * time a review and a confirmation have. */
export const FOLLOW_DEEDS_CAP = 60;
/** One press reads at most so many first records below one header, of those
 * that may need a follower. */
export const FOLLOW_SOURCES_CAP = 100;
