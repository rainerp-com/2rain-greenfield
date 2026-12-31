import {
  erasingChoices,
  erasingProblem,
  erasingPartKey,
  erasingsOf,
  MAX_ERASINGS,
  type Erasing,
  type ErasingPart,
} from '../../../canonical-model/src/erasing.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  free,
  refusal,
  slug,
  version,
} from './shared.js';

const EVERY = 'every';

/**
 * OUTSIDE-1, E: how long what stands on a record is kept, a whole rule: a new
 * one, all of one that stands (`rule`), or that one taken off. No permission is
 * written, no record is touched and nothing goes: the rule waits for a yes.
 */
export function applyErasing(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareErasing' }>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_ERASING_INVALID', sentence);
  const all = erasingsOf(authored);
  const before = patch.rule
    ? all.find((one) => one.erasingId === patch.rule)
    : undefined;
  if (patch.rule && before?.entityId !== patch.entity)
    return refuse(`Choose a listed rule (${patch.rule}).`);
  const others = all.filter((one) => one !== before);
  const keep = (next: readonly Erasing[]) => {
    if (next.length) authored.erasings = next;
    else delete authored.erasings;
  };
  if (patch.parts.length === 0) {
    if (!before) return refuse('Tick what goes after the days.');
    if (patch.noProof?.length)
      return refuse(
        `State everything “${before.title}” should say, also what stays. Without that the rule would be taken off.`,
      );
    keep(others);
    return null;
  }
  const title = patch.title ?? before?.title;
  if (!title) return refuse('Give the rule a name.');
  if (others.some((one) => one.title === title))
    return refuse(`There is a rule “${title}” already.`);
  const choices = new Map(
    erasingChoices(authored, patch.entity).map((one) => [one.value, one.part]),
  );
  // What a price or a booking reads is not listed; it is refused by its name.
  const parts: ErasingPart[] = [];
  for (const word of new Set(patch.parts)) {
    const part =
      choices.get(word) ??
      before?.parts.find((one) => erasingPartKey(one) === word);
    if (!part)
      return refuse(
        `Choose from what is listed (${word}). Amounts, quantities, numbers, stages and links are never erased, and neither is what a price, a tax or a booking reads.`,
      );
    const { ...plain } = part;
    if (plain.kind === 'files') delete (plain as { noProof?: true }).noProof;
    parts.push(
      plain.kind === 'files' && patch.noProof?.includes(word)
        ? { ...plain, noProof: true }
        : plain,
    );
  }
  const stray = patch.noProof?.find(
    (word) =>
      !parts.some(
        (part) => part.kind === 'files' && erasingPartKey(part) === word,
      ),
  );
  if (stray !== undefined)
    return refuse(
      'Only files that go by this rule can be ticked as no proof for the books.',
    );
  const [kind, id] = (patch.after ?? '').split(' ');
  const after: Erasing['after'] | undefined =
    kind === 'made'
      ? { kind: 'made' }
      : kind === 'changed'
        ? { kind: 'changed' }
        : kind === 'stage' && id
          ? { kind: 'stage', stateId: id }
          : kind === 'date' && id
            ? { kind: 'date', fieldId: id }
            : before?.after;
  if (!after) return refuse('Say after what the days count.');
  const days = patch.days === undefined ? before?.days : Number(patch.days);
  if (days === undefined) return refuse('Say after how many days.');
  const stages = patch.stages ?? [];
  if (stages.includes(EVERY) && stages.length > 1)
    return refuse(
      'Tick “In every stage” alone, or only the stages in which it goes.',
    );
  const entity = patch.entity.split(':');
  const next: Erasing = {
    schemaVersion: version,
    erasingId:
      before?.erasingId ??
      free(`${entity[0]!}:erasing.custom_${slug(title)}`, '_', (name) =>
        all.some((one) => one.erasingId === name),
      ),
    entityId: patch.entity,
    title,
    parts,
    after,
    days,
    ...(patch.atLeast !== undefined && { atLeast: Number(patch.atLeast) }),
    ...(stages.length && {
      stages: stages.includes(EVERY)
        ? { kind: 'every' as const }
        : { kind: 'named' as const, stateIds: [...new Set(stages)] },
    }),
  };
  const said = (one: Erasing) =>
    JSON.stringify([
      one.title,
      [...one.parts]
        .map((part) => [
          erasingPartKey(part),
          part.kind === 'files' && part.noProof === true,
        ])
        .sort(),
      one.after,
      one.days,
      one.atLeast ?? null,
      one.stages?.kind === 'named'
        ? [...one.stages.stateIds].sort()
        : (one.stages?.kind ?? null),
    ]);
  if (before && said(before) === said(next))
    return refuse(`“${title}” says exactly this already.`);
  if (!before && all.length >= MAX_ERASINGS)
    return refuse(`At most ${String(MAX_ERASINGS)} rules. Take one off first.`);
  const problem = erasingProblem(
    { ...authored, erasings: [...others, next] },
    next.erasingId,
  );
  if (problem) return refuse(problem.rule);
  keep([...others, next]);
  return null;
}
