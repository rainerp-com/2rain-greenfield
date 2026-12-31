/**
 * SMART-LIST-1: what the engines of ONE release declare, as far as its lists use
 * it, the parts of its record pages (RECORD-PARTS-1), its workflows
 * (CODE-FLOW-1) and its own queries (QUERY-FIGURES-1), the words of the
 * conditions its views go by, and (TICK-ACT-1) the buttons
 * over ticked rows with what each does. It is worked out by the
 * code of today from the release's own design whenever a release is loaded, and
 * stands in neither: a design or a compiled release that held a label of ours
 * could not be compiled to the same bytes again after we changed it.
 */
import { companyQueries } from './company-query.js';
import { conditionWords } from './condition.js';
import { withChargeAsFigure } from './charge-figure-source.js';
import { noBillYetRulesOf } from './no-bill-yet.js';
import {
  engineCatalogue,
  engineSourceIndex,
  engineQuestions,
  type ProvidedFigure,
  type ProvidedQuestion,
  type ProvidedSource,
} from './engine-sources.js';
import { figuresInList } from './figure-columns.js';
import { formSourcesOnPages } from './first-page.js';
import { hasCondition } from './list-conditions.js';
import { isPageEntry, PAGE_FIGURES } from './page-entries.js';
import { questionsAsked } from './own-page.js';
import type { ReadySet } from './ready-set-schema.js';
import type { RecordPart } from './record-parts.js';
import {
  RECORDS_PROVIDER,
  recordSource,
  recordSourceList,
} from './record-sources.js';
import { rowRulesIn, sourcesOfRules } from './row-rule.js';
import type { SurfaceList } from './schemas.js';
import { conditionValuesOf } from './source-list.js';
import {
  OPEN_DOCUMENTS_SOURCE,
  openDocumentTypes,
  type OpenDocumentType,
} from './open-document-source.js';
import {
  reminderDueTypes,
  REMINDERS_SOURCE,
  type ReminderDueType,
} from './reminder-source.js';
import { askedSources, type PopupRevision } from './popup-actions.js';
import { bindTickActions, type CompiledTickAction } from './tick-actions.js';

export interface EnginesInUse {
  /** Without the lists an engine suggests: those are for Customize. */
  readonly sources: readonly ProvidedSource[];
  readonly figures: readonly ProvidedFigure[];
  /** OUTSIDE-1-B1: the questions a page of the company asks. */
  readonly questions?: readonly ProvidedQuestion[];
  /** By surface and view: what the page says of a view that goes by one. */
  readonly conditionWords: Readonly<
    Record<string, Readonly<Record<string, string>>>
  >;
  /** TICK-ACT-1: every button over ticked rows whose act is there as it was
   * agreed to. One whose act went or changed is idle, and is not here. */
  readonly tickActions: readonly CompiledTickAction[];
  /** What the source of open documents is read from. */
  readonly openDocuments: readonly OpenDocumentType[];
  /** What the source of due reminders is read from. */
  readonly reminders: readonly ReminderDueType[];
}

interface Design {
  readonly surfaces?: readonly {
    readonly surfaceId: string;
    readonly lifecycle?: string;
    readonly dataSource?: { readonly targetId?: string };
    readonly list?: SurfaceList;
    readonly popupActions?: readonly unknown[];
    readonly layouts?: readonly {
      readonly body: { readonly parts?: readonly RecordPart[] };
    }[];
    readonly report?: {
      readonly body: {
        readonly engine?: {
          readonly sourceId: string;
          readonly beside?: { readonly sourceId: string };
        };
      };
    };
  }[];
  readonly queries?: readonly {
    readonly queryId: string;
    readonly sourceEntity?: { readonly targetId?: string };
  }[];
  readonly readySets?: readonly ReadySet[];
  readonly workflows?: readonly {
    readonly grants?: { readonly reads?: readonly string[] };
  }[];
}

/** The lists of the company in use: of a rule for rows, whole (BANK-RULES-1), and
 * those a question of a button is picked from. A list of both stands once. */
