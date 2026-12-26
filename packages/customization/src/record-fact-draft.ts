/**
 * FACTS-1: the two facts an action may wait for beyond the record itself, as
 * Customize, the Builder's form and the assistant offer them, all from
 * `record-fact.ts`: the records that link here, and a count of the lines.
 * FORM-GAPS-1: and a text one action asks for, such as a reason.
 */
import { z } from 'zod';

import type { MoveConditionDefinition } from '../../canonical-model/src/move-condition.js';
import { writableIn } from '../../canonical-model/src/given-text.js';
import {
  givenTextsOf,
  lineCountsOf,
  linkedHereBy,
  linkedHereOf,
  MAX_LINKED_HERE,
  type LineCount,
  type LinkedHere,
} from '../../canonical-model/src/record-fact.js';

const id = z.string().min(1).max(180);
const label = z.string().trim().min(1).max(80);

/** Every record that links to this one is in one of these stages. */
export const LinkedHereRequirement = z.strictObject({
  kind: z.literal('linkedHereIn'),
  /** The other record type's link (relation ID) to this one. */
  link: id,
  /** The link is one of its lines: the stage is that of the record a line
   * stands on. Closed for a signed-in owner until its own review. */
  throughLines: z.literal(true).optional(),
  /** Stage labels of that other record type. */
  states: z.array(label).min(1).max(12),
  /** A record nothing links to may still move. */
  whenNone: z.literal('allow').optional(),
  /** EVERY-LINKED-1: and it stays so while the record is finished. */
  stays: z.literal(true).optional(),
});
/** Nothing is left of what this count of the lines measures. */
export const CountedRequirement = z.strictObject({
  kind: z.literal('countedInFull'),
  /** The count (progress measure ID) of a line table of the type. */
  count: id,
});
/** A text of the record is filled in, for this one action alone. */
export const TextGivenRequirement = z.strictObject({
  kind: z.literal('textGiven'),
  /** A text field (field ID) of the type itself. */
  field: id,
});
export type RecordFactRequirement =
  | z.infer<typeof LinkedHereRequirement>
  | z.infer<typeof CountedRequirement>
  | z.infer<typeof TextGivenRequirement>;
type RecordFactDefinition = Extract<
  MoveConditionDefinition,
  { kind: 'linkedHereIn' | 'countedInFull' | 'textGiven' }
>;

