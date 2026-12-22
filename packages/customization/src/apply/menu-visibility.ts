/**
 * MENU-VISIBILITY-1: hide lists from the menu, or bring them back, as one
 * ordinary reviewed Customize change. It writes `workspace.menuHidden` on the
 * chosen lists and nothing else; bringing a list back removes the key, so the
 * bytes are as before it was hidden. No permission, role, page, query or
 * record is touched: a hidden list still opens by its address for whoever may
 * read it.
 */
import {
  isMenuDestination,
  isMenuHidden,
  isMenuSurface,
  landingLauncherId,
} from '@north-star/canonical-model';
import { compareCodeUnits } from '../../../canonical-model/src/diagnostics.js';
import type { SingleCustomizationPatch } from '../patch.js';
import type {
  MenuListChoice,
  MenuVisibilityOffer,
} from '../change-kinds/save-menu-visibility.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

/** The sentence the form, the drafter and the review share. */
export const MENU_HIDING_SENTENCE =
  'Hiding only changes the menu. It does not restrict access: anyone who may read a hidden list can still open it by its address, and records, links, reports and imports work as before.';

type SaveMenuVisibility = Extract<
  SingleCustomizationPatch,
  { kind: 'saveMenuVisibility' }
>;

const refuse = (message: string) =>
  refusal('CUSTOMIZE_MENU_VISIBILITY_INVALID', message);

const live = (surface: Json) => surface.lifecycle !== 'retired';

/** A list or launcher the menu may name, with the workspace key to write. */
function destination(authored: Readonly<Json>, id: string): Json | undefined {
  return list(authored as Json, 'surfaces').find(
    (surface) =>
      surface.surfaceId === id &&
      live(surface) &&
      surface.workspace !== undefined &&
      isMenuDestination(surface),
  );
}

/**
 * `replayed` is a recorded change applied to another platform version: a list
 * that version no longer has, or already shows as chosen, needs nothing and
 * never blocks the update. The two rules that keep the application usable
 * (the opening page and one list stay) always hold.
 */
export function applyMenuVisibility(
  authored: Json,
  patch: SaveMenuVisibility,
  replayed: boolean,
): Outcome | null {
  const chosen = [...patch.hide, ...patch.show];
  if (chosen.length === 0)
    return refuse('Choose at least one list to hide or to show again.');
  if (new Set(chosen).size !== chosen.length)
    return refuse('Choose each list once, either to hide or to show again.');
  const landing = landingLauncherId(authored);
  for (const id of patch.hide) {
    const surface = destination(authored, id);
    if (!surface) {
      if (replayed) continue;
      return refuse(`“${id}” is not a list in the menu.`);
    }
    if (isMenuHidden(surface) && !replayed)
      return refuse(
        `“${String(surface.label)}” is already hidden from the menu.`,
      );
    (surface.workspace as Json).menuHidden = true;
  }
  for (const id of patch.show) {
    const surface = destination(authored, id);
    if (!surface) {
      if (replayed) continue;
      return refuse(`“${id}” is not a list in the menu.`);
    }
    if (!isMenuHidden(surface) && !replayed)
      return refuse(`“${String(surface.label)}” is already in the menu.`);
    delete (surface.workspace as Json).menuHidden;
  }
  // Hiding the opening page, or so many lists that another launcher would
  // open first, is one question: does the application still open there?
  if (landingLauncherId(authored) !== landing) {
    const opening = list(authored, 'surfaces').find(
      (surface) => surface.surfaceId === landing,
    );
    return refuse(
      `“${String(opening?.label ?? 'The opening page')}” is where the application opens, so it stays in the menu.`,
    );
  }
  if (
    !list(authored, 'surfaces').some(
      (surface) =>
        live(surface) &&
        surface.surfaceRole === 'list' &&
        isMenuSurface(surface),
    )
  )
    return refuse('At least one list stays in the menu.');
  return null;
}

/** Every queue that opens each list, by the label a person reads. */
function queuesByList(surfaces: readonly Json[]): Map<string, string[]> {
  const queues = new Map<string, string[]>();
  for (const surface of surfaces) {
    const launcher = surface.launcher as
      { tiles?: readonly Json[] } | undefined;
    if (!live(surface)) continue;
    for (const tile of launcher?.tiles ?? []) {
      const id = String(tile.surface);
      queues.set(id, [
        ...(queues.get(id) ?? []),
        `${String(tile.label)} (${String(surface.label)})`,
      ]);
    }
  }
  return queues;
}

/** The lists the menu names now and the ones hidden from it, as choices. */
export function menuVisibilityOffers(
  definition: Readonly<Json>,
): MenuVisibilityOffer[] {
  const surfaces = list(definition as Json, 'surfaces');
  const landing = landingLauncherId(definition);
  const queues = queuesByList(surfaces);
  const modules = new Map(
    list(definition as Json, 'modules').map((module) => [
      String(module.moduleId),
      String(module.label),
    ]),
  );
  const choice = (surface: Json): MenuListChoice => {
    const id = String(surface.surfaceId);
    const workspace = surface.workspace as Json;
    const group = modules.get(
      String(
        workspace.navigationModuleId ??
          (surface.module as Json | undefined)?.targetId,
      ),
    );
    return {
      surfaceId: id,
      label: String(surface.label),
      ...(group !== undefined && { group }),
      queues: queues.get(id) ?? [],
    };
  };
  const choices = (hidden: boolean) =>
    surfaces
      .filter(
        (surface) =>
          live(surface) &&
          surface.workspace !== undefined &&
          isMenuDestination(surface) &&
          isMenuHidden(surface) === hidden &&
          surface.surfaceId !== landing,
      )
      .map(choice)
      .sort(
        (a, b) =>
          compareCodeUnits(a.label, b.label) ||
          compareCodeUnits(a.surfaceId, b.surfaceId),
      );
  const offer = { shown: choices(false), hidden: choices(true) };
  return offer.shown.length + offer.hidden.length > 0 ? [offer] : [];
}

/** What a person chose, as the one change both channels record. */
export type MenuVisibilityComposition =
  | {
      readonly status: 'proposed';
      readonly change: {
        readonly kind: 'saveMenuVisibility';
        readonly hide: readonly string[];
        readonly show: readonly string[];
      };
      readonly hide: readonly MenuListChoice[];
      readonly show: readonly MenuListChoice[];
    }
  | { readonly status: 'refused'; readonly message: string };

/** Rebuild the change from a live definition and a choice of listed lists. */
export function composeMenuVisibility(
  definition: Readonly<Json>,
  request: {
    readonly hide: readonly string[];
    readonly show: readonly string[];
  },
): MenuVisibilityComposition {
  const change = {
    kind: 'saveMenuVisibility' as const,
    hide: [...request.hide].sort(compareCodeUnits),
    show: [...request.show].sort(compareCodeUnits),
  };
  const refused = applyMenuVisibility(
    structuredClone(definition) as Json,
    change,
    false,
  );
  if (refused) return { status: 'refused', message: refused.message };
  const offer = menuVisibilityOffers(definition)[0]!;
  return {
    status: 'proposed',
    change,
    hide: offer.shown.filter((entry) => change.hide.includes(entry.surfaceId)),
    show: offer.hidden.filter((entry) => change.show.includes(entry.surfaceId)),
  };
}
