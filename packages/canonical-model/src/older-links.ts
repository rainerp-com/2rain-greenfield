/**
 * CHANGE-JOIN-1 (READ-CHANGE-MUST, must 1): a link that an older record is asked
 * for when somebody edits it. It is not chosen in the edit itself but by an
 * action of its own, “May be changed later”, so whoever is asked must have that
 * action, and wherever the record may be edited: else the record could not be
 * edited any more and nobody could do anything about it. Asked of the whole
 * design, whichever change came last.
 */
import { laterLinkOf, laterLinks } from './link-later.js';
import type { Asked } from './older-may-lack.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (design: unknown, table: string): readonly Row[] =>
  ((design as Row)[table] ?? []) as readonly Row[];
const target = (reference: unknown) =>
  String((reference as { targetId?: unknown } | undefined)?.targetId);

/** In words, with the link, or null. */
export function olderLinksProblem(
  design: unknown,
  nameOf: (relationId: string) => string,
): { readonly id: string; readonly message: string } | null {
  const asked = rows(design, 'relations').filter(
    (one) =>
      (one as Asked).olderMayLack === 'whenEdited' &&
      one.lifecycle !== 'retired',
  );
  if (!asked.length) return null;
  const later = laterLinks(design);
  const operations = rows(design, 'operations').filter(
    ({ lifecycle }) => lifecycle !== 'retired',
  );
  const keptFrom = (operationId: unknown) =>
    rows(design, 'operationRoleNarrowings')
      .filter((one) => one.operationId === operationId && one.own !== true)
      .map(({ roleKey }) => roleKey);
  for (const one of asked) {
    const id = String(one.relationId);
    const type = target(one.sourceEntity);
    const label = String(
      rows(design, 'entities').find(({ entityId }) => entityId === type)
        ?.label ?? type,
    );
    const no = (why: string, cure: string) => ({
      id,
      message: `“${nameOf(id)}” of ${label} cannot be asked of an older record when it is edited: ${why}. ${cure}, or ask it of new records only.`,
    });
    const set = later.find(({ relationId }) => relationId === id);
    if (!set)
      return no(
        'it cannot be chosen on a saved record, so that record could not be edited any more',
        'Say first that it may be changed later, where it can',
      );
    const edits = operations.filter(({ effect }) => {
      const { kind, entity } = effect as Row;
      return kind === 'updateRecordEffect' && target(entity) === type;
    });
    const sets = operations.find(
      ({ operationId }) => operationId === set.operationId,
    )!;
    if (
      sets.precondition !== undefined &&
      edits.some(
        ({ precondition }) =>
          JSON.stringify(precondition) !== JSON.stringify(sets.precondition),
      )
    )
      return no(
        'it may be changed later in some stages only, and the record may be edited in others',
        'Let it be changed wherever the record may be edited',
      );
    const without = keptFrom(set.operationId);
    if (
      without.some((role) =>
        edits.some(({ operationId }) => !keptFrom(operationId).includes(role)),
      )
    )
      return no(
        'a role that may edit the record may not choose it',
        'Let every role that edits the record change it',
      );
    if (laterLinkOf(design, id).asks.length)
      return no(
        'once the record is billed, booked, sent or the like it is not chosen any more, and the record could not be edited either',
        'Leave it free',
      );
  }
  return null;
}
