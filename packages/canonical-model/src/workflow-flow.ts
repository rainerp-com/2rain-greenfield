/**
 * CODE-FLOW-1: what a workflow's body may do besides reading and making a
 * record: PROPOSE an act to a person, take a proposal back, and wait until the
 * first of several things happened. The one description of the three calls: the
 * SDK's types, the admission of a call, the check of a drafter's example, the
 * waking of a run and the words of a review read it here.
 *
 * A proposal gives the body nothing: it is a row a person reads. Whoever says
 * yes does the act themselves, with their own rights, through the act's own
 * door and after its own review. This file knows no act, no engine and no
 * record type by name.
 */

/** The most proposals of one run that wait for an answer at one time. */
export const FLOW_OPEN_PROPOSALS = 8;
export const FLOW_BRANCHES = 8;
export const FLOW_SAYS_LENGTH = 500;
/** As `sleep`: nothing waits longer than 90 days in one call. */
export const FLOW_LONGEST_WAIT_MS = 7_776_000_000;

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;

/** One thing a run waits for. */
export type FlowBranch =
  /** A person answered this proposal, or it lapsed. */
  | { readonly ticket: number }
  | { readonly milliseconds: number }
  /** The start of this day of the company's own calendar. */
  | { readonly day: string }
  /** The record was saved after this revision, by whomever. */
  | {
      readonly recordTypeId: string;
      readonly recordId: string;
      readonly after: number;
    };
export type FlowBranchKind = 'ticket' | 'milliseconds' | 'day' | 'record';
export const flowBranchKind = (branch: FlowBranch): FlowBranchKind =>
  'ticket' in branch
    ? 'ticket'
    : 'milliseconds' in branch
      ? 'milliseconds'
      : 'day' in branch
        ? 'day'
        : 'record';

export type FlowAnswer = 'done' | 'declined' | 'lapsed';
/** What `waitFor` gives: the first branch, in the body's order, that is met. */
export interface FlowMet {
  readonly branch: number;
  /** Only of a ticket. */
  readonly answer: FlowAnswer | null;
  /** The record the act changed or made, where it was done. */
  readonly recordId: string | null;
}

export type FlowCall =
  | {
      readonly kind: 'propose';
      readonly act: string;
      readonly input: Readonly<Record<string, unknown>>;
      readonly says: string;
    }
  | { readonly kind: 'withdraw'; readonly ticket: number }
  | { readonly kind: 'waitFor'; readonly branches: readonly FlowBranch[] };

/** The exact keys of each call, as `WORKFLOW_CALL_ENVELOPES` lists the older. */
export const FLOW_CALL_ENVELOPES = Object.freeze({
  propose: ['kind', 'act', 'input', 'says'],
  withdraw: ['kind', 'ticket'],
  waitFor: ['kind', 'branches'],
} as const);
export type FlowCallKind = keyof typeof FLOW_CALL_ENVELOPES;
export const isFlowCallKind = (kind: unknown): kind is FlowCallKind =>
  typeof kind === 'string' && Object.hasOwn(FLOW_CALL_ENVELOPES, kind);

const plain = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const exactly = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length &&
  keys.every((key) => Object.hasOwn(value, key));
const whole = (value: unknown, from: number, to = Number.MAX_SAFE_INTEGER) =>
  typeof value === 'number' &&
  Number.isSafeInteger(value) &&
  value >= from &&
  value <= to;
const realDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  DAY.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** Why this is no ticket of a call that stands before it, or null. */
const ticketProblem = (ticket: unknown) =>
  whole(ticket, 0, 63) ? null : 'a ticket is what propose gave';

/** Why a branch cannot be waited for, or null. `readable`: the record types the
 * workflow has a read of one record for; to learn that a record of another
 * type changed would already tell something about it. */