function listsOfTheCompany(
  definition: unknown,
  ofRules: readonly string[],
  surfaces: NonNullable<Design['surfaces']>,
) {
  const whole = ofRules.flatMap((id) => {
    const source =
      recordSourceList(id) === null ? null : recordSource(definition, id);
    return source ? [{ ...source, provider: RECORDS_PROVIDER }] : [];
  });
  const held = new Set<string>(whole.map(({ sourceId }) => sourceId));
  return [
    ...whole,
    ...pickedRecords(definition, surfaces).filter(
      ({ sourceId }) => !held.has(sourceId),
    ),
  ];
}

/** BOOKS-EASE-1: the lists of the company that a question is picked from, with
 * the columns the questions name and those these need. */
function pickedRecords(
  definition: unknown,
  surfaces: NonNullable<Design['surfaces']>,
) {
  const columns = new Map<string, Set<string>>();
  for (const { lifecycle, popupActions = [] } of surfaces)
    for (const { status, inputs } of popupActions as readonly PopupRevision[])
      for (const { from } of lifecycle === 'retired' || status !== 'active'
        ? []
        : inputs) {
        if (!from || recordSourceList(from.sourceId) === null) continue;
        const named = columns.get(from.sourceId) ?? new Set<string>();
        columns.set(from.sourceId, named.add(from.columnId));
        if (from.beside) named.add(from.beside);
      }
  if (!columns.size) return [];
  const index = engineSourceIndex(definition);
  return [...columns].flatMap(([sourceId, named]) => {
    const source = index.of(sourceId);
    if (!source) return [];
    for (const { columnId, value } of source.columns) {
      const unit =
        value.kind === 'money'
          ? value.currency
          : value.kind === 'quantity'
            ? value.unit
            : null;
      if (named.has(columnId) && unit && typeof unit !== 'string')
        named.add(unit.columnId);
    }
    return [
      {
        ...source,
        columns: source.columns.filter(({ columnId }) => named.has(columnId)),
      },
    ];
  });
}

/** Null for a release none of whose lists or reports uses an engine, a condition
 * or a button over ticked rows, none of whose record pages shows a part, and none of whose
 * workflows, queries or ready-made sets reads an engine, and none of whose
 * pages asks a question. */
