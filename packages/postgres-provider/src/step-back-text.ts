/**
 * ROAD-SIGNED-1: what is said of one step back beside the comparison of the two
 * designs: what goes away and comes back with what was typed, what stays open, which
 * costs nobody is told any more. The page of a store without a sign-in says the same
 * before its button, and whoever approves in the real sign-in signs it.
 *
 * All of it is made from the two designs; only what is under way is counted, once,
 * when the review is made (`UnderWay`).
 */
import { returningNames } from '@north-star/customization';

import { ROLLBACK_ACCESS_SENTENCE } from '../../customization/src/apply/declare-permission-by-name.js';
import { costSourceRollbackSentence } from '../../customization/src/cost-source-words.js';
import { partsThatRun } from '../../customization/src/parts-that-run.js';
import { rateAskLossSentences } from '../../customization/src/time-clock.js';
import { stepBackSays, type UnderWay } from './under-way.js';

type Design = Parameters<typeof costSourceRollbackSentence>[0];

/** What was counted for the words of a step back, kept beside them. */
export interface StepBackCounted {
  readonly underWay: readonly UnderWay[];
}
export interface StepBackSaid extends StepBackCounted {
  readonly live: Design;
  readonly back: Design;
}

/** COST-HOME-1, COST-RATE-1: the costs nobody is told, and what becomes of hours. */
export function stepBackHides(live: Design, back: Design): string | null {
  // The receipts of ours say what goods cost, where a design has them.
  const own = (design: Design) =>
    !JSON.stringify(design).includes(':entity.goods_receipt"');
  return (
    [
      own(live) && own(back) ? costSourceRollbackSentence(live, back) : null,
      ...rateAskLossSentences(live, back),
    ]
      .filter(Boolean)
      .join(' ') || null
  );
}

export function stepBackText({ live, back, underWay }: StepBackSaid): string {
  const gone = returningNames(back, live, [live]);
  const again = returningNames(live, back, [back]);
  const open = stepBackSays(underWay, partsThatRun(live));
  const hides = stepBackHides(live, back);
  return [
    ...(gone.length
      ? [
          `Goes away, and is kept with everything typed in it: ${gone.join(', ')}. It is there again when the same is added once more.`,
        ]
      : []),
    ...(again.length
      ? [`Is there again, with what was typed before: ${again.join(', ')}.`]
      : []),
    ...(open.length
      ? ['Under way when this was prepared:', ...open.map((one) => `- ${one}`)]
      : []),
    ...(hides ? [hides] : []),
    ROLLBACK_ACCESS_SENTENCE,
  ].join('\n');
}
/** The first line of such a review. */
export const STEP_BACK_HEADING =
  'One step back: what went live last is taken back, and the version before it is live again.';
