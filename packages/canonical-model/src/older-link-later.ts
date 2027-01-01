/**
 * CHANGE-MUST: an older record is asked for a link when it is edited only where
 * somebody can choose that link on a saved record. Else nobody could give it,
 * and the record could not be edited any more. In a file of its own: what may be
 * changed later is worked out of much of the design, and the design's own
 * schema needs the mark.
 */
import { laterLinks } from './link-later.js';
import type { Asked } from './older-may-lack.js';

export const LINK_NOT_ASKED_LATER =
  'An older record can be asked for a link when it is edited only where that link may be changed on a saved record. Say first that it may be changed later, or ask only new records for it.';

export function olderLinkProblem(
  revision: unknown,
): { readonly id: string; readonly message: string } | null {
  const { relations = [] } = revision as {
    readonly relations?: readonly (Asked & Record<string, unknown>)[];
  };
  const asked = relations.filter(
    ({ lifecycle, olderMayLack }) =>
      olderMayLack === 'whenEdited' && lifecycle !== 'retired',
  );
  if (!asked.length) return null;
  const later = new Set(
    laterLinks(revision).map(({ relationId }) => relationId),
  );
  const stuck = asked.find((one) => !later.has(String(one.relationId)));
  return stuck
    ? { id: String(stuck.relationId), message: LINK_NOT_ASKED_LATER }
    : null;
}
