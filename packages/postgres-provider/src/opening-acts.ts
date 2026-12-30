/**
 * SCAN-1: the acts that only open a page. `goTo` finds the record that links to
 * this one in a saved view of a list; `countLine` opens a record to be filled
 * in, with one more of something on its lines. Both read as the person who asks
 * and write nothing; what is counted is saved by the person, on that form.
 */
import type { Pool } from 'pg';

import { comparedFigures } from '../../canonical-model/src/figure-columns.js';
import { buttonEntry } from '../../canonical-model/src/step-catalog.js';
import type {
  SurfaceDocumentEditor,
  SurfaceList,
} from '../../canonical-model/src/schemas.js';
import { isViewerOperand } from '../../canonical-model/src/index.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { recordsNamed } from '../../runtime/src/named-records.js';
import { partnersOf } from '../../runtime/src/partner-codes.js';
import {
  scannedText,
  scannedThing,
  type RecordCodesGateway,
} from '../../runtime/src/record-codes.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { recordChoices } from './record-choices.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
import type {
  StepAnswers,
  StepChoice,
  StepEngine,
  StepRecord,
  StepRefused,
  StepThing,
} from './step-engines.js';

type Queries = Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'> &
  SemanticQueryGateway;
interface Surface {
  readonly surfaceId: string;
  readonly surfaceRole?: string;
  readonly lifecycle?: string;
  readonly label: string;
  readonly dataSourceQueryId?: string;
  readonly list?: SurfaceList;
  readonly documentEditor?: SurfaceDocumentEditor;
}
const surfacesOf = (view: RequestRuntimeView): readonly Surface[] =>
  (
    (view.projections.surface.payload as { readonly surfaces?: unknown })
      .surfaces as readonly Surface[]
  ).filter(({ lifecycle }) => lifecycle !== 'retired');
const refused = (reason: string): StepRefused => ({ kind: 'refused', reason });
/** Records of one view that are named; more are looked through in the list. */
const MOST = 10;

/** Null for a record this person may not open. */
async function called(
  queries: Queries,
  view: RequestRuntimeView,
  company: string | null,
  entityId: string,
  recordId: string,
): Promise<StepRecord | null> {
  const label = (
    await readRecordLabels(queries, view, entityId, [recordId], company ?? '')
  ).get(recordId)!;
  return label === UNOPENABLE_RECORD ? null : { entityId, recordId, label };
}
const scopeOf = (
  view: RequestRuntimeView,
  queryId: string,
  company: string | null,
) => {
  const scope = registeredSemanticQueryFromPinnedView(
    view,
    queryId,
  )?.legalEntityScope;
  if (!scope) return {};
  // A list that needs a company has none here.
  if (!company) return null;
  return {
    [scope.operand.parameterId]:
      scope.cardinality === 'exactlyOne' ? company : [company],
  };
};
/** Whether this person may ask this list here. */
const mayList = async (
  queries: Queries,
  view: RequestRuntimeView,
  queryId: string,
  company: string | null,
) =>
  scopeOf(view, queryId, company) !== null &&
  (await queries.previewEligibility(view, queryId, company)) === 'eligible';

type View = SurfaceList['views'][number];
interface Place {
  readonly id: string;
  readonly label: string;
  readonly queryId: string;
  readonly entityId: string;
  readonly relationId: string;
  readonly ofLines: boolean;
  readonly view: View;
}

/** An act that opens a window in the browser: here it only says whether the
 * release has that window; nothing is read, and a sent form does nothing. */
const windowEngine = (kind: string): StepEngine =>
  Object.freeze({
    kind,
    may: (view: RequestRuntimeView) =>
      Promise.resolve(
        buttonEntry(kind)?.button.window?.there(
          view.projections.surface.payload,
        ) === true,
      ),
    read: () => Promise.resolve(refused('unavailable')),
  });

export const openCameraEngine = windowEngine('openCamera');

