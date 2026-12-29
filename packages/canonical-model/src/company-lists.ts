/**
 * FIRST-PAGE-1: the list a type is opened by and what one record of it is
 * called, as every engine that declares rows of a company's own types asks.
 * It stands apart from any engine, so that a fact may ask it too.
 */
import { sourceTitleFieldId } from './due-again-title.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

/** The company's own list of a type that is not a line, or undefined. */
export function companyListOf(
  def: unknown,
  entityId: string,
  /** Lines too, and the types we brought: neither says that it belongs to a
   * company, but its own list is asked for exactly one. */
  every = false,
): string | undefined {
  const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
  const line = rows(def, 'relations').some(
    (r) =>
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      ref(r.sourceEntity) === entityId,
  );
  if (
    !active(entity) ||
    (every
      ? !['entityOwned', undefined].includes(
          entity.companyOwnership as string | undefined,
        )
      : entity.companyOwnership !== 'entityOwned' || line)
  )
    return undefined;
  const lists = rows(def, 'queries').filter(
    (q) =>
      active(q) &&
      q.queryType === 'list' &&
      q.tier === 'q0' &&
      !q.readModel &&
      ref(q.sourceEntity) === entityId &&
      (q.legalEntityScope as Row | undefined)?.cardinality === 'exactlyOne',
  );
  const own = entityId.replace(':entity.', ':query.') + '_list';
  // Another list of a type that does not say so may be of something else.
  const found =
    lists.find((q) => q.queryId === own) ??
    (entity.companyOwnership === undefined ? undefined : lists[0]);
  return found && String(found.queryId);
}

/** The title of the type's own list, then the text it is known by. */
export function titlesOf(
  def: unknown,
  entityId: string,
  listQueryId: string,
): readonly string[] {
  const fields = rows(def, 'fields');
  const list = rows(def, 'surfaces').find(
    (s) =>
      active(s) &&
      s.surfaceRole === 'list' &&
      ref(s.dataSource) === listQueryId &&
      s.list !== undefined,
  )?.list;
  const column = rows(list, 'columns').find((one) => one.role === 'title');
  const text = fields.find(
    (f) =>
      f.fieldId === column?.field &&
      active(f) &&
      ref(f.entity) === entityId &&
      (f.fieldType as Row | undefined)?.kind === 'textFieldType',
  );
  return [
    ...new Set(
      [text?.fieldId, sourceTitleFieldId(fields, entityId)].filter(
        (id): id is string => typeof id === 'string',
      ),
    ),
  ];
}
