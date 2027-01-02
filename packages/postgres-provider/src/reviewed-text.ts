/**
 * ANSWERS-SIGNED-1: the whole text that a person reads before they approve, and
 * that their approval is bound to. It is the comparison of the two designs and
 * whatever must be said beside it. Whoever prepares a review and the verifier who
 * records the approval both come here, each with what they read from the store
 * themselves; a text that was handed over is only compared.
 *
 * Something new to say beside the comparison is one more field of
 * `ReviewedAdditions`: it does not compile until both of them fill it in. Nobody
 * else puts words to a reviewed text (`test/architecture/reviewed-text.test.ts`).
 */
import { createHash } from 'node:crypto';

import {
  canonicalize,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  changeMemberTitle,
  membersOf,
  renderedDiffDigest,
  returningNames,
  reuseReportText,
  storedReturning,
  wholeLoss,
  withReturningSentence,
  type CustomizationPatch,
  type ReuseReport,
  type UpgradeAnswer,
  type UpgradePlace,
} from '@north-star/customization';

import { atZeroSentence, countOf } from './credit-limit-zero.js';
import type { ReleaseDiffBinding } from './release-diff-binding.js';
import {
  STEP_BACK_HEADING,
  stepBackText,
  type StepBackSaid,
} from './step-back-text.js';
import type { renderWorkflowReview } from './workflow-review.js';

type Design = Parameters<typeof wholeLoss>[0];

export interface ReviewedAdditions {
  /** UPGRADE-REPAIR-1: what was answered so that a new version of ours fits. */
  readonly answers: {
    readonly given: readonly UpgradeAnswer[];
    /** The company's changes behind the live design, and what each one is. */
    readonly patchIds: readonly string[];
    readonly changes: readonly CustomizationPatch[];
    readonly live: Design;
    readonly result: Design;
    /** The shipped version the live design stands on, and the new one. */
    readonly shipped: { readonly before: Design; readonly after: Design };
  } | null;
  /** One saved change: how it shares a record type (SHARED-RECORD-TYPE-1), and
   * how many customers stand at 0 (CREDIT-LIMIT-2), now and when drafted. */
  readonly change: {
    readonly now: CustomizationPatch;
    readonly drafted: CustomizationPatch;
    /** Of a change that is being drafted: its report is not stored yet. */
    readonly reuse?: readonly ReuseReport[];
  } | null;
  /** ROLLBACK-DRIFT-2: what comes back with what was typed before. */
  readonly returning: readonly string[];
  readonly workflow: ReturnType<typeof renderWorkflowReview> | null;
  /** SIGNIN-KEY-1: the assistant helped to write the change. */
  readonly assistantHelped: boolean;
  /** ROAD-SIGNED-1: the way back to the version before. */
  readonly stepBack: StepBackSaid | null;
  /** CHANGE-JOIN-1: what ends, comes back or stands in another form. */
  readonly live: readonly string[];
}

export const nothingAdded: ReviewedAdditions = Object.freeze({
  answers: null,
  change: null,
  returning: [],
  workflow: null,
  assistantHelped: false,
  stepBack: null,
  live: [],
});

/** SIGNIN-KEY-1 (A0): what the reviewers' text says of such a change. */
export const ASSISTANT_HELPED_SENTENCE =
  'The assistant helped to write this change; its author read it and sent it for review.';

/** The text of a comparison with all that is said beside it, and its digest. */
export function reviewedText(
  compared: string,
  added: ReviewedAdditions,
): { readonly renderedText: string; readonly renderedDigest: string } {
  const reports =
    added.change?.reuse ??
    (added.change?.now.kind === 'changeSet'
      ? added.change.now.reuseReport
      : undefined);
  const said = withReturningSentence(
    [
      added.stepBack && STEP_BACK_HEADING,
      added.live.length ? added.live.join('\n') : null,
      compared,
      added.stepBack && stepBackText(added.stepBack),
      added.answers && answersText(added.answers),
      added.change && atZeroSentence(added.change.now, added.change.drafted),
      reports?.length ? reuseReportText(reports) : null,
    ]
      .filter((part) => part !== null)
      .join('\n\n'),
    added.returning,
  );
  const renderedText = [
    ...(added.assistantHelped ? [ASSISTANT_HELPED_SENTENCE] : []),
    said,
    ...(added.workflow
      ? ['Workflow review ' + added.workflow.digest, added.workflow.text]
      : []),
  ].join('\n\n');
  return { renderedText, renderedDigest: renderedDiffDigest(renderedText) };
}

/** What an approval of this comparison is bound to. */
export function reviewedBinding(
  binding: ReleaseDiffBinding,
  added: ReviewedAdditions,
): ReleaseDiffBinding {
  return Object.freeze({
    ...binding,
    ...reviewedText(binding.renderedText, added),
    counted:
      countOf(added.change?.now) ??
      (added.stepBack && { underWay: added.stepBack.underWay }),
  });
}

/**
 * What a saved change brings back: what was found when it was drafted, or all it
 * adds when this very change was live before and was taken back.
 */
export function whatReturns(
  saved: unknown,
  wasLive: boolean,
  parent: { readonly normalizedDefinitionBytes: Uint8Array },
  candidate: { readonly normalizedDefinitionBytes: Uint8Array },
): readonly string[] {
  if (!wasLive) return storedReturning(saved);
  const to = parseNormalizedApplicationPackageJson(
    candidate.normalizedDefinitionBytes,
  );
  return returningNames(
    parseNormalizedApplicationPackageJson(parent.normalizedDefinitionBytes),
    to,
    [to],
  );
}

/** The digest at the end ties the words to the very answers of the row. */
function answersText({
  given,
  patchIds,
  changes,
  live,
  result,
  shipped,
}: NonNullable<ReviewedAdditions['answers']>): string | null {
  if (!given.length) return null;
  const titles = answerTitles(patchIds, changes);
  const whole = wholeLoss(live, result, shipped);
  return [
    'What was answered so that the new version fits:',
    ...given.map((one) =>
      one.answer.do === 'leaveOut'
        ? `- Left out: ${titles(one)}.${
            one.answer.with.length
              ? ` With it: ${one.answer.with.map(titles).join('; ')}.`
              : ''
          }`
        : `- Changed to fit: ${titles(one)}. In its place: ${changeMemberTitle(one.answer.to as { kind: string })}.`,
    ),
    'What holds saved values is put away with every value, and shown again by the version before.',
    ...(whole.lines.length
      ? [
          '',
          'With all these answers together, beside what the new version changes by itself:',
          ...whole.lines.map((line) => `- ${line}`),
        ]
      : []),
    ...(whole.decides
      ? [
          'With these answers somebody may be able to do more than today, or something is checked, billed or booked otherwise. Read them with care.',
        ]
      : []),
    answersMark(given),
  ].join('\n');
}
export const ANSWERS_MARK = /\nAnswers [0-9a-f]{64}$/u;
export const answersMark = (answers: readonly UpgradeAnswer[]) =>
  `Answers ${createHash('sha256').update(canonicalize(answers)).digest('hex')}`;

export const answerTitles =
  (patchIds: readonly string[], changes: readonly CustomizationPatch[]) =>
  (place: UpgradePlace): string => {
    const change = changes[patchIds.indexOf(place.patchId)];
    const member = change && membersOf(change)[place.member];
    return member
      ? changeMemberTitle(member) +
          (place.edit === undefined
            ? ''
            : ` (part ${String(place.edit + 1)} of it)`)
      : 'a change that is not there';
  };
