import { CanonicalModelError, diagnostic } from './diagnostics.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import { z } from 'zod';

export const SUBTREE_FIGURES_QUERY_READER = 10;

export function subtreeFiguresSchema(id: z.ZodType<string>) {
  return z.strictObject({
    queryId: id,
    labelFieldId: id,
    relationId: id,
    unitFieldId: id,
    label: z.string().min(1).max(120),
    sources: z
      .array(
        z.strictObject({
          queryId: id,
          nodeFieldId: id,
          unitFieldId: id,
          related: z
            .strictObject({
              queryId: id,
              unitFieldId: id,
              emptyWhen: z
                .strictObject({ fieldId: id, optionId: id })
                .optional(),
            })
            .optional(),
        }),
      )
      .min(1)
      .max(16),
  });
}

export type SubtreeFigures = z.infer<ReturnType<typeof subtreeFiguresSchema>>;
export function declaresSubtreeFigures(model: unknown): boolean {
  return (
    typeof model === 'object' &&
    model !== null &&
    'queries' in model &&
    Array.isArray(model.queries) &&
    model.queries.some(
      (q: unknown) =>
        typeof q === 'object' && q !== null && 'subtreeFigures' in q,
    )
  );
}

export function validateSubtreeFigures(
  model: VersionedNormalizedApplicationPackage,
): void {
  if (!declaresSubtreeFigures(model)) return;
  const refuse = (id: string): never => {
    throw new CanonicalModelError([
      diagnostic(
        'CANON_SCHEMA_INVALID',
        '$.queries.subtreeFigures',
        'A subtree requires selected dimensions, an independent self-reference and company-scoped facts.',
        'bind each dimension to a direct list selecting its stored field',
        id,
      ),
    ]);
  };
  for (const q of model.queries) {
    if (!('subtreeFigures' in q) || !q.subtreeFigures) continue;
    const tree = q.subtreeFigures;
    const query = (id: string) =>
      model.queries.find((dep) => dep.queryId === id);
    const requireScopedList = (id: string, fields: string[]) => {
      const dep = query(id);
      if (
        !dep ||
        dep.queryType !== 'list' ||
        dep.tier !== 'q0' ||
        dep.lifecycle !== 'active' ||
        !(
          'legalEntityScope' in dep &&
          dep.legalEntityScope?.cardinality === 'exactlyOne'
        ) ||
        !fields.every(
          (field) =>
            dep.selections.some((s) => s.field.targetId === field) &&
            model.fields.some(
              (f) =>
                f.fieldId === field &&
                f.entity.targetId === dep.sourceEntity.targetId &&
                f.fieldType.kind === 'textFieldType',
            ),
        )
      )
        return refuse(id);
      return dep;
    };
    requireScopedList(q.queryId, [tree.unitFieldId]);
    requireScopedList(tree.queryId, [tree.labelFieldId]);
    const node = query(tree.queryId);
    const edge = model.relations.find((r) => r.relationId === tree.relationId);
    if (
      !edge?.acyclic ||
      edge.sourceEntity.targetId !== node?.sourceEntity.targetId ||
      new Set(tree.sources.map((s) => s.queryId)).size !== tree.sources.length
    )
      refuse(q.queryId);
    for (const s of tree.sources) {
      const rows = requireScopedList(s.queryId, [s.nodeFieldId, s.unitFieldId]);
      if (s.related) {
        requireScopedList(s.related.queryId, [s.related.unitFieldId]);
        const empty = s.related.emptyWhen;
        if (empty) {
          const field = model.fields.find(
            (f) =>
              f.fieldId === empty.fieldId &&
              f.entity.targetId === rows.sourceEntity.targetId,
          );
          if (
            !rows.selections.some(
              (selection) => selection.field.targetId === empty.fieldId,
            ) ||
            field?.fieldType.kind !== 'enumFieldType' ||
            !field.fieldType.options.some((o) => o.optionId === empty.optionId)
          )
            refuse(empty.fieldId);
        }
      }
    }
  }
}