export function enginesInUse(definition: unknown): EnginesInUse | null {
  const {
    surfaces = [],
    queries = [],
    workflows = [],
    readySets = [],
  } = (definition ?? {}) as Design;
  const lists = surfaces.flatMap(
    ({ surfaceId, lifecycle, dataSource, list }) => {
      if (!list || lifecycle === 'retired') return [];
      const entityId = String(
        queries.find(({ queryId }) => queryId === dataSource?.targetId)
          ?.sourceEntity?.targetId,
      );
      return [
        { surfaceId, entityId, list: withChargeAsFigure(list, () => entityId) },
      ];
    },
  );
  const sources = new Set<string>(
    lists.flatMap(({ list }) => list.source?.sourceId ?? []),
  );
  const figures = new Set<string>(
    lists.flatMap(({ list }): string[] => [...figuresInList(list)]),
  );
  // A part of a record page shows an engine's rows, or figures of its record.
  for (const { source, columns } of surfaces.flatMap(
    ({ lifecycle, layouts }) =>
      lifecycle === 'retired'
        ? []
        : (layouts ?? []).flatMap(({ body }) =>
            (body.parts ?? []).flatMap(({ entries }) => entries),
          ),
  ))
    if (source === PAGE_FIGURES)
      for (const { columnId } of columns) figures.add(columnId);
    else if (!isPageEntry(source)) sources.add(source);
  // CHAT-BLOCK-1: a part of a page of people that shows rows by their form.
  for (const source of formSourcesOnPages(definition)) sources.add(source);
  // CODE-FLOW-1: a workflow reads an engine's rows, or a figure.
  for (const { grants } of workflows)
    for (const id of grants?.reads ?? []) {
      sources.add(id);
      figures.add(id);
    }
  // QUERY-FIGURES-1: so does a query of the company, also where no list shows
  // the same: the engine's reader looks here for what it is asked.
  const ofCompany = companyQueries(definition);
  for (const id of ofCompany.ids) {
    const plan = ofCompany.of(id);
    if (typeof plan !== 'object') continue;
    for (const read of plan.reads) {
      if (read.source) sources.add(read.source.sourceId);
      for (const { figureId } of read.figures) figures.add(figureId);
    }
  }
  // BANK-RULES-1: a rule reads its rows, and figures of other sources. The lists
  // of the company are worked out below, for its catalogue does not hold them.
  const ofRules = sourcesOfRules(rowRulesIn(definition));
  for (const id of ofRules) if (recordSourceList(id) === null) sources.add(id);
  // BOOKS-REPORT-1: so does a report; the lists of the company are no engine's.
  for (const { lifecycle, report } of surfaces) {
    const engine = lifecycle === 'retired' ? undefined : report?.body.engine;
    for (const read of [engine?.sourceId, engine?.beside?.sourceId])
      if (read !== undefined && recordSourceList(read) === null)
        sources.add(read);
  }
  // ACCRUE-1: a rule of what is expected adds up a list of another engine.
  for (const { counted } of noBillYetRulesOf(definition))
    if (counted) sources.add(counted.sourceId);
  // BOOKS-EASE-1: a question of a button names the list it is picked from.
  for (const sourceId of askedSources(surfaces, true)) sources.add(sourceId);
  // BOOKS-EASE-1: a field of a record's form is picked from a source.
  const catalogue = engineCatalogue(definition);
  for (const { sourceId, fills } of catalogue.sources.values())
    if (fills?.length) sources.add(sourceId);
  // BOOKS-START-1: so does a ready-made set, which is offered or held back by a
  // list, or proposes its rows. One that is a record type is no source and falls
  // away below.
  for (const { status, offered, questions } of readySets) {
    if (status !== 'active') continue;
    if (offered) sources.add(offered.noneIn);
    if (offered?.unless) sources.add(offered.unless.in);
    for (const one of questions)
      if (one.type === 'rows' && one.from) sources.add(one.from.sourceId);
  }
  const compared = lists.filter(({ list }) => list.views.some(hasCondition));
  const tickActions = bindTickActions(definition);
  const asked = questionsAsked(definition);
  const questions = asked.size
    ? [...engineQuestions(definition).values()].filter(({ questionId }) =>
        asked.has(questionId),
      )
    : [];
  if (
    !sources.size &&
    !figures.size &&
    !compared.length &&
    !tickActions.length &&
    !questions.length &&
    !ofRules.length
  )
    return null;
  return Object.freeze({
    ...(questions.length && { questions }),
    tickActions,
    openDocuments: sources.has(OPEN_DOCUMENTS_SOURCE)
      ? openDocumentTypes(definition)
      : [],
    reminders: sources.has(REMINDERS_SOURCE)
      ? reminderDueTypes(definition)
      : [],
    sources: [
      ...[...catalogue.sources.values()].flatMap((one) => {
        const { ready, ...source } = one;
        void ready;
        return sources.has(source.sourceId) ? [source] : [];
      }),
      ...listsOfTheCompany(definition, ofRules, surfaces),
    ],
    figures: [...catalogue.figures.values()].filter(({ figureId }) =>
      figures.has(figureId),
    ),
    conditionWords: Object.fromEntries(
      compared.map(({ surfaceId, entityId, list }) => {
        const values = conditionValuesOf(
          definition as Parameters<typeof conditionValuesOf>[0],
          entityId,
          list,
          catalogue,
        );
        return [
          surfaceId,
          Object.fromEntries(
            list.views.flatMap(({ viewId, conditions }) =>
              conditions
                ? [[viewId, conditionWords(conditions.where, values)]]
                : [],
            ),
          ),
        ];
      }),
    ),
  });
}
