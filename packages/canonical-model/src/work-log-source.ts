import {
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { active, rows, target } from './record-fact.js';
import type { SourceForm } from './source-forms.js';
import { WORK_LOG_READ_BINDING, workLogEntities } from './work-log.js';

/**
 * CHAT-BLOCK-1: the work log of a record as others may show it: what colleagues
 * found and did, in the order they said it. It has the form of a talk that is
 * read and not written in: an entry is added by the log's own button, with its
 * kind and its review, and is never changed.
 */
const P = 'northstar.worklog';
export const WORK_LOG_PROVIDER = P;
export const WORK_LOG_SOURCE = `${P}:source.entries`;
export const WORK_LOG = {
  record: `${P}:column.record`,
  who: `${P}:column.who`,
  when: `${P}:column.when`,
  words: `${P}:column.words`,
  kind: `${P}:column.kind`,
  no: `${P}:column.number`,
} as const;
const FORM: SourceForm = {
  kind: 'talk',
  of: { columnId: WORK_LOG.record },
  by: { columnId: WORK_LOG.who },
  when: { columnId: WORK_LOG.when },
  words: { columnId: WORK_LOG.words },
  box: {
    label: 'Work log',
    hint: '',
    empty: 'No entries yet.',
  },
  takes: [],
};
/** The query that reads the log of a type. */
export const workLogReadOf = (queries: readonly unknown[], entityId: string) =>
  (
    queries as readonly {
      readonly queryId: string;
      readonly lifecycle?: string;
      readonly sourceEntity?: unknown;
      readonly sourceEntityId?: string;
      readonly readModel?: { readonly binding?: string };
    }[]
  ).find(
    (query) =>
      query.lifecycle !== 'retired' &&
      (query.sourceEntityId ?? target(query.sourceEntity)) === entityId &&
      query.readModel?.binding === WORK_LOG_READ_BINDING,
  );

registerEngineSourceProvider({
  provider: P,
  formed: true,
  sources: (revision): readonly EngineSourceDeclaration[] => {
    const logged = workLogEntities(revision);
    const types = rows(revision, 'entities')
      .filter(active)
      .map(({ entityId }) => String(entityId))
      .filter((entityId) => logged.has(entityId))
      .flatMap((entityId) => {
        const queries = rows(revision, 'queries');
        const list = queries.find(
          (query) =>
            active(query) &&
            query.queryType === 'list' &&
            query.tier === 'q0' &&
            !query.readModel &&
            target(query.sourceEntity) === entityId,
        );
        const log = workLogReadOf(queries, entityId);
        return list && log
          ? [{ entityId, reads: [String(list.queryId), String(log.queryId)] }]
          : [];
      });
    if (!types.length) return [];
    return [
      {
        sourceId: WORK_LOG_SOURCE,
        label: 'Work log',
        row: 'One entry of the work log of this record.',
        columns: [
          {
            columnId: WORK_LOG.record,
            label: 'Record',
            value: {
              kind: 'record',
              typeIds: types.map(({ entityId }) => entityId),
            },
          },
          {
            columnId: WORK_LOG.when,
            label: 'When',
            value: { kind: 'instant' },
          },
          { columnId: WORK_LOG.who, label: 'Who', value: { kind: 'text' } },
          {
            columnId: WORK_LOG.kind,
            label: 'Kind',
            value: { kind: 'text' },
            empty: true,
          },
          { columnId: WORK_LOG.words, label: 'Words', value: { kind: 'text' } },
          {
            columnId: WORK_LOG.no,
            label: 'Number',
            value: { kind: 'count', unit: 'entries' },
          },
        ],
        narrowedBy: [WORK_LOG.record],
        ofOneRecord: true,
        judged: true,
        companies: 'one',
        speaksOf: 'now',
        // Its own part for each type: who may not read one log may read another.
        parts: types.map(({ entityId, reads }) => ({
          partId: entityId,
          label: 'Work log',
          rests: {
            queryIds: [reads[0]!],
            readQueryIds: [reads[1]!],
            fieldIds: [],
          },
        })),
        // By its number, never by the time: two may be of one moment.
        order: [{ columnId: WORK_LOG.no, direction: 'ascending' }],
        form: FORM,
        limits: { rows: 2_000 },
      },
    ];
  },
});
