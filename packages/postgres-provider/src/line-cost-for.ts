/**
 * PARTS-BY-SECTION-1: whose cost the parts of a line are. Where a design says
 * so (`lineStock.host.costFor`), a line names a record its parts are for: a
 * section of the job, a machine of the repair. Every write of a line comes
 * through here, whichever door it took:
 *   - a new line that names none gets the one its record names, or the only
 *     one there is; a copied line keeps what it named where that still fits;
 *   - a line that names one of another job is refused, and so is a change of
 *     its record, or of what it names, that would leave the two apart;
 *   - where the line stood and stands is kept (migration 0334), so its cost
 *     moves once, on the day it is moved.
 * The database works all of it out from the stored rows.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { frozenLineStockBindings } from './line-stock-guard.js';

export const LINE_COST_OTHER_RECORD = 'LINE_COST_OTHER_RECORD';

type View = Pick<RequestRuntimeView, 'projections' | 'release'>;

/**
 * LINK-SET-LATER, A9: a link of a saved line is never set, because a line's
 * states and approvals are its record's. It is lifted for this one link, and
 * only for the one confirmed move a request carries: the page of the line's
 * record sets it around the operation gateway's own call, so the action keeps
 * its right, its confirmation and its audit. The assistant, a link, a workflow
 * or a set reaches the same action without it, and is refused. `agreed` runs
 * in the write's transaction, once the line and its record are held.
 */
export interface LineCostMove {
  readonly entityId: string;
  readonly recordId: string;
  readonly operationId: string;
  readonly target: string;
  readonly agreed: (client: PoolClient) => Promise<boolean>;
}
const moving = new AsyncLocalStorage<LineCostMove>();
export const runLineCostMove = <T>(move: LineCostMove, run: () => Promise<T>) =>
  moving.run(move, run);
export function activeLineCostMove(write: {
  readonly entityId: string;
  readonly recordId: string;
  readonly operationId: string;
  readonly target: string | null;
}): LineCostMove | undefined {
  const move = moving.getStore();
  return move?.entityId === write.entityId &&
    move.operationId === write.operationId &&
    move.recordId === write.recordId.toLowerCase() &&
    move.target === write.target?.toLowerCase()
    ? move
    : undefined;
}

const rulesOf = (view: View) =>
  frozenLineStockBindings(view.projections.operation.payload).flatMap(
    ({ binding: { host } }) =>
      host.costFor ? [{ host, costFor: host.costFor }] : [],
  );

/** The link by which a line of this type names what its parts are for: a write
 * fills it in, or puts another one there. */
export const linkOfLineCost = (
  view: View,
  lineEntity: string,
): string | undefined =>
  rulesOf(view).find(({ host }) => host.lineEntity === lineEntity)?.costFor
    .relation;

/** The links of a new line, with what its parts are for. */
export async function newLineCostFor(
  client: PoolClient,
  view: View,
  line: {
    readonly entityId: string;
    readonly relations: Readonly<Record<string, string>>;
    readonly company: string | null;
    /** The links the operation writes. */
    readonly writes: readonly string[];
    /** Copied by a press: what no longer fits is left out, never refused. */
    readonly copied: boolean;
  },
): Promise<Readonly<Record<string, string>>> {
  const { relations } = line;
  const rule = rulesOf(view).find((r) => r.host.lineEntity === line.entityId);
  const record = rule && relations[rule.host.lines];
  const names = rule?.costFor.relation ?? '';
  // SETS-1: a loose line joins no set by itself, though there is only one.
  if (names && names === rule?.host.sets?.of) return relations;
  const wanted = relations[names];
  if (
    !record ||
    line.company === null ||
    (wanted !== undefined && !line.copied) ||
    !line.writes.includes(names)
  )
    return relations;
  const { rows } = await client.query<{ only: string | null }>(
    'SELECT north_star_internal.line_cost_only($1::uuid,$2::text,$3::uuid,$4::uuid,$5::uuid)::text AS only',
    [
      view.release.releaseId,
      line.entityId,
      record,
      line.company,
      wanted ?? null,
    ],
  );
  const only = rows[0]?.only;
  if (only === wanted || (!only && wanted === undefined)) return relations;
  const { [names]: _was, ...others } = relations;
  void _was;
  return only ? { ...others, [names]: only } : others;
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
