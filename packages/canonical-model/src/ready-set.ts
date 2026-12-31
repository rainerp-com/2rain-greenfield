/**
 * BOOKS-START-1: a ready-made set that asks and acts. It is data of a company's
 * design: questions, and acts of the step catalogue that take the answers. It is
 * kept half filled in, agreed to once, done step by step and taken back.
 *
 * An act stands in a set only where its entry says so (`inSet`), with how it is
 * taken back. Nothing here knows a set, an engine or an act by name. This module
 * works out what a set asks, whether it can be used, and what its answers come
 * to; who may, and the doing, are the runner's (`ready-set-run.ts`).
 */
import { pickedOne } from './ask-list.js';
import { compareCodeUnits } from './diagnostics.js';
import { engineSourceIndex } from './engine-sources.js';
import { active, rows } from './record-fact.js';
import type {
  ReadySet,
  ReadySetPlainQuestion,
  ReadySetQuestion,
  ReadySetStep,
} from './ready-set-schema.js';
import {
  buttonEntry,
  STEP_CATALOG,
  type StepAsk,
  type StepEngineKind,
} from './step-catalog.js';

export type { ReadySet, ReadySetQuestion, ReadySetStep };

/** A lower runtime does not know the key and would call the design broken. */
export const READY_SETS_AGENT_READER = 7;
/** So many steps may one filled-in set come to. */
export const READY_SET_STEPS = 120;

export const readySetsOf = (design: unknown): readonly ReadySet[] =>
  (design as { readonly readySets?: readonly ReadySet[] } | null)?.readySets ??
  [];
export const readySetsInOrder = (all: readonly ReadySet[]): ReadySet[] =>
  [...all].sort((a, b) => compareCodeUnits(a.setId, b.setId));

const inSetOf = (act: string) => STEP_CATALOG[act as StepEngineKind]?.inSet;
/** The acts a set may hold, in the order of the catalogue. */
export const actsForSets = (): readonly StepEngineKind[] =>
  Object.values(STEP_CATALOG).flatMap(({ kind, inSet }) =>
    inSet && buttonEntry(kind) ? [kind as StepEngineKind] : [],
  );
/** What a set still has to answer of an act: not the company, which is that of
 * the set, nor what the act says itself wherever it stands in one. */
export const asksInSet = (act: string): readonly StepAsk[] => {
  const button = buttonEntry(act)?.button;
  const inSet = inSetOf(act);
  return button && inSet
    ? button.asks.filter(
        (ask): ask is StepAsk =>
          ask.type !== 'lines' &&
          ask.id !== button.company?.ask &&
          !Object.hasOwn(inSet.says ?? {}, ask.id),
      )
    : [];
};

const fits = (question: ReadySetPlainQuestion, ask: StepAsk): boolean =>
  question.type === ask.type ||
  (ask.type === 'text' && question.type !== 'yesNo');
const REAL_DAY = /^\d{4}-\d{2}-\d{2}$/u;
const saysFits = (says: string, { type, maximumLength }: StepAsk): boolean =>
  type === 'yesNo'
    ? says === 'yes' || says === 'no'
    : type === 'day'
      ? REAL_DAY.test(says)
      : says.length <= (maximumLength ?? 2_000);

