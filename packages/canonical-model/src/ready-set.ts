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
import { fileImportDeclarations, importIdOf } from './file-import.js';
import { active, rows } from './record-fact.js';
import type {
  ReadySet,
  ReadySetPlainQuestion,
  ReadySetQuestion,
  ReadySetStep,
} from './ready-set-schema.js';
import { rowStepOf } from './row-step.js';
import {
  buttonEntry,
  STEP_CATALOG,
  type StepAsk,
  type StepEngineKind,
  type StepKind,
  type StepRowKind,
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

/** What a set does: an act behind a button, or an act on the rows of a list. */
export type SetActKind = StepEngineKind | StepRowKind;
const inSetOf = (act: string) => STEP_CATALOG[act as StepEngineKind]?.inSet;
/** Whether an act is done with a list that a person gives. */
export const actOnList = (act: string): act is StepRowKind =>
  STEP_CATALOG[act as StepRowKind]?.onRow?.inSet === true;
/** An act of a set in our words. */
export const setActLabel = (act: string): string =>
  buttonEntry(act)?.button.label ??
  STEP_CATALOG[act as StepRowKind]?.onRow?.label ??
  act;
/** The acts a set may hold, in the order of the catalogue. */
export const actsForSets = (): readonly SetActKind[] =>
  Object.values(STEP_CATALOG).flatMap(({ kind, inSet }) =>
    // A list read from the records is closed to the ordinary set builder.
    (inSet && !inSet.reviewedList && buttonEntry(kind)) || actOnList(kind)
      ? [kind as SetActKind]
      : [],
  );

/** A page of "Records from a file" of this design that a step brings a list by. */
export interface SetList {
  /** The key of its step. */
  readonly key: string;
  readonly stepId: string;
  readonly entityId: string;
  readonly page: string;
  readonly title: string;
}
/** A set in one design, with the pages its lists come by. */
export type SetHere = ReadySet & { readonly lists?: readonly SetList[] };
export function setIn(set: ReadySet, design: unknown): SetHere {
  if (!set.steps.some(({ lists }) => lists)) return set;
  const pages = fileImportDeclarations(design).flatMap((one) => {
    const { entityId, step, title } = one;
    const kind =
      step && rowStepOf(design, entityId, step.operationId, step.kind)?.kind;
    return kind ? [{ entityId, kind, title, page: importIdOf(one) }] : [];
  });
  const labels = new Map(
    rows(design, 'entities').map((one) => [
      String(one.entityId),
      String(one.label),
    ]),
  );
  return {
    ...set,
    lists: set.steps.flatMap(({ stepId, act, lists }) =>
      lists
        ? pages.flatMap(({ kind, entityId, page, title }): SetList[] =>
            kind === act
              ? [
                  {
                    key: `${stepId}:${act}.${page}`,
                    stepId,
                    entityId,
                    page,
                    // Two types may have a page of one name.
                    title: `${labels.get(entityId) ?? entityId}: ${title ?? setActLabel(act)}`,
                  },
                ]
              : [],
          )
        : [],
    ),
  };
}
/** The mark of a list that was given for a step: `list:` and the step's key. */
export const LIST_GIVEN = 'list:';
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
    const review = inSetOf(step.act)?.reviewedList;
    if (review) {
      if (
        step.when ||
        step.each ||
        step.answers.some((one) => {
          const question = one.answer ? questions.get(one.answer) : null;
          return !question || question.type === 'rows' || !question.required;
        }) ||
        new Set(step.answers.map((one) => one.answer)).size !==
          step.answers.length ||
        set.steps.some((other) => other !== step && other.act === step.act)
      )
        return `“${step.label}” must be read once and answered by the person who agrees.`;
      const prior = set.steps
        .slice(0, set.steps.indexOf(step))
        .find((one) => review.before.some((kind) => kind === one.act));
      if (prior) return `“${step.label}” has to come before “${prior.label}”.`;
      const start = set.steps
        .slice(set.steps.indexOf(step) + 1)
        .find((one) => one.act === review.startsWith);
      if (start) return `“${start.label}” has to come before “${step.label}”.`;
    }
    const problem = actOnList(step.act)
      ? listStepProblem(step, questions)
      : stepProblem(step, questions);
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

/** The same of a step that is done with a list. */
function listStepProblem(
  { each, when, answers, lists, typed }: ReadySetStep,
  questions: ReadonlyMap<string, ReadySetQuestion>,
): string | null {
  if (!lists || each !== undefined || answers.length)
    return 'it is done with a list that a person gives, and answers nothing else.';
  if (when !== undefined && questions.get(when)?.type !== 'yesNo')
    return 'it waits for a yes to a question that is not one of yes or no.';
  if (!typed) return null;
  const from = questions.get(typed.each);
  const column = (id: string) =>
    from?.type === 'rows' &&
    from.asks.find(({ questionId }) => questionId === id);
  return column(typed.of) &&
    typed.sides.every((id) => {
      const side = column(id);
      return side && side.type === 'amount';
    }) &&
    (questions.get(typed.currency)?.type ?? 'rows') !== 'rows'
    ? null
    : 'the amounts that are typed for it are asked by no question.';
}

function stepProblem(
  step: ReadySetStep,
  questions: ReadonlyMap<string, ReadySetQuestion>,
): string | null {
  if (!buttonEntry(step.act) || !inSetOf(step.act))
    return 'this act cannot stand in a ready-made set.';
  if (step.lists || step.typed) return 'this act is not done with a list.';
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
  readonly act: SetActKind;
  readonly answers: SetAnswers;
  /** The list it is done with. */
  readonly list?: SetListGiven;
}
export interface SetListGiven {
  readonly entityId: string;
  readonly page: string;
  /** What was said of a file on its page, as that page kept it. */
  readonly given?: string;
  /** Amounts that were typed: of what, and on which side. */
  readonly typed?: {
    readonly currency: string;
    readonly rows: readonly {
      readonly of: string;
      readonly sides: readonly [string, string];
    }[];
  };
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
/** The key of a step that brings what is missing of a list of which a part was
 * taken back: that of the list, and which time it is. */
export const missingKey = (key: string, time: number): string =>
  `${listOfKey(key)}+${String(time)}`;
export const listOfKey = (key: string): string => key.replace(/\+\d+$/u, '');
/** So long is what was said of one list, at most. */
const LIST_SAID = 60_000;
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
export const answersKept = (set: SetHere, given: SetAnswers): SetAnswers => {
  const kept: Record<string, string> = {};
  for (const { key, question } of askedOf(set, given)) {
    const value = pickedIn(question, (given[key] ?? '').trim());
    if (value) kept[key] = value;
  }
  for (const { key } of set.lists ?? []) {
    const said = given[LIST_GIVEN + key];
    if (said && said.length <= LIST_SAID) kept[LIST_GIVEN + key] = said;
  }
  const planned = new Set(plannedSteps(set, kept).map(({ key }) => key));
  for (const [key, value] of Object.entries(given))
    if (
      value === 'yes' &&
      key.startsWith(LEFT_OUT) &&
      /^[^+]*(?:\+\d{1,3})?$/u.test(key) &&
      planned.has(listOfKey(key.slice(LEFT_OUT.length)))
    )
      kept[key] = 'yes';
  return kept;
};

/** The acts these answers come to, in the order of the set, those that a
 * person left out as well. */
export function plannedSteps(
  set: SetHere,
  answers: SetAnswers,
): readonly SetStepPlan[] {
  const questions = new Map(set.questions.map((one) => [one.questionId, one]));
  return set.steps.flatMap((step) => {
    if (step.when !== undefined && answers[step.when] !== 'yes') return [];
    if (step.lists)
      return (set.lists ?? [])
        .filter(({ stepId }) => stepId === step.stepId)
        .flatMap(({ key, entityId, page, title }, at): SetStepPlan[] => {
          const given = answers[LIST_GIVEN + key];
          const typed = at === 0 ? typedOf(step, questions, answers) : null;
          return given || typed
            ? [
                {
                  key,
                  label: title,
                  act: step.act as StepRowKind,
                  answers: {},
                  list: {
                    entityId,
                    page,
                    ...(given && { given }),
                    ...(typed && { typed }),
                  },
                },
              ]
            : [];
        });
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

/** The amounts that were typed for a step; null where there is none. */
function typedOf(
  { typed }: ReadySetStep,
  questions: ReadonlyMap<string, ReadySetQuestion>,
  answers: SetAnswers,
): SetListGiven['typed'] | null {
  const each = typed && questions.get(typed.each);
  if (each?.type !== 'rows') return null;
  const all = rowsFilled(each, answers).flatMap((at) => {
    const said = (id: string) =>
      (answers[`${each.questionId}.${String(at)}.${id}`] ?? '').trim();
    const sides = typed!.sides.map(said) as [string, string];
    return sides.some(Boolean) ? [{ of: said(typed!.of), sides }] : [];
  });
  return all.length
    ? { currency: answers[typed!.currency] ?? '', rows: all }
    : null;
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
  | { readonly act: SetActKind; readonly answers: SetAnswers }
  | { readonly stays: string };
/** The acts whose work cannot go while the work of this one stands. */
export const keptBy = (act: SetActKind): readonly StepKind[] =>
  inSetOf(act)?.takenBack.keeps ?? [];
/** A list that posts: it rests on all that was done before it. */
export const postsList = ({ act, list }: Pick<SetStepPlan, 'act' | 'list'>) =>
  list !== undefined && STEP_CATALOG[act].posts === true;
/** Why a step stays with another one that stays. */
export const staysWith = (label: string): string =>
  `It stays, because “${label}” stays and needs it.`;
/** And why nothing goes where not all of it can. */
export const nothingGoes = (label: string): string =>
  `It stays for now: “${label}” has to stay, and lists go back only together with all that came after and before them.`;
/**
 * How the done steps of a set are taken back: first the lists that post, last
 * first, because each rests on all that was done before it; then those that
 * others wait for (`keeps`), then the rest, last first. What stays keeps with it what it
 * cannot stand without.
 */
export function backOf(
  done: readonly Pick<
    SetStepPlan,
    'key' | 'label' | 'act' | 'answers' | 'list'
  >[],
): readonly { readonly key: string; readonly back: SetStepBack }[] {
  const held = new Map<string, string>();
  for (const { act, label } of done) {
    const back = inSetOf(act)?.takenBack;
    if (!back || 'stays' in back)
      for (const kept of keptBy(act)) held.set(kept, label);
  }
  const back = [...done].reverse();
  const own = back.filter((one) => !postsList(one));
  return [
    ...back.filter(postsList),
    ...own.filter(({ act }) => keptBy(act).length),
    ...own.filter(({ act }) => !keptBy(act).length),
  ].map(({ key, act, answers, list }) => {
    const by = held.get(act);
    if (list)
      return {
        key,
        back:
          by === undefined ? { act, answers: {} } : { stays: staysWith(by) },
      };
    const back = inSetOf(act)?.takenBack;
    if (!back) return { key, back: { stays: 'It cannot be taken back.' } };
    if ('stays' in back) return { key, back: { stays: back.stays } };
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
    const label = setActLabel(act);
    const stepId = `step${String(at + 1)}`;
    if (actOnList(act))
      return {
        step: { stepId, label, act, lists: true as const, answers: [] },
        questions: [],
      };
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
