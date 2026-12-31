/**
 * CHANGE-1 (TRIAL, not for release): what one change wrote into a design, and
 * the same taken out of the design that is live now, or written in another
 * form. It takes designs and nothing else: it knows no kind of change.
 *
 * `edits(after, before)` is what ends; `edits(after, other)` is what becomes
 * another. `onLive` puts either on the live design: what a later change wrote
 * at the same place stands, and is told. Nothing recorded is made again, so no
 * other word of the live design moves.
 */
import { canonicalize } from '../../canonical-model/src/index.js';

import type { Json } from './apply/shared.js';

/** A key of an object, or the member of a list by what it is called there. */
type Step = string | { readonly one: string };
type Members = Map<string, { readonly one: unknown; readonly place: number }>;
export interface LiveEdit {
  readonly at: readonly Step[];
  /** Absent: it was not there, or is not there any more. */
  readonly was?: unknown;
  readonly now?: unknown;
  /** A member of a list that comes back: where it stood. */
  readonly place?: number;
}

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const same = (left: unknown, right: unknown) =>
  left === right ||
  (left !== undefined &&
    right !== undefined &&
    canonicalize(left as never) === canonicalize(right as never));

/** What a member of a list is called: its first ID, else all that it says. */
const named = (value: unknown): string => {
  if (isObject(value)) {
    const key = Object.keys(value).find(
      (one) => /^(?:id|\w+Id)$/u.test(one) && typeof value[one] === 'string',
    );
    if (key) return `${key} ${String(value[key])}`;
  }
  return canonicalize(value as never);
};
/** Two members of one name: each is called by all that it says. */
const names = (list: readonly unknown[], other: readonly unknown[]) => {
  const twice = [list, other].some(
    (of) => new Set(of.map(named)).size !== of.length,
  );
  return twice ? (one: unknown) => canonicalize(one as never) : named;
};

export function edits(
  was: unknown,
  now: unknown,
  at: readonly Step[] = [],
): LiveEdit[] {
  if (same(was, now)) return [];
  // A list that is not there says as much as an empty one, and a later change
  // may have put something of its own into it.
  if (Array.isArray(was) && now === undefined)
    return [...edits(was, [], at), { at, was: [] }];
  if (Array.isArray(now) && was === undefined) return edits([], now, at);
  if (Array.isArray(was) && Array.isArray(now)) {
    const name = names(was, now);
    const [then, later] = [was, now].map(
      (of) => new Map(of.map((one, place) => [name(one), { one, place }])),
    ) as [Members, Members];
    return [
      ...[...then].flatMap(([key, { one }]) => {
        const next = later.get(key);
        const here = [...at, { one: key }];
        return next ? edits(one, next.one, here) : [{ at: here, was: one }];
      }),
      ...[...later].flatMap(([key, { one, place }]) =>
        then.has(key) ? [] : [{ at: [...at, { one: key }], now: one, place }],
      ),
    ];
  }
  if (isObject(was) && isObject(now))
    return [...new Set([...Object.keys(was), ...Object.keys(now)])].flatMap(
      (key) => edits(was[key], now[key], [...at, key]),
    );
  return [
    {
      at,
      ...(was !== undefined && { was }),
      ...(now !== undefined && { now }),
    },
  ];
}

export interface OnLive {
  readonly design: Json;
  /** Where a later change wrote something else: that stands. */
  readonly later: readonly LiveEdit[];
  /** The IDs that are not in the design any more. */
  readonly gone: readonly string[];
}

export function onLive(live: Json, change: readonly LiveEdit[]): OnLive {
  const design = structuredClone(live);
  const later: LiveEdit[] = [];
  const gone: string[] = [];
  for (const edit of change) {
    const steps = [...edit.at];
    const last = steps.pop()!;
    let holder: unknown = design;
    for (const [index, step] of steps.entries()) {
      const next: unknown =
        typeof step === 'string'
          ? (holder as Json | undefined)?.[step]
          : memberOf(holder, step.one);
      // The list goes with the last thing in it, and comes back with the first.
      holder =
        next === undefined &&
        isObject(holder) &&
        'now' in edit &&
        index === steps.length - 1 &&
        typeof last === 'object'
          ? (holder[step as string] = [])
          : next;
    }
    if (holder === undefined || holder === null) {
      // It went with something that a later change took off already.
      if ('now' in edit) later.push(edit);
      continue;
    }
    if (typeof last === 'string') {
      const row = holder as Json;
      if (same(row[last], edit.was))
        if ('now' in edit) row[last] = structuredClone(edit.now);
        else delete row[last];
      else if (!same(row[last], edit.now) && !same(edit.was, []))
        later.push(edit);
      continue;
    }
    const list = holder as unknown[];
    const stands = memberOf(list, last.one);
    if ('was' in edit) {
      if (stands === undefined) continue;
      list.splice(list.indexOf(stands), 1);
      // A reference to something is no thing of its own.
      if (!/^(?:[{["]|targetId )/u.test(last.one))
        gone.push(last.one.slice(last.one.indexOf(' ') + 1));
      // More than the change wrote: a later one stands on it.
      if (edits(edit.was, stands).some((one) => 'now' in one)) later.push(edit);
    } else if (stands === undefined) {
      const back = structuredClone(edit.now);
      // Something else may have its place in the order by now.
      const beside = list.filter(
        (one): one is Json =>
          isObject(one) && isObject(back) && same(one.entity, back.entity),
      );
      if (
        isObject(back) &&
        back.orderKey !== undefined &&
        beside.some(({ orderKey }) => orderKey === back.orderKey)
      )
        back.orderKey =
          Math.max(...beside.map(({ orderKey }) => Number(orderKey) || 0)) + 10;
      list.splice(edit.place ?? list.length, 0, back);
    }
  }
  // A part can be called by the ID of what it is about, which stands on.
  const stand = new Set(
    Object.values(design).flatMap((rows) =>
      Array.isArray(rows)
        ? rows.map((row) => named(row).split(' ')[1] ?? '')
        : [],
    ),
  );
  return { design, later, gone: gone.filter((id) => !stand.has(id)) };
}
const memberOf = (list: unknown, name: string): unknown =>
  Array.isArray(list)
    ? list.find(
        (one) => named(one) === name || canonicalize(one as never) === name,
      )
    : undefined;

/** Who else names one of these IDs in a design: the row, by its table. */
export function namesOf(
  design: Json,
  ids: readonly string[],
): readonly {
  readonly table: string;
  readonly row: Json;
  readonly id: string;
}[] {
  if (!ids.length) return [];
  return Object.entries(design).flatMap(([table, rows]) =>
    (Array.isArray(rows) ? (rows as Json[]) : []).flatMap((row) => {
      const said = JSON.stringify(row);
      const id = ids.find((one) => said.includes(JSON.stringify(one)));
      return id === undefined ? [] : [{ table, row, id }];
    }),
  );
}
