/**
 * REPORT-TWO-1: the fields a record of a type is called by, out of a design: the
 * keys of its one search, as `recordLabelFields` reads them out of a release.
 * Who may not see one of them may not be told what the record is called.
 */
import { active, rows, target } from './record-fact.js';

export interface NameFields {
  readonly name?: string;
  readonly code?: string;
}
export function nameFieldsOf(
  definition: unknown,
  entityId: string,
): NameFields {
  const searches = rows(definition, 'queries').filter(
    (q) =>
      active(q) &&
      q.queryType === 'resolve' &&
      target(q.sourceEntity) === entityId,
  );
  const keys =
    searches.length === 1 ? rows(searches[0], 'resolveMatchKeys') : [];
  const first = (authority: string) => {
    const [key] = keys
      .filter((one) => one.authority === authority)
      .toSorted((a, b) => Number(a.orderKey) - Number(b.orderKey));
    return key && String(target(key.field));
  };
  const [name, code] = [first('advisory'), first('identifier')];
  return { ...(name && { name }), ...(code && { code }) };
}
