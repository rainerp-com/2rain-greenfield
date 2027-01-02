/**
 * BOOKS-REPORT-1: the records of a list as a relation. Which list, fields and
 * links comes out of the declared source alone; the block has asked their
 * rights before. A record that is archived, or a void paper, is no row.
 */
import type { StorageEntityTarget } from '../../compiler/src/storage.js';
import {
  recordColumnLinks,
  storedLinksOf,
  recordColumnPath,
  recordSourceList,
  RECORDS_PROVIDER,
  type RecordSourceDetail,
} from '../../canonical-model/src/record-sources.js';
import { calendarOfMoment } from './day-spans.js';
import { trackingInSource } from './item-followed.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { quoteFulfillmentIdentifier as q } from './fulfillment.js';

const columnIn = (entity: StorageEntityTarget, fieldId: string) =>
  entity.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName ??
  entity.derivedStateFields?.find((c) => c.fieldId === fieldId)?.physicalName;

registerEngineSourceReader({
  provider: RECORDS_PROVIDER,
  source(at, sourceId): Promise<EngineRelation> {
    const { storage, companies, declared } = at;
    const [now] = companies;
    if (!now || recordSourceList(sourceId) === null || !declared?.detail)
      throw new Error(`${sourceId} is no list of records`);
    const detail = declared.detail as unknown as RecordSourceDetail;
    const entityOf = (entityId: string | undefined) =>
      storage.entities.find((e) => e.entityId === entityId);
    const entity = entityOf(detail.entityId);
    if (!entity) throw new Error(`${sourceId} has no records any more`);
    const values: unknown[] = [now.company];
    const joins: string[] = [];
    const aliases = new Map<string, { alias: string; entity: typeof entity }>([
      ['', { alias: 'g', entity }],
    ]);
    const scope = (alias: string, one: StorageEntityTarget) =>
      `${alias}.tenant_id=north_star_internal.trusted_tenant_id()
       AND ${alias}.environment_id=north_star_internal.trusted_environment_id()
       AND ${alias}.archived_at IS NULL${one.legalEntity ? ` AND ${alias}.${q(one.legalEntity.column)}=$1::uuid` : ''}`;
    /** Each link is one more table, looked up by the record's own key. */
    const through = (via: readonly string[]) => {
      const key = via.join('>');
      const known = aliases.get(key);
      if (known) return known;
      const from = through(via.slice(0, -1));
      const relation = storage.relations.find(
        (r) =>
          r.relationId === via.at(-1) &&
          r.sourceEntityId === from.entity.entityId,
      );
      const to = entityOf(relation?.targetEntityId);
      if (!relation || !to) throw new Error(`${key} is no link any more`);
      const next = { alias: `l${String(aliases.size)}`, entity: to };
      aliases.set(key, next);
      joins.push(
        `LEFT JOIN north_star_module.${q(to.physicalTableName)} ${next.alias} ON ${next.alias}.${q(to.recordIdentity.column)}=${from.alias}.${q(relation.relationColumn.physicalName)} AND ${scope(next.alias, to)}`,
      );
      return next;
    };
    const ownDay = (moment: string) => {
      const its = calendarOfMoment(moment, now.spans, '$2::text', '$3::time');
      return `((${moment} AT TIME ZONE ${its.zone})-(${its.boundary}-time '00:00'))::date`;
    };
    const columns: Record<string, string> = {};
    const selected = declared.columns.map(({ columnId, value }, i) => {
      const byLink = storedLinksOf(columnId);
      if (byLink) {
        const { alias, entity: from } = through(byLink.slice(0, -1));
        const link = storage.relations.find(
          (r) =>
            r.relationId === byLink.at(-1) &&
            r.sourceEntityId === from.entityId,
        );
        if (
          !link ||
          value.kind !== 'record' ||
          !value.typeIds.includes(link.targetEntityId)
        )
          throw new Error(`${columnId} names another record`);
        columns[`c${String(i)}`] = columnId;
        return `'${link.targetEntityId.replaceAll("'", "''")} '||${alias}.${q(link.relationColumn.physicalName)}::text AS ${q(`c${String(i)}`)}`;
      }
      const links = recordColumnLinks(columnId);
      if (links) {
        // The type stands before the ID, as in every column of a record.
        const { alias, entity: led } = through(links);
        if (value.kind !== 'record' || !value.typeIds.includes(led.entityId))
          throw new Error(`${columnId} names another record`);
        columns[`c${String(i)}`] = columnId;
        return `'${led.entityId.replaceAll("'", "''")} '||${alias}.${q(led.recordIdentity.column)}::text AS ${q(`c${String(i)}`)}`;
      }
      const { via, fieldId } = recordColumnPath(columnId);
      const { alias, entity: owner } = through(via);
      const physical = columnIn(owner, fieldId);
      if (physical === undefined)
        throw new Error(`${columnId} is stored nowhere`);
      const raw =
        trackingInSource(storage, fieldId, alias) ?? `${alias}.${q(physical)}`;
      const stored = owner.columns.find((c) => c.physicalName === physical);
      const name = `c${String(i)}`;
      columns[name] = columnId;
      // A moment counts on the company's own day.
      const moment = stored?.postgresqlType.startsWith('timestamp') === true;
      const civil = detail.civilDays.includes(fieldId);
      if (moment && value.kind === 'date' && !civil && values.length === 1) {
        values.push(now.zone, now.boundary);
      }
      const read =
        value.kind === 'yesNo'
          ? `CASE WHEN ${raw} THEN 'yes' WHEN NOT ${raw} THEN 'no' END`
          : value.kind === 'date' && moment
            ? civil
              ? `(${raw} AT TIME ZONE 'UTC')::date`
              : ownDay(raw)
            : raw;
      return `${read} AS ${q(name)}`;
    });
    // A list that every company shares does not go by the company, which is
    // then named here: a statement may not be given what it does not use.
    const where = [scope('g', entity), '$1::uuid IS NOT NULL'];
    // A line counts while the record it stands on does.
    const paper = through(
      detail.parentRelationId === undefined ? [] : [detail.parentRelationId],
    );
    if (paper.alias !== 'g')
      where.push(
        `${paper.alias}.${q(paper.entity.recordIdentity.column)} IS NOT NULL`,
      );
    if (detail.voidPapers) {
      const physical = columnIn(paper.entity, detail.voidPapers.fieldId);
      if (physical === undefined)
        throw new Error('The state of a paper is stored nowhere');
      where.push(
        `${paper.alias}.${q(physical)}::text IS DISTINCT FROM $${String(values.push(detail.voidPapers.stateId))}::text`,
      );
    }
    return Promise.resolve({
      kind: 'statement',
      text: `SELECT g.${q(entity.recordIdentity.column)}::text AS row_id${selected.map((s) => `,${s}`).join('')}
        FROM north_star_module.${q(entity.physicalTableName)} g ${joins.join(' ')} WHERE ${where.join(' AND ')}`,
      values,
      columns,
    });
  },
});