/** Why a set cannot be used in this design, as a sentence; null where it can. */
export function readySetProblem(set: ReadySet, design: unknown): string | null {
  const questions = new Map(set.questions.map((one) => [one.questionId, one]));
  if (questions.size !== set.questions.length)
    return 'Two of its questions have the same ID.';
  for (const one of set.questions) {
    const plain = one.type === 'rows' ? one.asks : [one];
    if (
      new Set(plain.map(({ questionId }) => questionId)).size !== plain.length
    )
      return `Two columns of “${one.label}” have the same ID.`;
    for (const ask of plain)
      if ((ask.type === 'choice') !== (ask.options !== undefined))
        return `“${ask.label}” ${ask.type === 'choice' ? 'is a choice and offers nothing' : 'is no choice and offers some'}.`;
  }
  if (new Set(set.steps.map(({ stepId }) => stepId)).size !== set.steps.length)
    return 'Two of its steps have the same ID.';
  for (const step of set.steps) {
    const problem = stepProblem(step, questions);
    if (problem) return `“${step.label}”: ${problem}`;
  }
  for (const one of set.questions)
    if (one.type === 'rows' && one.from) {
      const { sourceId, where, fills } = one.from;
      const columns = new Set(
        engineSourceIndex(design)
          .of(sourceId)
          ?.columns.map(({ columnId }) => columnId),
      );
      if (
        [...fills, ...(where ? [where] : [])].some(
          ({ column }) => !columns.has(column),
        )
      )
        return `The list that “${one.label}” proposes its rows from is not there, or has other columns.`;
      if (
        fills.some(
          ({ ask }) => !one.asks.some(({ questionId }) => questionId === ask),
        ) ||
        (where && (questions.get(where.answer)?.type ?? 'rows') === 'rows')
      )
        return `“${one.label}” proposes rows for a question it does not ask.`;
    }
  const unless = set.offered?.unless?.in;
  if (unless !== undefined && !engineSourceIndex(design).of(unless))
    return 'There is no such list to hold it back by.';
  const noneIn = set.offered?.noneIn;
  if (
    noneIn?.includes(':entity.') &&
    !rows(design, 'entities').some(
      (one) => active(one) && one.entityId === noneIn,
    )
  )
    return 'The records it is offered by are not there any more.';
  if (
    noneIn !== undefined &&
    !noneIn.includes(':entity.') &&
    !engineSourceIndex(design).of(noneIn)
  )
    return 'There is no such list to offer it by.';
  return null;
}

function stepProblem(
  step: ReadySetStep,
  questions: ReadonlyMap<string, ReadySetQuestion>,
): string | null {
  if (!buttonEntry(step.act) || !inSetOf(step.act))
    return 'this act cannot stand in a ready-made set.';
  const each = step.each === undefined ? null : questions.get(step.each);
  if (step.each !== undefined && each?.type !== 'rows')
    return 'it is done for each row of a question that has no rows.';
  if (step.when !== undefined && questions.get(step.when)?.type !== 'yesNo')
    return 'it waits for a yes to a question that is not one of yes or no.';
  const asks = asksInSet(step.act);
  const seen = new Set<string>();
  for (const one of step.answers) {
    const ask = asks.find(({ id }) => id === one.ask);
    if (!ask || seen.has(one.ask))
      return `it answers “${one.ask}”, which is not asked${ask ? ' twice' : ''}.`;
    seen.add(one.ask);
    const given = [one.says, one.answer, one.row].filter(
      (value) => value !== undefined,
    );
    if (given.length !== 1) return `“${ask.label}” needs exactly one answer.`;
    if (one.says !== undefined) {
      if (!saysFits(one.says, ask))
        return `what it says of “${ask.label}” is no answer to it.`;
      continue;
    }
    const question =
      one.answer !== undefined
        ? questions.get(one.answer)
        : each?.type === 'rows'
          ? each.asks.find(({ questionId }) => questionId === one.row)
          : undefined;
    if (!question || question.type === 'rows' || !fits(question, ask))
      return `“${ask.label}” is answered by a question that does not fit it.`;
    if (ask.required && !question.required)
      return `“${ask.label}” has to be answered, so “${question.label}” has to be asked as such.`;
  }
  const missing = asks.find(({ id, required }) => required && !seen.has(id));
  return missing ? `nothing answers “${missing.label}”.` : null;
}

/** What was filled in: `question`, or `rows.0.column`. */
export type SetAnswers = Readonly<Record<string, string>>;
/** One act that the answers come to. */
export interface SetStepPlan {
  /** `step:act`, or `step:act.0` for a row: the number the row has in the
   * answers. The act is part of it, so that another act that is put in the same
   * place later is a step of its own and never counts as done. */
  readonly key: string;
  readonly label: string;
  readonly act: StepEngineKind;
  readonly answers: SetAnswers;
}

