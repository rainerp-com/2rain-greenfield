import type { RecordPartAnswer } from '../../../packages/canonical-model/src/record-parts.js';
import type { ReportChart } from '../../../packages/runtime/src/report-chart.js';
import type { ReversalsWaiting } from './journal-reversal.js';
import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import type { StarterInvitation } from './starter-screen.js';
import type {
  SurfaceLauncher,
  SurfaceList,
} from '../../../packages/canonical-model/src/index.js';
import { workedOutWords } from '../../../packages/canonical-model/src/company-code.js';
import type { SharedListCoverage } from '../../../packages/runtime/src/list-behavior/index.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { requireSharedListResult } from '../../../packages/runtime/src/list-behavior/index.js';

import { escapeHtml as h } from './html.js';
import { declaredIcon } from './navigation-icons.js';
import {
  declaredListArguments,
  readDeclaredListState,
  orderedColumns,
  declaredCellText,
  needsWithheldName,
  startOfTodayUtc,
} from './list-declaration.js';
import {
  engineColumnsOf,
  engineRowsWritten,
  mayOpenList,
  mayReadFigures,
  sourceOfList,
  standsForRecord,
} from './engine-list.js';
import { queryMessageCode } from './gateway-error-codes.js';
import { NOT_ALL_SHOWN, withheldListNames } from './withheld-names.js';
import { messageAttributes, messageBody } from './message-render.js';
import {
  readCompiledSurfaceDataBinding,
  type CompiledSurfaceDefinition,
  surfaceSourceEntityId,
} from './surface-contract.js';

/**
 * A launcher Task (canonical `surface.launcher`, WAREHOUSE-MODE): the tiles
 * that open declared List views with their counts, and the scan box that
 * opens the record a code names. Everything here is a link, or a declared
 * query asked through the gateway under current policy on every request;
 * nothing is posted, and no count or record is guessed.
 */

/** Why a scanned code opened nothing. The code stays in the box. */
export type ScanOutcomeCode = 'SCAN_NO_MATCH' | 'SCAN_NOT_EXACT';

export interface LauncherTile {
  readonly tileId: string;
  readonly label: string;
  readonly description: string;
  readonly href: string;
  /** The opened view's count; null when it could not be read -- never a guess. */
  readonly count: number | null;
  /** The opened view's own label, read beside its count. */
  readonly viewLabel: string | null;
  /** What the count and the first rows do not say by themselves. */
  readonly note?: string;
  readonly preview?: {
    readonly list: SurfaceList;
    readonly viewId: string | null;
    readonly rows:
      | readonly {
          readonly record: SemanticRecordDto;
          readonly href: string | null;
        }[]
      | null;
    /** The label queries withheld from the person (SHARED-LISTS-2). */
    readonly withoutLabels: ReadonlySet<string>;
    /** Rows are left out that are not this person's to see. */
    readonly partly?: true;
  };
}

export interface LauncherRenderData {
  readonly tiles: readonly LauncherTile[];
  readonly metrics?: readonly {
    readonly metricId: string;
    readonly label: string;
    readonly href: string;
    readonly value: string | null;
    /** What the number does not say by itself: what is not in it, who worked it
     * out, or why there is none. */
    readonly note?: string;
  }[];
  /** The company the page was entered in, carried by the scan form as the page carries it. */
  readonly scope: {
    readonly parameterId: string;
    readonly value: string;
  } | null;
  /**
   * UI-POLISH-1: what Today shows under its queues, read through the same
   * Lists its tiles open and only those the person may read. Absent on any
   * other launcher.
   */
  readonly digest?: LauncherDigest;
  /** SIGNIN-CARE-1: on Today, the journals this person still has to reverse. */
  readonly reversals?: ReversalsWaiting;
  /** STARTER-INSTALL-1: the way to the starter app, while nothing is entered. */
  readonly starter?: StarterInvitation;
  /** The last code scanned and why it opened nothing; null before a scan. */
  readonly scan: {
    readonly code: string;
    readonly outcome: ScanOutcomeCode;
  } | null;
}

/** FIRST-PAGE-1: one part of a role's page, as this person meets it. */
export type FirstPageShown =
  | {
      readonly kind: 'card';
      readonly key: string;
      readonly label: string;
      readonly href: string;
      /** Null: it could not be read just now. */
      readonly value: string | null;
      /** What is not in the number, who worked it out, or why there is none. */
      readonly note?: string;
    }
  | {
      readonly kind: 'list';
      readonly key: string;
      readonly tile: LauncherTile;
      /** CODE-SCREEN-1: the view's drawing, in the place of its first rows. */
      readonly drawing?: string;
    }
  | {
      readonly kind: 'report' | 'create';
      readonly key: string;
      readonly label: string;
      readonly href: string;
      /** A report's own chart, where it has one that could be read. */
      readonly chart?: ReportChart;
    }
  /** CHAT-BLOCK-1: rows of a source by their form, asked for at its door. */
  | {
      readonly kind: 'known';
      readonly key: string;
      readonly label: string;
      readonly source: string;
      readonly live: NonNullable<RecordPartAnswer['live']>;
      /** The company this page is open in. */
      readonly company: string;
    };

