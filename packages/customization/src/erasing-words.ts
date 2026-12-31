import {
  erasingAfterLabel,
  erasingPartLabel,
  erasingsOf,
  erasingStagesLabel,
  type Erasing,
} from '../../canonical-model/src/erasing.js';

/** OUTSIDE-1, E: what the approver reads about how long something is kept. */
export function erasingSentences(from: unknown, to: unknown): string[] {
  const words = (def: unknown, one: Erasing) => {
    const label = (part: Erasing['parts'][number]) =>
      erasingPartLabel(def, one.entityId, part) +
      (part.kind === 'files'
        ? part.noProof
          ? ' (no proof for the books, so also after a bill was issued)'
          : ' (stays for good once a bill was issued)'
        : '');
    const type = (
      (def as { entities?: readonly { entityId: string; label: string }[] })
        .entities ?? []
    ).find(({ entityId }) => entityId === one.entityId)?.label;
    return `The rule “${one.title}” for ${type ?? one.entityId}: ${String(one.days)} days after ${erasingAfterLabel(def, one)} these are due to go: ${one.parts.map(label).join(', ')}. ${one.stages ? `${one.stages.kind === 'every' ? 'It goes in every stage' : `Only in the stages ${erasingStagesLabel(def, one)}`}.` : 'It has no stages.'}${one.atLeast === undefined ? '' : ` A record is kept at least ${String(one.atLeast)} days after its last change.`}`;
  };
  const of = (def: unknown) =>
    new Map(erasingsOf(def).map((one) => [one.erasingId, one]));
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
      'Nothing is erased by this change. An owner signs the rule on its own page, and somebody else who can approve confirms it. Until then no record stands in its list, and this version only shows what would go.',
    );
  for (const [id, one] of before)
    if (!after.has(id))
      out.push(
        `The rule “${one.title}” about how long something is kept is taken off, and with it its list. Before: ${words(from, one)}`,
      );
  return out;
}
