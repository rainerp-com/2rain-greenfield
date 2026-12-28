import { canonicalize } from '../../canonical-model/src/index.js';
import { withEngineButtons } from './engine-button-draft.js';
import {
  pinCompiledPostings,
  type CustomizationPatch,
  type SingleCustomizationPatch,
} from './patch.js';
import { recordedChange } from './recorded-change.js';

/**
 * SIGNIN-KINDS-1 (S2): a stored change as its author sent it, for the staff
 * worker's second look. Recording adds IDs the server derives from the member
 * itself; without them the change can be admitted again as a fresh draft, and
 * recorded again. Only equal bytes are then the change that was drafted: an ID
 * somebody wrote by hand comes back different.
 */
const WITH_SERVER_IDS: ReadonlySet<string> = new Set([
  'bindRatePlan',
  'declareDocumentGeneration',
  'declareLineFill',
  'declareLineStock',
]);

/** Undefined for a set that carries a sharing choice or its report: those are
 * made by the sharing check against a chosen record type, not by this rebuild. */
export function authoredFromStored(
  stored: CustomizationPatch,
): CustomizationPatch | undefined {
  const authored = <T extends SingleCustomizationPatch>(member: T): T => {
    if (!WITH_SERVER_IDS.has(member.kind)) return member;
    const rest = { ...member } as T & { ids?: unknown };
    delete rest.ids;
    return rest;
  };
  if (stored.kind !== 'changeSet') return authored(stored);
  if (stored.reuse || stored.reuseReport) return undefined;
  return { ...stored, patches: stored.patches.map(authored) };
}

/** Whether the change, admitted once more and recorded as a draft is recorded,
 * is byte for byte the stored one. */
export function recordsAsStored(
  admitted: CustomizationPatch,
  stored: CustomizationPatch,
  parent: Parameters<typeof recordedChange>[1],
  candidate: Parameters<typeof pinCompiledPostings>[1],
): boolean {
  const pinned = pinCompiledPostings(
    recordedChange(admitted, parent),
    candidate,
  );
  // BUTTON-ACTS-1: the buttons its engines bring are the platform's to write.
  const again =
    pinned && parent ? withEngineButtons(pinned, parent, candidate) : pinned;
  return again !== null && canonicalize(again) === canonicalize(stored);
}