/** One family of sentences for what a number or its rows do not say. */
const notWhole = (
  coverage: SharedListCoverage | null | undefined,
): string | undefined =>
  [
    ...(coverage?.workedOut ? [workedOutWords(coverage.workedOut)] : []),
    // Never a number that is not whole without saying so.
    ...(coverage?.partly ? [NOT_ALL_SHOWN] : []),
  ].join(' ') || undefined;

export async function launcherMetrics(
  view: RuntimeViewContract.RequestRuntimeView,
  metrics: NonNullable<SurfaceLauncher['metrics']>,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  queryGateway: SemanticQueryGateway,
  now: Date,
): Promise<NonNullable<LauncherRenderData['metrics']>> {
  const cards = [];
  for (const metric of metrics) {
    const target = surfaces.find(
      (surface) => surface.surfaceId === metric.surface,
    );
    if (!target?.list) continue;
    const binding = readCompiledSurfaceDataBinding(view, target);
    const scope = binding.query.legalEntityScope?.operand.parameterId;
    if (scope && !company) continue;
    const params = new URLSearchParams({ surface: metric.surface });
    if (scope && company) params.set(scope, company);
    if (metric.view) params.set('view', metric.view);
    const href = `/?${params.toString()}`;
    const state = readDeclaredListState(
      target.list,
      new URL(href, 'http://launcher.local'),
    );
    const withoutLabels = await withheldListNames(
      view,
      queryGateway,
      target.list,
      scope && company ? [company] : [],
    );
    if (
      needsWithheldName(target.list, state, state.viewId, withoutLabels, false)
    )
      continue;
    const args = declaredListArguments(target.list, state, {
      mode: 'count',
      withoutLabels,
      now,
      queryId: binding.query.queryId,
      scopeArguments: scope ? { [scope]: company } : {},
      ...(metric.sumField ? { sumField: metric.sumField } : {}),
    });
    if (
      !(await countEligible(
        view,
        queryGateway,
        target,
        [binding.query.queryId, ...namedQueries(args)],
        scope ? company : null,
      ))
    )
      continue;
    let value: string | null = null;
    let note: string | undefined;
    try {
      const coverage = await loadDeclaredListCounts(
        view,
        queryGateway,
        binding.query.queryId,
        args,
      );
      if (coverage)
        value = metric.sumField
          ? (coverage.sum?.value ?? null)
          : String(coverage.totalCount);
      note = notWhole(coverage);
    } catch (error) {
      // Preserve the drill-through and surface the unavailable value.
      if (target.list.source)
        note =
          queryMessageCode(error) === 'LIST_TOO_MUCH'
            ? 'Too much to count at once'
            : 'It could not be counted just now';
    }
    cards.push({
      metricId: metric.metricId,
      label: metric.label,
      href,
      value,
      ...(note && { note }),
    });
  }
  return cards;
}

/** One row of Today's digest: a record from a tile's List. */
export interface LauncherDigestRow {
  readonly kind: string;
  readonly title: string;
  readonly href: string | null;
  readonly date: string;
  readonly instant: number;
  readonly status: string | null;
  readonly statusRole: string | null;
}

/**
 * Today's digest (UI-POLISH-1): the newest documents of the Lists its tiles
 * open, by each List's own default date order, and the open work of each
 * tile's view whose due date falls in the next seven days. `null` says a
 * section could not be read; `undefined` says no read ran (no company, no
 * permission, no List to read): its panel is left out. An empty array says
 * the read ran and nothing is there.
 */
export interface LauncherDigest {
  readonly recent: readonly LauncherDigestRow[] | null | undefined;
  readonly due: readonly LauncherDigestRow[] | null | undefined;
  /** What a panel's rows, or its being empty, do not say by themselves. */
  readonly notes?: {
    readonly recent: readonly string[];
    readonly due: readonly string[];
  };
}

const DIGEST_ROWS = 6;
const DIGEST_DAYS = 7;
const DIGEST_DUE_PAGE = 25;
/** At most this many pages of a queue are read past its late rows. */
const DIGEST_DUE_PAGES = 8;

/**
 * Reads Today's digest through each tile's List query, under the request's
 * policy and company, after the same eligibility check its count makes. No
 * new read: a List the person may not read contributes nothing.
 */
