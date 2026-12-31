/**
 * OUTSIDE-1-A1: of what an action asks, the part that is asked of this record
 * as it stands in the caller's transaction, under the lock the action took. It
 * reads what the steps of an approval read, by the same reader
 * (`record-known-read.ts`), and the live lines of the record beside it. What
 * cannot be told is asked.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import {
  askedNow,
  type CompiledAskedWhen,
} from '../../canonical-model/src/asked-when.js';
import { linkedHasNow } from './linked-has.js';
import type {
  NamersNow,
  RowNow,
} from '../../canonical-model/src/record-known.js';
import type { Truth } from '../../canonical-model/src/formula-validation.js';
import { companyDays } from './condition-sql.js';
import {
  readKnown,
  readKnownRows,
  type ReadTotal,
} from './record-known-read.js';

export interface AskedOf {
  readonly entityId: string;
  /** The company the record is written in; null where all share it. */
  readonly company: string | null;
  /** The live release: after an exchange another record is the linked one. */
  readonly releaseId: string;
  /** What lets a thing be left out has to stay so until the action is done. */
  readonly holds?: true;
}

/** Of each condition, the records of which the thing is asked, by their IDs. */
export async function recordsAsked(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  { entityId, company, releaseId, holds }: AskedOf,
  recordIds: readonly string[],
  conditions: readonly CompiledAskedWhen[],
  total: ReadTotal,
): Promise<readonly ReadonlySet<string>[]> {
  if (!conditions.length || !recordIds.length)
    return conditions.map(() => new Set<string>());
  const entityOf = (id: string) => {
    const found = storage.entities.find((one) => one.entityId === id);
    if (!found)
      throw new Error(`${id}, which a condition reads, is not stored`);
    return found;
  };
  const [day] =
    company !== null && conditions.some(({ dated }) => dated)
      ? await companyDays(client, [company])
      : [];
  /** Each value once, whichever condition reads it. */
  const once = <T extends { readonly key: string }>(all: readonly T[]) => [
    ...new Map(all.map((one) => [one.key, one])).values(),
  ];
  const now = await readKnown(
    client,
    storage,
    entityOf(entityId),
    once(conditions.flatMap(({ known }) => known)),
    recordIds,
    company,
    day,
    total,
  );
  const lists = new Map<string, Map<string, RowNow[]>>();
  const asked = conditions.flatMap(({ lines = [] }) => lines);
  for (const relationId of new Set(asked.map((one) => one.relationId))) {
    const same = asked.filter((one) => one.relationId === relationId);
    const of = new Map<string, RowNow[]>();
    for (const line of await readKnownRows(client, storage, {
      entity: entityOf(same[0]!.entityId),
      known: once(same.flatMap(({ known }) => known)),
      recordIds,
      parent: relationId,
      company,
      day,
    }))
      of.set(line.of, [...(of.get(line.of) ?? []), line.now]);
    lists.set(relationId, of);
  }
  // OUTSIDE-1-A3: each question once for each record, by the function that
  // answers it to an action that needs such a record.
  const namers = new Map<string, NamersNow>();
  const named = once(conditions.flatMap(({ namers: of = [] }) => of));
  if (named.length)
    for (const recordId of recordIds) {
      const found = new Map<string, Truth>();
      for (const one of named) {
        const { is } = await linkedHasNow(
          client,
          storage,
          { releaseId, entityId, recordId, company },
          one,
          holds === true,
          day,
        );
        found.set(
          one.key,
          is === 'there' ? 'true' : is === 'none' ? 'false' : 'unknown',
        );
      }
      namers.set(recordId, found);
    }
  return conditions.map(
    (condition) =>
      new Set(
        recordIds.filter((id) =>
          askedNow(
            condition,
            now.get(id)!,
            new Map(
              [...lists].map(([relationId, of]) => [
                relationId,
                of.get(id.toLowerCase()) ?? [],
              ]),
            ),
            day?.day ?? null,
            namers.get(id),
          ),
        ),
      ),
  );
}

/** Of these rules, those that are asked of this record now; the others say
 * plainly that they are not. */
export async function rulesAsked<
  T extends { readonly askedWhen?: CompiledAskedWhen | undefined },
>(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  of: AskedOf,
  recordId: string,
  rules: readonly T[],
  total: ReadTotal,
): Promise<{ readonly asked: readonly T[]; readonly left: readonly T[] }> {
  const some = rules.filter(({ askedWhen }) => askedWhen);
  if (!some.length) return { asked: rules, left: [] };
  const found = await recordsAsked(
    client,
    storage,
    of,
    [recordId],
    some.map(({ askedWhen }) => askedWhen!),
    total,
  );
  const left = new Set(some.filter((_, at) => !found[at]!.has(recordId)));
  return {
    asked: rules.filter((one) => !left.has(one)),
    left: [...left],
  };
}
