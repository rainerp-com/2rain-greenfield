/**
 * RECORD-TREE-5: the reading half of `record-under-source.ts`. The records of
 * each type are read once and added up from the lowest to the highest here, so
 * the work grows with the records alone, never with the depth or with what
 * PostgreSQL knows of a table. The rights to every record in a sum were asked
 * before (`rests`). A sum is of one company, and of what all companies share.
 */
import {
  exactDecimal,
  exactUnits,
} from '../../canonical-model/src/buying-orders.js';
import { RECORD_TREE_LEVELS } from '../../canonical-model/src/record-tree.js';
import {
  UNDER_LIMIT,
  UNDER_PROVIDER,
  underBeside,
  type UnderDetail,
} from '../../canonical-model/src/record-under-source.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { registeredQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { sqlText } from './engine-typed-rows.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  placesOf,
  treeTypes,
  walkBelow,
  type RecordPlace,
} from './record-tree-walk.js';
import { withTrustedRequestRead } from './request-context.js';
import { hoursOf } from './time-read.js';

/** What is added up on one record and under it. */
interface Sum {
  /** Null where there is only something that waits. */
  amount: bigint | null;
  /** The part of it on archived records. */
  archived: bigint;
  /** The one currency of it; null where there are two, or one is not named. */
  currency: string | null;
  /** Things whose cost is not in it yet. */
  waiting: bigint;
}
const NOT_WHOLE =
  'The costs are not told here: you may not read all of the books they are in, or the books do not add up.';
const PLACE =
  'A record stands in two places of this tree, so nothing is added up.';
/** Before how many there are. */
export const WAITING =
  'Stock taken or put back whose cost is not in the books yet, and not in this: ';
export const NOT_ONE_CURRENCY =
  'Not added up: the amounts are not all in one currency';

const added = (to: Sum | undefined, one: Sum): Sum => {
  if (!to) return one;
  const [amounts, other] = to.amount === null ? [one, to] : [to, one];
  return {
    amount:
      amounts.amount === null ? null : amounts.amount + (other.amount ?? 0n),
    archived: to.archived + one.archived,
    // What has no amount says nothing of the currency.
    currency:
      other.amount === null || other.currency === amounts.currency
        ? amounts.currency
        : null,
    waiting: to.waiting + one.waiting,
  };
};

/** The sums of all these records, by type and ID; null where they go round, or
 * deeper than a tree may be. Each record is handed up once, after all below it. */
export function sumsUp(
  byType: readonly (readonly RecordPlace[])[],
  own: (t: number, place: RecordPlace) => Sum | undefined,
): readonly ReadonlyMap<string, Sum>[] | null {
  const places = byType.map((all) => new Map(all.map((one) => [one.id, one])));
  const waits = byType.map(() => new Map<string, number>());
  const sums = byType.map(() => new Map<string, Sum>());
  const levels = byType.map(() => new Map<string, number>());
  for (const all of byType)
    for (const { above } of all)
      if (above)
        waits[above.t]!.set(above.id, (waits[above.t]!.get(above.id) ?? 0) + 1);
  const ready: (readonly [number, RecordPlace])[] = [];
  for (const [t, all] of byType.entries())
    for (const one of all) if (!waits[t]!.has(one.id)) ready.push([t, one]);
  let done = 0;
  for (let next = ready.pop(); next; next = ready.pop()) {
    done += 1;
    const [t, one] = next;
    const itself = own(t, one);
    if (itself) sums[t]!.set(one.id, added(sums[t]!.get(one.id), itself));
    const { above } = one;
    const to = above && places[above.t]!.get(above.id);
    if (!above || !to) continue;
    const level = (levels[t]!.get(one.id) ?? 1) + 1;
    if (level > RECORD_TREE_LEVELS) return null;
    levels[above.t]!.set(
      above.id,
      Math.max(level, levels[above.t]!.get(above.id) ?? 1),
    );
    const sum = sums[t]!.get(one.id);
    if (sum)
      sums[above.t]!.set(above.id, added(sums[above.t]!.get(above.id), sum));
    const left = waits[above.t]!.get(above.id)! - 1;
    waits[above.t]!.set(above.id, left);
    if (left === 0) ready.push([above.t, to]);
  }
  return done === byType.reduce((sum, all) => sum + all.length, 0)
    ? sums
    : null;
}