export async function launcherDigest(
  view: RuntimeViewContract.RequestRuntimeView,
  launcher: SurfaceLauncher,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  queryGateway: SemanticQueryGateway,
  now: Date,
  recordPage: (
    list: CompiledSurfaceDefinition,
  ) => CompiledSurfaceDefinition | undefined,
  present?: Parameters<typeof declaredCellText>[2],
): Promise<LauncherDigest> {
  const recent: LauncherDigestRow[] = [];
  const due: LauncherDigestRow[] = [];
  const notes = { recent: new Set<string>(), due: new Set<string>() };
  let failed = false;
  let recentRan = false;
  let dueRan = false;
  const today = startOfTodayUtc(now).getTime();
  const horizon = today + DIGEST_DAYS * 86_400_000;
  const seen = new Set<string>();
  const tiles = [...launcher.tiles].sort(
    (left, right) => left.orderKey - right.orderKey,
  );
  for (const tile of tiles) {
    const surface = surfaces.find(
      (candidate) => candidate.surfaceId === tile.surface,
    );
    const list = surface?.list;
    if (!surface || !list) continue;
    try {
      const binding = readCompiledSurfaceDataBinding(view, surface);
      const scope = binding.query.legalEntityScope?.operand.parameterId;
      if (scope && !company) continue;
      const withoutLabels = await withheldListNames(
        view,
        queryGateway,
        list,
        scope && company ? [company] : [],
      );
      const page = recordPage(surface);
      const pageParameter = page ? companyParameterFor(view, page) : null;
      const columns = orderedColumns(list);
      const title =
        columns.find((column) => column.role === 'title') ?? columns[0];
      const status = columns.find((column) => column.role === 'status');
      const dates = columns.filter((column) => column.format === 'date');
      const sorted = list.defaultSort?.[0]?.columnId;
      const documentDate = dates.find((column) => column.columnId === sorted);
      // The due date is read in ascending order, so its column must be
      // sortable (an unsortable one would be read in the List's own order),
      // and only a tile's open-work view counts as work waiting.
      const dueDate =
        dates.find((column) => column.overdue && column.sortable) ??
        dates.find((column) => column !== documentDate && column.sortable);
      const openWork =
        !!tile.view &&
        list.views.some((entry) => entry.viewId === tile.view && entry.open);
      const read = async (
        panel: keyof typeof notes,
        parameters: URLSearchParams,
        size: number,
        pageOffset = 0,
      ) => {
        const state = readDeclaredListState(
          list,
          new URL(`http://launcher.local/?${parameters.toString()}`),
        );
        if (needsWithheldName(list, state, state.viewId, withoutLabels))
          return null;
        const args = declaredListArguments({ ...list, pageSize: size }, state, {
          mode: 'page',
          withoutLabels,
          now,
          pageOffset,
          queryId: binding.query.queryId,
          scopeArguments: scope ? { [scope]: company } : {},
          viewId: state.viewId,
        });
        if (
          !(await countEligible(
            view,
            queryGateway,
            surface,
            [binding.query.queryId, ...namedQueries(args)],
            scope ? company : null,
          ))
        )
          return null;
        const { listCoverage, records } = requireSharedListResult(
          await queryGateway.invoke(view, {
            arguments: args,
            queryId: binding.query.queryId,
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          }),
        );
        const said = notWhole(listCoverage);
        if (said) notes[panel].add(`${surface.label}: ${said}`);
        return records;
      };
      const row = (
        record: SemanticRecordDto,
        date: NonNullable<typeof dueDate>,
      ): LauncherDigestRow | null => {
        const value = record.values[date.field];
        const instant = typeof value === 'string' ? Date.parse(value) : NaN;
        if (!Number.isFinite(instant)) return null;
        const parameters = new URLSearchParams({
          surface: page?.surfaceId ?? '',
          record: record.recordId,
        });
        if (pageParameter && company) parameters.set(pageParameter, company);
        return {
          kind: surface.label,
          title:
            (title &&
              declaredCellText(title, record, present, withoutLabels)) ??
            record.recordId.slice(0, 8),
          href: page ? `/?${parameters.toString()}` : null,
          date: declaredCellText(date, record, present) ?? '',
          instant,
          status: status
            ? declaredCellText(status, record, present, withoutLabels)
            : null,
          statusRole:
            status?.statusRoles?.find(
              (entry) => entry.value === record.values[status.field],
            )?.role ?? null,
        };
      };
      if (documentDate?.sortable && !seen.has(surface.surfaceId)) {
        seen.add(surface.surfaceId);
        // Newest first, whatever the List's own default direction is.
        const records = await read(
          'recent',
          new URLSearchParams({
            surface: surface.surfaceId,
            view: 'all',
            sort: documentDate.columnId,
            dir: 'desc',
          }),
          DIGEST_ROWS,
        );
        if (records) recentRan = true;
        for (const record of records ?? []) {
          const found = row(record, documentDate);
          if (found) recent.push(found);
        }
      }
      if (dueDate && openWork) {
        // The List's query has no lower bound, so the late rows that sort
        // first are paged past until the horizon: a queue holding many
        // overdue documents still shows what is due this week.
        for (let pageIndex = 0; pageIndex < DIGEST_DUE_PAGES; pageIndex += 1) {
          const records = await read(
            'due',
            new URLSearchParams({
              surface: surface.surfaceId,
              view: tile.view!,
              sort: dueDate.columnId,
              dir: 'asc',
            }),
            DIGEST_DUE_PAGE,
            pageIndex * DIGEST_DUE_PAGE,
          );
          if (!records) break;
          dueRan = true;
          let last = -Infinity;
          for (const record of records) {
            const found = row(record, dueDate);
            if (!found) continue;
            last = found.instant;
            if (found.instant >= today && found.instant < horizon)
              due.push(found);
          }
          if (records.length < DIGEST_DUE_PAGE || last >= horizon) break;
        }
      }
    } catch {
      failed = true;
    }
  }
  const unique = (rows: LauncherDigestRow[]) =>
    rows.filter(
      (row, index) =>
        rows.findIndex(
          (other) => other.href === row.href && other.title === row.title,
        ) === index,
    );
  return {
    recent:
      failed && recent.length === 0
        ? null
        : !recentRan
          ? undefined
          : unique(recent.sort((a, b) => b.instant - a.instant)).slice(
              0,
              DIGEST_ROWS,
            ),
    due:
      failed && due.length === 0
        ? null
        : !dueRan
          ? undefined
          : unique(due.sort((a, b) => a.instant - b.instant)).slice(
              0,
              DIGEST_ROWS,
            ),
    ...(notes.recent.size + notes.due.size > 0 && {
      notes: { recent: [...notes.recent], due: [...notes.due] },
    }),
  };
}

