import {
  outsideFieldParts,
  outsideLinesPart,
  outsideTypes,
  outsideViewsOf,
  type OutsideView,
} from '../../canonical-model/src/outside-view.js';

/** OUTSIDE-1: what the approver reads about it. Every field is named. */
export function outsideViewSentences(from: unknown, to: unknown): string[] {
  const words = (def: unknown, one: OutsideView) => {
    const type = outsideTypes(def).find((t) => t.entityId === one.entityId);
    const name = (
      of: 'fields' | 'pictures' | 'stages' | 'owners' | 'yes',
      id: string,
    ) => type?.[of].find((c) => c.id === id)?.label ?? id;
    const { audience, only, stateIds } = one;
    const lines = outsideLinesPart(one);
    const table = type?.lines.find((l) => l.relationId === lines?.relationId);
    const who =
      audience.kind === 'everyone'
        ? 'everyone, also people nobody knows'
        : `the customer it belongs to, by its link “${name('owners', audience.relationId)}”`;
    return [
      `“${one.title}” may show ${type?.label ?? one.entityId} outside the company to ${who}`,
      `: ${outsideFieldParts(one)
        .map(({ kind, fieldId }) =>
          kind === 'picture'
            ? `the picture “${name('pictures', fieldId)}”`
            : name('fields', fieldId),
        )
        .join(', ')}`,
      lines
        ? `; of its lines “${table?.label ?? lines.relationId}”: ${lines.fieldIds.map((id) => table?.fields.find((f) => f.id === id)?.label ?? id).join(', ')}`
        : '',
      stateIds
        ? `; only in the stages ${stateIds.map((id) => name('stages', id)).join(', ')}`
        : '',
      only
        ? `; only records that say yes in “${name('yes', only.fieldId)}”`
        : '',
      '.',
    ].join('');
  };
  const of = (def: unknown) =>
    new Map(outsideViewsOf(def).map((one) => [one.viewId, one]));
  const before = of(from);
  const after = of(to);
  const out: string[] = [];
  for (const [id, one] of after) {
    const old = before.get(id);
    const [is, was] = [words(to, one), old && words(from, old)];
    if (is !== was) out.push(was ? `${is} Before: ${was}` : is);
  }
  if (out.length)
    out.push(
      'Read every name: the application cannot know that a field you made is a cost or a note, or what a picture shows. This is only the choice. No site or portal opens by it, nobody gets a right and nothing is sent.',
    );
  for (const [id, one] of before)
    if (!after.has(id))
      out.push(`“${one.title}” is not shown outside the company any more.`);
  return out;
}
