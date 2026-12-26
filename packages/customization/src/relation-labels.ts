/**
 * CUSTOMIZE-FORMS-1: the label a person gave each link, read from the
 * release's own pages (a link's label lives on the list column and form
 * field that show it, not on the relation). A link no page shows falls back
 * to its target record type's label.
 */
import { isParsedPackage } from '@north-star/canonical-model';

type Row = Record<string, unknown>;
type Labels = (relationId: string) => string;

/** APP-SIZE-1: every form asks, and the answer walks every page: once for a
 * parsed release, which never changes; each time for any other design. */
const known = new WeakMap<object, Labels>();

export function relationLabels(source: unknown): Labels {
  if (typeof source !== 'object' || source === null || !isParsedPackage(source))
    return readLabels(source);
  let labels = known.get(source);
  if (!labels) known.set(source, (labels = readLabels(source)));
  return labels;
}

function readLabels(source: unknown): Labels {
  const root = (source ?? {}) as Row;
  const relations = Array.isArray(root.relations)
    ? (root.relations as Row[])
    : [];
  const entities = Array.isArray(root.entities) ? (root.entities as Row[]) : [];
  const ids = new Set(relations.map((r) => String(r.relationId)));
  const found = new Map<string, string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const row = node as Row;
    // The list and related-record panels can fill up before a document's
    // last customer link. The editor retains all header link labels.
    if (Array.isArray(row.headerRelations)) {
      for (const header of row.headerRelations as Row[]) {
        if (
          header &&
          typeof header.fieldId === 'string' &&
          typeof header.label === 'string' &&
          ids.has(header.fieldId)
        ) {
          found.set(header.fieldId, header.label);
        }
      }
    }
    if (
      typeof row.field === 'string' &&
      typeof row.label === 'string' &&
      ids.has(row.field) &&
      !found.has(row.field)
    )
      found.set(row.field, row.label);
    for (const value of Object.values(row)) walk(value);
  };
  walk(root.surfaces);
  return (relationId) => {
    const known = found.get(relationId);
    if (known) return known;
    const relation = relations.find((r) => r.relationId === relationId);
    const target = (relation?.targetEntity as Row | undefined)?.targetId;
    return String(
      entities.find((e) => e.entityId === target)?.label ?? relationId,
    );
  };
}