/**
 * STARTER-INSTALL-1: the first record a List shows the person, by its own
 * query and order, or null when it shows none or may not be read.
 */
export async function firstListRecord(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
  queryGateway: SemanticQueryGateway,
  now: Date,
): Promise<string | null> {
  const list = surface.list;
  if (!list) return null;
  const { queryId, legalEntityScope } = readCompiledSurfaceDataBinding(
    view,
    surface,
  ).query;
  if (legalEntityScope) return null;
  const state = readDeclaredListState(
    list,
    new URL(
      `http://launcher.local/?${new URLSearchParams({ surface: surface.surfaceId }).toString()}`,
    ),
  );
  // SHARED-LISTS-2: a linked name the person may not read is left out, so it
  // never reads as "no record yet".
  const withoutLabels = await withheldListNames(view, queryGateway, list, []);
  if (needsWithheldName(list, state, state.viewId, withoutLabels)) return null;
  const args = declaredListArguments({ ...list, pageSize: 1 }, state, {
    mode: 'page',
    withoutLabels,
    now,
    pageOffset: 0,
    queryId,
    scopeArguments: {},
    viewId: state.viewId,
  });
  if (
    !(await countEligible(
      view,
      queryGateway,
      surface,
      [queryId, ...namedQueries(args)],
      null,
    ))
  )
    return null;
  const { records } = requireSharedListResult(
    await queryGateway.invoke(view, {
      arguments: args,
      queryId,
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    }),
  );
  return records[0]?.recordId ?? null;
}

function starterInvitePanel(invite: StarterInvitation): string {
  return (
    '<section class="panel" data-starter-invite><h2>' +
    (invite.live ? 'Continue the starter app' : 'Start with a ready-made app') +
    `</h2><p>${h(invite.label)}: ` +
    (invite.live
      ? `${String(invite.live)} of ${String(invite.total)} steps are live.`
      : `${String(invite.total)} steps, each one reviewed and approved.`) +
    '</p>' +
    (invite.first
      ? `<p>First add a ${h(invite.first)}. Then open it and choose Customize, or come back here.</p><p><a class="primary-action" href="${h(invite.href)}">Add the first ${h(invite.first)}</a></p>`
      : `<p><a class="primary-action" href="${h(invite.href)}">Open the starter app</a></p>`) +
    '</section>'
  );
}

