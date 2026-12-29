/**
 * START-1: what a clock of a company starts. The clock itself is a row of the
 * shared schedule store (`schedules.ts`): when, whose, late or left out. Its
 * payload names WHAT is started by a kind and an ID, so the store, the form and
 * the once-only key are the same for whatever is started one day; the schedule
 * kind is `start.` and that kind. Only a workflow is built. The same payload has
 * the place for a signal that WAKES something that already waits (`wakes`).
 */
import type { SurfaceList } from './schemas.js';
import { isViewerOperand } from './surface-presentation-schema.js';

export const CLOCK_STARTS_WORKFLOW = 'start.workflow';

/** When the last one still runs as the next is due. */
export const CLOCK_OVERLAPS = ['skip', 'wait', 'beside'] as const;
export type ClockOverlap = (typeof CLOCK_OVERLAPS)[number];
export interface ClockPayload {
  readonly starts: { readonly kind: string; readonly id: string };
  readonly overlap: ClockOverlap;
  /** "Start now": one start, of a person's press, that is no clock. */
  readonly press?: true;
  /** Whose clock it is: the store says it when the time has come. */
  readonly owner?: string;
}
export function clockPayload(value: unknown): ClockPayload | null {
  const { starts, overlap, press, owner } = (value ??
    {}) as Partial<ClockPayload>;
  return typeof starts?.kind === 'string' &&
    typeof starts.id === 'string' &&
    CLOCK_OVERLAPS.includes(overlap as ClockOverlap)
    ? {
        starts,
        overlap: overlap!,
        ...(press === true && { press }),
        ...(typeof owner === 'string' && { owner }),
      }
    : null;
}

/**
 * What is handed over at a start, the same for every kind. `occurrenceId` is one
 * for each clock, day and record, however often the start is tried: one start for
 * each. Whose rights hold is the starter's own question; `ownerId` says whose
 * clock it is.
 */
export interface ClockSignal {
  readonly occurrenceId: string;
  readonly clockId: string;
  readonly day: string;
  readonly plannedAt: string;
  readonly late: boolean;
  readonly companyId: string;
  readonly ownerId: string;
  /** For "it did not happen": the record that was found. */
  readonly record?: {
    readonly recordTypeId: string;
    readonly recordId: string;
  };
}

type Row = Readonly<Record<string, unknown>>;
export type ClockView = SurfaceList['views'][number];
const rows = (revision: unknown, key: string): readonly Row[] => {
  const found = (revision as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as readonly Row[]) : [];
};
const target = (value: unknown) =>
  (value as { readonly targetId?: string } | undefined)?.targetId;

/** The saved view a clock looks for records with, and the list it is asked by:
 * in a design, or in a release as it is served. */
export function clockView(
  revision: unknown,
  recordTypeId: string,
  viewId: string,
): {
  readonly surfaceId: string;
  readonly queryId: string;
  readonly list: SurfaceList;
  readonly view: ClockView;
} | null {
  for (const surface of rows(revision, 'surfaces')) {
    const list = surface.list as SurfaceList | undefined;
    const view = list?.views.find((one) => one.viewId === viewId);
    if (!list || !view || list.source || surface.lifecycle === 'retired')
      continue;
    // As it is served, and as it is written.
    const queryId =
      typeof surface.dataSourceQueryId === 'string'
        ? surface.dataSourceQueryId
        : target(surface.dataSource);
    const query = rows(revision, 'queries').find(
      (one) => one.queryId === queryId && one.lifecycle !== 'retired',
    );
    const of = query?.sourceEntityId ?? target(query?.sourceEntity);
    if (queryId && of === recordTypeId)
      return { surfaceId: String(surface.surfaceId), queryId, list, view };
  }
  return null;
}

/** A saved view a clock may look with, for whoever drafts a workflow. */
export interface ClockViewTarget {
  readonly recordTypeId: string;
  readonly viewId: string;
  readonly label: string;
}
/** Every such view of a design that keeps to something. */
export const clockViewTargets = (
  revision: unknown,
): readonly ClockViewTarget[] =>
  rows(revision, 'surfaces').flatMap((surface) => {
    const { views = [] } = (surface.list ?? {}) as Partial<SurfaceList>;
    const queryId = target(surface.dataSource);
    const recordTypeId = target(
      rows(revision, 'queries').find((one) => one.queryId === queryId)
        ?.sourceEntity,
    );
    return views.flatMap((view) =>
      recordTypeId &&
      (view.conditions || view.filters.length || view.linked?.length) &&
      !clockViewProblem(view) &&
      clockView(revision, recordTypeId, view.viewId)
        ? [{ recordTypeId, viewId: view.viewId, label: view.label }]
        : [],
    );
  });

/** Why a clock cannot look with this view, or null. */
export const clockViewProblem = (view: ClockView): string | null =>
  view.filters.some(({ value }) => isViewerOperand(value))
    ? 'Workflow clock names a view that depends on who looks, and nobody looks then.'
    : null;
