import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { displayInstant } from './date-time-field.js';

/**
 * LOST-UNIT-2: what a person reads who pressed after somebody else, or who may
 * not press alone. The facts come from the provider (`press-told.ts` there),
 * which asks this reader's own right to the record first.
 */
export interface ChangedSince {
  readonly action: string | null;
  readonly same: boolean;
  readonly you: boolean;
  readonly who: string | null;
  readonly at: string;
  readonly zone: string | null;
  /** LOST-SAYS-1: other records it moved, with the stage it brought them to. */
  readonly moved?: readonly {
    readonly entityId: string;
    readonly recordId: string;
    readonly stage: string;
  }[];
  /** LOST-SAYS-1: what is told took this earlier press back. */
  readonly undid?: Pick<ChangedSince, 'action' | 'you' | 'who' | 'at'>;
}
export interface PressToldGateway {
  /** The company's own business day, absent where it cannot be read. */
  businessDayOf?(
    view: RequestRuntimeView,
    company: string,
  ): Promise<string | null>;
  /** LOST-SAYS-1: the zone of a company's own calendar, null without one. */
  zoneOf(
    view: RequestRuntimeView,
    company: string | null,
  ): Promise<string | null>;
  changedSince(
    view: RequestRuntimeView,
    company: string | null,
    record: { readonly entityId: string; readonly recordId: string },
    operationId: string,
    revision: number,
  ): Promise<ChangedSince | null>;
  rolesFor(
    view: RequestRuntimeView,
    company: string,
    operationIds: readonly string[],
  ): Promise<readonly string[]>;
}

/** The record moved on under this press: nothing was refused for a right. */
export const recordMovedOn = (error: unknown): boolean =>
  [
    'MODULE_REVISION_CONFLICT',
    'MODULE_OPERATION_PRECONDITION_REFUSED',
  ].includes(String((error as { code?: unknown } | null)?.code));

export const MOVED_ON =
  'This record changed after you opened it, or it is already past this step, so nothing was done here. Open it again to see how it stands.';

/** Within these minutes it was a moment ago: the two pressed together. */
const JUST_NOW = 5 * 60_000;
const whoAndWhen = (
  since: Pick<ChangedSince, 'you' | 'who' | 'at' | 'zone'>,
  now: number,
) => ({
  who: since.you ? 'You' : (since.who ?? 'Somebody else'),
  when: `on ${displayInstant(since.at, since.zone ?? 'UTC')}${since.zone ? '' : ' UTC'}${
    Math.abs(now - Date.parse(since.at)) < JUST_NOW ? ', a moment ago' : ''
  }`,
});

/** LOST-SAYS-1: somebody else was faster on a record that a list acts on: what
 * they did there, for who may read that record. */
export function linkedMeanwhileWords(
  since: ChangedSince,
  /** "Fleet unit Loader 2". */
  record: string,
  now: number = Date.now(),
): string {
  const { who, when } = whoAndWhen(since, now);
  return `${who} ${since.action === null ? `changed ${record}` : `did “${since.action}” on ${record}`} ${when}, after you read this, so nothing was done.`;
}

export function meanwhileWords(
  since: ChangedSince,
  /** The records it moved that this reader may open: "Loader 2", “Lost”. */
  moved: readonly { readonly name: string; readonly stage: string }[] = [],
  now: number = Date.now(),
): string {
  const { who, when } = whoAndWhen(since, now);
  if (since.undid) {
    const { undid, zone } = since;
    const first = whoAndWhen({ ...undid, zone }, now);
    const action = `“${undid.action ?? 'this'}”`;
    return `${first.who} did ${action} here ${first.when}, and ${who === 'You' ? 'you' : who === 'Somebody else' ? 'somebody' : who} took it back since with “${since.action ?? 'an undo'}”, ${when}. Your own press did nothing. Open the record again to see how it stands: ${action} can be done there again.`;
  }
  const became = moved
    .map(({ name, stage }) => ` ${name} is ${stage} since then.`)
    .join('');
  return since.same
    ? `${who} did “${since.action ?? 'this'}” here already, ${when}.${became} It was done once; your own press did nothing. Open the record to see how it stands.`
    : `${who} ${since.action === null ? 'changed this record' : `did “${since.action}” on this record`} ${when}, after you opened it. Your own press did nothing. Open the record again to see how it stands.`;
}

/** "staff-owner" is Owner, "stock_keeper" is Stock Keeper. */
const roleName = (key: string) =>
  key
    .replace(/^staff-/u, '')
    .split(/[-_]/u)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

/** Who can do the whole of it. It names roles, never what they may see. */
export function rolesWords(roles: readonly string[], action: string): string {
  const names = roles.map((role) => `“${roleName(role)}”`);
  return names.length
    ? `Somebody with the role ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}` : names[0]!} can do “${action}”.`
    : `No role of this company may do every step of “${action}”: ask whoever gives out the roles.`;
}
