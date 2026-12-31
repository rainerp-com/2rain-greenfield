/**
 * FIND-AND-NOTICE-1: what a person is told, as rows any list can show. A company
 * says it on a saved view: the records it keeps (in this stage, before today,
 * whatever its conditions say) of which a link names the person looking, or of
 * which an engine says that they are this person's, and the words they are told (`tells`). One list over this source holds them for
 * every record type.
 *
 * It is worked out when the person looks, by asking each of those views as that
 * person. Nothing is kept, sent or done by itself, so nobody is ever told what
 * was true for somebody else, or what they may not read any more; and a record
 * that moved on is told no longer.
 */
import {
  registerEngineSourceProvider,
  sourceTells,
  type EngineColumnDeclaration,
  type EngineFigureDeclaration,
  type EngineRests,
} from './engine-sources.js';
import type { Condition } from './condition.js';
import { comparedFieldIds, linkedReadsOf } from './list-conditions.js';
import { linkedListQueryId } from './linked-view-filter.js';
import { active, rows, target } from './record-fact.js';
import type { SurfaceList } from './schemas.js';
import { CONTEXT_OPERAND_IDS } from './surface-presentation-schema.js';

const P = 'northstar.notices';
export const NOTICE_PROVIDER = P;
export const NOTICE_SOURCE = `${P}:source.mine`;
/** An older reader would show the view and tell nobody. */
export const NOTICE_SURFACE_READER = 285;
export const NOTICE_LIMIT = 2_000;
/** The longest words a view tells. */
export const NOTICE_WORDS = 160;
export const NOTICE = {
  record: `${P}:column.record`,
  title: `${P}:column.title`,
  words: `${P}:column.words`,
  type: `${P}:column.type`,
  since: `${P}:column.since`,
} as const;

type View = SurfaceList['views'][number];
interface Surface {
  readonly surfaceId: string;
  readonly surfaceRole?: string;
  readonly lifecycle?: string;
  readonly label?: string;
  readonly list?: SurfaceList;
}

/** Whether the view keeps to the records whose link names the person looking. */
export const keepsToPerson = (view: Pick<View, 'filters'>): boolean =>
  view.filters.some(({ value }) => value === CONTEXT_OPERAND_IDS.currentRecord);
/** Whether it keeps only records for which an engine gives this one answer, by
 * the value and the answer that it asks for. */
const asksAnswer = (
  condition: Condition | undefined,
  fits: (valueId: string, answer: string) => boolean,
): boolean =>
  condition?.kind === 'all'
    ? condition.terms.some((term) => asksAnswer(term, fits))
    : condition?.kind === 'comparison' &&
      condition.operator === 'equal' &&
      condition.left.kind === 'engine' &&
      condition.right.kind === 'literal' &&
      condition.right.scalar.kind === 'text' &&
      fits(condition.left.valueId, condition.right.scalar.value);
/** Whether what an engine says of the person looking keeps it to them, such as
 * "waits for you". Asked while a view is drafted, with what is declared now. */
export const engineKeepsToPerson = (
  condition: Condition | undefined,
  figures: ReadonlyMap<string, Pick<EngineFigureDeclaration, 'value'>>,
): boolean =>
  asksAnswer(condition, (valueId, answer) => {
    const value = figures.get(valueId)?.value;
    return (
      value?.kind === 'choice' &&
      value.options.some((one) => one.optionId === answer && one.ofViewer)
    );
  });
export const WHOM_IT_TELLS =
  'Say whom it tells: keep the view to records where a link is the person looking, or to those that wait for them.';
export const surfacesTell = (surfaces: readonly unknown[]): boolean =>
  (surfaces as readonly Surface[]).some(({ list }) =>
    list?.views.some(({ tells }) => tells !== undefined),
  );