/** The rows of a question that say anything, by their number. */
export const rowsFilled = (
  { questionId, asks }: Extract<ReadySetQuestion, { type: 'rows' }>,
  answers: SetAnswers,
): readonly number[] => {
  const found = new Set<number>();
  for (const [key, value] of Object.entries(answers)) {
    const [, id, at, column] = /^([^.]+)\.(\d{1,3})\.([^.]+)$/u.exec(key) ?? [];
    if (
      id === questionId &&
      value.trim() &&
      asks.some((one) => one.questionId === column)
    )
      found.add(Number(at));
  }
  return [...found].sort((a, b) => a - b);
};

/** Every question as it stands in the answers, each row of rows by itself. */
export const askedOf = (
  set: ReadySet,
  answers: SetAnswers,
): readonly {
  readonly key: string;
  readonly question: ReadySetPlainQuestion;
  readonly label: string;
}[] =>
  set.questions.flatMap((one) =>
    one.type === 'rows'
      ? rowsFilled(one, answers).flatMap((at) =>
          one.asks.map((question) => ({
            key: `${one.questionId}.${String(at)}.${question.questionId}`,
            question,
            label: `${one.label}, line ${String(at + 1)}: ${question.label}`,
          })),
        )
      : [{ key: one.questionId, question: one, label: one.label }],
  );

/** The mark of a step a person left out of the proposal: `-` and its key. */
export const LEFT_OUT = '-';
/** A list as a person picks from it. */
export const pickablesOf = ({ options = [] }: ReadySetPlainQuestion) =>
  options.map(({ optionId, label }) => ({ id: optionId, label }));
/** One of a list may be written by its name: it is kept as the one that is
 * meant. Words that mean none, or several, stay as they were written. */
const pickedIn = (question: ReadySetPlainQuestion, value: string): string => {
  const all = question.type === 'choice' ? pickablesOf(question) : [];
  return all.some(({ id }) => id === value)
    ? value
    : (pickedOne(all, value).one?.id ?? value);
};
/** Only what the set asks, without spaces at the ends, and what is left out. */
export const answersKept = (set: ReadySet, given: SetAnswers): SetAnswers => {
  const kept: Record<string, string> = {};
  for (const { key, question } of askedOf(set, given)) {
    const value = pickedIn(question, (given[key] ?? '').trim());
    if (value) kept[key] = value;
  }
  for (const { key } of plannedSteps(set, kept))
    if (given[LEFT_OUT + key] === 'yes') kept[LEFT_OUT + key] = 'yes';
  return kept;
};

/** The acts these answers come to, in the order of the set, those that a
 * person left out as well. */
export function plannedSteps(
  set: ReadySet,
  answers: SetAnswers,
): readonly SetStepPlan[] {
  const questions = new Map(set.questions.map((one) => [one.questionId, one]));
  return set.steps.flatMap((step) => {
    if (step.when !== undefined && answers[step.when] !== 'yes') return [];
    const one = (key: string, row: string | null): SetStepPlan => ({
      key,
      label: step.label,
      act: step.act as StepEngineKind,
      answers: {
        ...inSetOf(step.act)?.says,
        ...Object.fromEntries(
          step.answers.map(({ ask, says, answer, row: column }) => [
            ask,
            says ?? answers[answer ?? `${String(row)}.${String(column)}`] ?? '',
          ]),
        ),
      },
    });
    const each = step.each === undefined ? undefined : questions.get(step.each);
    return each?.type === 'rows'
      ? rowsFilled(each, answers).map((at) =>
          one(
            `${step.stepId}:${step.act}.${String(at)}`,
            `${each.questionId}.${String(at)}`,
          ),
        )
      : [one(`${step.stepId}:${step.act}`, null)];
  });
}

