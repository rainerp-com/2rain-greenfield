import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mock } from 'node:test';

import pg from 'pg';

import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import {
  companyMoveFollowed,
  type Followed,
} from '../../packages/postgres-provider/src/company-move-followed.js';
import { PostgresInventoryPostingService } from '../../packages/postgres-provider/src/inventory-posting-service.js';

/**
 * PARTS-2, MOVES: each own company follows an item in its own way, before
 * PARTS-2-FOLLOWED lets one say so. It stands in for that slice in two places,
 * and in no other: the one place where a move asks, and the two statements by
 * which the posting kernel learns how an item is followed and compares its
 * history (of this company, since it began). Everything else is what ships.
 * FOLLOWED takes this file away and writes rows instead.
 */
type Answers = (
  client: pg.Client,
  text: string,
  values: readonly unknown[],
  run: (text: string, values: readonly unknown[]) => Promise<pg.QueryResult>,
) => Promise<pg.QueryResult> | null;
let answers: Answers | null = null;
// Here and not later: a connection keeps the `query` it was opened with.
// eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own connection below.
const { query } = pg.Client.prototype;
mock.method(pg.Client.prototype, 'query', function (
  this: pg.Client,
  ...args: unknown[]
): unknown {
  const [text, values] = args;
  return (
    (typeof text === 'string' && Array.isArray(values) && answers
      ? answers(this, text, values, (...asked) =>
          Reflect.apply(query, this, asked),
        )
      : null) ?? Reflect.apply(query, this, args)
  );
} as never);

export function followedApart(storage: StorageTargetPayloadV1) {
  const said = new Map<string, { how: Followed; since: string }>();
  const companies = new Set<string>();
  const key = (company: string, item: string) => `${company} ${item}`;
  let asks = true;

  const item = storage.entities.find((e) =>
    e.entityId.endsWith(':entity.item'),
  )!;
  const option = (how: Followed) =>
    item.entityId.replace(
      ':entity.item',
      `:option.item_tracking_${how === 'number' ? 'unit' : how}`,
    );
  const movement = storage.entities.find((e) => e.factStorage)!;
  const columns = movement.factStorage!.fieldColumns;
  const number = movement.columns.find((c) =>
    c.canonicalFieldId.endsWith(':field.inventory_movement_tracking_number'),
  )!.physicalName;

  /** Whose posting is under way: a half of a move says so, and any other
   * posting names its one company before it reads the items. */
  const half = new AsyncLocalStorage<string>();
  const posting = new WeakMap<pg.Client, string>();
  answers = (client, text, values, run) => {
    const named = values.filter(
      (one): one is string => typeof one === 'string' && companies.has(one),
    );
    if (named.length === 1) posting.set(client, named[0]!);
    const company = half.getStore() ?? posting.get(client);
    if (text.includes('AS "tracking"') && text.includes('FOR NO KEY UPDATE'))
      return run(text, values).then((found) => {
        for (const row of found.rows as {
          itemId: string;
          tracking: string;
        }[]) {
          if (![...said.keys()].some((one) => one.endsWith(row.itemId)))
            continue;
          assert.ok(company, 'whose posting is it?');
          const here = said.get(key(company, row.itemId));
          if (here) row.tracking = option(here.how);
        }
        return found;
      });
    if (!text.includes('AS numbered') || !company) return null;
    const [tenant, environment, ids] = values as [string, string, string[]];
    const own = ids.filter((id) => said.has(key(company, id)));
    return (async () => {
      const found = await run(text, [
        tenant,
        environment,
        ids.filter((id) => !own.includes(id)),
      ]);
      for (const id of own)
        found.rows.push(
          ...(
            await run(
              `SELECT $4::text AS "itemId",(SELECT "${number}" IS NOT NULL FROM north_star_module."${movement.physicalTableName}"
                 WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND "${columns.itemId}"=$4::uuid AND "${columns.recordedAt}">$5::timestamptz LIMIT 1) AS numbered`,
              [
                tenant,
                environment,
                company,
                id,
                said.get(key(company, id))!.since,
              ],
            )
          ).rows,
        );
      return found;
    })();
  };
  // eslint-disable-next-line @typescript-eslint/unbound-method -- as above.
  const { postCompanyMoveHalf } = PostgresInventoryPostingService.prototype;
  const halves = mock.method(
    PostgresInventoryPostingService.prototype,
    'postCompanyMoveHalf',
    function (
      this: PostgresInventoryPostingService,
      ...args: Parameters<typeof postCompanyMoveHalf>
    ) {
      return half.run(args[2].legalEntityId, () =>
        Reflect.apply(postCompanyMoveHalf, this, args),
      );
    },
  );
  const anyApart = mock.method(companyMoveFollowed, 'anyApart', () =>
    Promise.resolve(asks && said.size > 0),
  );
  const of = mock.method(
    companyMoveFollowed,
    'of',
    (
      _view: unknown,
      { from, to }: { from: string; to: string },
      ids: readonly string[],
    ) =>
      Promise.resolve(
        asks
          ? new Map(
              ids.flatMap((id) => {
                const [a, b] = [said.get(key(from, id)), said.get(key(to, id))];
                return a && b
                  ? [[id, { from: a.how, to: b.how }] as const]
                  : [];
              }),
            )
          : null,
      ),
  );
  return {
    /** From now on this company follows the item so. */
    follows(company: string, one: string, how: Followed, since = '-infinity') {
      companies.add(company);
      said.set(key(company, one), { how, since });
    },
    /** While `check` runs, a move does not ask: only the posting knows it. */
    async unasked<T>(check: () => Promise<T>): Promise<T> {
      asks = false;
      try {
        return await check();
      } finally {
        asks = true;
      }
    },
    end() {
      answers = null;
      for (const one of [halves, anyApart, of]) one.mock.restore();
    },
  };
}
