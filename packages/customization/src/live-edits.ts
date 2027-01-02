/**
 * CHANGE-1: the difference between two designs, small enough to be stored in a
 * change, and the same put on a design again. It takes designs and nothing
 * else: it knows no kind of change. What stood there before is only kept as a
 * digest: a difference is put on the very design it was worked out on, or not
 * at all.
 */
import { createHash } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';

import { canonicalize } from '../../canonical-model/src/index.js';

import type { Json } from './apply/shared.js';

/** A key of an object, or the member of a list by what it is called there. */
type Step = string | { readonly one: string };
export interface LiveEdit {
  readonly at: readonly Step[];
  /** The digest of what stood there. Absent: nothing did. */
  readonly was?: string;
  /** What stands there now. Absent: nothing does. */
  readonly now?: unknown;
  /** A member that a list did not have: where it stands. */
  readonly place?: number;
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown) => canonicalize(value as never);
const same = (left: unknown, right: unknown) =>
  left === right ||
  (left !== undefined && right !== undefined && text(left) === text(right));
const digest = (value: unknown) =>
  createHash('sha256').update(text(value)).digest('hex');
/** A name of any length is kept short. */
const short = (name: string) =>
  name.length <= 200 ? name : `digest ${digest(name)}`;

/** What a member of a list is called: its first ID, else all that it says. */
const named = (value: unknown): string => {
  if (isObject(value)) {
    const key = Object.keys(value).find(
      (one) => /^(?:id|\w+Id)$/u.test(one) && typeof value[one] === 'string',
    );
    if (key) return short(`${key} ${String(value[key])}`);
  }
  return short(text(value));
};
const whole = (value: unknown) => short(text(value));
/** How the members of two lists are called, so that each has a name of its own
 * and stands in the same order; null where there is no such name. */
function naming(
  was: readonly unknown[],
  now: readonly unknown[],
): ((one: unknown) => string) | null {
  for (const name of [named, whole]) {
    const [then, later] = [was, now].map((of) => of.map(name)) as [
      string[],
      string[],
    ];
    const [has, had] = [new Set(later), new Set(then)];
    if (had.size !== then.length || has.size !== later.length) continue;
    const kept = later.filter((one) => had.has(one));
    if (then.filter((one) => has.has(one)).every((one, at) => one === kept[at]))
      return name;
  }
  return null;
}

/** What makes the second design of the first. */
export function edits(
  was: unknown,
  now: unknown,
  at: readonly Step[] = [],
): LiveEdit[] {
  if (same(was, now)) return [];
  // One after the other, so that each thing in it is told by its name.
  if (Array.isArray(was) && now === undefined)
    return [...edits(was, [], at), { at, was: digest([]) }];
  if (Array.isArray(was) && Array.isArray(now)) {
    const name = naming(was, now);
    if (name) {
      const then = new Map(was.map((one) => [name(one), one as unknown]));
      const later = new Set(now.map(name));
      return [
        ...was.flatMap((one: unknown) =>
          later.has(name(one))
            ? []
            : [{ at: [...at, { one: name(one) }], was: digest(one) }],
        ),
        ...now.flatMap((one: unknown, place): LiveEdit[] => {
          const here = [...at, { one: name(one) }];
          return then.has(name(one))
            ? edits(then.get(name(one)), one, here)
            : [{ at: here, now: one, place }];
        }),
      ];
    }
  }
  if (isObject(was) && isObject(now))
    return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap(
      (key) => edits(was[key], now[key], [...at, key]),
    );
  return [
    {
      at,
      ...(was !== undefined && { was: digest(was) }),
      ...(now !== undefined && { now }),
    },
  ];
}

const memberOf = (list: unknown, name: string): unknown =>
  Array.isArray(list)
    ? list.find((one) => named(one) === name || whole(one) === name)
    : undefined;

const stepInto = (holder: unknown, step: Step): unknown =>
  typeof step === 'string'
    ? isObject(holder)
      ? holder[step]
      : undefined
    : memberOf(holder, step.one);
/** What stands at one place of a design; undefined: nothing. */
export const standsAt = (design: Json, at: readonly Step[]): unknown =>
  at.reduce<unknown>(stepInto, design);