/** Today's two digest panels, each a short table of linked records. */
export function renderLauncherDigest(digest: LauncherDigest): string {
  const panel = (
    label: string,
    rows: readonly LauncherDigestRow[] | null | undefined,
    dateLabel: string,
    empty: string,
    notes: readonly string[] = [],
  ) => {
    if (rows === undefined) return '';
    const body =
      rows === null
        ? '<p role="status">These records are unavailable. Open a queue to try again.</p>'
        : rows.length === 0
          ? `<p class="muted">${h(empty)}</p>`
          : `<div class="data-table-wrap"><table><thead><tr><th scope="col">Record</th><th scope="col">Type</th><th scope="col">${h(dateLabel)}</th><th scope="col">Status</th></tr></thead><tbody>${rows
              .map(
                (row) =>
                  `<tr data-compact-card="true"><td data-column-label="Record" data-cell-role="title">${row.href ? `<a class="record-link" href="${h(row.href)}">${h(row.title)}</a>` : h(row.title)}</td><td data-column-label="Type" data-card-slot="fact-1">${h(row.kind)}</td><td data-column-label="${h(dateLabel)}" data-cell-kind="date" data-card-slot="fact-2">${h(row.date)}</td><td data-column-label="Status" data-cell-role="status">${row.status ? `<span class="status-pill"${row.statusRole ? ` data-status-role="${h(row.statusRole)}"` : ''}>${h(row.status)}</span>` : '<span class="muted">—</span>'}</td></tr>`,
              )
              .join('')}</tbody></table></div>`;
    return `<section class="panel launcher-digest" aria-label="${h(label)}"><header class="panel__heading"><h2>${h(label)}</h2></header>${notes.map((note) => `<p class="muted" role="status">${h(note)}</p>`).join('')}${body}</section>`;
  };
  if (digest.recent === undefined && digest.due === undefined) return '';
  return `<div class="launcher-digests" data-launcher-digest>${panel('Recent documents', digest.recent, 'Date', 'Nothing has been entered yet.', digest.notes?.recent)}${panel('Due this week', digest.due, 'Due', 'Nothing is due in the next seven days.', digest.notes?.due)}</div>`;
}

/** Read queue or tab counts through the request's pinned query and read snapshot. */
export async function loadDeclaredListCounts(
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  queryId: string,
  listArguments: RuntimeViewContract.ImmutableJsonValue,
): Promise<SharedListCoverage | undefined> {
  const result = await queryGateway.invoke(view, {
    arguments: listArguments,
    queryId,
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
  });
  return result.listCoverage;
}

/** The longest code a scan box accepts; longer input is no barcode. */
export const SCAN_CODE_MAXIMUM_LENGTH = 120;

/**
 * The parameter a page carries its company under: its own query's scope, or,
 * for a record every company shares (an item), the scope of the List its
 * entry is authorized by -- as that page's own entry reads it.
 */
export function companyParameterFor(
  view: RuntimeViewContract.RequestRuntimeView,
  surface: CompiledSurfaceDefinition,
): string | null {
  const own = readCompiledSurfaceDataBinding(view, surface).query
    .legalEntityScope?.operand.parameterId;
  if (own) return own;
  const entry = surface.workspace?.entry;
  return entry
    ? (registeredSemanticQueryFromPinnedView(view, entry.authorizationQueryId)
        ?.legalEntityScope?.operand.parameterId ?? null)
    : null;
}

/**
 * Each tile's link to its List at its view, in the page's company, with that
 * view's count asked exactly as the List counts its own tab. A count that
 * cannot be read, or one without the company its List needs, is omitted: the
 * tile still opens its List, which says why.
 *
 * A tile whose count the principal may not read -- the List's query, or any
 * query its count reads (progress, supply), ineligible under current policy
 * -- is left out (SPEED-1, orchestrator ruling). A withheld link name is not
 * asked for, as the List itself opens without it (SHARED-LISTS-2), unless the
 * view narrows by it. Eligibility is asked first by
 * the gateway's non-recording eligibility check, so a queue the person cannot
 * open never writes a denial on every page view, and a failed denial record
 * can never fail a page over its queues. `counted` limits which tiles are
 * counted; the others are still checked, and listed without a count. With
 * `omitIneligible` false (a launcher other than Today), such a tile stays,
 * uncounted and unread.
 */
