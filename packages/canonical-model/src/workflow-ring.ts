/**
 * RING-1: the same ring around a company's workflow (`code-ring.ts`). What it
 * may START stands in its grants already, and nothing else is let through
 * (`operations`, `proposes`, `papers`). Beside them it states what it FILLS IN
 * where it starts something, and what it WAITS for. Every call is held to that
 * where it is admitted (`workflow-sdk.ts`), in its examples and at every run.
 *
 * Without this statement a workflow is what it was, to the byte, and the check
 * says “not known” of what it fills in. This file names no act and no type.
 */
import { z } from 'zod';

const DAY_MS = 86_400_000;
/** An act, a field, a link, or what an act of an engine calls its question. */
const named = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9.:_-]{0,179}$/u);
const sorted = z
  .array(named)
  .max(192)
  .refine(
    (ids) => ids.every((id, at) => !at || ids[at - 1]! < id),
    'Fields are sorted, each once',
  );

export const WORKFLOW_WAITS = Object.freeze([
  'answer',
  'day',
  'record',
  'time',
] as const);
export type WorkflowWait = (typeof WORKFLOW_WAITS)[number];

export const WorkflowStatesSchema = z.strictObject({
  /** For each act it starts or proposes that takes values: the fields and links
   * it fills in every time, and those it may leave out. */
  fills: z
    .array(
      z
        .strictObject({ act: named, always: sorted, perhaps: sorted })
        .refine(
          ({ always, perhaps }) => !always.some((id) => perhaps.includes(id)),
          'A field is filled in every time, or perhaps',
        ),
    )
    .max(64)
    .refine(
      (all) => all.every(({ act }, at) => !at || all[at - 1]!.act < act),
      'Acts are sorted, each once',
    ),
  /** What it waits for; empty: for nothing. */
  waits: z
    .array(
      z.discriminatedUnion('for', [
        /** A person’s answer. `atMostDays`: after so many it goes on without
         * one; `untilDay`: or when a day of the calendar comes; neither: it
         * waits until somebody answers. */
        z.strictObject({
          for: z.literal('answer'),
          atMostDays: z.int().min(1).max(90).optional(),
          untilDay: z.literal(true).optional(),
        }),
        /** Time to pass, at most so many days at once. */
        z.strictObject({
          for: z.literal('time'),
          atMostDays: z.int().min(1).max(90),
        }),
        z.strictObject({ for: z.literal('day') }),
        /** A record to be changed, as with an answer. */
        z.strictObject({
          for: z.literal('record'),
          atMostDays: z.int().min(1).max(90).optional(),
          untilDay: z.literal(true).optional(),
        }),
      ]),
    )
    .max(WORKFLOW_WAITS.length)
    .refine(
      (all) => all.every((one, at) => !at || all[at - 1]!.for < one.for),
      'Waits are sorted, each once',
    ),
});
export type WorkflowStates = z.infer<typeof WorkflowStatesSchema>;

type Json = Readonly<Record<string, unknown>>;
const plain = (value: unknown): Json =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Json)
    : {};
const empty = (value: unknown) =>
  value === null ||
  value === undefined ||
  (typeof value === 'string' && value.trim() === '');

/** What a call gives the act it starts, and how each stands; null: it starts
 * none. */
export function filledByCall(call: unknown): {
  readonly act: string;
  readonly given: ReadonlyMap<string, boolean>;
} | null {
  const { kind, id, act, operationId, input } = plain(call);
  const name =
    kind === 'operation'
      ? id
      : kind === 'propose'
        ? act
        : kind === 'requestApproval'
          ? operationId
          : undefined;
  if (typeof name !== 'string') return null;
  const given = new Map<string, boolean>();
  for (const part of ['values', 'patch', 'relations', 'arguments', 'answers'])
    for (const [key, value] of Object.entries(plain(plain(input)[part])))
      given.set(key, !empty(value));
  return { act: name, given };
}

/** What a call waits for: each kind; the days after which it goes on at the
 * latest (null: no time stands beside it); and whether a day of the calendar
 * ends it too, which has no length before it is looked up. */
export function waitedByCall(call: unknown): {
  readonly kinds: readonly WorkflowWait[];
  readonly days: number | null;
  readonly day: boolean;
} {
  const { kind, milliseconds, branches } = plain(call);
  const days = (value: unknown) => Math.ceil(Number(value) / DAY_MS);
  if (kind === 'sleep')
    return { kinds: ['time'], days: days(milliseconds), day: false };
  if (kind === 'requestApproval')
    return { kinds: ['answer'], days: null, day: false };
  if (kind !== 'waitFor' || !Array.isArray(branches))
    return { kinds: [], days: null, day: false };
  const all = branches.map(plain);
  const times = all.flatMap((one) =>
    'milliseconds' in one ? [days(one.milliseconds)] : [],
  );
  const kinds = new Set<WorkflowWait>(
    all.map((one) =>
      'ticket' in one
        ? 'answer'
        : 'milliseconds' in one
          ? 'time'
          : 'day' in one
            ? 'day'
            : 'record',
    ),
  );
  return {
    kinds: [...kinds],
    days: times.length ? Math.min(...times) : null,
    day: kinds.has('day'),
  };
}