/** Why a view cannot tell anybody, or null. */
export const tellsProblem = (
  view: Pick<View, 'conditions' | 'filters' | 'layout' | 'tells'>,
  overSource: boolean,
): string | null =>
  view.tells === undefined
    ? null
    : overSource
      ? // START-1: a list whose rows an engine gives tells by an answer of that
        // engine about the person looking ("Yours").
        !view.layout || !asksAnswer(view.conditions?.where, () => true)
        ? WHOM_IT_TELLS
        : null
      : // What an engine says of a person was judged when the view was drafted:
        // what is declared today is no part of a stored design.
        !view.layout ||
          !(
            keepsToPerson(view) ||
            asksAnswer(view.conditions?.where, () => true)
          )
        ? WHOM_IT_TELLS
        : null;

export const noticePartId = (viewId: string) =>
  `${P}:part.${viewId.split(':list_view.')[1] ?? 'view'}`;

export interface TellingView {
  readonly surfaceId: string;
  readonly view: View;
  readonly list: SurfaceList;
  /** The list its rows stand on, by the name of its page. */
  readonly label: string;
}
/** The views that tell somebody, in the order of their IDs. */
export const tellingViews = (
  surfaces: readonly unknown[],
): readonly TellingView[] =>
  (surfaces as readonly Surface[])
    .flatMap(({ surfaceId, surfaceRole, lifecycle, label, list }) =>
      surfaceRole === 'list' && lifecycle !== 'retired' && list
        ? list.views.flatMap((view) =>
            view.tells === undefined
              ? []
              : [{ surfaceId, view, list, label: label ?? view.label }],
          )
        : [],
    )
    .sort((a, b) => (a.view.viewId < b.view.viewId ? -1 : 1));

/** Everything that being on a view tells of a record: its list, each field it
 * goes by, and the lists it reads through a link. */
export function viewRests(
  view: Pick<View, 'filters' | 'linked' | 'conditions'>,
  list: Pick<SurfaceList, 'columns'>,
  queryId: string,
): EngineRests {
  // The records a condition reads through a link, each by its own list.
  const linked = [
    ...(view.linked ?? []).flatMap(
      ({ relation }) => linkedListQueryId(list.columns, relation) ?? [],
    ),
    ...(view.conditions
      ? linkedReadsOf(view.conditions).map((read) => read.queryId)
      : []),
  ];
  return {
    queryIds: [queryId],
    // What it goes by would be told by its being there.
    fieldIds: [
      ...new Set<string>([
        ...view.filters.flatMap(({ field }) =>
          field.includes(':relation.') ? [] : [field],
        ),
        ...(view.linked ?? []).map(({ field }) => field),
        ...(view.conditions
          ? [
              ...comparedFieldIds(view.conditions),
              ...linkedReadsOf(view.conditions).map(({ fieldId }) => fieldId),
            ]
          : []),
      ]),
    ],
    ...(linked.length && { readQueryIds: [...new Set(linked)] }),
  };
}

interface TellingPart {
  /** Null: rows of an engine, of no record type. */
  readonly entityId: string | null;
  /** What stands under “Kind”: the type, or the list. */
  readonly kindId: string;
  readonly label: string;
  readonly part: {
    readonly partId: string;
    readonly label: string;
    readonly rests: EngineRests;
  };
}

/** BANK-LINK-1: the lists over a source whose engine tells a person something of
 * its rows; each source once, by its first list. */