/** What a record type offers; absent where it has none. */
export interface RecordFactOffers {
  readonly linkedHere?: readonly (LinkedHere & {
    /** EVERY-LINKED-1: they can be kept so on a finished record. */
    readonly stays?: true;
  })[];
  readonly counts?: readonly LineCount[];
  /** Its texts an action can ask for. */
  readonly texts?: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
}
export function recordFactOffers(
  source: unknown,
  entityId: string,
  canStay: (sourceEntityId: string) => boolean = () => false,
): RecordFactOffers {
  const linkedHere = linkedHereOf(source, entityId).map((from) =>
    !from.throughLines && canStay(from.sourceEntityId)
      ? { ...from, stays: true as const }
      : from,
  );
  const counts = lineCountsOf(source, entityId);
  const texts = givenTextsOf(source, entityId);
  return {
    ...(linkedHere.length ? { linkedHere } : {}),
    ...(counts.length ? { counts } : {}),
    ...(texts.length ? { texts } : {}),
  };
}

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
const either = (labels: readonly string[]) =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} or ${labels.at(-1)!}`;

/** The condition as the design holds it, or why it cannot be asked. */
export function recordFactCondition(
  source: unknown,
  entityId: string,
  type: string,
  requires: RecordFactRequirement,
  otherwise: 'refuse' | 'warn',
  /** The action, by its label and the stage it leaves. */
  move: {
    readonly action: string;
    readonly from: string;
    readonly stage: string;
  },
): RecordFactDefinition | string {
  if (requires.kind === 'textGiven') {
    const text = givenTextsOf(source, entityId).find(
      (one) => one.fieldId === requires.field,
    );
    if (!text)
      return `${type} has no text "${requires.field}" that may be empty and that an action could ask for. Add one first.`;
    if (otherwise === 'warn')
      return `“${move.action}” on ${type} either needs “${text.label}” or it does not. A warning cannot ask for it.`;
    return writableIn(source, entityId, move.from)
      ? { kind: 'textGiven', fieldId: text.fieldId, otherwise }
      : `“${move.action}” leaves “${move.stage}”, where a ${type} cannot be edited, so nobody could write “${text.label}” there. Let ${type} be edited in “${move.stage}” first.`;
  }
  if (requires.kind === 'countedInFull')
    return lineCountsOf(source, entityId).some(
      (one) => one.measureId === requires.count,
    )
      ? { kind: 'countedInFull', measureId: requires.count, otherwise }
      : `Nothing counts the lines of ${type} in that way.`;
  const from = linkedHereOf(source, entityId).find(
    (one) => one.relationId === requires.link,
  );
  if (!from)
    return `No record type with stages links to ${type} through "${requires.link}".`;
  if (Boolean(from.throughLines) !== Boolean(requires.throughLines))
    return from.throughLines
      ? `What names ${type} there is a line. Say that the stage of the record it stands on is asked: ${from.label}.`
      : `What links to ${type} there has stages of its own: ${from.label}. Its own stage is asked, not that of a record above it.`;
  if (from.throughLines && requires.stays)
    return `What a line of ${from.label} says cannot be kept so on a finished ${type}. Leave that out.`;
  const stateIds: string[] = [];
  for (const wanted of requires.states) {
    const state = from.states.find((one) => same(one.label, wanted));
    if (!state)
      return `${from.label} has no stage "${wanted}". Its stages are: ${from.states.map((one) => one.label).join(', ')}.`;
    if (!stateIds.includes(state.id)) stateIds.push(state.id);
  }
  return {
    kind: 'linkedHereIn',
    relationId: from.relationId,
    ...(from.throughLines && { throughLines: true as const }),
    stateIds,
    ...(requires.whenNone ? { whenNone: requires.whenNone } : {}),
    ...(requires.stays ? { stays: requires.stays } : {}),
    otherwise,
  };
}

/** EVERY-LINKED-1: said wherever the rule stays, for lines and linked ones. */
export const staysSentence = (type: string, linked: string): string =>
  `And it stays so: while a ${type} is in the stage this leads to, or in one it can only come to from there, a ${linked} record that is not can no longer be added, reopened, brought back or linked to it, by anybody. The refusal says that the ${type} is finished, also to a person who may not read it. Take the ${type} back first. One that was open before can still be corrected and finished.`;

/** FORM-GAPS-1: how a text is asked for, in one wording for the form, the
 * approver and the assistant. */
export const TEXT_GIVEN_WORDS =
  'The person writes it on the record first, then makes the action; a text written there before counts too. Only this action asks for it: another action into the same stage does not. It is asked wherever the action is made: on the page, from a list or a board, as a step of another action, or by the assistant. Where the record can still be edited in the stage the action leads to, the text can be changed or emptied afterwards.';
/** The sentence the form, the assistant and the approver read. */
export function recordFactSentence(
  source: unknown,
  entityId: string,
  type: string,
  moves: string,
  condition: RecordFactDefinition,
): string {
  const ends =
    condition.otherwise === 'warn'
      ? 'warns the person, who may still confirm,'
      : 'is refused';
  if (condition.kind === 'textGiven')
    return `${moves} on ${type} is refused while “${givenTextsOf(source, entityId).find((one) => one.fieldId === condition.fieldId)?.label ?? condition.fieldId}” on the record is empty. ${TEXT_GIVEN_WORDS}`;
  if (condition.kind === 'countedInFull') {
    const count = lineCountsOf(source, entityId).find(
      (one) => one.measureId === condition.measureId,
    );
    return `${moves} on ${type} ${ends} while something on its ${count?.linesLabel ?? 'lines'} is not yet counted by ${count?.countedBy ?? 'the count'}. What is left is named only to a person who may read all that decides it. For anybody else it counts as not finished, so ${condition.otherwise === 'warn' ? 'they are always warned' : 'they cannot do this'}. A ${type} without any line ${ends} too.`;
  }
  const from = linkedHereBy(source, entityId, condition);
  const linked = from?.label ?? 'a linked record';
  const wanted = either(
    condition.stateIds.map(
      (state) => from?.states.find((one) => one.id === state)?.label ?? state,
    ),
  );
  if (from?.throughLines)
    return `${moves} on ${type} ${ends} while a record of ${linked} that names it is not ${wanted}: the stage is that of the record the line stands on. Which ones is told only to a person who may read them. A ${type} that no line names ${condition.whenNone ? 'is not affected' : `${ends} too`}. An archived line or record is not looked at.${condition.otherwise === 'refuse' ? ` With more than ${String(MAX_LINKED_HERE)} such records it is refused. This is looked at when the action is made: a line can still be added afterwards.` : ''}`;
  return `${moves} on ${type} ${ends} while a ${linked} record that links to it is not ${wanted}. Which ones is told only to a person who may read them. A ${type} that no ${linked} record links to ${condition.whenNone ? 'is not affected' : `${ends} too`}. An archived one is not looked at.${condition.otherwise === 'refuse' ? ` With more than ${String(MAX_LINKED_HERE)} that are not archived it is refused.${condition.stays ? ` ${staysSentence(type, linked)}` : ` This is looked at when the action is made: a ${linked} record can still be added or reopened afterwards.`}` : ''}`;
}

/** What the assistant may choose, by listed IDs. */
export const DRAFTER_RECORD_FACTS = {
  /** Or: every record that links here is in one of the listed stages (IDs). */
  linkedHereIn: z
    .strictObject({
      link: id,
      states: z.array(id).min(1).max(12),
      whenNone: z.literal('allow').optional(),
      stays: z.literal(true).optional(),
    })
    .optional(),
  /** Or: a listed count of its lines has nothing left. */
  countedInFull: id.optional(),
  /** Or: a listed text of the record, such as a reason, is filled in. */
  textGiven: id.optional(),
} as const;

export const RECORD_FACT_GUIDANCE =
  'For a listed record type that other record types with stages link to, linkedHereIn (link and states, both by their listed IDs) makes the action wait until every record that links to it is in one of those stages ("Close the job only when every visit is finished"); a record nothing links to is refused too unless whenNone is allow. stays true, only where the list says it can stay so and never with warn, also refuses to add or reopen an unfinished one on the record once it is finished. countedInFull with a listed count makes it wait until nothing on its lines is left to count ("Close the order only when everything is delivered"). Only an action can look at either: no list filter, printed document or formula. textGiven with a listed text field (add an optional text first if there is none) makes this one action need that text, for example a reason: refuse only, never warn. ' +
  TEXT_GIVEN_WORDS;

/** The offers of one record type, as a line of the assistant's list. */
export const offeredRecordFacts = (target: RecordFactOffers): string =>
  `${target.linkedHere?.length ? `. Linked here (linkedHereIn is possible) ${target.linkedHere.map((from) => `${from.relationId} from ${from.label}${from.stays ? ' (stays is possible)' : ''}: stages ${from.states.map((one) => `${one.id} "${one.label}"`).join(', ')}`).join('; ')}` : ''}${target.counts?.length ? `. Counts of its lines (countedInFull is possible) ${target.counts.map((count) => `${count.measureId} "${count.linesLabel} counted by ${count.countedBy}"`).join(', ')}` : ''}${target.texts?.length ? `. Texts an action can ask for (textGiven is possible) ${target.texts.map((text) => `${text.fieldId} "${text.label}"`).join(', ')}` : ''}`;

const OTHER_CHOICES = [
  'link',
  'states',
  'whenEmpty',
  'notBooked',
  'linesIn',
  'partsTaken',
  'clocksStopped',
  'partsBack',
  'partsBilled',
  'creditLimit',
  'signature',
  'message',
];
/** The assistant's choice as a requirement by labels; null when it asked for
 * neither fact, an error when what it chose is not on the list. */
export function draftedRecordFact(
  req: Readonly<Record<string, unknown>>,
  target: RecordFactOffers | undefined,
): RecordFactRequirement | null {
  const { linkedHereIn, countedInFull, textGiven } = req;
  if (textGiven !== undefined) {
    if (
      !target?.texts?.some((one) => one.fieldId === textGiven) ||
      [...OTHER_CHOICES, 'linkedHereIn', 'countedInFull'].some(
        (key) => req[key] !== undefined,
      )
    )
      throw new Error(
        'Choose one listed text of the record type, and nothing else to wait for.',
      );
    return { kind: 'textGiven', field: String(textGiven) };
  }
  if (linkedHereIn === undefined && countedInFull === undefined) return null;
  const wanted = linkedHereIn as
    | { link: string; states: string[]; whenNone?: 'allow'; stays?: true }
    | undefined;
  const from = target?.linkedHere?.find(
    (one) => one.relationId === wanted?.link,
  );
  const states = wanted?.states.map(
    (state) => from?.states.find((one) => one.id === state)?.label,
  );
  const listed = wanted
    ? states!.every((state) => state !== undefined)
    : target?.counts?.some((one) => one.measureId === countedInFull);
  if (
    !listed ||
    (wanted && countedInFull !== undefined) ||
    OTHER_CHOICES.some((key) => req[key] !== undefined)
  )
    throw new Error(
      'Choose a listed record type that links here and its listed stages, or one listed count, and nothing else to wait for.',
    );
  return wanted
    ? {
        kind: 'linkedHereIn',
        link: wanted.link,
        ...(from?.throughLines && { throughLines: true as const }),
        states: states as string[],
        ...(wanted.whenNone ? { whenNone: wanted.whenNone } : {}),
        ...(wanted.stays ? { stays: wanted.stays } : {}),
      }
    : { kind: 'countedInFull', count: String(countedInFull) };
}

/** Said where somebody asks a fact of anything but an action. */
export const RECORD_FACT_ELSEWHERE =
  'Only an action can look at this. A list filter, a printed document and a formula cannot: put it on an action with a rule that refuses or warns.';
const FACT_KINDS = new Set([
  'notBooked',
  'linesIn',
  'partsTaken',
  'clocksStopped',
  'partsBack',
  'partsBilled',
  'linkedHereIn',
  'countedInFull',
  'textGiven',
  'creditLimit',
]);
/** Whether a change other than a rule on an action names one of the facts. */
export function asksFactElsewhere(change: unknown): boolean {
  if (typeof change !== 'object' || change === null) return false;
  if ((change as { kind?: unknown }).kind === 'guardMove') return false;
  return (
    FACT_KINDS.has(String((change as { kind?: unknown }).kind)) ||
    Object.values(change).some(asksFactElsewhere)
  );
}
