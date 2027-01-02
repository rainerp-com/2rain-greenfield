/**
 * STOP-1: which fix (CURE-1) may go into a change without being asked. Never into
 * what is live: it is written into the change that somebody is saving and that
 * needs it, it is told in one line, and a person approves the whole change as ever.
 *
 * It is a short closed list. A kind on it only adds something, and says of itself
 * what it touches; one that does not say counts as one that does, and is asked.
 * Beside that the two designs are compared, part by part: whatever a fix says of
 * itself, any other difference between them has it asked.
 *
 * It names no record type, and a fix is known by its form, never by its words.
 */
import {
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import type { FoundCure } from './config-cure-told.js';
import { inUse, type Change, type Design } from './config-cure.js';
import { authoredOfStored } from './stored-design.js';

/** What a kind of fix says it does not touch. Left out: it does. */
export interface FixTouches {
  readonly money?: false;
  readonly stock?: false;
  /** Who may do or see what. */
  readonly right?: false;
  /** Which company holds or sees a record. */
  readonly company?: false;
  /** A record that is there already, or how it is kept. */
  readonly stored?: false;
}
export interface FixKind extends FixTouches {
  readonly kind: string;
  /** Whether the change with the fix in it is the change as it was sent and this
   * kind of addition, and nothing else. */
  readonly is: (
    sent: readonly Change[],
    fixed: readonly Change[],
    live: Design,
  ) => boolean;
  /** Whether a part that differs may differ so; the pages and lists that show it,
   * and what is counted anew with every change, are asked of no kind. */
  readonly differs: (
    section: string,
    before: Json | undefined,
    after: Json | undefined,
    live: Design,
  ) => boolean;
  /** What it may close. A record type that nobody works with yet closes nothing. */
  readonly closes?: 'whatIsNew';
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const NOTHING = {
  ...{ money: false, stock: false, right: false },
  ...{ company: false, stored: false },
} as const;
const isLive = (live: Design, entityId: string) =>
  rows(live, 'entities').some((one) => one.entityId === entityId);
const without = (row: Json, ...keys: readonly string[]): Json =>
  Object.fromEntries(
    Object.entries(row).filter(([key]) => !keys.includes(key)),
  );

/** A box as it was sent, and now with its star. */
const gotItsStar = (sent: unknown, fixed: unknown): boolean => {
  const [was, is] = [sent, fixed] as [Json | undefined, Json | undefined];
  return (
    !!was &&
    !!is &&
    was.required === undefined &&
    is.required === true &&
    same(was, without(is, 'required'))
  );
};
/** One change of the set, as sent or with stars on boxes that it makes. */
function onlyStars(was: Change, is: Change): 'same' | 'stars' | 'other' {
  if (same(was, is)) return 'same';
  if (gotItsStar(was, is)) return was.kind === 'addLink' ? 'stars' : 'other';
  if (was.kind === 'addField')
    return gotItsStar(was.field, is.field) &&
      same(without(was, 'field'), without(is, 'field'))
      ? 'stars'
      : 'other';
  if (was.kind !== 'addRecordType' && was.kind !== 'addLineTable')
    return 'other';
  const [boxes, now] = [rows(was, 'fields'), rows(is, 'fields')];
  return same(without(was, 'fields'), without(is, 'fields')) &&
    boxes.length === now.length &&
    boxes.every((box, at) => same(box, now[at]) || gotItsStar(box, now[at]))
    ? 'stars'
    : 'other';
}

/** The whole list. A new line is a decision of the owner's. */
export const FIX_KINDS: readonly FixKind[] = Object.freeze([
  {
    // “Boat” has to be filled in when somebody makes a Trip, where this very
    // change makes the Trip: no record and nobody's work stands on it yet.
    kind: 'the star on a box of a record type that the change itself makes',
    ...NOTHING,
    is: (sent, fixed) => {
      const said = sent.map((one, at) =>
        fixed[at] ? onlyStars(one, fixed[at]) : 'other',
      );
      return (
        sent.length === fixed.length &&
        !said.includes('other') &&
        said.includes('stars')
      );
    },
    differs: (section, before, after, live) => {
      if (!before || !after || isLive(live, ownerOf(before))) return false;
      if (section === 'fields')
        return (
          after.presence === 'required' &&
          same(without(before, 'presence'), without(after, 'presence'))
        );
      return (
        section === 'relations' &&
        after.required === true &&
        same(without(before, 'required'), without(after, 'required'))
      );
    },
    closes: 'whatIsNew',
  },
  {
    // One more answer to choose, at the end of a list of answers.
    kind: 'an answer that is asked for and that nobody can choose',
    ...NOTHING,
    is: (sent, fixed) =>
      fixed.length > sent.length &&
      sent.every((one, at) => same(one, fixed[at])) &&
      fixed.slice(sent.length).every(({ kind }) => kind === 'addChoice'),
    differs: (section, before, after) => {
      if (section !== 'fields' || !before || !after) return false;
      const [was, is] = [before.fieldType, after.fieldType] as [Json, Json];
      const [had, has] = [rows(was, 'options'), rows(is, 'options')];
      return (
        same(without(before, 'fieldType'), without(after, 'fieldType')) &&
        same(without(was, 'options'), without(is, 'options')) &&
        has.length > had.length &&
        had.every((one, at) => same(one, has[at]))
      );
    },
  },
] satisfies readonly FixKind[]);

const ownerOf = (row: Json): string =>
  target(row.entity) || target(row.sourceEntity);
const members = (one: Change): readonly Change[] =>
  one.kind === 'changeSet' ? (one.patches as readonly Change[]) : [one];

/** What shows a box or is worked out from it and asks, keeps and allows nothing by
 * itself. Everything else that differs has to be what the kind may change. */
const SHOWN: ReadonlySet<string> = new Set([
  ...['package', 'modules', 'impactAnalyses', 'assertions'],
  ...['capabilityRequirements', 'surfaces', 'queries'],
]);
/** How a new record type is kept follows its boxes. */
const KEPT_WITH = 'storageMappings';

function differences(
  before: Design,
  after: Design,
): readonly (readonly [string, Json | undefined, Json | undefined])[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(
    (section) => {
      if (SHOWN.has(section) || same(before[section], after[section]))
        return [];
      const [was, is] = [before[section], after[section]];
      // No list of parts, or parts that came or went: no kind may do that.
      if (!Array.isArray(was) || !Array.isArray(is) || was.length !== is.length)
        return [[section, undefined, undefined] as const];
      return (was as Json[]).flatMap((row, at) =>
        same(row, (is as Json[])[at])
          ? []
          : [[section, row, (is as Json[])[at]] as const],
      );
    },
  );
}

export interface FixAsked {
  /** What is live, as it is stored. */
  readonly live: Uint8Array;
  /** The change somebody saved, and the design it gives. */
  readonly sent: Change;
  readonly without: Uint8Array;
  /** The design that the draft with the fix gives. */
  readonly with: Uint8Array;
  readonly cure: FoundCure;
}

export interface GoesIn {
  /** By which line of the list. */
  readonly kind: string;
  /** The record types that it counts as new. One that was live before and was taken
   * back has its records yet, so whoever asks looks that up. */
  readonly asNew: readonly string[];
}
/** By what it may go in without being asked; null: a person is asked, as ever. */
export function goesInAlone(
  asked: FixAsked,
  kinds: readonly FixKind[] = FIX_KINDS,
): GoesIn | null {
  const { cure } = asked;
  const { drops, reaches, opens, money, returns, closes } = cure.changes;
  if (
    cure.goes !== 'with' ||
    [drops, reaches, opens, money, returns].some((all) => all.length)
  )
    return null;
  const live = authoredOfStored(asked.live);
  const [sent, fixed] = [members(asked.sent), members(cure.change)];
  const [before, after] = [asked.without, asked.with].map((design) =>
    inUse(authoredOfStored(design)),
  ) as [Design, Design];
  const all = differences(before, after);
  const found = kinds.find(
    (one) =>
      one.money === false &&
      one.stock === false &&
      one.right === false &&
      one.company === false &&
      one.stored === false &&
      (!closes.length || one.closes === 'whatIsNew') &&
      one.is(sent, fixed, live) &&
      all.length > 0 &&
      all.every(
        ([section, was, is]) =>
          (section === KEPT_WITH &&
            was &&
            is &&
            !isLive(live, ownerOf(was)) &&
            !!ownerOf(was)) ||
          one.differs(section, was, is, live),
      ),
  );
  return found
    ? {
        kind: found.kind,
        asNew: [
          ...new Set(
            all
              .map(([, was]) => (was ? ownerOf(was) : ''))
              .filter((one) => one && !isLive(live, one)),
          ),
        ],
      }
    : null;
}
