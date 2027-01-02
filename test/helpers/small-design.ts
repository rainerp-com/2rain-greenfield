/**
 * CHANGE-1: our own design with nothing left in it but the company itself and
 * what people sign in with, for tests that make hundreds of designs. It names
 * no other record type of ours: a row goes with whatever it names that went.
 */
import { firstPartyAuthored } from './customization-fixture.js';
import type { Json } from './record-follows-fixture.js';

export function smallDesign(keep: readonly string[] = ['legal_entity']): Json {
  const design = structuredClone(firstPartyAuthored) as Json;
  const rows = (table: string) => (design[table] ?? []) as Json[];
  const idOf = (row: Json) => {
    const key = Object.keys(row).find(
      (one) => /^(?:id|\w+Id)$/u.test(one) && typeof row[one] === 'string',
    );
    return key && String(row[key]);
  };
  const stays = (id: unknown) =>
    keep.some((name) => String(id).endsWith(`:entity.${name}`));
  let gone = new Set(
    rows('entities').flatMap(({ entityId }) =>
      stays(entityId) ? [] : [String(entityId)],
    ),
  );
  while (gone.size) {
    const next = new Set<string>();
    for (const [table, all] of Object.entries(design)) {
      if (!Array.isArray(all)) continue;
      design[table] = (all as Json[]).filter((row) => {
        const id = idOf(row);
        const text = JSON.stringify(row);
        const out =
          (id !== undefined && gone.has(id)) ||
          (text.match(/"[a-z][\w.-]*:[\w./:-]+"/gu) ?? []).some((one) =>
            gone.has(one.slice(1, -1)),
          );
        // A role of ours keeps its name, and not the rights that went.
        if (out && table === 'staffRoles') {
          if (Array.isArray(row.applicationPermissions))
            row.applicationPermissions = row.applicationPermissions.filter(
              (one) => !gone.has(String(one)),
            );
          return true;
        }
        if (out && id !== undefined) next.add(id);
        return !out;
      });
    }
    for (const id of gone) next.delete(id);
    gone = next;
  }
  for (const [table, all] of Object.entries(design))
    if (Array.isArray(all) && !all.length && !NEEDED.has(table))
      delete design[table];
  return design;
}
const NEEDED = new Set([
  'assertions',
  'capabilityRequirements',
  'entities',
  'fields',
  'impactAnalyses',
  'modules',
  'operations',
  'permissions',
  'queries',
  'relations',
  'stateMachines',
  'storageMappings',
  'surfaces',
]);
