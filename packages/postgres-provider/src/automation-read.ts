/**
 * The reading half of `automation-source.ts` (SOURCES-MORE-1). The workflow
 * engine says which plans this person is told of; a plan that is to make a
 * record has none yet, so nobody kept to their own records is told whose it
 * would be: it is left out for them. No value of a plan stands in a list.
 */
import {
  AUTOMATIONS,
  AUTOMATIONS_PROVIDER,
} from '../../canonical-model/src/automation-source.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import { sqlText, typedRecords } from './engine-typed-rows.js';

registerEngineSourceReader({
  provider: AUTOMATIONS_PROVIDER,
  source: (at, sourceId, partIds, only): Promise<EngineRelation> => {
    const values: unknown[] = [at.companies[0]!.company];
    const bind = (value: unknown) => `$${String(values.push(value))}`;
    const operations = parsePinnedOperationCatalog(
      at.view.projections.operation.payload,
    );
    const actionsOf = (entityId: string, makes: boolean) =>
      operations.flatMap(({ operationId, effect }) =>
        'entity' in effect &&
        effect.entity.targetId === entityId &&
        (effect.kind === 'createRecordEffect') === makes
          ? [operationId]
          : [],
      );
    const these = only?.rowIds ? bind(only.rowIds) : null;
    const row = (
      entityId: string,
      makes: boolean,
      title: string,
      from: string,
      where: string,
    ) => `
      SELECT w.run_id::text AS row_id, w.version,
             ${makes ? 'NULL::text' : `${sqlText(entityId)} || ' ' || w.record_id::text`} AS of_record,
             ${title} AS title, ${sqlText(entityId)} AS type,
             w.workflow_id AS automation, w.operation_id AS what, w.since
        FROM waiting w ${from}
       WHERE w.operation_id = ANY(${bind(actionsOf(entityId, makes))}::text[]) AND ${where}
         ${these ? `AND w.run_id::text = ANY(${these}::text[])` : ''}`;
    const text = typedRecords(
      at,
      sourceId,
      partIds,
      AUTOMATIONS_PROVIDER,
      values,
    ).flatMap(({ entityId, at: of, title, from, where, rests }) => [
      row(
        entityId,
        false,
        title,
        `JOIN ${from} ON r.${of.id} = w.record_id`,
        where,
      ),
      ...(at.own.get(rests.queryIds[0]!)?.length
        ? []
        : [row(entityId, true, 'NULL::text', '', '$1::uuid IS NOT NULL')]),
    ]);
    return Promise.resolve(
      text.length === 0
        ? { kind: 'rows', rows: [] }
        : {
            kind: 'statement',
            steps:
              'waiting AS MATERIALIZED (SELECT * FROM north_star_internal.workflow_approval_rows($1::uuid))',
            text: text.join('\nUNION ALL\n'),
            values,
            versioned: true,
            columns: {
              of_record: AUTOMATIONS.record,
              title: AUTOMATIONS.title,
              type: AUTOMATIONS.type,
              automation: AUTOMATIONS.by,
              what: AUTOMATIONS.what,
              since: AUTOMATIONS.since,
            },
          },
    );
  },
});