/**
 * The difference on a design. Null: the design is not the one it was worked
 * out on. `whatever`: our own words may be older ones there, so what differs is
 * written all the same; what is not there is passed over.
 */
export function onLive(
  live: Json,
  change: readonly LiveEdit[],
  whatever = false,
): Json | null {
  const design = structuredClone(live);
  for (const { at, was, now, place } of change) {
    const steps = [...at];
    const last = steps.pop()!;
    const holder = standsAt(design, steps);
    const stands = stepInto(holder, last);
    if (typeof last === 'string' ? !isObject(holder) : !Array.isArray(holder)) {
      if (whatever) continue;
      return null;
    }
    if (
      !whatever &&
      (stands === undefined ? undefined : digest(stands)) !== was
    )
      return null;
    if (whatever && same(stands, now)) continue;
    if (typeof last === 'string') {
      const row = holder as Json;
      if (now === undefined) delete row[last];
      else row[last] = structuredClone(now);
      continue;
    }
    const list = holder as unknown[];
    if (stands !== undefined) list.splice(list.indexOf(stands), 1);
    if (now !== undefined)
      list.splice(place ?? list.length, 0, structuredClone(now));
  }
  return design;
}

/** A whole record type that comes back is longer than a change may be: a long
 * difference is stored packed, and read back as it was. */
export type StoredDifference =
  readonly LiveEdit[] | { readonly packed: string };
const PLAIN_BYTES = 16_384;
const MOST_BYTES = 4 * 1024 * 1024;
export function toStore(change: readonly LiveEdit[]): StoredDifference {
  const plain = Buffer.from(text(change));
  return plain.length <= PLAIN_BYTES
    ? change
    : { packed: deflateRawSync(plain, { level: 9 }).toString('base64') };
}
/** Null: it is not one that was stored here. */
export function ofStore(stored: StoredDifference): readonly LiveEdit[] | null {
  if (!('packed' in stored)) return stored;
  try {
    const change: unknown = JSON.parse(
      inflateRawSync(Buffer.from(stored.packed, 'base64'), {
        maxOutputLength: MOST_BYTES,
      }).toString('utf8'),
    );
    return Array.isArray(change) &&
      change.every((one) => isObject(one) && Array.isArray(one.at))
      ? (change as LiveEdit[])
      : null;
  } catch {
    return null;
  }
}

/** Whether all that a difference puts into a design stands there already. */
export const saysAlready = (
  design: Json,
  change: readonly LiveEdit[],
): boolean => change.every(({ at, now }) => same(standsAt(design, at), now));

/** The ID a row of a table is known by. */
const rowId = (row: unknown): string | undefined => {
  if (!isObject(row)) return undefined;
  const key = Object.keys(row).find(
    (one) => /^(?:id|\w+Id)$/u.test(one) && typeof row[one] === 'string',
  );
  return key && String(row[key]);
};
const rowsOf = (design: Json) =>
  Object.entries(design).flatMap(([table, rows]) =>
    Array.isArray(rows)
      ? (rows as unknown[]).filter(isObject).map((row) => ({ table, row }))
      : [],
  );

/** What is named in the second design and is a thing of the first alone: by the
 * rows that name it. A row can be known by the ID of what it is about, or have
 * several of its own. */
export function namesOfGone(
  before: Json,
  after: Json,
): readonly { readonly table: string; readonly row: Json }[] {
  const there = new Set(
    rowsOf(after).flatMap(({ row }) =>
      Object.keys(row).flatMap((key) =>
        /^(?:id|\w+Id)$/u.test(key) ? [row[key]] : [],
      ),
    ),
  );
  const gone = rowsOf(before).flatMap(({ row }) => {
    const id = rowId(row);
    return id !== undefined && !there.has(id) ? [JSON.stringify(id)] : [];
  });
  if (!gone.length) return [];
  const said = JSON.stringify(after);
  const still = gone.filter((id) => said.includes(id));
  return still.length
    ? rowsOf(after).filter(({ row }) => {
        const words = JSON.stringify(row);
        return still.some((id) => words.includes(id));
      })
    : [];
}