function branchProblem(
  branch: unknown,
  readable: ReadonlySet<string>,
): string | null {
  if (!plain(branch)) return 'a branch is an object';
  if (exactly(branch, ['ticket'])) return ticketProblem(branch.ticket);
  if (exactly(branch, ['milliseconds']))
    return whole(branch.milliseconds, 0, FLOW_LONGEST_WAIT_MS)
      ? null
      : 'a wait is a whole number of milliseconds, at most 90 days';
  if (exactly(branch, ['day']))
    return realDay(branch.day) ? null : 'a day is written YYYY-MM-DD';
  if (exactly(branch, ['recordTypeId', 'recordId', 'after'])) {
    if (
      typeof branch.recordTypeId !== 'string' ||
      !readable.has(branch.recordTypeId)
    )
      return 'a run waits only for records it is granted to read one by one';
    if (typeof branch.recordId !== 'string' || !UUID.test(branch.recordId))
      return 'recordId must be a UUID';
    return whole(branch.after, 1) ? null : 'after is a revision of the record';
  }
  return 'a branch is {ticket}, {milliseconds}, {day} or {recordTypeId, recordId, after}';
}

/** Why a `withdraw` or `waitFor` is not well formed, or null. */
export function flowCallProblem(
  call: Extract<FlowCall, { kind: 'withdraw' | 'waitFor' }>,
  readable: ReadonlySet<string>,
): string | null {
  if (call.kind === 'withdraw') return ticketProblem(call.ticket);
  const { branches } = call as { readonly branches: unknown };
  if (
    !Array.isArray(branches) ||
    branches.length < 1 ||
    branches.length > FLOW_BRANCHES
  )
    return `waitFor takes 1 to ${String(FLOW_BRANCHES)} branches`;
  for (const branch of branches as readonly unknown[]) {
    const problem = branchProblem(branch, readable);
    if (problem) return problem;
  }
  return null;
}

/** Why the workflow's own words cannot stand beside a proposal, or null. */
export const saysProblem = (says: unknown): string | null =>
  typeof says !== 'string' || !says.trim()
    ? 'a proposal says in words why'
    : says.length > FLOW_SAYS_LENGTH
      ? `the words of a proposal are at most ${String(FLOW_SAYS_LENGTH)} characters`
      : /[\p{Cc}\p{Cf}\u2028\u2029]/u.test(says)
        ? 'the words of a proposal are one line without control characters'
        : null;

/** What is known about the calls before one, by their place in the run. */
export interface FlowPast {
  readonly proposed: ReadonlySet<number>;
  /** Proposals that were answered, taken back or lapsed. */
  readonly closed: ReadonlySet<number>;
}
/** The past a list of finished calls gives; the host and the check of an
 * example read it the same way. */
export function flowPast(
  finished: readonly { readonly call: unknown; readonly result: unknown }[],
): FlowPast {
  const proposed = new Set<number>();
  const closed = new Set<number>();
  finished.forEach(({ call, result }, cursor) => {
    if (!plain(call)) return;
    if (call.kind === 'propose') proposed.add(cursor);
    if (call.kind === 'withdraw') closed.add(call.ticket as number);
    if (call.kind === 'waitFor' && plain(result) && result.answer !== null) {
      const met = (call.branches as readonly FlowBranch[])[
        result.branch as number
      ];
      if (met && 'ticket' in met) closed.add(met.ticket);
    }
  });
  return { proposed, closed };
}

/** Why a call cannot be made at this place of the run, or null. */
export function flowPlaceProblem(
  call: { readonly kind: string },
  past: FlowPast,
): string | null {
  const flow = call as FlowCall;
  const tickets =
    flow.kind === 'withdraw'
      ? [flow.ticket]
      : flow.kind === 'waitFor'
        ? flow.branches.flatMap((one) => ('ticket' in one ? [one.ticket] : []))
        : [];
  if (tickets.some((ticket) => !past.proposed.has(ticket)))
    return 'the ticket is of no proposal of this run';
  if (
    flow.kind === 'propose' &&
    [...past.proposed].filter((one) => !past.closed.has(one)).length >=
      FLOW_OPEN_PROPOSALS
  )
    return `at most ${String(FLOW_OPEN_PROPOSALS)} proposals of a run wait at one time`;
  return null;
}

