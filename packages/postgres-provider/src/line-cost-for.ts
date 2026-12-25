/**
 * PARTS-BY-SECTION-1: whose cost the parts of a line are. Where a design says
 * so (`lineStock.host.costFor`), a line names a record its parts are for: a
 * section of the job, a machine of the repair. Every write of a line comes
 * through here, whichever door it took:
 *   - a new line that names none gets the only one there is;
 *   - a line that names one of another job is refused, and so is a change of
 *     its record, or of what it names, that would leave the two apart;
 *   - where the line stood and stands is kept (migration 0327), so its cost
 *     moves once, on the day it is moved.
 * The database works all of it out from the stored rows.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { frozenLineStockBindings } from './line-stock-guard.js';

export const LINE_COST_OTHER_RECORD = 'LINE_COST_OTHER_RECORD';

type View = Pick<RequestRuntimeView, 'projections' | 'release'>;

const rulesOf = (view: View) =>
  frozenLineStockBindings(view.projections.operation.payload).flatMap(
    ({ binding: { host } }) =>
      host.costFor ? [{ host, costFor: host.costFor }] : [],
  );

/** What the only record a new line can be for adds to its links; else none. */
export async function onlyCostFor(
  client: PoolClient,
  view: View,
  line: {
    readonly entityId: string;
    readonly relations: Readonly<Record<string, string>>;
    readonly company: string | null;
    /** The links the operation writes. */
    readonly writes: readonly string[];
  },
): Promise<Readonly<Record<string, string>>> {
  const rule = rulesOf(view).find((r) => r.host.lineEntity === line.entityId);
  const record = rule && line.relations[rule.host.lines];
  if (
    !record ||
    line.company === null ||
    line.relations[rule.costFor.relation] !== undefined ||
    !line.writes.includes(rule.costFor.relation)
  )
    return {};
  const { rows } = await client.query<{ only: string | null }>(
    'SELECT north_star_internal.line_cost_only($1::uuid,$2::text,$3::uuid,$4::uuid)::text AS only',
    [view.release.releaseId, line.entityId, record, line.company],
  );
  const only = rows[0]?.only;
  return only ? { [rule.costFor.relation]: only } : {};
}

const placed = (client: PoolClient, view: View, entity: string, id: string) =>
  client.query(
    'SELECT north_star_internal.line_cost_place($1::uuid,$2::text,$3::uuid)',
    [view.release.releaseId, entity, id],
  );

/**
 * Asked before a write; the answer is asked after it, in the same transaction,
 * and is the sentence the write is refused with, or null.
 */
export async function costForKept(
  client: PoolClient,
  view: View,
  storage: Pick<StorageTargetPayloadV1, 'relations'>,
  write: {
    readonly entityId: string;
    readonly recordId: string;
    readonly creates: boolean;
  },
): Promise<() => Promise<string | null>> {
  const rules = rulesOf(view);
  const { entityId, recordId } = write;
  const line = rules.some((r) => r.host.lineEntity === entityId);
  // A record nobody can name yet cannot leave a line behind.
  const beside =
    !write.creates &&
    rules.some(
      (r) =>
        r.host.entity === entityId ||
        storage.relations.find((x) => x.relationId === r.costFor.relation)
          ?.targetEntityId === entityId,
    );
  if (!line && !beside) return () => Promise.resolve(null);
  if (line && !write.creates) await placed(client, view, entityId, recordId);
  return async () => {
    const { rows } = await client.query<{
      stray: { line: string; part: string; above: string } | null;
    }>(
      'SELECT north_star_internal.line_cost_stray($1::uuid,$2::text,$3::uuid) AS stray',
      [view.release.releaseId, entityId, recordId],
    );
    const stray = rows[0]?.stray;
    if (stray)
      return `Line ${stray.line} is for a record of ${stray.part} that does not belong to the same record of ${stray.above}. Choose one that does, or leave it empty. Nothing was changed.`;
    if (line) await placed(client, view, entityId, recordId);
    return null;
  };
}
