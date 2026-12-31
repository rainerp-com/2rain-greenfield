/**
 * CHAT-BLOCK-1, the reading half of `work-log-source.ts`: the entries of one
 * record's log, by the log's own query and with this person's rights to it.
 */
import {
  WORK_LOG,
  WORK_LOG_PROVIDER,
  workLogReadOf,
} from '../../canonical-model/src/work-log-source.js';
import type { WorkLogReadRow } from '../../canonical-model/src/work-log.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../runtime/src/semantic-query-gateway.js';
import { registerEngineSourceReader } from './engine-source-reads.js';

registerEngineSourceReader({
  provider: WORK_LOG_PROVIDER,
  async prepare({ view, company, queryGateway, only, partIds }) {
    const [named] =
      only?.by?.columnId === WORK_LOG.record ? only.by.values : [];
    const [entityId, recordId] = named?.split(' ') ?? [];
    // It answers for one record and lists none.
    if (!entityId || !recordId) return { kind: 'rows', rows: [] };
    // Kept from this person: a refusal, never a log with nothing in it.
    if (!partIds.includes(entityId)) return { kind: 'refused' };
    const query = workLogReadOf(
      (
        view.projections.query.payload as {
          readonly queries?: readonly unknown[];
        }
      ).queries ?? [],
      entityId,
    ) as
      | {
          readonly queryId: string;
          readonly readModel: {
            readonly resultFields: Readonly<Record<string, string>>;
          };
          readonly legalEntityScope?: {
            readonly cardinality: string;
            readonly operand: { readonly parameterId: string };
          };
        }
      | undefined;
    if (!query) return { kind: 'rows', rows: [] };
    const scope = query.legalEntityScope;
    const read = await queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    } as never);
    const entries = read.records[0]?.values[
      query.readModel.resultFields.entries ?? ''
    ] as unknown;
    const rows = Array.isArray(entries)
      ? (entries as readonly WorkLogReadRow[])
      : [];
    return {
      kind: 'rows',
      rows: [...rows]
        .sort((a, b) => a.entryNo - b.entryNo)
        .map((row) => ({
          rowId: row.entryId,
          values: {
            [WORK_LOG.record]: named!,
            [WORK_LOG.when]: row.recordedAt,
            [WORK_LOG.who]: [
              row.authorName,
              row.workerName,
              row.channel === 'assistant' ? 'via assistant' : null,
            ]
              .filter(Boolean)
              .join(' · '),
            [WORK_LOG.kind]: row.categoryLabel,
            [WORK_LOG.words]: row.body ?? '',
            [WORK_LOG.no]: String(row.entryNo),
          },
        })),
    };
  },
});