/** Why a call is not one the workflow states, or null. */
export function workflowStatesProblem(
  states: WorkflowStates,
  call: unknown,
): string | null {
  const filled = filledByCall(call);
  if (filled) {
    const said = states.fills.find(({ act }) => act === filled.act);
    const always = said?.always ?? [];
    const silent = [...filled.given.keys()].find(
      (id) => !always.includes(id) && !said?.perhaps.includes(id),
    );
    if (silent)
      return `it fills in ${silent} for ${filled.act} and does not state it`;
    const left = always.find((id) => filled.given.get(id) !== true);
    if (left)
      return `it states that it always fills in ${left} for ${filled.act}, and leaves it empty`;
  }
  const { kinds, days, day } = waitedByCall(call);
  for (const kind of kinds) {
    const said = states.waits.find((one) => one.for === kind);
    if (!said) return `it waits for ${WAITS[kind]} and does not state it`;
    const end = endOf(said);
    if (!end.stated || (end.untilDay && day)) continue;
    if (end.atMostDays === undefined)
      return `it waits for ${WAITS[kind]} without the day it states`;
    if (days === null || days > end.atMostDays)
      return `it waits for ${WAITS[kind]} longer than the ${String(end.atMostDays)} days it states`;
  }
  return null;
}
/** What a wait states of its end. */
const endOf = (one: WorkflowStates['waits'][number]) => {
  const atMostDays = 'atMostDays' in one ? one.atMostDays : undefined;
  const untilDay = 'untilDay' in one && one.untilDay === true;
  return { atMostDays, untilDay, stated: untilDay || atMostDays !== undefined };
};
const WAITS: Readonly<Record<WorkflowWait, string>> = {
  answer: 'an answer',
  day: 'a day',
  record: 'a change of a record',
  time: 'time to pass',
};

/**
 * What a workflow states about itself, as a PROPOSAL out of the runs of its own
 * examples: what it filled in every time, what now and then, and for what it
 * waited. A person reads it; an act that no example reaches is left out of
 * `fills`, and the run is refused there until it is stated.
 */
export function proposedStates(
  runs: readonly (readonly unknown[])[],
): WorkflowStates {
  const fills = new Map<string, ReadonlyMap<string, boolean>[]>();
  const waits = new Map<
    WorkflowWait,
    { days: number | null; day: boolean }[]
  >();
  for (const call of runs.flat()) {
    const filled = filledByCall(call);
    if (filled)
      fills.set(filled.act, [...(fills.get(filled.act) ?? []), filled.given]);
    const { kinds, days, day } = waitedByCall(call);
    for (const kind of kinds)
      waits.set(kind, [...(waits.get(kind) ?? []), { days, day }]);
  }
  return {
    fills: [...fills]
      // One that only ever takes no values has nothing to state.
      .filter(([, calls]) => calls.some((one) => one.size))
      .map(([act, calls]) => {
        const ids = [
          ...new Set(calls.flatMap((one) => [...one.keys()])),
        ].sort();
        const always = ids.filter((id) =>
          calls.every((one) => one.get(id) === true),
        );
        return {
          act,
          always,
          perhaps: ids.filter((id) => !always.includes(id)),
        };
      })
      .sort((a, b) => (a.act < b.act ? -1 : 1)),
    waits: [...waits]
      .map(([kind, ends]) => {
        if (kind === 'day') return { for: kind };
        const known = ends.flatMap(({ days }) => (days === null ? [] : [days]));
        const atMostDays = Math.max(1, ...known);
        if (kind === 'time') return { for: kind, atMostDays };
        // One that nothing ends waits until somebody answers.
        if (ends.some(({ days, day }) => days === null && !day))
          return { for: kind };
        return {
          for: kind,
          ...(known.length ? { atMostDays } : {}),
          ...(known.length < ends.length ? { untilDay: true } : {}),
        };
      })
      .sort((a, b) => (a.for < b.for ? -1 : 1)) as WorkflowStates['waits'],
  };
}

/** Whether what it waits for always ends by itself. */
export const waitsEnd = (states: WorkflowStates): boolean =>
  states.waits.every(
    (one) => one.for === 'day' || one.for === 'time' || endOf(one).stated,
  );

/** What whoever approves a workflow reads of its statement. */
export function statesWords(
  { fills, waits }: WorkflowStates,
  nameOf: (id: string) => string,
): string {
  const named = (ids: readonly string[]) => ids.map(nameOf).join(', ');
  const filled = fills.map(
    ({ act, always, perhaps }) =>
      `for ${nameOf(act)} ${[
        ...(always.length ? [`every time ${named(always)}`] : []),
        ...(perhaps.length ? [`perhaps ${named(perhaps)}`] : []),
      ].join(', ')}`,
  );
  const waited = waits.map((one) => {
    const { atMostDays, untilDay, stated } = endOf(one);
    if (one.for === 'day') return WAITS.day;
    if (!stated) return `${WAITS[one.for]}, until it comes`;
    return `${WAITS[one.for]}, ${[
      ...(atMostDays === undefined
        ? []
        : [
            `at most ${String(atMostDays)} ${atMostDays === 1 ? 'day' : 'days'} at once`,
          ]),
      ...(untilDay ? ['until a day it names'] : []),
    ].join(', or ')}`;
  });
  return `It states, and is held to it at every run: it fills in ${filled.length ? filled.join('; ') : 'nothing'}; it waits for ${waited.length ? waited.join('; ') : 'nothing'}.`;
}
