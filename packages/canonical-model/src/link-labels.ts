import { rows, target, type Json } from './record-fact.js';

/** The name a person gave a link stands on the pages that show it; a link no
 * page names is called by what it leads to. */
export function linkLabels(def: unknown): (relation: Json) => string {
  const known = new Map<string, string>();
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    const row = node as Json;
    const at = row.field ?? row.fieldId;
    if (
      typeof at === 'string' &&
      at.includes(':relation.') &&
      typeof row.label === 'string' &&
      !known.has(at)
    )
      known.set(at, row.label);
    Object.values(row).forEach(walk);
  };
  walk(rows(def, 'surfaces'));
  return (relation) =>
    known.get(String(relation.relationId)) ??
    String(
      rows(def, 'entities').find(
        (e) => e.entityId === target(relation.targetEntity),
      )?.label ?? relation.relationId,
    );
}
