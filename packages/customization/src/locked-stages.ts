import { slug } from './apply/shared.js';

/** The words of the setting, wherever a form lists stages. */
export const LOCKED_STAGE_LABEL = 'Records cannot be edited here';
export const LOCKED_STAGE_HINT =
  'In such a stage nobody can edit the record or its lines: not on the page, not by import, not through the assistant. Its actions still work, and an approval that asks for values on an action still writes those values. To correct one, a person first uses an action that takes it back to a stage where it can be edited.';

interface Stage {
  readonly label: string;
  readonly role?: string | undefined;
  readonly locked?: true | undefined;
}

/**
 * Why a stage cannot be locked, in words, or null. The first stage stays
 * editable: a new record starts there. A locked stage needs a way on: to a
 * stage where records are edited, or to one the owner marked as an end
 * (Success or Blocked) that no action leaves. Such an end may be locked too.
 */
export function lockedStageProblem(
  stages: {
    readonly initial: string;
    readonly states: readonly Stage[];
    readonly transitions: readonly {
      readonly from: string;
      readonly to: string;
    }[];
  },
  isLineTable: boolean,
): string | null {
  const locked = stages.states.filter((state) => state.locked);
  if (!locked.length) return null;
  if (isLineTable)
    return 'Lines are edited with the record they belong to. Lock a stage of that record instead.';
  const first = locked.find((s) => slug(s.label) === slug(stages.initial));
  if (first)
    return `A new record starts in “${first.label}”, so it has to be possible to edit it there. Lock a later stage.`;
  const next = (label: string) =>
    stages.transitions
      .filter((t) => slug(t.from) === slug(label))
      .map((t) => slug(t.to));
  const goesOn = (stage: Stage) => {
    const seen = new Set([slug(stage.label)]);
    for (const name of seen) for (const to of next(name)) seen.add(to);
    return stages.states.some(
      (s) =>
        seen.has(slug(s.label)) &&
        (!s.locked ||
          (!next(s.label).length &&
            (s.role === 'success' || s.role === 'blocked'))),
    );
  };
  const stuck = locked.find((stage) => !goesOn(stage));
  return stuck
    ? `A record in “${stuck.label}” could never be edited or finished again. Add an action that leads on from it, or, if the record ends there, give that stage the meaning Success or Blocked.`
    : null;
}
