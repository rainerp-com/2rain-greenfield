/**
 * WORDS-PLAIN: a record is not put away while somebody is clocked in on it.
 * Whose clock it is reads only who may see the time of that record: the same
 * question its Time list asks, in SQL. Anybody else, and an assistant, learns
 * that somebody is.
 */
import type { PoolClient } from 'pg';

import { TIME_ENTRIES_READ_BINDING } from '../../canonical-model/src/time-clock.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { asRuntime } from './record-facts.js';

/** What the database says of a clock that runs, whatever puts a record away. */
export const CLOCK_RUNS = 'merge.runningClock';

interface TimeQuery {
  readonly lifecycle?: string;
  readonly permissionId?: string;
  readonly sourceEntityId?: string;
  readonly readModel?: { readonly binding?: string };
}
/** The right to see the time of these records; none where nobody clocks. */
export const timeRight = (
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
): string | undefined =>
  (
    view.projections.query.payload as { readonly queries?: TimeQuery[] }
  ).queries?.find(
    (query) =>
      query.lifecycle !== 'retired' &&
      query.sourceEntityId === entityId &&
      query.readModel?.binding === TIME_ENTRIES_READ_BINDING,
  )?.permissionId;

/** Whether somebody may put right the time of these records: a clock that its
 * person forgot, or cannot stop, is ended there. */
const timeCorrected = (
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
): boolean =>
  (
    view.projections.operation.payload as {
      readonly operations?: readonly {
        readonly lifecycle?: string;
        readonly timeClock?: {
          readonly entityId?: string;
          readonly operation?: string;
        };
      }[];
    }
  ).operations?.some(
    ({ lifecycle, timeClock }) =>
      lifecycle === 'active' &&
      timeClock?.entityId === entityId &&
      timeClock.operation === 'correct',
  ) ?? false;

export function clockRunsSentence(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  names: readonly string[] | null,
): string {
  const [who, first] = !names?.length
    ? ['Somebody is', 'They clock out first, then it can be archived.']
    : names.length === 1
      ? [`${names[0]!} is`, 'Clock out there first, then archive it.']
      : [
          `${names.slice(0, -1).join(', ')} and ${names.at(-1)!} are`,
          'Each of them clocks out first, then archive it.',
        ];
  return `${who} still clocked in on this record. ${first}${timeCorrected(view, entityId) ? ' A clock that was forgotten is ended by somebody who may correct time.' : ''} Nothing was changed.`;
}

/** Who is clocked in, by name, or null for who may not see it. It ends the
 * transaction where it may not: only a refusal that ends it anyway asks. */
export async function clockedIn(
  client: PoolClient,
  view: Pick<RequestRuntimeView, 'projections' | 'release'>,
  entityId: string,
  recordId: string,
  company: string | null,
): Promise<readonly string[] | null> {
  const right = timeRight(view, entityId);
  if (right === undefined) return null;
  try {
    const { rows } = await asRuntime(client, () =>
      client.query<{ name: string }>(
        `SELECT DISTINCT e->>'personName' AS name
           FROM jsonb_array_elements(platform.time_entries_for_record($1,$2,$3,$4,$5)) e
          WHERE e->>'state'='open' AND e->>'personName' IS NOT NULL
            AND coalesce(current_setting('north_star.ai_issuance_id',true),'')=''
          ORDER BY 1`,
        [view.release.releaseId, right, entityId, recordId, company],
      ),
    );
    return rows.map(({ name }) => name);
  } catch (error) {
    if (error instanceof Error && error.message === 'timeClock.readRefused')
      return null;
    throw error;
  }
}