export async function launcherTiles(
  view: RuntimeViewContract.RequestRuntimeView,
  launcher: SurfaceLauncher,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  queryGateway: SemanticQueryGateway,
  now: Date,
  counted: ReadonlySet<string> | null = null,
  omitIneligible = true,
  includePreviews = false,
): Promise<readonly LauncherTile[]> {
  const ordered = [...launcher.tiles].sort(
    (left, right) =>
      left.orderKey - right.orderKey ||
      (left.tileId < right.tileId ? -1 : left.tileId > right.tileId ? 1 : 0),
  );
  const tiles: LauncherTile[] = [];
  for (const tile of ordered) {
    const surface = surfaces.find(
      (candidate) => candidate.surfaceId === tile.surface,
    );
    const list = surface?.list;
    const parameters = new URLSearchParams({ surface: tile.surface });
    if (tile.view) parameters.set('view', tile.view);
    let count: number | null = null;
    const source = sourceOfList(view, list);
    let preview: LauncherTile['preview'];
    let note: string | undefined;
    if (surface && list) {
      try {
        const binding = readCompiledSurfaceDataBinding(view, surface);
        const scope = binding.query.legalEntityScope?.operand.parameterId;
        if (scope && company) parameters.set(scope, company);
        if (!scope || company) {
          const state = readDeclaredListState(
            list,
            new URL(`http://launcher.local/?${parameters.toString()}`),
          );
          const withoutLabels = await withheldListNames(
            view,
            queryGateway,
            list,
            scope && company ? [company] : [],
          );
          const narrowedByName = needsWithheldName(
            list,
            state,
            state.viewId,
            withoutLabels,
            false,
          );
          if (narrowedByName && omitIneligible) continue;
          const listArguments = declaredListArguments(list, state, {
            mode: 'count',
            withoutLabels,
            now,
            queryId: binding.query.queryId,
            scopeArguments: scope ? { [scope]: company } : {},
            viewId: state.viewId,
          });
          const eligible = await countEligible(
            view,
            queryGateway,
            surface,
            [binding.query.queryId, ...namedQueries(listArguments)],
            scope ? company : null,
          );
          if (!eligible && omitIneligible) continue;
          if (eligible && (!counted || counted.has(tile.tileId))) {
            const coverage = await loadDeclaredListCounts(
              view,
              queryGateway,
              binding.query.queryId,
              listArguments,
            );
            count = coverage?.totalCount ?? null;
            note = notWhole(coverage);
          }
          if (eligible && includePreviews && tile.preview) {
            const pageOf = (record: SemanticRecordDto) => {
              const of = source ? standsForRecord(source, record) : null;
              const page = surfaces.find((candidate) =>
                source
                  ? candidate.surfaceRole === 'record' &&
                    candidate.lifecycle === 'active' &&
                    surfaceSourceEntityId(view, candidate) === of?.entityId
                  : candidate.surfaceId === tile.preview!.recordSurface,
              );
              return page
                ? { page, recordId: of?.recordId ?? record.recordId }
                : null;
            };
            preview = { list, viewId: state.viewId, rows: null, withoutLabels };
            const result = requireSharedListResult(
              await queryGateway.invoke(view, {
                arguments: declaredListArguments(
                  { ...list, pageSize: 5 },
                  state,
                  {
                    mode: 'page',
                    withoutLabels,
                    now,
                    queryId: binding.query.queryId,
                    scopeArguments: scope ? { [scope]: company } : {},
                    viewId: state.viewId,
                  },
                ),
                queryId: binding.query.queryId,
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
              }),
            );
            // The first rows say by themselves that a part is missing.
            const { workedOut } = result.listCoverage!;
            note = workedOut && workedOutWords(workedOut);
            preview = {
              list,
              viewId: state.viewId,
              withoutLabels,
              ...(result.listCoverage.partly && { partly: true as const }),
              rows: engineRowsWritten(
                engineColumnsOf(view, list),
                result.records,
                result.listCoverage.on,
              ).map((record) => {
                const at = pageOf(record);
                if (!at) return { record, href: null };
                const parameters = new URLSearchParams({
                  surface: at.page.surfaceId,
                  record: at.recordId,
                });
                const targetParameter = companyParameterFor(view, at.page);
                if (targetParameter && company)
                  parameters.set(targetParameter, company);
                return { record, href: `/?${parameters}` };
              }),
            };
          }
        }
      } catch {
        // A failed preview keeps the count already read from the same queue.
        if (!preview) count = null;
      }
    }
    tiles.push(
      Object.freeze({
        tileId: tile.tileId,
        label: tile.label,
        description: tile.description,
        href: `/?${parameters.toString()}`,
        count,
        ...(preview ? { preview } : {}),
        ...(note && { note }),
        viewLabel:
          list?.views.find((candidate) => candidate.viewId === tile.view)
            ?.label ?? null,
      }),
    );
  }
  return Object.freeze(tiles);
}

/** Every query id a declared List request names (progress, supply). */
function namedQueries(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const item of value) namedQueries(item, found);
  else if (value && typeof value === 'object')
    for (const [key, item] of Object.entries(value))
      if (key === 'queryId' && typeof item === 'string') found.add(item);
      else namedQueries(item, found);
  return found;
}

/**
 * Whether current policy would let the principal read each named query in
 * the company, asked without reading or recording anything. A policy failure
 * is not eligibility: the tile is left out.
 */
async function countEligible(
  view: RuntimeViewContract.RequestRuntimeView,
  queryGateway: SemanticQueryGateway,
  surface: CompiledSurfaceDefinition,
  queryIds: readonly string[],
  company: string | null,
): Promise<boolean> {
  try {
    // SMART-LIST-1: rows an engine gives go by the engine's own rights.
    if (surface.list?.source)
      return await mayOpenList(view, queryGateway, surface, company);
    for (const queryId of new Set(queryIds))
      if (
        (await queryGateway.previewEligibility(view, queryId, company)) !==
        'eligible'
      )
        return false;
    return await mayReadFigures(view, queryGateway, surface, company);
  } catch {
    return false;
  }
}

/**
 * The record a scanned or typed code names: each declared target in turn
 * resolves the code through its own resolve query, in the page's company
 * where the query is scoped to one, and the first that matches exactly one
 * record by an identifier opens it on its record page. A name, or more than
 * one record, never opens anything. A target current policy withholds, or one
 * that cannot answer, is passed over without saying so -- a refusal would
 * tell a reader that a document it may not see exists.
 */