export function goToEngine(pool: Pool, queries: Queries): StepEngine {
  /** Each saved view of each list whose records link to this type. */
  const placesOf = async (
    view: RequestRuntimeView,
    entityId: string,
    company: string | null,
  ): Promise<readonly Place[]> => {
    const { relations } = await storageOf(pool, view);
    const found: Place[] = [];
    for (const { surfaceId, label, list, dataSourceQueryId } of surfacesOf(
      view,
    )) {
      const query =
        list &&
        !list.source &&
        dataSourceQueryId &&
        registeredSemanticQueryFromPinnedView(view, dataSourceQueryId);
      if (!query || query.queryType !== 'list') continue;
      const links = relations.filter(
        (one) =>
          one.sourceEntityId === query.sourceEntityId &&
          one.targetEntityId === entityId,
      );
      if (
        !links.length ||
        !(await mayList(queries, view, query.queryId, company))
      )
        continue;
      for (const { relationId, ownership } of links)
        for (const own of list.views) {
          // Figures of its own list go with these; a page reads them.
          if (
            ('open' in own && own.open) ||
            ('before' in own && own.before) ||
            ('band' in own && own.band) ||
            ('supply' in own && own.supply) ||
            own.linked?.length
          )
            continue;
          const name =
            list.columns.find(
              (one) => one.relation === true && one.field === relationId,
            )?.label ?? null;
          found.push({
            id: `${surfaceId}/${own.viewId}/${relationId}`,
            label: `${label}: ${own.label}${links.length > 1 ? ` (by ${name ?? relationId.split(':relation.')[1]!})` : ''}`,
            queryId: query.queryId,
            entityId: query.sourceEntityId,
            relationId,
            ofLines: ownership === 'parentScopedChild',
            view: own,
          });
        }
    }
    return found;
  };
  const look = async (
    view: RequestRuntimeView,
    company: string | null,
    place: Place,
    recordId: string,
  ) => {
    const { filters, conditions } = place.view;
    const engine = comparedFigures(conditions);
    const viewer = filters.filter(({ value }) => isViewerOperand(value));
    const fixed = filters.filter(({ value }) => !isViewerOperand(value));
    return requireSharedListResult(
      await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: place.queryId,
        arguments: {
          includeArchived: false,
          ...scopeOf(view, place.queryId, company),
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: MOST + 1,
            relationLabels: [],
            search: '',
            sort: [],
            [place.ofLines ? 'parentScope' : 'referenceScope']: {
              recordId,
              relationId: place.relationId,
            },
            ...(fixed.length && {
              fieldFilters: fixed.map(({ field, value }) => ({
                fieldId: field,
                value,
              })),
            }),
            ...(viewer.length && {
              viewerFilters: viewer.map(({ field, value }) => ({
                fieldId: field,
                operand: value,
              })),
            }),
            ...(conditions && { conditions }),
            ...(engine.length && { engine }),
          },
        },
      } as never),
    ).records;
  };
  return Object.freeze({
    kind: 'goTo',
    may: async (view: RequestRuntimeView, thing: StepThing) =>
      thing.entityId !== null &&
      (await placesOf(view, thing.entityId, thing.company)).length > 0,
    async read(
      view: RequestRuntimeView,
      { entityId, company, recordId }: StepThing,
      { where = '', which = '' }: StepAnswers,
      { filled }: { readonly filled: boolean },
    ): ReturnType<StepEngine['read']> {
      const own =
        entityId &&
        recordId &&
        (await called(queries, view, company, entityId, recordId));
      if (!own) return refused('notFound');
      const places = await placesOf(view, own.entityId, company);
      const asking = (
        chosen: readonly StepChoice[] = [],
        problem: string | null = null,
      ) => ({
        kind: 'ask' as const,
        parts: [
          { kind: 'facts' as const, rows: [{ label: 'Record', value: own }] },
        ],
        starts: {},
        choices: {
          where: places.map(({ id, label }) => ({ id, label })),
          which: chosen,
        },
        problem,
      });
      const place = places.find(({ id }) => id === where);
      if (!place) return filled ? refused('changed') : asking();
      if (!filled) return asking();
      const records = await look(view, company, place, own.recordId).catch(
        (error: unknown) => {
          if (error instanceof SemanticQueryPolicyDeniedError) return [];
          throw error;
        },
      );
      if (records.length > MOST) return refused('tooMany');
      const named: StepRecord[] = [];
      for (const one of records) {
        const found = await called(
          queries,
          view,
          company,
          place.entityId,
          one.recordId,
        );
        if (found) named.push(found);
      }
      const chosen = named.find((one) => one.recordId === which);
      if (chosen) return { kind: 'opens', record: chosen };
      if (!named.length) return refused('none');
      return named.length === 1
        ? { kind: 'opens', record: named[0]! }
        : asking(
            named.map((one) => ({ id: one.recordId, label: one.label })),
            'There are several. Choose “Which one”.',
          );
    },
  });
}

