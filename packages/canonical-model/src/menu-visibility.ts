/**
 * MENU-VISIBILITY-1: which destinations the application's menu lists, decided
 * once. The compiler, the web runtime's manifest check, the web shell and the
 * grammar conformance check all ask here, so a hidden list cannot be in one
 * reading of the menu and out of another.
 *
 * `workspace.menuHidden` is an optional v6 key (ADR-0047 §7): present and true
 * while a list is hidden, absent otherwise, never false and never filled in by
 * normalization. It is placement only. Permissions, links, pickers, record
 * pages and reports never read it.
 */

import { compareCodeUnits } from './diagnostics.js';

/** A manifest that hides a list needs the reader that leaves it out. */
export const MENU_VISIBILITY_SURFACE_READER = 120;

/** What the rules read of a surface, authored, normalized or compiled. */
export interface MenuSurface {
  readonly surfaceId: string;
  readonly archetype?: unknown;
  readonly surfaceRole?: unknown;
  readonly lifecycle?: unknown;
  readonly workspace?: unknown;
  readonly launcher?: unknown;
  readonly module?: unknown;
}

const workspaceOf = (surface: object) =>
  (surface as { workspace?: unknown }).workspace as
    | {
        readonly membership?: unknown;
        readonly menuHidden?: unknown;
        readonly navigationModuleId?: unknown;
      }
    | null
    | undefined;

/** A surface the menu may list: a destination, hidden or not. */
export function isMenuDestination(surface: object): boolean {
  const workspace = workspaceOf(surface);
  if (workspace) return workspace.membership !== 'contextual';
  const { archetype, surfaceRole } = surface as MenuSurface;
  return (
    surfaceRole === 'list' ||
    ((surfaceRole === undefined || surfaceRole === null) &&
      (archetype === 'list' || archetype === 'home' || archetype === 'task'))
  );
}

/** Whether a reviewed change took this destination out of the menu. */
export function isMenuHidden(surface: object): boolean {
  return workspaceOf(surface)?.menuHidden === true;
}

/** The one menu rule: a destination that is not hidden. */
export function isMenuSurface(surface: object): boolean {
  return isMenuDestination(surface) && !isMenuHidden(surface);
}

/**
 * The launcher the application opens on (Today): the first launcher in menu
 * order, as the runtime's landing rule reads it. An authored definition may
 * list its members in any order, so both are put in the order normalization
 * gives them: surfaces by ID, modules by order key and ID.
 */
export function landingLauncherId(
  definition: Readonly<Record<string, unknown>>,
  flatMenuLimit = 5,
): string | null {
  const surfaces = [...((definition.surfaces ?? []) as readonly MenuSurface[])]
    .filter(
      (surface) =>
        (surface.lifecycle ?? 'active') === 'active' && isMenuSurface(surface),
    )
    .sort((a, b) => compareCodeUnits(a.surfaceId, b.surfaceId));
  const groupOf = (surface: MenuSurface) =>
    String(
      workspaceOf(surface)?.navigationModuleId ??
        (surface.module as { targetId?: unknown } | undefined)?.targetId,
    );
  // With few destinations the menu is a flat list in surface order; with more
  // it is grouped, in module order.
  const ordered =
    surfaces.length <= flatMenuLimit
      ? surfaces
      : [
          ...((definition.modules ?? []) as readonly {
            readonly moduleId: string;
            readonly orderKey?: number;
          }[]),
        ]
          .sort(
            (a, b) =>
              (a.orderKey ?? 0) - (b.orderKey ?? 0) ||
              compareCodeUnits(a.moduleId, b.moduleId),
          )
          .flatMap((module) =>
            surfaces.filter((surface) => groupOf(surface) === module.moduleId),
          );
  const landing = ordered.find((surface) => surface.launcher);
  return landing ? landing.surfaceId : null;
}