export interface TellingSource {
  readonly partId: string;
  readonly sourceId: string;
  readonly label: string;
  readonly queryId: string;
}
export const tellingSources = (
  surfaces: readonly unknown[],
): readonly TellingSource[] => [
  ...new Map(
    (
      surfaces as readonly (Surface & {
        readonly label?: unknown;
        readonly dataSource?: unknown;
        readonly dataSourceQueryId?: string;
      })[]
    )
      .toSorted((a, b) => (a.surfaceId < b.surfaceId ? 1 : -1))
      .flatMap((surface) => {
        const sourceId = surface.list?.source?.sourceId;
        return surface.surfaceRole === 'list' &&
          surface.lifecycle !== 'retired' &&
          sourceId &&
          sourceTells(sourceId)
          ? [
              [
                sourceId,
                {
                  partId: `${P}:part.of_${sourceId.replaceAll(/[:.]/gu, '_')}`,
                  sourceId,
                  label: String(surface.label ?? sourceId),
                  queryId:
                    surface.dataSourceQueryId ?? target(surface.dataSource),
                },
              ] as const,
            ]
          : [];
      }),
  ).values(),
];
/** The type of our own companies: what such a row opens. */
const companyTypeOf = (revision: unknown) =>
  rows(revision, 'entities').find(
    (one) =>
      active(one) && String(one.entityId).endsWith(':entity.legal_entity'),
  );

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const surfaces = rows(revision, 'surfaces');
    const parts = tellingViews(surfaces).flatMap<TellingPart>(
      ({ surfaceId, view, list, label }) => {
        // The list over an engine's rows asks every right itself, when it is read.
        if (list.source)
          return [
            {
              entityId: null,
              kindId: surfaceId,
              label,
              part: {
                partId: noticePartId(view.viewId),
                label: view.label,
                rests: { queryIds: [], fieldIds: [] },
              },
            },
          ];
        const queryId = target(
          surfaces.find((one) => one.surfaceId === surfaceId)?.dataSource,
        );
        const query = rows(revision, 'queries').find(
          (one) => one.queryId === queryId,
        );
        const entity = rows(revision, 'entities').find(
          (one) => one.entityId === target(query?.sourceEntity),
        );
        if (!active(query) || !active(entity)) return [];
        return [
          {
            entityId: String(entity.entityId),
            kindId: String(entity.entityId),
            label: String(entity.label ?? entity.entityId),
            part: {
              partId: noticePartId(view.viewId),
              label: view.label,
              rests: viewRests(view, list, String(queryId)),
            },
          },
        ];
      },
    );
    const company = companyTypeOf(revision);
    if (company)
      for (const { partId, label, queryId } of tellingSources(surfaces))
        parts.push({
          entityId: String(company.entityId),
          kindId: String(company.entityId),
          label: String(company.label ?? company.entityId),
          part: { partId, label, rests: { queryIds: [queryId], fieldIds: [] } },
        });
    if (parts.length === 0) return [];
    const types = new Map(parts.map((one) => [one.kindId, one.label]));
    const opened = new Set(parts.flatMap((one) => one.entityId ?? []));
    const columns: EngineColumnDeclaration[] = [
      {
        columnId: NOTICE.record,
        label: 'Opens',
        value: {
          kind: 'record',
          typeIds: [...opened],
          title: { columnId: NOTICE.title },
        },
        empty: true,
      },
      { columnId: NOTICE.words, label: 'What', value: { kind: 'text' } },
      { columnId: NOTICE.title, label: 'Record', value: { kind: 'text' } },
      {
        columnId: NOTICE.type,
        label: 'Kind',
        value: {
          kind: 'choice',
          options: [...types].map(([optionId, label]) => ({ optionId, label })),
        },
      },
      {
        columnId: NOTICE.since,
        label: 'Last changed',
        value: { kind: 'instant' },
        empty: true,
      },
    ];
    const newest = [{ column: NOTICE.since, direction: 'descending' as const }];
    return [
      {
        sourceId: NOTICE_SOURCE,
        label: 'What you are told',
        row: 'One record, or one row of an engine’s list, that a view of the company tells the person looking about, for as long as the view keeps it.',
        explains:
          'Each person sees only their own: the records whose link names them and that they may open now. A record leaves this list when it no longer meets what the view asks. Nothing is sent, and no record is changed.',
        columns,
        standsFor: { columnId: NOTICE.record },
        parts: parts.map(({ part }) => part),
        speaksOf: 'now',
        companies: 'one',
        rows: 'mine',
        calls: true,
        order: [{ columnId: NOTICE.since, direction: 'descending' }],
        limits: { rows: NOTICE_LIMIT },
        ready: [
          {
            label: 'Notices',
            views: [
              {
                label: 'For you',
                columns: [
                  NOTICE.title,
                  NOTICE.words,
                  NOTICE.type,
                  NOTICE.since,
                ],
                sort: newest,
              },
            ],
          },
        ],
      },
    ];
  },
});