/**
 * Why a result a drafter wrote for an example could never come from the host,
 * or null: an example that passes on an impossible answer proves nothing.
 */
export function flowResultProblem(
  call: { readonly kind: string },
  result: unknown,
  cursor: number,
): string | null {
  const flow = call as FlowCall;
  if (flow.kind === 'propose')
    return result === cursor
      ? null
      : `propose gives its ticket: ${String(cursor)}, the place of the call`;
  if (flow.kind === 'withdraw')
    return typeof result === 'boolean' ? null : 'withdraw gives true or false';
  if (flow.kind !== 'waitFor') return null;
  if (!plain(result) || !exactly(result, ['branch', 'answer', 'recordId']))
    return 'waitFor gives {branch, answer, recordId}';
  const met = whole(result.branch, 0) && flow.branches[result.branch as number];
  if (!met) return 'waitFor gives the place of one of its branches';
  if (!('ticket' in met))
    return result.answer === null && result.recordId === null
      ? null
      : 'only a ticket has an answer';
  if (!['done', 'declined', 'lapsed'].includes(String(result.answer)))
    return 'a ticket is answered done, declined or lapsed';
  return result.answer === 'done'
    ? typeof result.recordId === 'string' && UUID.test(result.recordId)
      ? null
      : 'an act that is done names the record it changed or made'
    : result.recordId === null
      ? null
      : 'nothing was changed, so there is no record to name';
}

/** How one branch stands now, as the host has read it. */
export interface FlowStanding {
  readonly met: boolean;
  readonly answer?: FlowAnswer;
  readonly recordId?: string | null;
}
/** The first branch that is met, in the body's order; null: go on waiting. */
export function flowFirstMet(
  standings: readonly FlowStanding[],
): FlowMet | null {
  const branch = standings.findIndex(({ met }) => met);
  if (branch < 0) return null;
  const { answer = null, recordId = null } = standings[branch]!;
  return { branch, answer, recordId };
}

/** The types the calls add to the generated SDK. `readable`: record types. */
export const flowDeclarations = (readable: readonly string[]): string => `
    /** The first of the branches that is met. An answer is only of a ticket: "lapsed" when it can no longer be answered. */
    type Met = Readonly<{ branch: number; answer: "done" | "declined" | "lapsed" | null; recordId: string | null }>;
    type Branch = Readonly<{ ticket: number }> | Readonly<{ milliseconds: number }> | Readonly<{ day: string }>${
      readable.length
        ? ` | Readonly<{ recordTypeId: ${readable.map((id) => JSON.stringify(id)).join(' | ')}; recordId: string; after: number }>`
        : ''
    };`;
export const FLOW_METHODS = `
      /** Takes a proposal back; false when it was answered before. */
      withdraw(ticket: number): boolean;
      /** 1 to ${String(FLOW_BRANCHES)} branches, each at most 90 days. */
      waitFor(branches: readonly Branch[]): Met;`;

const span = (ms: number) => {
  for (const [unit, size] of [
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000],
    ['second', 1_000],
  ] as const)
    if (ms > 0 && ms % size === 0)
      return `${String(ms / size)} ${unit}${ms === size ? '' : 's'}`;
  return `${String(ms)} ms`;
};
/** A branch in words, for the approver and for whoever looks at a run. */
export function flowBranchWords(
  branch: FlowBranch,
  labelOf: (id: string) => string,
  proposalOf: (ticket: number) => string,
): string {
  if ('ticket' in branch) return `an answer to ${proposalOf(branch.ticket)}`;
  if ('milliseconds' in branch) return `${span(branch.milliseconds)} to pass`;
  if ('day' in branch) return `the day ${branch.day}`;
  return `a change of the ${labelOf(branch.recordTypeId)}`;
}
