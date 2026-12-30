/**
 * BOOKS-PROOF-1: what the assistant did and read, as others may list it: one row
 * for each act and answer, and one for each figure or record it was given, as it
 * was then beside what it is now. Ordinary sources: a list, a card or a part of
 * any record's page is made from them in Customize; nothing appears by itself.
 *
 * Both are `judged`: an act is told to who may read its record today, an answer
 * to who asked it, and each value to who may read all it was worked out from.
 */
import { TRAIL_ACTS_SOURCE } from './ai-trail-names.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { active, recordGetOf, rows, target } from './record-fact.js';

const P = 'northstar.aitrail';
export const AI_TRAIL_PROVIDER = P;
export { TRAIL_ACTS_SOURCE };
export const TRAIL_READS_SOURCE = `${P}:source.reads`;
/** The part with the person's own answers: they rest on no list. */
export const TRAIL_MINE_PART = `${P}:part.your_questions`;
export const trailPartOf = (typeId: string): string =>
  `${P}:part.${typeId.split(':entity.')[1]!}`;
export const TRAIL = {
  when: `${P}:column.when`,
  who: `${P}:column.who`,
  kind: `${P}:column.kind`,
  what: `${P}:column.what`,
  record: `${P}:column.record`,
  title: `${P}:column.record_name`,
  under: `${P}:column.under_what`,
  limits: `${P}:column.limits`,
  reads: `${P}:column.reads`,
  back: `${P}:column.taking_back`,
  from: `${P}:column.read_from`,
  time: `${P}:column.for_which_days`,
  row: `${P}:column.row`,
  figure: `${P}:column.figure`,
  then: `${P}:column.then`,
  now: `${P}:column.now`,
  change: `${P}:column.changed_by`,
} as const;
export const TRAIL_KINDS = {
  act: 'Did something',
  answer: 'Answered',
} as const;

const text = (
  columnId: string,
  label: string,
  known?: 'shown',
): EngineColumnDeclaration => ({
  columnId,
  label,
  empty: true,
  value: { kind: 'text' },
  ...(known && { known }),
});

export function trailSources(
  definition: unknown,
): readonly EngineSourceDeclaration[] {
  // A type counts when its records can be read at all.
  const types = rows(definition, 'entities').flatMap((entity) => {
    const typeId = String(entity.entityId);
    if (!active(entity)) return [];
    // Where it has several lists, the one that goes with its read of one record.
    const own = recordGetOf(definition, typeId);
    const lists = rows(definition, 'queries').filter(
      (one) =>
        active(one) &&
        one.queryType === 'list' &&
        one.readModel === undefined &&
        target(one.sourceEntity) === typeId,
    );
    const queryId = (
      lists.find(
        ({ queryId }) =>
          String(queryId) === String(own?.queryId).replace(/_get$/u, '_list'),
      ) ??
      lists[0] ??
      own
    )?.queryId;
    return queryId
      ? [{ typeId, label: String(entity.label), queryId: String(queryId) }]
      : [];
  });
  const companyBy = rows(definition, 'queries')
    .filter(
      (one) =>
        active(one) &&
        one.queryType === 'list' &&
        (one.legalEntityScope as { cardinality?: unknown } | undefined)
          ?.cardinality === 'exactlyOne' &&
        target(one.sourceEntity) !== '',
    )
    .map(({ queryId }) => String(queryId))
    .sort();
  if (!types.length || !companyBy.length) return [];
  const record: EngineColumnDeclaration = {
    columnId: TRAIL.record,
    label: 'Record',
    empty: true,
    value: {
      kind: 'record',
      typeIds: types.map(({ typeId }) => typeId).sort(),
      title: { columnId: TRAIL.title },
    },
  };
  const when: EngineColumnDeclaration = {
    columnId: TRAIL.when,
    label: 'When',
    value: { kind: 'instant' },
  };
  const common = {
    parts: [
      {
        partId: TRAIL_MINE_PART,
        label: 'Your own questions',
        rests: { queryIds: [], fieldIds: [] },
        toViewer: true as const,
      },
      ...types.map(({ typeId, label, queryId }) => ({
        partId: trailPartOf(typeId),
        label,
        rests: { queryIds: [queryId], fieldIds: [] },
      })),
    ],
    companyBy,
    companies: 'one' as const,
    speaksOf: 'now' as const,
    judged: true as const,
    ownStep: true as const,
    standsFor: { columnId: TRAIL.record },
    narrowedBy: [TRAIL.record],
    reaches: { column: { columnId: TRAIL.when }, days: 31, most: 3_660 },
    order: [{ columnId: TRAIL.when, direction: 'descending' as const }],
  };
  return [
    {
      ...common,
      sourceId: TRAIL_ACTS_SOURCE,
      label: 'What the assistant did and answered',
      row: 'One act of the assistant, or one answer that looked something up.',
      columns: [
        when,
        text(TRAIL.who, 'For whom'),
        {
          columnId: TRAIL.kind,
          label: 'What it was',
          value: {
            kind: 'choice',
            options: Object.entries(TRAIL_KINDS).map(([optionId, label]) => ({
              optionId,
              label,
            })),
          },
        },
        text(TRAIL.what, 'What it did'),
        record,
        text(TRAIL.title, 'Record, by name', 'shown'),
        text(TRAIL.under, 'Under what'),
        text(TRAIL.limits, 'Limits that held then'),
        {
          columnId: TRAIL.reads,
          label: 'Read before it',
          value: { kind: 'count', unit: '' },
        },
        text(TRAIL.back, 'Taking it back', 'shown'),
      ],
      ready: [
        {
          label: 'What the assistant did',
          views: [
            {
              label: 'All of it',
              columns: [
                TRAIL.when,
                TRAIL.who,
                TRAIL.what,
                TRAIL.title,
                TRAIL.under,
                TRAIL.reads,
                TRAIL.back,
              ],
              sort: [{ column: TRAIL.when, direction: 'descending' as const }],
            },
          ],
          buttons: [{ label: 'Take it back', does: 'takeActBack' }],
        },
      ],
      limits: { rows: 2_000, page: 50 },
    },
    {
      ...common,
      sourceId: TRAIL_READS_SOURCE,
      label: 'What the assistant read, then and now',
      row: 'One figure or one record the assistant was given, as it was then.',
      columns: [
        when,
        text(TRAIL.who, 'For whom'),
        text(TRAIL.what, 'What it did with it'),
        record,
        text(TRAIL.title, 'Record, by name', 'shown'),
        text(TRAIL.from, 'Read from'),
        text(TRAIL.time, 'For which days'),
        text(TRAIL.row, 'Row'),
        text(TRAIL.figure, 'Figure'),
        text(TRAIL.then, 'Then'),
        text(TRAIL.now, 'Now', 'shown'),
        text(TRAIL.change, 'Changed by', 'shown'),
      ],
      ready: [
        {
          label: 'What the assistant read',
          views: [
            {
              label: 'Then and now',
              columns: [
                TRAIL.when,
                TRAIL.from,
                TRAIL.time,
                TRAIL.title,
                TRAIL.row,
                TRAIL.figure,
                TRAIL.then,
                TRAIL.now,
                TRAIL.change,
              ],
              sort: [{ column: TRAIL.when, direction: 'descending' as const }],
            },
          ],
        },
      ],
      limits: { rows: 5_000, page: 25 },
    },
  ];
}

registerEngineSourceProvider({ provider: P, sources: trailSources });
