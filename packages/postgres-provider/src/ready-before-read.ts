/**
 * CLOSE-LIST-1: the reading half of "Gone past" (`ready-before-source.ts`). The
 * reasons come from the one function that keeps them apart by customer and
 * company; what a record is called, and whether this person may have it at all,
 * is read from the record itself, as every list over records does.
 */
import {
  GONE_PAST,
  GONE_PAST_PROVIDER,
  GONE_PAST_SOURCE,
} from '../../canonical-model/src/ready-before-source.js';
import { typePartId } from '../../canonical-model/src/engine-listed-types.js';
import { NAME_KEPT } from './engine-read-common.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { typedRecords } from './engine-typed-rows.js';
import { quoteFulfillmentIdentifier as quoted } from './fulfillment.js';
import { asRuntime } from './record-holds.js';

interface Went {
  readonly row_id: string;
  readonly went_at: string;
  readonly who: string;
  readonly press: string;
  readonly entity: string;
  readonly record: string;
  readonly waited_for: string;
  readonly through_day: string;
  readonly reason: string;
}

registerEngineSourceReader({
  provider: GONE_PAST_PROVIDER,
  source: async (at, sourceId, partIds, only): Promise<EngineRelation> => {
    const { client, storage, companies, view, hidden } = at;
    const { company } = companies[0]!;
    const types = storage.entities
      .map(({ entityId }) => entityId)
      .filter((id) => partIds.includes(typePartId(GONE_PAST_PROVIDER, id)));
    const most =
      view.engines?.sources.find((one) => one.sourceId === sourceId)?.limits
        .rows ?? 0;
    const { rows } = await asRuntime(client, () =>
      client.query<Went>(
        `SELECT row_id, to_char(went_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS went_at, who, press, entity,
                record::text AS record, waited_for, through_day::text AS through_day, reason
           FROM platform.ready_before_past($1, $2) LIMIT $3`,
        [company, types, most + 1],
      ),
    );
    if (rows.length > most) return { kind: 'tooMany' };
    const asked = only?.by && new Set(only.by.values);
    const wanted = rows.filter(
      ({ entity, record }) => !asked || asked.has(`${entity} ${record}`),
    );
    const called = new Map<string, string | null>();
    // A company is called by its own name; every other record by its type's.
    const own = storage.entities.find(
      ({ entityId }) =>
        types.includes(entityId) && entityId.endsWith(':entity.legal_entity'),
    );
    const nameId = own && `${own.entityId.replace(':entity.', ':field.')}_name`;
    const name = own?.columns.find((one) => one.canonicalFieldId === nameId);
    if (own && name) {
      const found = await client.query<{ name: string | null }>(
        `SELECT ${quoted(name.physicalName)}::text AS name FROM north_star_module.${quoted(own.physicalTableName)}
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND ${quoted(own.recordIdentity.column)} = $1`,
        [company],
      );
      called.set(
        `${own.entityId} ${company}`,
        hidden.has(nameId!) ? NAME_KEPT : (found.rows[0]?.name ?? null),
      );
    }
    for (const partId of partIds) {
      const entityId = types.find(
        (id) => typePartId(GONE_PAST_PROVIDER, id) === partId,
      );
      const ids = wanted.flatMap(({ entity, record }) =>
        entity === entityId ? [record] : [],
      );
      if (!ids.length || entityId === own?.entityId) continue;
      const values: unknown[] = [company];
      const [type] = typedRecords(
        at,
        GONE_PAST_SOURCE,
        [partId],
        GONE_PAST_PROVIDER,
        values,
      );
      if (!type) continue;
      // An archived record is told too: the reason stands for good.
      const found = await client.query<{ id: string; title: string | null }>(
        `SELECT r.${type.at.id}::text AS id, ${type.title} AS title FROM ${type.from}
          WHERE ${type.where} AND r.${type.at.id} = ANY($${String(values.push(ids))}::uuid[])`,
        values,
      );
      for (const { id, title } of found.rows)
        called.set(`${entityId!} ${id}`, title);
    }
    return {
      kind: 'rows',
      rows: wanted.flatMap((one) => {
        const record = `${one.entity} ${one.record}`;
        return called.has(record)
          ? [
              {
                rowId: one.row_id,
                values: {
                  [GONE_PAST.record]: record,
                  [GONE_PAST.title]: called.get(record) ?? null,
                  [GONE_PAST.type]: one.entity,
                  [GONE_PAST.when]: one.went_at,
                  [GONE_PAST.who]: one.who,
                  [GONE_PAST.press]: one.press,
                  [GONE_PAST.list]: one.waited_for,
                  [GONE_PAST.day]: one.through_day,
                  [GONE_PAST.reason]: one.reason,
                },
              },
            ]
          : [];
      }),
    };
  },
});
