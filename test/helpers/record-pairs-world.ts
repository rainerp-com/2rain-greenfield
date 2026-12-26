/** RECORD-FOLLOWS-2: the jobs that stand in one list, as they are stored. */
import { id } from './record-follows-fixture.js';
import type { FollowsWorld } from './record-follows-world.js';

export interface StoredJob {
  readonly recordId: string;
  readonly direction: string | undefined;
  readonly stage: string | undefined;
  /** Its day; its day and hour where it has one. */
  readonly day: string | null;
}
/** Every job (or trip) that names this record, by day. */
export async function jobsOf(
  w: FollowsWorld,
  recordId: string,
  type = 'job',
): Promise<StoredJob[]> {
  const { rows } = await w.admin.query<{ row: Record<string, unknown> }>(
    `SELECT to_jsonb(f) AS row FROM north_star_module."${w.tableOf(type)}" f
      WHERE f.archived_at IS NULL AND EXISTS
        (SELECT FROM jsonb_each_text(to_jsonb(f)) c WHERE c.value = $1 AND c.key <> 'record_id')`,
    [recordId],
  );
  return rows
    .map(({ row }) => {
      const cells = Object.values(row).map(String);
      const after = (part: string) =>
        cells
          .find((v) => v.startsWith(id(part, `${type}_`)))
          ?.split('_')
          .slice(2)
          .join('_');
      return {
        recordId: String(row.record_id),
        direction: after('option')?.replace('direction_', ''),
        stage: after('state'),
        // The wall time has no zone behind it; an instant does.
        day:
          cells
            .find((v) => /^\d{4}-\d\d-\d\d(?:T\d\d:\d\d:\d\d)?$/u.test(v))
            ?.slice(0, 16) ?? null,
      };
    })
    .sort((a, b) => ((a.day ?? '') < (b.day ?? '') ? -1 : 1));
}
export const told = (jobs: readonly StoredJob[]): string[] =>
  jobs.map(
    ({ direction, stage, day }) =>
      `${String(direction)} ${String(stage)} ${String(day)}`,
  );