export async function resolveLauncherScan(
  view: RuntimeViewContract.RequestRuntimeView,
  launcher: SurfaceLauncher,
  surfaces: readonly CompiledSurfaceDefinition[],
  company: string | null,
  queryGateway: SemanticQueryGateway,
  code: string,
): Promise<
  { readonly location: string } | { readonly outcome: ScanOutcomeCode }
> {
  const text = code.trim();
  let notExact = false;
  if (text && text.length <= SCAN_CODE_MAXIMUM_LENGTH && launcher.scan)
    for (const target of launcher.scan.targets) {
      const definition = registeredSemanticQueryFromPinnedView(
        view,
        target.query,
      );
      const page = surfaces.find(
        (candidate) => candidate.surfaceId === target.surface,
      );
      if (!definition || definition.queryType !== 'resolve' || !page) continue;
      const scope = definition.legalEntityScope?.operand.parameterId;
      if (scope && !company) continue;
      let result;
      try {
        result = await queryGateway.invoke(view, {
          arguments: {
            includeArchived: false,
            limit: definition.maximumResultCount,
            text,
            ...(scope ? { [scope]: company } : {}),
          },
          queryId: target.query,
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        });
      } catch {
        continue;
      }
      const [record] = result.records;
      if (result.outcome === 'exact' && result.records.length === 1 && record) {
        const parameters = new URLSearchParams({
          surface: page.surfaceId,
          record: record.recordId,
        });
        const parameter = company ? companyParameterFor(view, page) : null;
        if (parameter && company) parameters.set(parameter, company);
        return { location: `/?${parameters.toString()}` };
      }
      if (result.records.length > 0) notExact = true;
    }
  return { outcome: notExact ? 'SCAN_NOT_EXACT' : 'SCAN_NO_MATCH' };
}

/** The one scan form on a launcher page; the primary action submits it. */
export function launcherScanFormId(surface: CompiledSurfaceDefinition): string {
  return `launcher-scan-${surface.surfaceId.replace(/[^a-z0-9]+/gu, '-')}`;
}

/** Whether a launcher declares its own primary action (its Open button). */
function declaresPrimaryAction(surface: CompiledSurfaceDefinition): boolean {
  const slots = surface.slots as CompiledSurfaceDefinition['slots'] | undefined;
  return (
    slots === undefined || slots.some((slot) => slot.slot === 'primaryAction')
  );
}

/** The first rows of the list a tile opens; a tile without them is its link. */
export function renderQueuePreview(
  tile: LauncherTile,
  present?: Parameters<typeof declaredCellText>[2],
  words: {
    readonly open: string;
    readonly none: string;
    readonly unavailable: string;
    /** On a phone each value stands beside its name. */
    readonly table?: 'review-pairs';
  } = {
    open: 'View queue',
    none: 'No work is waiting in this queue.',
    unavailable: 'Queue rows are unavailable. Open the queue to try again.',
  },
): string {
  if (!tile.preview)
    return `<section class="panel launcher-queue-preview" aria-label="${h(tile.label)}"><header class="panel__heading"><h2>${h(tile.label)}</h2><a href="${h(tile.href)}">${words.open}</a></header></section>`;
  const preview = tile.preview!;
  // RUNNING-CHARGE: a queue preview reads no charge, and no total.
  const columns = orderedColumns(preview.list, preview.viewId).filter(
    (column) => !column.total,
  );
  const body =
    preview.rows === null
      ? `<p role="status">${words.unavailable}</p>`
      : preview.rows.length === 0
        ? `<p>${words.none}</p>`
        : `<div class="data-table-wrap"><table${words.table ? ` class="${words.table}"` : ''}><thead><tr>${columns.map((column) => `<th scope="col">${h(column.label)}</th>`).join('')}</tr></thead><tbody>${preview.rows
            .map(
              ({ record, href }) =>
                `<tr data-record-id="${h(record.recordId)}">${columns
                  .map((column) => {
                    const value = h(
                      declaredCellText(
                        column,
                        record,
                        present,
                        preview.withoutLabels,
                      ) ?? '—',
                    );
                    return `<td data-column-label="${h(column.label)}">${column.role === 'title' && href ? `<a class="record-link" href="${h(href)}">${value}</a>` : value}</td>`;
                  })
                  .join('')}</tr>`,
            )
            .join('')}</tbody></table></div>`;
  return `<section class="panel launcher-queue-preview" aria-label="${h(tile.label)}"><header class="panel__heading"><h2>${h(tile.label)}</h2><a href="${h(tile.href)}">${words.open}</a></header>${preview.partly ? `<p role="status" data-list-partly>${NOT_ALL_SHOWN}.</p>` : ''}${tile.note ? `<p class="muted" role="status">${h(tile.note)}</p>` : ''}${body}</section>`;
}

