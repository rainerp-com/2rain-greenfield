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
  readonly zone: string;
}
export interface PressToldGateway {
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

export function meanwhileWords(since: ChangedSince): string {
  const who = since.you ? 'You' : (since.who ?? 'Somebody else');
  const when = `on ${displayInstant(since.at, since.zone)}`;
  return since.same
    ? `${who} did “${since.action ?? 'this'}” here already, ${when}. It was done once; your own press did nothing. Open the record to see how it stands.`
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
