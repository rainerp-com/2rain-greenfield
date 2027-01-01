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

/** "Ana is", "Ana and Ben are", or that somebody is, without a name. */
const whoIs = (names: readonly string[] | null): string =>
  !names?.length
    ? 'somebody is'
    : names.length === 1
      ? `${names[0]!} is`
      : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!} are`;

/** What ends the clock: whoever runs it, and the way that is left when they
 * cannot any more, for they left or lost their sign-in. Who may change the
 * application is said too: most readers may not. */
const clockEnds = (
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  names: readonly string[] | null,
): string => {
  const several = (names?.length ?? 0) > 1;
  return `${several ? 'Each of them clocks out first.' : 'That person clocks out first.'} ${
    timeCorrected(view, entityId)
      ? 'If they forgot or no longer can, somebody who may correct time ends that clock.'
      : 'If they no longer can, whoever may change the application adds “Correct time” for these records in Customize, and whoever is then named for it ends that clock.'
  }`;
};

export function clockRunsSentence(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  names: readonly string[] | null,
): string {
  const who = whoIs(names);
  return `${who.charAt(0).toUpperCase()}${who.slice(1)} still clocked in on this record. ${clockEnds(view, entityId, names)} Then it can be archived. Nothing was changed.`;
}

/** The same of a record that was made of a piece, where the piece is taken out
 * of stock again. */
export const clockRunsOnPiece = (
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  names: readonly string[] | null,
  piece: string,
): string =>
  `${piece} was made of this piece, and ${whoIs(names)} still clocked in on it. ${clockEnds(view, entityId, names)}`;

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
      client.query<{ who: string }>(
        `SELECT DISTINCT e->>'personName' AS who
           FROM jsonb_array_elements(platform.time_entries_for_record($1,$2,$3,$4,$5)) e
          WHERE e->>'state'='open' AND e->>'personName' IS NOT NULL
            AND coalesce(current_setting('north_star.ai_issuance_id',true),'')=''
          ORDER BY 1`,
        [view.release.releaseId, right, entityId, recordId, company],
      ),
    );
    return rows.map(({ who }) => who);
  } catch (error) {
    if (error instanceof Error && error.message === 'timeClock.readRefused')
      return null;
    throw error;
  }
}