/** The decision: one large tile per declared destination, with its count. */
export function renderLauncherTiles(
  surface: CompiledSurfaceDefinition,
  data: LauncherRenderData,
  present?: Parameters<typeof declaredCellText>[2],
): string {
  // Each tile shows its declared icon (LOOK-1 round 3), as its queue does.
  const icons = new Map<string, string | undefined>(
    (surface.launcher?.tiles ?? []).map((tile) => [
      String(tile.tileId),
      tile.icon,
    ]),
  );
  const previews = data.tiles
    .filter((tile) => tile.preview)
    .map((tile) => renderQueuePreview(tile, present))
    .join('');
  const starter = data.starter ? starterInvitePanel(data.starter) : '';
  // Every tile left out: the page says so instead of showing nothing.
  if (data.tiles.length === 0 && !data.metrics?.length)
    return `${starter}<p class="launcher-empty" role="status" data-launcher-nothing>Nothing here for your role yet. Use the menu.</p>`;
  return `${starter}<nav class="launcher-tiles" aria-label="${h(surface.label)}"><ul>${data.tiles
    .map(
      (tile) =>
        `<li><a class="launcher-tile" href="${h(tile.href)}" data-launcher-tile="${h(tile.tileId)}"><strong class="launcher-tile__label">${declaredIcon(icons.get(tile.tileId)) ? `<span class="nav-icon" aria-hidden="true">${declaredIcon(icons.get(tile.tileId))}</span>` : ''}${h(tile.label)}</strong>${tile.count === null ? '' : `<span class="launcher-tile__count" data-launcher-count>${String(tile.count)}</span>`}${tile.viewLabel ? `<span class="launcher-tile__view">${h(tile.viewLabel)}</span>` : ''}<span class="launcher-tile__description">${h(tile.description)}</span>${tile.note ? `<span class="launcher-tile__description">${h(tile.note)}</span>` : ''}</a></li>`,
    )
    .join('')}</ul></nav>${
    data.metrics?.length
      ? `<section aria-label="Metrics" class="launcher-tiles"><ul>${data.metrics
          .map(
            (card) =>
              `<li><a class="launcher-tile" href="${h(card.href)}" data-launcher-metric="${h(card.metricId)}"><strong class="launcher-tile__label">${h(card.label)}</strong><span class="launcher-tile__count">${h(card.value ?? 'Unavailable')}</span>${card.note ? `<span class="launcher-tile__description">${h(card.note)}</span>` : ''}</a></li>`,
          )
          .join('')}</ul></section>`
      : ''
  }${
    // A declared queue preview supplies the work under the tiles.
    // A launcher without one keeps its short starting instruction.
    declaresPrimaryAction(surface) || previews
      ? ''
      : '<p class="launcher-empty">Pick a queue to start, or search for any order, document or item above.</p>'
  }${previews}${data.digest ? renderLauncherDigest(data.digest) : ''}`;
}

/**
 * The scan box: one field, focused on arrival so a keyboard-wedge scanner
 * can type into it at once, submitted by Enter or the primary action as an
 * ordinary GET -- it works without script, and its answer is the record's own
 * page or this page again with the code kept and the reason it opened nothing.
 */
export function renderLauncherScan(
  surface: CompiledSurfaceDefinition,
  data: LauncherRenderData,
): string {
  const scan = surface.launcher?.scan;
  if (!scan) return '';
  const messageId = `${launcherScanFormId(surface)}-message`;
  const outcome = data.scan?.outcome;
  // A launcher that declares no primary action is searched from the top bar
  // (LOOK-1 round 3: Today): its scan box appears only to report what a
  // search opened nothing for.
  if (!outcome && !declaresPrimaryAction(surface)) return '';
  return `<section class="panel launcher-scan"><form id="${h(launcherScanFormId(surface))}" class="launcher-scan__form" method="get" action="/" role="search"><input type="hidden" name="surface" value="${h(surface.surfaceId)}">${data.scope ? `<input type="hidden" name="${h(data.scope.parameterId)}" value="${h(data.scope.value)}">` : ''}<label class="launcher-scan__field"><span>${h(scan.label)}</span><input name="scan" value="${h(data.scan?.code ?? '')}" data-scan-input="true" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" maxlength="${String(SCAN_CODE_MAXIMUM_LENGTH)}" required autofocus${outcome ? ` aria-invalid="true" aria-describedby="${h(messageId)}"` : ''}></label>${outcome ? `<div id="${h(messageId)}" class="launcher-scan__message" role="alert" ${messageAttributes({ code: outcome })}>${messageBody({ code: outcome }, scan.label, 'h2')}</div>` : ''}</form></section>`;
}

/** The sticky primary action: submits the scan box. */
export function renderLauncherAction(
  surface: CompiledSurfaceDefinition,
): string {
  const scan = surface.launcher?.scan;
  return scan
    ? `<div class="task-primary-action launcher-action"><button type="submit" form="${h(launcherScanFormId(surface))}">${h(scan.actionLabel)}</button></div>`
    : '';
}