/** The boxes of the lines of a type that take a record, by its form. */
function lineBoxes(view: RequestRuntimeView, entityId: string) {
  const surfaces = surfacesOf(view);
  const typeOf = (queryId: string | undefined) =>
    queryId === undefined
      ? undefined
      : registeredSemanticQueryFromPinnedView(view, queryId)?.sourceEntityId;
  const editor = surfaces.find(
    ({ documentEditor }) =>
      documentEditor &&
      typeOf(
        surfaces.find(
          ({ surfaceId }) => surfaceId === documentEditor.recordSurfaceId,
        )?.dataSourceQueryId,
      ) === entityId,
  )?.documentEditor;
  return [
    ...(editor?.lineFields ?? []),
    ...(editor?.lineRelations ?? []),
  ].flatMap(({ fieldId, label, reference }) => {
    const takes = typeOf(reference?.getQueryId);
    return takes ? [{ field: fieldId as string, label, takes }] : [];
  });
}

export function countLineEngine(
  queries: Queries,
  codes: Pick<RecordCodesGateway, 'find'>,
): StepEngine {
  return Object.freeze({
    kind: 'countLine',
    may: (view: RequestRuntimeView, { entityId }: StepThing) =>
      Promise.resolve(
        entityId !== null && lineBoxes(view, entityId).length > 0,
      ),
    takes: (
      view: RequestRuntimeView,
      { entityId }: StepThing,
      _ask: string,
      record: { readonly entityId: string },
    ) =>
      Promise.resolve(
        entityId !== null &&
          lineBoxes(view, entityId).some(
            ({ takes }) => takes === record.entityId,
          ),
      ),
    async read(
      view: RequestRuntimeView,
      { entityId, company, recordId }: StepThing,
      { what = '', where = '' }: StepAnswers,
      {
        filled,
        search,
      }: { readonly filled: boolean; readonly search: StepAnswers },
    ): ReturnType<StepEngine['read']> {
      const own =
        entityId &&
        recordId &&
        (await called(queries, view, company, entityId, recordId));
      if (!own) return refused('notFound');
      const boxes = lineBoxes(view, own.entityId);
      const types = [...new Set(boxes.map(({ takes }) => takes))];
      /** The type of what was chosen, as this person may open it. */
      const thing = scannedThing(what);
      const chosen = async () => {
        for (const type of thing ? types : []) {
          const found = await called(
            queries,
            view,
            company,
            type,
            thing!.recordId,
          );
          if (found) return found;
        }
        return null;
      };
      const it = await chosen();
      const fits = boxes.filter(({ takes }) => takes === it?.entityId);
      const field =
        fits.length === 1 ? fits[0] : fits.find((one) => one.field === where);
      if (filled) {
        if (!it) return refused('noPlace');
        if (field)
          return {
            kind: 'opens',
            record: own,
            count: { field: field.field, ...thing! },
          };
      }
      const looked = search.what?.trim();
      const offered: StepChoice[] = [];
      const offer = (id: string, label: string) => {
        if (!offered.some((one) => one.id === id)) offered.push({ id, label });
      };
      /** One batch or unit is offered as itself, by its number. */
      const numbered = (label: string, number?: string | null) =>
        [label, number].filter(Boolean).join(', ');
      if (it) offer(what, numbered(it.label, thing!.trackingNumber));
      // PARTNER-CODES-1: whose codes: the partner its own record names.
      const named = looked
        ? await partnersOf(
            { view, company, queries },
            { entityId: own.entityId, recordId: own.recordId },
          )
        : [];
      if (looked)
        for (const one of (
          await recordsNamed({ view, company, queries, codes, named }, looked)
        ).records)
          if (types.includes(one.entityId))
            offer(
              scannedText(one),
              [
                numbered(one.label ?? 'without a name', one.trackingNumber),
                one.said,
              ]
                .filter(Boolean)
                .join(', '),
            );
      for (const type of types)
        for (const one of await recordChoices(
          queries,
          view,
          type,
          looked ? [looked] : [],
          [],
          company,
          undefined,
          named,
        ))
          offer(one.id, one.label);
      return {
        kind: 'ask',
        parts: [{ kind: 'facts', rows: [{ label: 'Record', value: own }] }],
        starts: {},
        choices: {
          what: offered,
          where: fits.map((one) => ({ id: one.field, label: one.label })),
        },
        hints: [
          {
            ask: 'what',
            says: 'Not in the list? Scan it, or type a part of its name.',
          },
        ],
        problem:
          filled && it
            ? 'The line has several boxes for it. Choose one.'
            : null,
      };
    },
  });
}
