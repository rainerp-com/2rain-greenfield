import type { PopupRevision } from '../../../canonical-model/src/popup-actions.js';
import {
  placedInOrder,
  placedThingsOf,
} from '../../../canonical-model/src/placed-things.js';
import {
  enginePartPlan,
  withPartAway,
  type EnginePartWrites,
} from '../engine-part-plan.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

type Patch = Extract<SingleCustomizationPatch, { kind: 'declareEnginePart' }>;

/** BOOKS-PARTS-1: a part of an engine on a page of a company, or off it. It is
 * copied from what the change says it does; a change that is only being drafted
 * says nothing yet, and what it would do is worked out. No permission, no action
 * and no stored value is written, and nothing posted changes. */
export function applyEnginePart(authored: Json, patch: Patch): Outcome | null {
  let writes = patch.writes as EnginePartWrites | undefined;
  if (!writes) {
    const plan = enginePartPlan(authored, patch);
    if (typeof plan === 'string')
      return refusal('CUSTOMIZE_ENGINE_PART_INVALID', plan);
    writes = plan;
  }
  const surfaces = list(authored, 'surfaces');
  for (const button of writes.buttons) {
    const surface = surfaces.find(
      ({ surfaceId, lifecycle }) =>
        surfaceId === button.surface && lifecycle !== 'retired',
    );
    // A page that a later version does not have takes no button.
    if (!surface) continue;
    const there = (surface.popupActions ?? []) as readonly PopupRevision[];
    surface.popupActions = there.some(
      ({ actionId }) => actionId === button.actionId,
    )
      ? there.map((one) => (one.actionId === button.actionId ? button : one))
      : button.status === 'active'
        ? [...there, button]
        : there;
  }
  for (const surface of surfaces)
    if (writes.lists.includes(String(surface.surfaceId)))
      surface.lifecycle = patch.show ? 'active' : 'retired';
  const placed = placedThingsOf(authored);
  if (placed)
    authored.placedThings = placedInOrder(
      patch.show
        ? [...placed, ...writes.things]
        : placed.filter((one) => !writes.things.includes(one)),
    );
  if (writes.away || writes.back) {
    const { partsAway } = withPartAway(authored, {
      partId: patch.part,
      ...(writes.away && { away: writes.away }),
    });
    if (partsAway) authored.partsAway = partsAway;
    else delete authored.partsAway;
  }
  return null;
}