const COSTS = `SELECT c.whole, c.entity, c.record_id::text AS id, c.currency, c.amount::text AS amount, c.waiting::text AS waiting
           FROM north_star_internal.ledger_costs_of($1::uuid, $2::uuid, $3::text[], $4::uuid[]) c`;

registerEngineSourceReader({
  provider: UNDER_PROVIDER,
  /** The ledger's own function says who may have a cost, asked of no record. */
  mayFigure: async ({ view, company, pool }, figureId) => {
    const { costs } = view.engines!.figures.find(
      (one) => one.figureId === figureId,
    )!.detail as UnderDetail;
    if (!costs) return true;
    const { rows } = await withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      (client) =>
        withModuleRuntimeRole(client, () =>
          client.query<{ whole: boolean }>(COSTS, [
            view.release.releaseId,
            company,
            costs.map(({ entityId }) => entityId),
            [],
          ]),
        ),
    );
    return rows.every(({ whole }) => whole);
  },
  figure: async (
    { client, view, storage, companies },
    figureId,
    recordIds,
  ): Promise<EngineRelation> => {
    const figure = view.engines!.figures.find(
      (one) => one.figureId === figureId,
    )!;
    const { tree, field, clocks, costs } = figure.detail as UnderDetail;
    const { company } = companies[0]!;
    const types = treeTypes(storage, tree);
    const top = types.findIndex(({ entityId }) => entityId === figure.ofTypeId);

    // Of some records: only what stands under them is read.
    let ids: Set<string>[] | undefined;
    if (recordIds) {
      ids = types.map(() => new Set<string>());
      for (const recordId of new Set(recordIds)) {
        const met = await walkBelow(
          client,
          types,
          top,
          recordId,
          types[top]!.company === null ? null : company,
          UNDER_LIMIT,
          [company],
        );
        if (
          met.length > UNDER_LIMIT ||
          met.some(({ d }) => d >= RECORD_TREE_LEVELS)
        )
          return { kind: 'tooMany' };
        ids[top]!.add(recordId);
        for (const { t, id } of met) ids[t]!.add(id);
      }
    }

    const byType: (readonly RecordPlace[])[] = [];
    let left = UNDER_LIMIT;
    for (const [t, type] of types.entries()) {
      const entity = storage.entities.find(
        (one) => one.entityId === type.entityId,
      )!;
      const column = (fieldId: string) => {
        const found = entity.columns.find(
          (one) => one.canonicalFieldId === fieldId,
        );
        if (!found) throw new Error(`${fieldId} is stored nowhere`);
        return found.physicalName;
      };
      const of = field?.entityId === type.entityId ? field : undefined;
      const places = await placesOf(client, type, company, {
        archived: entity.archive.archivedAtColumn,
        ...(of && { value: column(of.fieldId) }),
        ...(of?.currencyFieldId !== undefined && {
          beside: column(of.currencyFieldId),
        }),
        ...(ids && { ids: [...ids[t]!] }),
        atMost: left,
      });
      if (!places) return { kind: 'refused', why: PLACE };
      if (places.length > left) return { kind: 'tooMany' };
      left -= places.length;
      byType.push(places);
    }

    // Whole seconds, so that what is added up is rounded once.
    const seconds = types.map(() => new Map<string, bigint>());
    for (const { entityId, queryId } of clocks ?? []) {
      const t = types.findIndex((one) => one.entityId === entityId);
      const { rows } = await client.query<{ id: string; seconds: string }>(
        `SELECT v.record_id::text AS id, sum(v.seconds)::text AS seconds
           FROM north_star_internal.time_entries_read($1::uuid, $2, $3, $4::uuid, $5::uuid[], NULL) v
          WHERE v.seconds IS NOT NULL GROUP BY v.record_id`,
        [
          view.release.releaseId,
          registeredQueryFromPinnedView(view, queryId)!.permissionId,
          entityId,
          company,
          ids ? [...ids[t]!] : null,
        ],
      );
      for (const row of rows) seconds[t]!.set(row.id, BigInt(row.seconds));
    }

    const spent = types.map(() => new Map<string, Sum>());
    if (costs) {
      const { rows } = await client.query<{
        whole: boolean;
        entity: string;
        id: string;
        currency: string | null;
        amount: string | null;
        waiting: string;
      }>(COSTS, [
        view.release.releaseId,
        company,
        costs.map(({ entityId }) => entityId),
        ids ? ids.flatMap((of) => [...of]) : null,
      ]);
      for (const { whole, entity, id, currency, amount, waiting } of rows) {
        if (!whole) return { kind: 'refused', why: NOT_WHOLE };
        const t = types.findIndex(({ entityId }) => entityId === entity);
        spent[t]!.set(
          id,
          added(spent[t]!.get(id), {
            amount: amount === null ? null : exactUnits(amount),
            archived: 0n,
            currency,
            waiting: BigInt(waiting),
          }),
        );
      }
    }

    const stored = costs !== undefined || field?.currencyFieldId !== undefined;
    const sums = sumsUp(byType, (t, { id, archived, value, beside }) => {
      if (costs) {
        const one = spent[t]!.get(id);
        return one && { ...one, archived: archived ? (one.amount ?? 0n) : 0n };
      }
      const amount = field
        ? value === null
          ? undefined
          : exactUnits(value)
        : seconds[t]!.get(id);
      return amount === undefined
        ? undefined
        : {
            amount,
            archived: archived ? amount : 0n,
            currency: stored ? beside || null : '',
            waiting: 0n,
          };
    });
    if (!sums) return { kind: 'tooMany' };

    const asked = recordIds && new Set(recordIds);
    const told = [...sums[top]!].filter(([id]) => !asked || asked.has(id));
    const written = (value: bigint) =>
      clocks ? value.toString() : exactDecimal(value);
    const shown = (value: string) =>
      clocks ? hoursOf(`${value}::bigint`) : value;
    const { value } = figure;
    const unit =
      value.kind === 'money' && typeof value.currency === 'string'
        ? value.currency
        : value.kind === 'quantity' && typeof value.unit === 'string'
          ? value.unit
          : '';
    const beside = underBeside(figureId);
    return {
      kind: 'statement',
      text: `SELECT u.id AS row_id, CASE WHEN u.currency IS NOT NULL THEN ${shown('u.amount')} END AS amount,
                    nullif(u.currency, '') AS currency,
                    nullif(concat_ws('. ',
                      CASE WHEN u.amount IS NOT NULL AND u.currency IS NULL THEN ${sqlText(NOT_ONE_CURRENCY)}
                           WHEN u.archived <> 0 THEN concat_ws(' ', trim_scale(${shown('u.archived')})::text, coalesce(nullif(u.currency, ''), nullif($5::text, '')), 'of it on archived records') END,
                      CASE WHEN u.waiting > 0 THEN ${sqlText(WAITING)} || u.waiting::text END), '') AS note
               FROM unnest($1::text[], $2::numeric[], $3::numeric[], $4::text[], $6::bigint[]) AS u(id, amount, archived, currency, waiting)`,
      values: [
        told.map(([id]) => id),
        told.map(([, { amount }]) =>
          amount === null ? null : written(amount),
        ),
        told.map(([, one]) => written(one.archived)),
        told.map(([, one]) => one.currency),
        unit,
        told.map(([, { waiting }]) => waiting.toString()),
      ],
      columns: {
        amount: figureId,
        note: beside.note,
        ...(stored && { currency: beside.currency }),
      },
    };
  },
});