const filledFrom = (
  wanted: Readonly<
    Record<string, { readonly same: string } | { readonly says: string }>
  >,
  answers: SetAnswers,
): SetAnswers =>
  Object.fromEntries(
    Object.entries(wanted).map(([ask, from]) => [
      ask,
      'same' in from ? (answers[from.same] ?? '') : from.says,
    ]),
  );
/** The same step where what it makes was there and was taken back; null where
 * its act has no such way. */
export function againOf<Step extends Pick<SetStepPlan, 'act' | 'answers'>>(
  step: Step,
): Step | null {
  const again = inSetOf(step.act)?.again;
  return again
    ? {
        ...step,
        answers: { ...step.answers, ...filledFrom(again, step.answers) },
      }
    : null;
}

/** How one done step is taken back: by which act, or why it stays. */
export type SetStepBack =
  | { readonly act: StepEngineKind; readonly answers: SetAnswers }
  | { readonly stays: string };
/** The acts whose work cannot go while the work of this one stands. */
export const keptBy = (act: StepEngineKind): readonly StepEngineKind[] =>
  inSetOf(act)?.takenBack.keeps ?? [];
/** Why a step stays with another one that stays. */
export const staysWith = (label: string): string =>
  `It stays, because “${label}” stays and needs it.`;
/**
 * How the done steps of a set are taken back: first those that others wait for
 * (`keeps`), then last first. What stays keeps with it what it cannot stand
 * without.
 */
export function backOf(
  done: readonly Pick<SetStepPlan, 'key' | 'label' | 'act' | 'answers'>[],
): readonly { readonly key: string; readonly back: SetStepBack }[] {
  const held = new Map<string, string>();
  for (const { act, label } of done) {
    const back = inSetOf(act)?.takenBack;
    if (!back || 'stays' in back)
      for (const kept of keptBy(act)) held.set(kept, label);
  }
  const back = [...done].reverse();
  return [
    ...back.filter(({ act }) => keptBy(act).length),
    ...back.filter(({ act }) => !keptBy(act).length),
  ].map(({ key, act, answers }) => {
    const back = inSetOf(act)?.takenBack;
    if (!back) return { key, back: { stays: 'It cannot be taken back.' } };
    if ('stays' in back) return { key, back: { stays: back.stays } };
    const by = held.get(act);
    if (by !== undefined) return { key, back: { stays: staysWith(by) } };
    return {
      key,
      back: { act: back.act, answers: filledFrom(back.answers, answers) },
    };
  });
}

/** A set of these acts, each asked everything it needs: what "New set" makes
 * from a choice of acts alone. */
export function setOfActs(of: {
  readonly setId: string;
  readonly label: string;
  readonly about: string;
  readonly acts: readonly string[];
  readonly offered?: ReadySet['offered'];
}): ReadySet {
  const { acts, offered, ...named } = of;
  const upper = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);
  const steps = acts.map((act, at) => {
    const label = buttonEntry(act)?.button.label ?? act;
    const stepId = `step${String(at + 1)}`;
    return {
      step: {
        stepId,
        label,
        act,
        answers: asksInSet(act).map(({ id }) => ({
          ask: id,
          answer: `${stepId}${upper(id)}`,
        })),
      },
      questions: asksInSet(act).map(
        ({
          id,
          label: asked,
          type,
          required,
          options,
        }): ReadySetPlainQuestion => ({
          questionId: `${stepId}${upper(id)}`,
          label: `${label}: ${asked}`,
          type: type as ReadySetPlainQuestion['type'],
          ...(required && { required }),
          ...(type === 'choice' &&
            options && {
              options: options.map((one) => ({
                optionId: one.id,
                label: one.label,
              })),
            }),
        }),
      ),
    };
  });
  return {
    ...named,
    status: 'active',
    ...(offered && { offered }),
    questions: steps.flatMap(({ questions }) => questions),
    steps: steps.map(({ step }) => step),
  };
}
