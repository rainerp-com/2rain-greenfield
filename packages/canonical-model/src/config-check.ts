/**
 * SETUP-CHECK-1: is there, for every thing a
 * whole design asks for, somebody or a step that can give it (WHO), of a thing
 * that exists (WHAT), in a place they can reach (WHERE), while it is still open
 * (WHEN), without needing first what comes after it (ORDER)?
 *
 * The walk reads statements (`config-contract.ts`) and nothing else: no kind of
 * block, record type, field or trade has a name here. It has two rounds. In the
 * first every stage that a move leads to counts as reached; what cannot be met
 * even then is a fault of its own. In the second a stage counts only when acts
 * lead there whose own needs are met by what was reached before. What is met in
 * the first and never in the second waits for itself: that is ORDER.
 *
 * Every other record is taken to help as much as it can, as in
 * `record-wait-ring.ts`: "does not hold" is never a guess. But where another
 * record can end so that this one is stuck for ever, that is told
 * (`waitsForEver`). What an ordinary act waits for is a hint. What hangs on two
 * stored values, on an engine's inside or on code, on a value that the system
 * works out, on a key nobody names (`unstated`) or on more than is followed is
 * "not known", and "not known" is never good. SETUP-CHECK-3: nothing counts as
 * good because it was not proven wrong. Whatever is met, given or possible says
 * why, out of a closed list (`REASONS`), and has no other way to say yes. Its best word for people is "nothing found"
 * (`VERDICT_WORDS`): it never says that a set-up works.
 */
import {
  checkAct,
  heldBehaviors,
  sideOf,
  type ActValue,
} from './act-behavior.js';
import type { StatedAnswer } from './code-ring.js';
import { alsoOf } from './config-blocks.js';
import {
  casesOfValues,
  conditionsCan,
  neededValues,
  operandKeyOf,
  sayCase,
  operandsOf,
  type AskedCondition,
  type ConditionAnswer,
  type ValueDomain,
} from './config-condition.js';
import { keyIn, unnamedIn } from './config-keys.js';
import {
  configBlocks,
  isMove,
  met,
  namedKeys,
  notKnown,
  type Act,
  together as asked,
  type ActRight,
  type Approver,
  type Company,
  type Gives,
  type Makes,
  type Met,
  type Need,
  type NotKnown,
  type Person,
  type Reason,
  type Because,
  type Some,
  whereAsked,
  type Runs,
  type Stages,
  type Statement,
  type Value,
  type Want,
} from './config-contract.js';
import { byNameOnlyPermissions, selectionHolds } from './permission-by-name.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';
import {
  MAX_WALK_STATES,
  worldOf,
  type Answer,
  type Block,
  type Ground,
  type WayStep,
  type World,
} from './config-walk.js';
import {
  inspectValidation,
  VALIDATION_NODE_VERSION,
  type ResolvedOperand,
} from './formula-validation.js';
import { roleChoiceGrants } from './role-choices.js';
import { OWNER_SEAT_ROLE } from './time-clock.js';
import { companyRoleKey } from './role-reads.js';

export type Question =
  | 'what'
  | 'who'
  | 'where'
  | 'when'
  | 'order'
  | 'whole'
  | 'open'
  /** It has a box somewhere, and no box says that it will be needed. */
  | 'marked'
  /** It is asked for, and then taken from nobody. */
  | 'refused';
export interface Finding {
  readonly answer: 'doesNotHold' | 'notKnown';
  readonly question: Question;
  readonly block: string;
  /** The act, stage, run or section it is about. */
  readonly subject: string;
  /** The record type it is about; absent: the whole design. */
  readonly entityId?: string;
  /** Or these: every type whose own answer it takes away. */
  readonly entityIds?: readonly string[];
  /** What is asked for, by its ID; absent for a stage or a run. */
  readonly of?: string;
  /** The shortest way to stand before it, in plain words. */
  readonly story: string;
  readonly cure: string;
  /** Nobody there holds the right to press it. In one company of several that
   * is no fault, where somebody does it in another one. */
  readonly nobody?: true;
  /** GATE-1: whoever presses it cannot put it right there, and it can still be
   * filled in: on another record, or by somebody else. */
  readonly later?: true;
  /** GATE-1: nothing leads on from that stage but the way back to where the record
   * was before, and that is shut for good. Whether the work is over there, or the
   * record waits to go on, no design says. */
  readonly back?: true;
  /** The shortest way to the place where it stops. */
  readonly way?: readonly WayStep[];
}
/** What a hint is about: a closed list, and those that weigh most come first. */
export const HINT_KINDS = Object.freeze({
  onlyArchive: 'nothing leads on any more, and only Archive is left',
  neverThere: 'an act stands in a stage where it never works',
  wayBack:
    'the only way out of a stage leads back, and it is shut for good: right if the work is over there',
  otherAnswer: 'with one answer it is refused, wherever the others stand',
  fillInLater:
    'it can still be filled in, on another record or by somebody else, and nothing says beforehand that it is needed',
  fillIn: 'whoever is refused can fill it in there, and press again',
  nobodyHere: 'nobody does it here, and somebody or something else does',
  waits: 'what it waits for, or is refused for',
  tells: 'what it does or leaves out, and nothing is refused for it',
});
export type HintKind = keyof typeof HINT_KINDS;
const inOrder = (hints: Iterable<Hint>): readonly Hint[] => {
  const kinds = Object.keys(HINT_KINDS);
  return [...hints].sort(
    (a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind),
  );
};
/** True, and nothing is stopped by it: what an act waits for in a set-up that is
 * right, or what a person should know. */
export interface Hint {
  readonly kind: HintKind;
  /** The act, or the company, it is about. */
  readonly subject: string;
  /** The record types the words concern, including any linked act's type. */
  readonly entityIds?: readonly string[];
  readonly story: string;
  readonly cure?: string;
}
/** Keep the same advice once, without losing the types it concerns in any of
 * the ways it was found. The most recent words remain as before. */
function keepHint(hints: Map<string, Hint>, one: Hint): void {
  const key = `${one.subject} ${one.story}`;
  const entityIds = [
    ...new Set([
      ...(hints.get(key)?.entityIds ?? []),
      ...(one.entityIds ?? []),
    ]),
  ];
  hints.set(key, { ...one, ...(entityIds.length && { entityIds }) });
}
/** What people read. “Holds” is never told as “works”: the check knows only
 * what was stated, and a setup can be unwise and still hold. */
export const VERDICT_WORDS = Object.freeze({
  holds: 'nothing found',
  doesNotHold: 'something does not fit',
  notKnown: 'not known',
});
export interface ConfigReport {
  readonly verdict: 'holds' | 'doesNotHold' | 'notKnown';
  readonly findings: readonly Finding[];
  /** How many needs were asked. */
  readonly asked: number;
  /** What it takes for granted, a sentence each. */
  readonly takes: readonly string[];
  /** Decided too, and yet only a hint: it takes nothing from “nothing found”. */
  readonly hints: readonly Hint[];
  /** The same three answers for each record type by itself. */
  readonly types: ReadonlyMap<string, ConfigReport['verdict']>;
  /** Acts that wait for something that is wrong elsewhere, by record type: the
   * fault is told once, where it is, and these are not good either. */
  readonly waiting: ReadonlyMap<string, readonly string[]>;
  /** Of each type of which nothing was found: ways that can be pressed, on
   * which every act of it is done. */
  readonly ways: ReadonlyMap<string, readonly (readonly WayStep[])[]>;
  /** The acts it calls possible: in which stages, and by whom. */
  readonly can: readonly PossibleAct[];
  /** Why what it calls met is met, and how often. */
  readonly because: ReadonlyMap<Reason, number>;
}
export interface PossibleAct {
  readonly act: Act;
  readonly stages: readonly (string | null)[];
  readonly by: readonly string[];
  /** Values with which its conditions hold, by stage and field, where it has
   * any: an example, taken from the cases that were walked. */
  readonly with: ReadonlyMap<string | null, Readonly<Record<string, string>>>;
}
/** Work one design may cost, counted and never timed: past it, "not known". */
export const MAX_CONFIG_WORK = 20_000_000;
/** Sets of answers of programs and of a check's cases that are followed; ways
 * inside an act. Past each, “not known”. */
export const MAX_ANSWER_SETS = 5_000;
export const MAX_MUST_CASES = 4_000;
export const MAX_WAYS_INSIDE = 1_000;
class TooLarge extends Error {}

/** A record type without stages stands in this one from its first day. */
const ONLY = '*';
interface No {
  readonly can: 'no';
  readonly question: Question;
  readonly why: string;
}
/** The one way to answer: met for a reason, not met, or not known. */
export type Said = Met | ((NotKnown | No) & { readonly need?: Need });
/** Only what a person types can be made to fit. */
const isTyped = (one: Said) =>
  one.can === 'yes' && (one.because === 'box' || one.because === 'must');
const no = (question: Question, why: string): No => ({
  ...{ can: 'no', question, why },
});
/** What was found wrong; none is no answer: then there is a reason. */
export type Told<T> =
  Met | NotKnown | { readonly can: 'no'; readonly told: Some<T> };
/** What `find` finds in each of those that ask; `because`: it found nothing. */
const toldOr = <L, T>(
  asked: Some<L>,
  find: (one: L) => readonly T[],
  because: Because,
): Told<T> => {
  const [first, ...rest] = asked.flatMap(find);
  return first === undefined
    ? met(because)
    : { can: 'no', told: [first, ...rest] };
};
/** What these conditions can be, as an answer. */
const decided = (answer: ConditionAnswer): Said =>
  answer.can === 'surely'
    ? met('values')
    : answer.can === 'never'
      ? no('what', 'No value there passes it.')
      : notKnown(
          answer.can === 'maybe'
            ? (answer.why ?? '')
            : `It has ${String(answer.cases)} cases, more than are followed.`,
        );
/** The same for each of some. */
const eachOf = <T, U>(
  [first, ...rest]: Some<T>,
  make: (one: T) => U,
): Some<U> => [make(first), ...rest.map(make)];
/** Of several, the worst: what is not met, then what is not known. */
const worstOf = (all: Some<Said>, because: Because): Said =>
  all.find(({ can }) => can === 'no') ??
  all.find(({ can }) => can === 'open') ??
  met(because);
type Step = NonNullable<Act['also']>[number];
/** A need that is a condition on values, and the values it reads. */
type Rule = Need & { readonly want: Extract<Want, { kind: 'holds' }> };
const reads = ({ want }: Rule) => operandsOf(want.predicate);
const readsOwn = (rule: Rule, id: string | undefined) =>
  reads(rule).some((one) => one.kind !== 'path' && operandKeyOf(one) === id);
/** The need it is about, where that is no need of the act itself. */
const about = (need: Need, said: Said): Said =>
  said.can === 'yes' ? said : { ...said, need };
interface Stop {
  readonly need: Need | null;
  readonly said: No;
}
interface Unsure {
  readonly need: Need | null;
  readonly why: string;
}
/** Whether an act can be done where a record stands. */
export type Stand =
  | Met
  | { readonly can: 'no'; readonly stops: Some<Stop> }
  | { readonly can: 'open'; readonly opens: Some<Unsure> };
const stopsOf = (one: Stand): readonly Stop[] =>
  one.can === 'no' ? one.stops : [];

/** Whether a line that shows a value stands in this act. */
const showsIn = (act: Act, value: string) =>
  act.shows.some((box) => box.value === value);
const fillsIn = (act: Act, value: string) =>
  act.fills.some((one) => one.value === value && !one.mayFail);
const yesOf = (act: Act) => act.needs.find((need) => need.want.kind === 'yes');

/** What an engine asks inside an act, as needs between blocks, for one company
 * with its answers. */
function insideOf(
  act: Act,
  company: Company | undefined,
): { readonly needs: readonly Need[]; readonly values: readonly Value[] } {
  const { contract, answers, binds = {} } = act.inside!;
  const need = (want: Want, says: string, more: Partial<Need> = {}): Need => ({
    ...{ block: 'inside of an act', where: { at: 'own' }, otherwise: 'refuse' },
    ...{ says, want },
    cure: 'Choose another answer, or bring the value to the act.',
    ...more,
  });
  const whole = (kind: 'never' | 'open', why: string) =>
    need({ kind, why }, `“${contract.label}” has to be possible inside`);
  const own =
    answers.find((one) => one.company === company?.name) ??
    answers.find((one) => one.company === undefined);
  if (!own)
    return {
      needs: [whole('open', 'Nobody has said what this company chose for it.')],
      values: [],
    };
  const needs: Need[] = [];
  // A question or an answer that the contract does not have is not known, and
  // counts as not answered: never as met (CHECK-JOIN-1).
  const chosen: Record<string, string> = {};
  for (const [id, one] of Object.entries(own.chosen)) {
    const asked = contract.choices.find((choice) =>
      [choice.id, ...(choice.sides ?? []).map((s) => sideOf(choice.id, s))]
        // One answer for all sides, or one for each.
        .includes(id),
    );
    if (asked?.answers.some((answer) => answer.id === one)) chosen[id] = one;
    else
      needs.push(
        whole(
          'open',
          asked
            ? `“${asked.label}” is answered “${one}”, and nobody has stated what that asks for.`
            : `It is said how “${id}” is answered, and nobody has stated that question.`,
        ),
      );
  }
  // An answer that is a setting is read there. A copy of it can be wrong.
  for (const { id, label, setting, answers } of contract.choices) {
    if (setting === undefined) continue;
    const is = company?.settings?.[setting];
    if (is !== undefined && !answers.some((answer) => answer.id === is)) {
      delete chosen[id];
      needs.push(
        whole(
          'open',
          `“${label}” is a setting of the company (${setting}). It says “${is}”, and nobody has stated what that asks for.`,
        ),
      );
      continue;
    }
    const said = chosen[id];
    if (is !== undefined && (said === undefined || said === is))
      chosen[id] = is;
    else
      needs.push(
        is === undefined
          ? whole(
              'open',
              `“${label}” is a setting of the company (${setting}), and what it says there is not given.`,
            )
          : whole(
              'never',
              `“${label}” is answered “${said!}” here, and the setting of the company says “${is}”.`,
            ),
      );
  }
  for (const { fault, says } of checkAct(contract, { chosen }).faults)
    needs.push(whole(fault === 'not checked' ? 'open' : 'never', says));
  const values = Object.entries(contract.values).flatMap(
    ([id, value]: [string, ActValue]): Value[] =>
      typeof value === 'object' && value.is === 'setUp'
        ? [{ id, ...value }]
        : [],
  );
  // What the button or the item answers is not known here: each way counts.
  const left = contract.choices.filter(
    ({ id, sides }) =>
      chosen[id] === undefined &&
      !sides?.every((side) => chosen[`${id}@${side}`] !== undefined),
  );
  const shut = left.find(({ width }) =>
    ['company', 'recordType'].includes(width),
  );
  const stop = (why: string) => ({
    needs: [...needs, whole('open', why)],
    values,
  });
  if (shut && shut.setting === undefined)
    return stop(`“${shut.label}” is not answered.`);
  let ways: Record<string, string>[] = [chosen];
  for (const choice of left)
    ways = ways.flatMap((way) =>
      choice.answers.map((one) => ({ ...way, [choice.id]: one.id })),
    );
  if (ways.length > MAX_WAYS_INSIDE)
    return stop('It has more ways inside than are followed.');
  /** Settings of which nobody has told the answer, and with which answers of
   * them each need is asked. */
  const untold = left.filter(({ setting }) => setting !== undefined);
  const told = new Map<string, { one: Need; under: Set<string> }>();
  const under = new Set<string>();
  let now = '';
  const tell = (...one: Parameters<typeof need>) => {
    const key = JSON.stringify([one[0], one[2]?.refusal]);
    const known = told.get(key) ?? { one: need(...one), under: new Set() };
    told.set(key, known);
    known.under.add(now);
  };
  const named = (value: string) => {
    const known = contract.values[value];
    return typeof known === 'string' ? known : (known?.label ?? value);
  };
  const possible = (way: Record<string, string>) =>
    !(contract.impossible ?? []).some(({ when }) =>
      Object.entries(when).every(([choice, some]) =>
        (
          contract.choices
            .find(({ id }) => id === choice)
            ?.sides?.map((side) => way[`${choice}@${side}`] ?? way[choice]) ?? [
            way[choice],
          ]
        ).some((one) => one !== undefined && some.includes(one)),
      ),
    );
  for (const way of ways.filter(possible)) {
    now = untold.map(({ id }) => way[id]).join(' ');
    under.add(now);
    const held = heldBehaviors(contract, way);
    const sure = new Set(
      held.fills.filter(({ said }) => !said.mayFail).map(({ value }) => value),
    );
    for (const { value, said } of held.needs) {
      const words = `${named(value)} is needed inside${said.neededWhen ? ' in some cases' : ''} (${said.refusal!})`;
      const known = contract.values[value];
      const to =
        binds[value] ??
        (typeof known === 'object' && known.is === 'setUp' ? value : undefined);
      const refusal = said.refusal!;
      if (sure.has(value)) tell({ kind: 'met', because: 'stated' }, words);
      else if (showsIn(act, value))
        tell({ kind: 'met', because: 'box' }, words);
      else if (to === undefined)
        tell(
          {
            kind: 'never',
            why: `Nothing of the record is ${named(value)}, and the action does not ask for it.`,
          },
          words,
          { refusal },
        );
      else
        tell({ kind: 'filled', value: to }, words, {
          ...{ refusal, cure: 'Mark the box, or let the action ask for it.' },
        });
    }
    for (const { value, said, by } of held.refuses)
      if (binds[value] !== undefined)
        tell(
          { kind: 'refused', value: binds[value] },
          `${named(value)} is taken from nobody inside: ${by} (${said.refusal!})`,
          {
            refusal: said.refusal!,
            cure: 'Take the box off, or choose an answer that uses it.',
          },
        );
  }
  // What each answer of an untold setting asks is asked for sure.
  const which = untold.map(({ label }) => `“${label}”`).join(' and ');
  for (const { one, under: some } of told.values())
    needs.push(some.size === under.size ? one : { ...one, untold: which });
  return { needs, values };
}

/** What every block says of this design, asked once for all companies. */
const statementsOf = (design: unknown): readonly Statement[] =>
  configBlocks().map((block) => block.states(design));

/** Everything a design's blocks state, put together once. */
export type Whole = ReturnType<typeof together>;
export function together(
  design: unknown,
  company?: Company,
  statements = statementsOf(design),
) {
  const acts = new Map<string, Act>();
  const stages = new Map<string, Stages>();
  /** Rows beside those, one for each role that books or clocks. */
  const rowsBeside = new Map<string, Stages[]>();
  /** Filled in at a save, by nobody else (`only`) or where nobody did. */
  const keeps = new Map<string, { only: boolean; gives: Gives }>();
  /** Of a value a program alone fills in: all it may be, and whose it is. */
  const answers = new Map<string, { stated: StatedAnswer; by: string }>();
  /** What only a company's own program writes, by the program's name. */
  const programs = new Map<string, Set<string>>();
  const byOthers = new Set<string>();
  const values = new Map<string, Value>();
  /** Rights that stand in no design, and the right that brings each. */
  const rights = new Map<string, string>();
  const runs: Runs[] = [];
  const open: NonNullable<Statement['open']>[number][] = [];
  const more = new Map<string, Need[]>();
  for (const said of statements) {
    for (const act of said.acts ?? []) acts.set(act.actId, act);
    for (const one of said.stages ?? [])
      if (one.row === undefined) stages.set(one.entityId, one);
      else
        rowsBeside.set(one.entityId, [
          ...(rowsBeside.get(one.entityId) ?? []),
          one,
        ]);
    for (const one of said.values ?? []) values.set(one.id, one);
    for (const one of said.rights ?? []) rights.set(one.permissionId, one.with);
    for (const one of said.keeps ?? []) {
      const known = keeps.get(one.value);
      if (!known || one.only)
        keeps.set(one.value, { only: one.only === true, gives: one.gives });
      if (one.by === undefined) byOthers.add(one.value);
      else if (one.only) {
        programs.set(
          one.by,
          (programs.get(one.by) ?? new Set()).add(one.value),
        );
        if (one.gives.kind === 'stated')
          answers.set(one.value, { stated: one.gives.answers, by: one.by });
      }
    }
    for (const { actId, need } of said.needs ?? [])
      more.set(actId, [...(more.get(actId) ?? []), need]);
    runs.push(...(said.runs ?? []));
    open.push(...(said.open ?? []));
  }
  open.push(...unstated(design));
  // What starts by itself asks its needs of the record that starts it.
  for (const { runId, block, label, startedBy, needs } of runs) {
    if (!needs?.length) continue;
    const entityId =
      'makes' in startedBy ? startedBy.makes : startedBy.entityId;
    if (entityId === undefined)
      open.push({
        ...{ block, subject: runId },
        why: `“${label}” needs something, and no record starts it that could be asked for it.`,
      });
    else
      acts.set(`run ${runId}`, {
        ...{ actId: `run ${runId}`, block, label, entityId, runs: true },
        by: { kind: 'person', rights: [] },
        // One that a value or a day starts may find its record anywhere.
        ...('other' in startedBy
          ? {}
          : {
              from: [
                'entersStage' in startedBy
                  ? startedBy.entersStage
                  : (stages.get(entityId)?.initial ?? ONLY),
              ],
            }),
        ...{ shows: [], fills: [], needs },
      });
  }
  const also = alsoOf(design);
  /** What a condition reads of a row beside the stages, as stages of that row. */
  const inRow = (entityId: string, need: Need): Need => {
    const { want } = need;
    if (want.kind !== 'reads') return need;
    const states = rowsBeside
      .get(entityId)
      ?.find(({ row }) => row === want.row)?.states;
    const asked = want.any.flat();
    if (
      need.where.at !== 'own' ||
      !states?.every(({ reads }) =>
        asked.every(({ name }) => reads?.[name] !== undefined),
      )
    )
      return {
        ...need,
        want: {
          kind: 'open',
          why: 'It looks at what stands beside the stages of that record, and nobody has stated that.',
        },
      };
    const stateIds = states
      .filter(({ reads }) =>
        want.any.some((all) =>
          all.every(({ name, is, value }) => (reads![name] === value) === is),
        ),
      )
      .map(({ stateId }) => stateId);
    return { ...need, want: { kind: 'stage', row: want.row, stateIds } };
  };
  for (const [actId, act] of acts) {
    const inside = act.inside ? insideOf(act, company) : undefined;
    for (const one of inside?.values ?? []) values.set(one.id, one);
    acts.set(actId, {
      ...act,
      needs: [
        ...act.needs,
        ...(more.get(actId) ?? []),
        ...(inside?.needs ?? []),
      ].flatMap((need) => {
        const unless = need.want.kind === 'limit' && need.want.mayNeed?.unless;
        return unless && company?.settings?.[unless.setting] === unless.is
          ? []
          : [inRow(act.entityId, need)];
      }),
      ...(also.has(actId) ? { also: also.get(actId)! } : {}),
      ...(act.by.kind === 'person' && act.inside?.contract.rights
        ? { by: withRights(act.by, act.inside.contract.rights) }
        : {}),
    });
  }
  // Whoever presses an act takes the rights of what it does as well, also of
  // what may stay undone; and where that is a record every company shares, a role
  // gives nobody the press.
  for (const [actId, act] of acts) {
    if (!act.also || act.by.kind !== 'person') continue;
    const steps = act.also.flatMap((step) => {
      const by = acts.get(step.actId)?.by;
      return by?.kind === 'person' ? [by] : [];
    });
    acts.set(actId, {
      ...act,
      by: {
        ...withRights(act.by, ...steps.map((by) => by.rights)),
        ...(steps.some((by) => by.shared) ? { shared: true as const } : {}),
      },
    });
  }
  // A record that is made without its form meets what its form would ask.
  const makers = new Map(
    [...acts.values()]
      .filter(({ makes }) => makes)
      .map((one) => [one.entityId, one] as const),
  );
  for (const [actId, act] of acts) {
    const asked = (act.alsoMakes ?? []).flatMap((made) => {
      const { copies, entityId, gives = [] } = made;
      if (!copies) return [];
      const maker = makers.get(entityId);
      return (maker?.needs ?? []).flatMap((need): Need[] => {
        const { want, where } = need;
        // It is made where its form would be refused, or would not.
        if (want.kind === 'stage' && where.at === 'linked') {
          const back = where.relationId === made.back;
          const from = copies.find(({ to }) => to === where.relationId)?.from;
          return back
            ? [{ ...need, where: { at: 'own' } }]
            : from && !made.each
              ? [{ ...need, where: { at: 'linked', relationId: from } }]
              : [];
        }
        if (
          want.kind !== 'filled' ||
          want.asked === false ||
          where.at !== 'own' ||
          need.otherwise === 'warn'
        )
          return [];
        // The company has it or not, whoever makes the record.
        if (values.get(want.value)?.is === 'setUp') return [need];
        const as = (one: Want): Need[] => [{ ...need, want: one }];
        const pair = copies.find(({ to }) => to === want.value);
        // The button asks for its own copies; what else needs them does not.
        if (pair && act.needs.some((one) => valueOf(one.want) === pair.from))
          return [];
        if (pair)
          return as(
            made.each
              ? {
                  kind: 'open',
                  why: 'It is copied from each record that links here, and nobody has said that it is filled in there.',
                }
              : { kind: 'filled', value: pair.from },
          );
        if (
          gives.some(({ to }) => to === want.value) ||
          fillsIn(maker!, want.value)
        )
          return as({ kind: 'met', because: 'made' });
        return as(
          keeps.has(want.value)
            ? {
                kind: 'open',
                why: 'Something fills it in by itself, and what it may be is not followed.',
              }
            : {
                kind: 'never',
                why: `“${act.label}” makes that record and does not put it in.`,
              },
        );
      });
    });
    if (asked.length)
      acts.set(actId, { ...act, needs: [...act.needs, ...asked] });
  }
  const of = new Map<string, Act[]>();
  for (const act of acts.values())
    of.set(act.entityId, [...(of.get(act.entityId) ?? []), act]);
  for (const own of programs.values())
    for (const value of own) if (byOthers.has(value)) own.delete(value);
  return {
    ...{ acts, of, stages, keeps, answers, programs, values, rights },
    ...{ runs, open, rows: rowsBeside },
  };
}
const withRights = (
  by: Extract<Act['by'], { kind: 'person' }>,
  ...more: readonly (readonly ActRight[])[]
) => ({
  ...by,
  rights: asked([by.rights, ...more].flat()),
});

/** Of every ID of the design, the record types it belongs to. */
function owners(design: unknown): ReadonlyMap<string, string> {
  const of = new Map<string, string>();
  for (const { entityId } of rows(design, 'entities'))
    of.set(String(entityId), String(entityId));
  for (const f of rows(design, 'fields'))
    of.set(String(f.fieldId), target(f.entity));
  for (const r of rows(design, 'relations'))
    of.set(String(r.relationId), target(r.sourceEntity));
  for (const op of rows(design, 'operations'))
    of.set(String(op.operationId), target((op.effect as Json).entity));
  for (const q of rows(design, 'queries'))
    of.set(String(q.queryId), target(q.sourceEntity));
  for (const m of rows(design, 'stateMachines')) {
    of.set(String(m.machineId), target(m.entity));
    of.set(stateFieldIdOf(m), target(m.entity));
    for (const s of rows(m, 'states'))
      of.set(String(s.stateId), target(m.entity));
    for (const t of rows(m, 'transitions'))
      of.set(String(t.transitionId), target(m.entity));
  }
  return of;
}
/** The record types that something of the design names, anywhere in it. */
function typesNamed(
  value: unknown,
  of: ReadonlyMap<string, string>,
  found = new Set<string>(),
): Set<string> {
  if (typeof value === 'string') {
    const entityId = of.get(value);
    if (entityId) found.add(entityId);
  } else if (value && typeof value === 'object')
    for (const one of Object.values(value)) typesNamed(one, of, found);
  return found;
}

/**
 * Parts of a design that no block has spoken for, at any depth, and those that a
 * block says it cannot state yet: never passed over. The record types that such
 * a part names are “not known” with it, and when it names none, every one is:
 * nobody can say what it does to them.
 */
export function unstated(design: unknown): NonNullable<Statement['open']> {
  const tree = namedKeys();
  const places = new Map<
    string,
    { why: string | undefined; named: Set<string> }
  >();
  let of: ReadonlyMap<string, string> | undefined;
  const look = (value: unknown, at: string, around: readonly unknown[]) => {
    const node = keyIn(tree, at.split('.')[0]!, undefined);
    const put = (place: string, what: unknown, why?: string) => {
      if (Array.isArray(what) && !what.length) return;
      const known = places.get(place) ?? { why, named: new Set<string>() };
      places.set(place, known);
      of ??= owners(design);
      typesNamed([around, what], of, known.named);
    };
    if (node) unnamedIn(value, node, at, put);
    else put(at, value);
  };
  for (const [section, value] of Object.entries(design as Json)) {
    if (!Array.isArray(value)) {
      if (value !== undefined) look(value, section, [value]);
      continue;
    }
    for (const row of value as Json[]) {
      if (row && !active(row)) continue;
      // A page and a lifecycle name others that a new key of theirs is not
      // about: the type itself, and whatever stands in the key, is.
      if (section === 'surfaces') look(row, section, [row.dataSource]);
      else if (section === 'stateMachines') {
        const { transitions, ...rest } = row;
        look(rest, section, [row.entity]);
        for (const one of rows({ transitions }, 'transitions'))
          look({ transitions: one }, section, [row.entity, one]);
      } else look(row, section, [row]);
    }
  }
  if (!places.size) return [];
  const all = rows(design, 'entities')
    .filter(active)
    .map(({ entityId }) => String(entityId));
  const touches = new Map(
    configBlocks().flatMap(({ open, touches }) =>
      touches
        ? Object.keys(open ?? {}).map((at) => [at, touches] as const)
        : [],
    ),
  );
  return [...places].map(([place, { why, named }]) => ({
    block: place,
    subject: place,
    why:
      why !== undefined
        ? `What “${place}” asks for is not known yet: ${why}.`
        : `Nothing says yet what “${place}” asks for.`,
    entityIds: named.size ? [...named] : (touches.get(place)?.(design) ?? all),
  }));
}

/** Who may do what in one company, by role or by person. */
interface Worker {
  readonly name: string;
  readonly owner: boolean;
  readonly roleKeys: readonly string[];
  /** Rights of each specific version, when supplied by the staff check. */
  readonly held?: ReadonlyMap<string, ReadonlySet<string>>;
  /** As many people as are needed. */
  readonly many: boolean;
}
/** What only a tick of a role brings (`roleChoiceGrants`): it stands in no list of
 * rights of the design, so that one is not missing there. */
const isTickMark = (permissionId: string): boolean =>
  /^northstar\.(?:roles|documents):permission\.|:permission\.document_(?:attach|paper|send)_/u.test(
    permissionId,
  );
// Stored role exclusions apply to their exact version. In a design with no
// stored version, a plain key still describes that role.
const sameRole = (held: string, asked: string) =>
  held === asked ||
  companyRoleKey(held) === asked ||
  companyRoleKey(asked) === held;

class Rights {
  readonly #byName: ReadonlySet<string>;
  readonly #there: ReadonlySet<string>;
  /** Whoever can hold rights: people, or one for each role and the owner. */
  readonly who: readonly Worker[];
  readonly #roles: ReadonlyMap<string, 'all' | readonly string[]>;
  /** The marks that the ticks of each role bring. */
  readonly #ticks: ReadonlyMap<string, ReadonlySet<string>>;
  constructor(
    design: unknown,
    readonly people: readonly Person[] | undefined,
    company: string | undefined,
    /** Rights of the platform, and the right that brings each. */
    readonly platform: ReadonlyMap<string, string>,
  ) {
    this.#byName = byNameOnlyPermissions(design);
    this.#there = new Set(
      rows(design, 'permissions')
        .filter(active)
        .map((p) => String(p.permissionId)),
    );
    const roles = rows(design, 'staffRoles');
    this.#roles = new Map(
      roles.map((r) => [
        String(r.roleKey),
        r.applicationPermissions as 'all' | string[],
      ]),
    );
    this.#ticks = new Map(
      roles.map((r) => [
        String(r.roleKey),
        new Set(roleChoiceGrants(design as Json, r as never).map(([id]) => id)),
      ]),
    );
    this.who = people
      ? people.map((one) => {
          // A role is held in a company, and gives nothing in another one.
          const here = one.roles.filter(
            ({ companies }) =>
              companies === 'all' ||
              company === undefined ||
              companies.includes(company),
          );
          return {
            name: one.name,
            owner: one.seat === 'owner',
            roleKeys: here.map(({ roleKey }) => roleKey),
            held: new Map(
              here.flatMap(({ roleKey, permissionIds }) =>
                permissionIds === undefined
                  ? []
                  : [[roleKey, new Set(permissionIds)] as const],
              ),
            ),
            many: false,
          };
        })
      : [
          { name: 'the owner', owner: true, roleKeys: [], many: false },
          ...roles.map((r) => ({
            name: `somebody with the role “${String(r.label)}”`,
            owner: false,
            roleKeys: [String(r.roleKey)],
            many: true,
          })),
        ];
  }
  there(permissionId: string): boolean {
    return (
      this.#there.has(permissionId) ||
      this.platform.has(permissionId) ||
      isTickMark(permissionId)
    );
  }
  holds(one: Worker, permissionId: string, not: readonly string[] = []) {
    const by = this.platform.get(permissionId) ?? permissionId;
    const usable = one.roleKeys.filter(
      (key) => !not.some((other) => sameRole(key, other)),
    );
    // A sealed role has its own grants, including the marks of its ticks.
    if (
      (this.#there.has(by) || isTickMark(by)) &&
      usable.some((key) => one.held?.get(key)?.has(by))
    )
      return true;
    const keys = usable
      .filter((key) => !one.held?.has(key))
      .map(companyRoleKey);
    if (keys.some((key) => this.#ticks.get(key)?.has(by))) return true;
    if (!this.#there.has(by)) return one.owner && isTickMark(by);
    if (one.owner && !not.includes(OWNER_SEAT_ROLE)) return true;
    return keys.some((key) => {
      const gives = this.#roles.get(key);
      return gives !== undefined && selectionHolds(gives, by, this.#byName);
    });
  }
  /** This right, or a mark that stands in for it. */
  has(
    one: Worker,
    { permissionId, or = [] }: ActRight,
    not?: readonly string[],
  ) {
    return [permissionId, ...or].some((id) => this.holds(one, id, not));
  }
  whoDoes(act: Act) {
    const { by } = act;
    if (by.kind === 'step') return null;
    const { ownOnly, notRoles = [] } = by;
    return this.who.filter((one) => {
      // Who may change only what they made has to be able to make one.
      const makes = ownOnly?.makes.every((right) => this.holds(one, right));
      const not = makes ? notRoles : [...notRoles, ...(ownOnly?.roles ?? [])];
      return (
        (!by.shared || one.owner) &&
        by.rights.every((right) =>
          this.has(one, right, right.to === 'press' ? not : []),
        )
      );
    });
  }
  /** Of those who do it, whoever does it on what others made as well. */
  onAll(act: Act) {
    if (act.by.kind !== 'person' || !act.by.ownOnly) return this.whoDoes(act);
    const { ownOnly, notRoles = [], ...by } = act.by;
    return this.whoDoes({
      ...act,
      by: { ...by, notRoles: [...notRoles, ...ownOnly.roles] },
    });
  }
  /** Whoever says yes has to be able to read what it is about; and to what
   * every company shares, only the owner can. */
  mayApprove(approver: Approver, permissionId: string, act: Act) {
    const { by } = act;
    return this.who.filter(
      (one) =>
        (by.kind !== 'person' ||
          ((!by.shared || one.owner) &&
            by.rights.every(
              (right) => right.to !== 'read' || this.has(one, right),
            ))) &&
        (approver.kind === 'owner'
          ? one.owner
          : approver.kind === 'anybody'
            ? this.holds(one, permissionId)
            : // move_approval_named requires the grant on the named role
              // itself. Other roles and the owner seat supply no such grant.
              one.roleKeys.some(
                (key) =>
                  sameRole(key, approver.roleKey) &&
                  this.holds(
                    { ...one, roleKeys: [key], owner: false },
                    permissionId,
                  ),
              )),
    );
  }
  /** For some asker, a person of its own for everybody's step: who they are. */
  approved(
    want: Extract<Want, { kind: 'yes' }>,
    act: Act,
    asked: readonly Approver[] = want.steps,
  ): { readonly by: string; readonly yes: readonly string[] } | undefined {
    const askers = this.whoDoes(act) ?? this.who;
    const steps = asked.map((one) =>
      this.mayApprove(one, want.permissionId, act),
    );
    const settle = (
      at: number,
      taken: readonly Worker[],
    ): readonly string[] | undefined => {
      if (at === steps.length) return [];
      for (const one of steps[at]!) {
        if (!one.many && taken.includes(one)) continue;
        const rest = settle(
          at + 1,
          want.severalByOne ? taken : [...taken, one],
        );
        if (rest) return [one.name, ...rest];
      }
      return undefined;
    };
    for (const asker of askers) {
      const yes = settle(0, want.alone ? [] : [asker]);
      if (yes) return { by: asker.name, yes };
    }
    return undefined;
  }
}

/** A check before an action reads the record as it stood: what the action asks
 * for itself comes too late for it. A condition of the action does read it. */
const asItStood = (act: Act): Act =>
  isMove(act) ? { ...act, shows: [] } : act;
/** What an act puts into a record that it makes without its form. */
const putIn = (act: Act, entityId: string, value: string): boolean =>
  act.entityId !== entityId || !act.makes
    ? (act.alsoMakes ?? []).some(
        (made) =>
          made.entityId === entityId &&
          (!made.copies ||
            [...made.copies, ...(made.gives ?? [])].some(
              ({ to }) => to === value,
            )),
      )
    : false;
/** The stages a need asks for of the records over this very link, if any. */
const stagesOver = (
  { want, where }: Need,
  at: Need['where']['at'],
  relationId: string,
): readonly string[] | undefined =>
  want.kind === 'stage' &&
  !want.one &&
  where.at !== 'own' &&
  where.at === at &&
  where.relationId === relationId
    ? want.stateIds
    : undefined;
/** Whether these needs let a record be while the one over the link is there. */
const allows = (
  needs: readonly Need[],
  at: Need['where']['at'],
  relationId: string,
  stage: string,
) =>
  needs.every(
    (one) => stagesOver(one, at, relationId)?.includes(stage) !== false,
  );
/** A condition with these of its values put in place of others. */
function rewritten(term: unknown, put: (operand: Json) => Json | undefined) {
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(visit);
    if (!value || typeof value !== 'object') return value;
    return (
      put(value as Json) ??
      Object.fromEntries(
        Object.entries(value).map(([key, one]) => [key, visit(one)]),
      )
    );
  };
  return visit(term);
}
/** What was worked out once for a key is known. */
const remembered = <K, V>(make: (key: K) => V): ((key: K) => V) => {
  const known = new Map<K, V>();
  return (key) => {
    const was = known.get(key);
    if (was !== undefined || known.has(key)) return was!;
    const now = make(key);
    known.set(key, now);
    return now;
  };
};
const NODE = { schemaVersion: VALIDATION_NODE_VERSION } as const;

/** What only some answers of a setting ask, while nobody has told it. */
const whereUntold = (settings: string, why: string) =>
  `${why} It is asked only with some answers to ${settings}, and nobody has told that.`;
/** Whether a need is asked while the record stands there. */
const askedAt = (need: Need, stage: string | null): boolean =>
  !need.whileIn || (stage !== null && need.whileIn.includes(stage));

export class Walk {
  /** Acts whose conditions have more cases together than are walked: whatever
   * came of it, it is said to be not known. */
  readonly unsure = new Map<string, Act>();
  /** For each record type, the stages that something leads to at all. */
  readonly #reached = new Map<string, Set<string>>();
  #left: number;
  readonly #relations: ReadonlyMap<string, Json>;
  readonly #fields: ReadonlyMap<string, Json>;
  readonly #machines: ReadonlyMap<string, Json>;
  readonly #allowed: ReadonlyMap<string, readonly string[]>;
  readonly #labels: ReadonlyMap<string, string>;
  readonly #makers = new Map<string, Act[]>();
  readonly #givers = new Map<string, Act[]>();
  /** Records that are made in a later stage than their first. */
  readonly #later: (readonly [entityId: string, stage: string])[] = [];
  constructor(
    readonly design: unknown,
    readonly whole: Whole,
    readonly rights: Rights,
    most: number,
    readonly company?: Company,
  ) {
    this.#left = most;
    this.#allowed = new Map(
      rows(design, 'logicalFields')
        .filter((one) => active(one) && Array.isArray(one.allowedValues))
        .map((one) => [String(one.fieldId), one.allowedValues as string[]]),
    );
    this.#relations = new Map(
      rows(design, 'relations')
        .filter(active)
        .map((r) => [String(r.relationId), r]),
    );
    this.#fields = new Map(
      rows(design, 'fields')
        .filter(active)
        .map((f) => [String(f.fieldId), f]),
    );
    this.#machines = new Map(
      rows(design, 'stateMachines')
        .filter(active)
        .map((m) => [target(m.entity), m]),
    );
    const machines = rows(design, 'stateMachines');
    this.#labels = new Map(
      [
        // A box of whatever section brings it: a field, a file, a total.
        ...Object.values(design as Json).flatMap((section) =>
          Array.isArray(section)
            ? (section as Json[]).map((row) => [row?.fieldId, row?.label])
            : [],
        ),
        ...machines.map((m) => [stateFieldIdOf(m), 'the stage']),
        ...[...whole.rows.values()]
          .flat()
          .flatMap(({ states }) =>
            states.map(({ stateId, label }) => [stateId, label]),
          ),
        ...rows(design, 'entities').map((e) => [e.entityId, e.label]),
        ...machines
          .flatMap((m) => rows(m, 'states'))
          .map((s) => [s.stateId, s.label]),
        ...rows(design, 'fields')
          .flatMap((f) => rows(f.fieldType, 'options'))
          .map((o) => [o.optionId, o.label]),
      ].flatMap(([id, label]) =>
        typeof id === 'string' && label !== undefined
          ? [[id, String(label)] as const]
          : [],
      ),
    );
    for (const act of whole.acts.values()) {
      if (act.makes) this.#add(this.#makers, act.entityId, act);
      for (const { entityId, stage } of act.alsoMakes ?? []) {
        this.#add(this.#makers, entityId, act);
        if (stage !== undefined) this.#later.push([entityId, stage]);
      }
      for (const { value } of act.shows) this.#add(this.#givers, value, act);
    }
    for (const { entityId } of rows(design, 'entities').filter(active)) {
      const id = String(entityId);
      this.#reached.set(id, new Set([this.first(id)]));
    }
    for (const { entityId, to } of whole.acts.values())
      if (to) this.#reached.get(entityId)?.add(to);
    for (const [entityId, stage] of this.#later)
      this.#reached.get(entityId)?.add(stage);
  }
  #add(map: Map<string, Act[]>, key: string, act: Act) {
    const list = map.get(key);
    if (list) list.push(act);
    else map.set(key, [act]);
  }
  spend(units = 1) {
    this.#left -= units;
    if (this.#left < 0) throw new TooLarge();
  }
  name(id: string): string {
    const link = this.#relations.get(id);
    return (
      this.whole.values.get(id)?.label ??
      this.#labels.get(id) ??
      (link ? this.name(target(link.targetEntity)) : id)
    );
  }
  names(ids: Iterable<string>, quote = ''): string {
    return [...ids]
      .map((one) => (quote ? `“${this.name(one)}”` : this.name(one)))
      .join(' or ');
  }
  /** The value that says in which stage a record of a type stands. */
  #stageOf(entityId: string): string | undefined {
    const machine = this.#machines.get(entityId);
    return machine && stateFieldIdOf(machine);
  }
  /** Where the last of these links leads. */
  #end(links: readonly string[]): string {
    return target(this.#relations.get(links.at(-1)!)?.targetEntity);
  }
  first(entityId: string): string {
    return this.whole.stages.get(entityId)?.initial ?? ONLY;
  }
  /** Nothing of the design makes one: an engine or an import does. */
  given(entityId: string): boolean {
    return !this.#makers.has(entityId);
  }
  at(entityId: string): ReadonlySet<string> {
    return this.#reached.get(entityId) ?? new Set();
  }

  /** Whether anybody may do it at all; when, is asked of the walk. */
  can(act: Act): boolean {
    return !this.nobodyPresses(act);
  }

  /** Whether somebody can do this act in this stage; if not, what stops it. */
  stoppedAt(act: Act, stage: string | null): Stand {
    this.spend(1 + act.needs.length);
    const who = this.rights.whoDoes(act);
    const answers: readonly Said[] = [
      who && !who.length
        ? no('who', this.#nobody(act))
        : met(who ? 'right' : 'act'),
      ...act.needs
        .filter(
          (need) =>
            need.otherwise !== 'warn' &&
            !need.sometimes &&
            // All conditions of an act are asked together, below.
            need.want.kind !== 'holds' &&
            askedAt(need, stage),
        )
        .map((need) => about(need, this.meets(act, need, false))),
      this.#conditions(act, stage),
      this.#madeWrong(act, stage),
      ...this.#alsoDone(act, stage),
    ];
    const [stop, ...stops] = answers.flatMap((said) =>
      said.can === 'no' ? [{ need: said.need ?? null, said }] : [],
    );
    if (stop) return { can: 'no', stops: [stop, ...stops] };
    const [first, ...opens] = answers.flatMap((said) =>
      said.can === 'open' ? [{ need: said.need ?? null, why: said.why }] : [],
    );
    return first ? { can: 'open', opens: [first, ...opens] } : met('right');
  }
  /** What an act does as well, one after another, each after its own move. */
  #alsoDone(act: Act, stage: string | null): Said[] {
    /** Where a record that a step made stands by now, by that step's act. */
    const made = new Map<string, ReadonlySet<string>>();
    return (act.also ?? [])
      .filter(({ mayStay }) => !mayStay)
      .map((step) => this.#step(act, stage, step, made));
  }
  #step(
    act: Act,
    stage: string | null,
    step: Step,
    made: Map<string, ReadonlySet<string>>,
  ): Said {
    const other = this.whole.acts.get(step.actId);
    if (!other)
      return no(
        'what',
        `“${act.label}” also does something that is not there any more (${step.actId}).`,
      );
    const { entityId, from, to, label } = other;
    const does = `“${act.label}” also does “${label}”`;
    if (step.madeBy && !this.#madeIn(step.madeBy, entityId)?.copies)
      return notKnown(
        `${does} on what an engine has just made; what stands in it then is not stated.`,
      );
    const stands = step.madeBy
      ? (made.get(step.madeBy) ??
        new Set([
          this.#madeIn(step.madeBy, entityId)?.stage ?? this.first(entityId),
        ]))
      : this.at(entityId);
    if (step.madeBy && to) made.set(step.madeBy, new Set([to]));
    // Whatever that one asks is asked of this press too.
    const yes = yesOf(other);
    if (yes?.want.kind === 'yes' && !yes.whileIn) {
      const said = this.#approved(yes.want, other, false);
      if (said.can === 'no')
        return { ...said, need: yes, why: `${does}. ${said.why}` };
    }
    const there = to !== undefined && stands.has(to);
    const written = this.#writtenWrong(act, stage, step, other);
    if (written.can !== 'yes') return written;
    // Pressed on its own record, it finds it where this act has brought it, and
    // the rest of the time is asked of the walk.
    const own = step.where.at === 'own' && !step.madeBy;
    if (!there && !own && from && !from.some((one) => stands.has(one)))
      return no(
        'when',
        `${does} on the linked ${this.name(entityId)}, which never stands where that ${step.sets ? 'can be written' : 'begins'} when “${act.label}” is pressed.`,
      );
    // On what it has just made its needs are asked by the walk.
    return met('act');
  }
  #madeIn(actId: string, entityId: string): Makes | undefined {
    return this.whole.acts
      .get(actId)
      ?.alsoMakes?.find((one) => one.entityId === entityId);
  }
  /** What a step writes on a record: what it is, or that nobody can say. */
  #written({ sets, to, today, copies = '' }: Step): ValueDomain | undefined {
    if (sets === undefined) return undefined;
    const how = today
      ? 'becomes the day it is'
      : `is copied from “${this.name(copies)}”`;
    if (to === undefined)
      return {
        empty: false,
        filled: notKnown(
          `“${this.name(sets)}” ${how}, and whether that fits is not followed.`,
        ),
      };
    const scalar =
      typeof to === 'boolean'
        ? ({ kind: 'boolean', value: to } as const)
        : ({ kind: 'text', value: to } as const);
    return {
      ...{ empty: false, filled: met('fixed') },
      exactly: { status: 'present', scalar },
    };
  }
  /** Against the checks at that record's save: never taken, or not known. */
  #writtenWrong(act: Act, stage: string | null, step: Step, other: Act): Said {
    const given = this.#written(step);
    if (other.refuses?.some(({ value }) => value === step.sets))
      return no(
        'where',
        `“${act.label}” writes into “${this.name(step.sets!)}” on ${this.name(other.entityId)}. That is fixed once such a record is made, and nobody can write there any more.`,
      );
    if (step.sets !== undefined && this.whole.keeps.get(step.sets)?.only)
      return no(
        'where',
        `“${act.label}” writes into “${this.name(step.sets)}” on ${this.name(other.entityId)}. The system fills that in by itself, and nobody else can write there.`,
      );
    const writes = step.today
      ? 'the day it is'
      : this.name(String(step.to ?? step.copies));
    return whereAsked(
      given ? this.conditionsOf(other) : [],
      (rule) => readsOwn(rule, step.sets),
      (needs) => {
        if (step.madeBy) {
          const maker = this.whole.acts.get(step.madeBy);
          const made = this.#madeIn(step.madeBy, other.entityId);
          return maker && made && maker.entityId === act.entityId
            ? this.#fitsMade(maker, stage, made, needs, step)
            : about(needs[0], notKnown('Whether that passes is not followed.'));
        }
        const at = new Map([[step.sets!, given!]]);
        return worstOf(
          eachOf(needs, (need) => {
            const said = decided(this.ask(other, null, [need], at));
            return about(
              need,
              said.can === 'no'
                ? no(
                    'what',
                    `“${act.label}” writes “${writes}” for “${this.name(step.sets!)}” on ${this.name(other.entityId)}, and that never passes there.`,
                  )
                : said,
            );
          }),
          'fixed',
        );
      },
    );
  }
  /** Boxes of the other record that have to be filled in for what a step writes
   * there, and that may stand empty. */
  writtenNeeds(act: Act): Told<{
    readonly need: Need;
    readonly step: Step;
    readonly other: Act;
    readonly value: string;
  }> {
    return whereAsked(
      (act.also ?? []).flatMap((step) => {
        const other = step.mayStay
          ? undefined
          : this.whole.acts.get(step.actId);
        const given = this.#written(step);
        // What was just made has nobody before its boxes: `#fitsMade`.
        return other && given && !step.madeBy
          ? this.conditionsOf(other).map((need) => ({
              need,
              step,
              other,
              given,
            }))
          : [];
      }),
      ({ need, step }) => readsOwn(need, step.sets),
      (some) =>
        toldOr(
          some,
          ({ need, step, other, given }) => {
            const needed = neededValues(
              need.want,
              (operand) =>
                operandKeyOf(operand) === step.sets
                  ? given
                  : this.domain(other, null, operand),
              MAX_MUST_CASES,
            );
            if (!needed) this.unsure.set(act.actId, act);
            return (needed ?? []).map(({ operand }) => ({
              ...{ need, step, other },
              value: operandKeyOf(operand),
            }));
          },
          'fixed',
        ),
    );
  }
  nobodyPresses(act: Act): boolean {
    return this.rights.whoDoes(act)?.length === 0;
  }
  /** Nobody makes one by hand, and somebody who may read it does it by another
   * act: then its own form is nobody's, and that is no fault. */
  madeOtherwise(entityId: string): boolean {
    const makers = (this.#makers.get(entityId) ?? []).filter((one) =>
      this.can(one),
    );
    const by = this.#makerOf(entityId)?.by;
    const reads = by?.kind === 'person' ? by.rights : [];
    return (
      !makers.some((one) => one.makes) &&
      makers.some((one) =>
        this.rights
          .whoDoes(one)
          ?.some((who) =>
            reads.every(
              (right) => right.to !== 'read' || this.rights.has(who, right),
            ),
          ),
      )
    );
  }
  /** Whether everybody who is refused for want of this value can fill it in on
   * the spot, on the same record and in the same stage, and press again. */
  onTheSpot(act: Act, stage: string | null, { want, where }: Need): boolean {
    if (want.kind !== 'filled' || where.at !== 'own') return false;
    if (showsIn(asItStood(act), want.value)) return true;
    const boxes = this.#changers(act.entityId, want.value, stage).map((one) =>
      this.rights.whoDoes(one),
    );
    return (
      (this.rights.whoDoes(act) ?? []).every((one) =>
        boxes.some((some) => some?.includes(one)),
      ) && boxes.length > 0
    );
  }
  /** Whether somebody, whoever it is, can still fill it in on that record. */
  changedLater(act: Act, value: string, stage: string | null): boolean {
    return this.#changers(act.entityId, value, stage).length > 0;
  }
  #nobody(act: Act): string {
    if (act.by.kind !== 'person') return '';
    const gone = act.by.rights.filter(
      ({ permissionId }) => !this.rights.there(permissionId),
    );
    return gone.length
      ? `The right “${act.label}” takes is not there any more.`
      : `Nobody holds every right “${act.label}” takes.`;
  }

  /** Whether this one need can be met, for an act in a stage. */
  meets(act: Act, need: Need, everyWay: boolean): Said {
    const said = this.#meets(act, need, everyWay);
    return said.can === 'no' && need.untold !== undefined
      ? notKnown(whereUntold(need.untold, said.why))
      : said;
  }
  #meets(act: Act, need: Need, everyWay: boolean): Said {
    const { want, where } = need;
    switch (want.kind) {
      case 'open':
        return notKnown(want.why);
      case 'met':
        return met(want.because);
      case 'never':
        return no('what', want.why);
      case 'yes':
        return this.#approved(want, act, everyWay);
      case 'reads':
        return notKnown('Nobody has stated what stands there.');
      // What hangs on the time it is asked is asked of the walk.
      case 'changed':
      case 'none':
      case 'line':
        return met('wayOut');
      case 'limit': {
        if (want.mayNeed) {
          const { rights, why } = want.mayNeed;
          if (
            !rights.length ||
            act.by.kind !== 'person' ||
            !this.rights.whoDoes({ ...act, by: withRights(act.by, rights) })
              ?.length
          )
            return notKnown(why);
        }
        const by = want.stays
          ? undefined
          : want.values.find((id) => this.whole.keeps.get(id)?.only);
        if (by !== undefined) return this.#worked(by);
        return want.passes === undefined
          ? met('limit')
          : this.#passesToo(act, need, want.passes);
      }
      case 'refused': {
        const always =
          this.whole.keeps.has(want.value) ||
          this.#isMust(want.value) ||
          (this.#makers.get(act.entityId) ?? []).some((one) =>
            fillsIn(one, want.value),
          );
        return always
          ? no(
              'refused',
              `“${this.name(want.value)}” is always filled in, and it is refused.`,
            )
          : met('limit');
      }
      case 'made':
        return want.by.some((id) => this.whole.acts.has(id))
          ? met('act')
          : no('what', 'No button makes one so any more.');
      case 'settled': {
        const acts = want.by.flatMap((id) => this.whole.acts.get(id) ?? []);
        if (!acts.length)
          return no('what', 'Nothing in this design settles that.');
        return met('act');
      }
      case 'holds':
        return decided(this.ask(act, act.from?.[0] ?? null, [need as Rule]));
      case 'filled':
        if (where.at !== 'own') return this.#elsewhere(where, want);
        return this.#given(act, want.value);
      case 'some':
      case 'stage':
      case 'answer':
        if (where.at !== 'own') return this.#elsewhere(where, want);
        if (want.kind !== 'answer') return met('act');
        return this.#given(act, want.value, want.values);
    }
  }
  /** What an engine takes, and what a save of that record lets in: whether any
   * value is left that passes both. */
  #passesToo(act: Act, need: Need, passes: unknown): Said {
    const { where } = need;
    const link =
      where.at === 'own' ? undefined : this.#relations.get(where.relationId);
    const entityId =
      where.at === 'own'
        ? act.entityId
        : target(where.at === 'here' ? link?.sourceEntity : link?.targetEntity);
    const maker = this.#makerOf(entityId);
    const engine: Rule = {
      ...need,
      want: { kind: 'holds', predicate: passes, strict: true },
    };
    const own = new Set(reads(engine).map(operandKeyOf));
    const rules = [
      ...(maker ? this.conditionsOf(maker) : []),
      ...this.atSave(entityId),
    ];
    // Without the form nobody can say what is let in; nor where a check looks at
    // another record.
    if (
      !maker ||
      rules.some(
        (rule) =>
          reads(rule).some((one) => own.has(operandKeyOf(one))) &&
          reads(rule).some(({ kind }) => kind === 'path'),
      )
    )
      return notKnown('What the save of that record lets in is not followed.');
    const said = decided(this.ask(maker, null, [...rules, engine]));
    if (said.can !== 'no') return said.can === 'yes' ? met('limit') : said;
    const other = rules.find(
      (rule) => this.ask(maker, null, [rule, engine]).can === 'never',
    );
    return no(
      'what',
      other
        ? `Two checks can never both pass: ${need.says}; ${other.says}.`
        : 'No value is left there that passes it.',
    );
  }
  /** Whether the yes can be given: with some of the steps that can be asked
   * together, or (`everyWay`) with whichever are. */
  #approved(
    want: Extract<Want, { kind: 'yes' }>,
    act: Act,
    everyWay: boolean,
  ): Said {
    const sets = this.#askedTogether(want, act).map((steps) =>
      Boolean(this.rights.approved(want, act, steps)),
    );
    const some = sets.some(Boolean);
    return (everyWay ? sets.every(Boolean) : some)
      ? met('yes')
      : no(
          'who',
          `${some ? 'In some cases it is asked, and then: ' : ''}${this.#noApprover(want, act)}`,
        );
  }
  #askedTogether(
    want: Extract<Want, { kind: 'yes' }>,
    act: Act,
  ): readonly (readonly Approver[])[] {
    const maybe = want.steps.filter(({ when }) => when !== undefined);
    if (!maybe.length) return [want.steps];
    const stage = act.from?.[0] ?? null;
    const found: (readonly Approver[])[] = [];
    for (let some = 0; some < 2 ** maybe.length; some += 1) {
      const asked = maybe.filter((_, at) => some & (2 ** at));
      // Only what plainly does not hold leaves a step out.
      const cases = maybe.map((one) => {
        const strict = !asked.includes(one);
        const not = { ...NODE, kind: 'not', term: one.when };
        return { predicate: strict ? not : one.when, strict };
      });
      const answer = conditionsCan(
        [...this.saved(act.entityId).map(({ want }) => want), ...cases],
        (operand) => this.domain(act, stage, operand),
      );
      if (answer.can === 'tooMany') this.unsure.set(act.actId, act);
      if (answer.can !== 'never')
        found.push(
          want.steps.filter(
            (one) => one.when === undefined || asked.includes(one),
          ),
        );
    }
    return found.length ? found : [want.steps];
  }
  #noApprover(want: Extract<Want, { kind: 'yes' }>, act: Act): string {
    const nobody = want.steps.find(
      (one) => !this.rights.mayApprove(one, want.permissionId, act).length,
    );
    if (nobody && act.by.kind === 'person' && act.by.shared)
      return 'Every company shares that record, so only the owner may approve it: a role is held in one company.';
    if (nobody?.kind === 'role')
      return `The approver is the role “${nobody.roleKey}”, and nobody who has it here may read the record and approve it.`;
    return nobody
      ? 'Nobody holds the right to approve.'
      : 'Whoever asks may not approve it themself, and there is no other person who may.';
  }

  #isMust(id: string): boolean {
    const known = this.#fields.get(id) ?? this.#relations.get(id);
    return known?.presence === 'required' || known?.required === true;
  }
  /** A record made without its form has this value for certain: it is a must
   * there, or it is copied from one that is. */
  #surelyPutIn(maker: Act, entityId: string, id: string): boolean {
    if (!putIn(maker, entityId, id)) return false;
    if (this.#isMust(id)) return true;
    const made = (maker.alsoMakes ?? []).find(
      (one) => one.entityId === entityId,
    );
    const copy = made?.copies?.find(({ to }) => to === id);
    return !copy || this.#isMust(copy.from);
  }
  /** The acts that change this value on a record, wherever it stands. */
  #changersOf(entityId: string, value: string): readonly Act[] {
    return (this.#givers.get(value) ?? []).filter(
      (one) => one.entityId === entityId && !one.makes,
    );
  }
  /** The acts that change this value on a record that stands in this stage. */
  #changers(entityId: string, value: string, stage: string | null) {
    return (this.#givers.get(value) ?? []).filter(
      (one) =>
        one.entityId === entityId &&
        !one.makes &&
        stage !== null &&
        (one.from ?? [stage]).includes(stage) &&
        this.can(one),
    );
  }
  /** Filled in once on a page of its own: can somebody, and is it? */
  #setUp({ id, label, ...value }: Extract<Value, { is: 'setUp' }>): Said {
    const { page, permissionId, ownerOnly } = value;
    if (this.company?.setUp?.includes(id)) return met('setUp');
    const on = page === undefined ? '' : ` on the page “${page}”`;
    if (
      permissionId !== undefined &&
      !this.rights.who.some((one) => this.rights.holds(one, permissionId))
    )
      return no(
        'who',
        `“${label}” is filled in${on}, and nobody holds the right to do that.`,
      );
    if (ownerOnly && !this.rights.who.some(({ owner }) => owner))
      return no(
        'who',
        `“${label}” is filled in${on}, and only an owner can do that; nobody who works there is one.`,
      );
    return this.company?.setUp
      ? no(
          'where',
          `“${label}” is not filled in yet.${page === undefined ? '' : ` It stands on another page, “${page}”.`}`,
        )
      : notKnown(
          `“${label}” is filled in${on || ' once for the company'}; nobody has said whether it is.`,
        );
  }

  /** Whether anybody or anything gives this value of the act's own record. */
  #given(act: Act, id: string, values?: readonly string[]): Said {
    const other = this.whole.values.get(id);
    if (other?.is === 'setUp') return this.#setUp(other);
    const wrong = this.#asked(id, act.entityId, values);
    if (wrong.can !== 'yes') return wrong;
    const kept = this.whole.keeps.get(id);
    // An action asks for it all the same; a form of its type does not.
    if (showsIn(act, id) && (isMove(act) || !kept?.only))
      return met(this.#isMust(id) ? 'must' : 'box');
    if (kept?.only) return this.#worked(id, values);
    if (fillsIn(act, id)) return this.#starts(id, values);
    const givers = (this.#givers.get(id) ?? []).filter(
      (one) => one.actId !== act.actId && one.entityId === act.entityId,
    );
    if (act.makes || !givers.length) {
      const by = this.#putIn(act.entityId, id, values);
      if (by.can !== 'no' && !act.makes) return by;
      return kept
        ? this.#worked(id, values)
        : no(
            'where',
            `No form, button or step lets anybody fill in “${this.name(id)}”.`,
          );
    }
    return givers.some((one) => this.can(one))
      ? met(this.#isMust(id) ? 'must' : 'box')
      : no('who', `“${this.name(id)}” has a box, and nobody can ever use it.`);
  }
  /** Whether what is asked for is there at all, with such an answer. */
  #asked(id: string, entityId: string, values?: readonly string[]): Said {
    const name = `“${this.name(id)}”${this.whole.of.has(entityId) ? '' : ` of ${this.name(entityId)}`}`;
    if (
      !this.#fields.has(id) &&
      !this.#relations.has(id) &&
      !this.whole.values.has(id) &&
      !this.whole.keeps.has(id)
    )
      return no('what', `${name} is not there any more.`);
    return values && !this.#answers(id, values)
      ? no('what', `${name} has none of the asked answers.`)
      : met('values');
  }
  /** What the system puts in by itself, as far as whoever does it says: that it
   * is not empty, and one of the asked answers. */
  #worked(id: string, values?: readonly string[]): Said {
    const { gives } = this.whole.keeps.get(id)!;
    const name = `“${this.name(id)}”`;
    if (gives.kind === 'notFollowed')
      return notKnown(`${name} ${gives.how}; what it may be is not followed.`);
    if (gives.kind === 'number')
      return values
        ? notKnown(`${name} is a number of the system; nobody can foretell it.`)
        : met('number');
    const may =
      gives.answers.kind === 'oneOf'
        ? gives.answers.values
        : gives.answers.kind === 'text' && !gives.answers.empty && !values
          ? ['a text']
          : [''];
    if (
      gives.answers.kind !== 'oneOf' &&
      gives.answers.kind !== 'text' &&
      !values
    )
      return met('stated');
    return may.every((one) =>
      values ? values.includes(one) : one.trim() !== '',
    )
      ? met('stated')
      : notKnown(
          `${name} is given by a program, which may also answer ${values ? 'something else' : 'nothing'}.`,
        );
  }
  /** It starts with a fixed value, and that is not read here. */
  #starts(id: string, values?: readonly string[]): Said {
    return values
      ? notKnown(
          `“${this.name(id)}” starts with a value of its own; whether that is one of the asked answers is not followed.`,
        )
      : met('fixed');
  }
  /** Whether a record of a type gets this value without a person before a box:
   * a starting value, or a copy of whatever makes it. */
  #putIn(entityId: string, id: string, values?: readonly string[]): Said {
    const makers = (this.#makers.get(entityId) ?? []).filter((one) =>
      this.can(one),
    );
    const starts = makers.find((one) => fillsIn(one, id));
    if (!starts && !makers.some((one) => putIn(one, entityId, id)))
      return no('where', '');
    // One that leaves it out is enough for a record that stands without it.
    const always = makers.every(
      (one) => fillsIn(one, id) || this.#surelyPutIn(one, entityId, id),
    );
    if (starts && always) return this.#starts(id, values);
    return always && !values
      ? met('made')
      : notKnown(
          `“${this.name(id)}” of ${this.name(entityId)} is copied from another record; what it may be is not followed.`,
        );
  }
  /** Whether a value of another record can be given there: by whom, or by what. */
  #there(entityId: string, id: string, values?: readonly string[]): Said {
    const wrong = this.#asked(id, entityId, values);
    if (wrong.can !== 'yes') return wrong;
    const kept = this.whole.keeps.get(id);
    if (kept?.only) return this.#worked(id, values);
    const givers = (this.#givers.get(id) ?? []).filter(
      (one) => one.entityId === entityId,
    );
    const name = `“${this.name(id)}” of ${this.name(entityId)}`;
    if (givers.some((one) => this.can(one)))
      return met(this.#isMust(id) ? 'must' : 'box');
    const by = this.#putIn(entityId, id, values);
    if (by.can !== 'no') return by;
    if (kept) return this.#worked(id, values);
    if (this.given(entityId)) return notKnown(this.#nobodyMakes(entityId));
    return givers.length
      ? no('who', `${name} has a box, and nobody can ever use it.`)
      : no('where', `No form, button or step lets anybody fill in ${name}.`);
  }
  #nobodyMakes(entityId: string): string {
    return `Nothing in the design says who makes a ${this.name(entityId)}, or what is filled in there.`;
  }
  #answers(id: string, values: readonly string[]): boolean {
    const options = this.#options(id);
    return !options || values.some((value) => options.includes(value));
  }
  #options(id: string): readonly string[] | undefined {
    const field = this.#fields.get(id);
    const type = field?.fieldType as Json | undefined;
    if (type?.kind === 'enumFieldType')
      return rows(type, 'options')
        .filter(active)
        .map((o) => String(o.optionId));
    // A currency takes only certain words.
    return this.#allowed.get(id);
  }
  /** A need about other records: the one it links to, or those that link here.
   */
  #elsewhere(where: Exclude<Need['where'], { at: 'own' }>, want: Want): Said {
    const [id, parent] = where.relationId.split(' ');
    const relation = this.#relations.get(id!);
    if (!relation)
      return no('what', 'The link it looks over is not there any more.');
    const through = parent ? this.#relations.get(parent) : undefined;
    const entityId =
      where.at === 'linked'
        ? target(relation.targetEntity)
        : target(through ? through.targetEntity : relation.sourceEntity);
    const words = this.name(entityId);
    const makers = this.#makers.get(entityId) ?? [];
    if (
      makers.length &&
      !makers.some((one) => this.can(one)) &&
      !(where.at === 'here' && where.none)
    )
      return no('who', `Nobody can ever make a ${words}.`);
    // Whether it gets there is asked of the walk; here, that there is such.
    if (want.kind === 'some' || want.kind === 'stage') {
      const known =
        (want.kind === 'stage' && want.row !== undefined
          ? this.whole.rows.get(entityId)?.find(({ row }) => row === want.row)
          : this.whole.stages.get(entityId)
        )?.states ?? [];
      return want.kind === 'stage' &&
        !known.some(({ stateId }) => want.stateIds.includes(stateId))
        ? no('what', `${words} has none of the asked stages any more.`)
        : makers.length
          ? met('act')
          : notKnown(this.#nobodyMakes(entityId));
    }
    return want.kind === 'answer'
      ? this.#there(entityId, want.value, want.values)
      : want.kind === 'filled'
        ? this.#there(entityId, want.value)
        : notKnown(`What is asked of ${words} there is not followed.`);
  }
  /** A check of the company at every save asks for it: whatever its box says,
   * no such record is without it. */
  #keptFilled(entityId: string, id: string): boolean {
    const maker = this.#makerOf(entityId);
    const edits = this.#changersOf(entityId, id);
    return [maker, ...edits].every((act) => {
      const rules = act ? this.conditionsOf(act) : [];
      return (
        rules.length > 0 &&
        this.ask(act!, null, rules, new Map([[id, { status: 'absent' }]]))
          .can === 'never'
      );
    });
  }
  /** Whether the act is there only while this value is filled in: then it asks
   * nobody for it (B2 of `reviews/SAY-FLOW.md`). */
  thereOnlyWith(act: Act, stage: string | null, id: string): boolean {
    const rules = this.conditionsOf(act).filter(({ want }) => want.there);
    return (
      rules.length > 0 &&
      this.ask(act, stage, rules, new Map([[id, { status: 'absent' }]])).can ===
        'never'
    );
  }
  /** Where a needed value is typed, if no box there says that it is a must:
   * on the act itself, on its own record, or on the one it looks at. */
  unmarked(act: Act, need: Need): Told<Act> {
    // What the company or the system fills in is answered where the need is.
    return whereAsked(
      [need],
      ({ want }) =>
        ((want.kind === 'filled' && want.asked !== false) ||
          want.kind === 'answer') &&
        this.whole.values.get(want.value)?.is !== 'setUp' &&
        !this.whole.keeps.get(want.value)?.only,
      () => {
        const id = valueOf(need.want);
        const own = need.where.at === 'own';
        const here = own ? act.shows.filter((box) => box.value === id) : [];
        if (here.length)
          return here.some(({ must }) => must)
            ? met('must')
            : { can: 'no', told: [act] };
        if (own && fillsIn(act, id)) return met('fixed');
        const entityId = own
          ? act.entityId
          : target((this.#fields.get(id) ?? {}).entity) ||
            target((this.#relations.get(id) ?? {}).sourceEntity);
        const boxes = (this.#givers.get(id) ?? []).filter(
          (one) =>
            one.actId !== act.actId &&
            one.entityId === entityId &&
            this.can(one),
        );
        if (
          boxes.some((one) =>
            one.shows.some((box) => box.value === id && box.must),
          )
        )
          return met('must');
        // Nor does it stay empty where no save of that record takes it so.
        if (!own && this.#keptFilled(entityId, id)) return met('values');
        // With no box at all `meets` says what is wrong.
        return whereAsked(
          boxes,
          () => true,
          (some) =>
            toldOr(some, (one) => (fillsIn(one, id) ? [] : [one]), 'fixed'),
        );
      },
    );
  }
  /** Every condition of an act on its record's own values, together. */
  conditionsOf(act: Act): readonly Rule[] {
    return act.needs.filter(
      (need): need is Rule =>
        need.want.kind === 'holds' && need.otherwise === 'refuse',
    );
  }
  /** The checks at every save. */
  readonly atSave = remembered((entityId: string): readonly Rule[] => {
    const edit = (this.whole.of.get(entityId) ?? []).find(
      (one) => !one.makes && !isMove(one) && one.shows.length,
    );
    return edit ? this.conditionsOf(edit) : [];
  });
  /** Those that a record which stands there still passes: what is on another
   * record may have changed since. */
  readonly saved = remembered((entityId: string): readonly Rule[] =>
    this.atSave(entityId).filter((rule) =>
      reads(rule).every(({ kind }) => kind !== 'path'),
    ),
  );
  /** An action's own conditions with those: it can ask only what they leave
   * open. */
  together(act: Act): readonly Rule[] {
    const own = this.conditionsOf(act);
    if (!own.length || act.makes || (!isMove(act) && act.shows.length))
      return own;
    return [...own, ...this.saved(act.entityId)];
  }
  /** What its box takes at most: letters, or digits. */
  #size(id: string): Pick<ValueDomain, 'longest' | 'digits'> {
    const { maximumLength, precision, scale } = (this.#fields.get(id)
      ?.fieldType ?? {}) as Json;
    return {
      ...(typeof maximumLength === 'number' ? { longest: maximumLength } : {}),
      ...(typeof precision === 'number' && typeof scale === 'number'
        ? { digits: { precision, scale } }
        : {}),
    };
  }
  domain(own: Act, stage: string | null, operand: Json): ValueDomain {
    const act = asItStood(own);
    const id = String(operand.fieldId ?? operand.relationId ?? '');
    const options = this.#options(id);
    const known = this.#fields.get(id) ?? this.#relations.get(id);
    const more = {
      ...(options ? { answers: options } : {}),
      ...this.#size(id),
    };
    // What is worked out may stay empty, must or not; a number never does.
    const kept = this.whole.keeps.get(id);
    const always = kept?.only ? kept.gives.kind === 'number' : this.#isMust(id);
    if (operand.kind === 'path') {
      const links = (operand.relationIds as string[]).map((one) =>
        this.#relations.get(one),
      );
      const entityId = this.#end(operand.relationIds as string[]);
      const linked = links.some((one) => one?.required !== true);
      if (this.#stageOf(entityId) === id)
        return {
          empty: linked,
          filled: this.given(entityId)
            ? notKnown(this.#nobodyMakes(entityId))
            : met('act'),
          answers: [...this.at(entityId)],
        };
      return {
        empty: linked || !always,
        filled: this.#mayBe(id, this.#there(entityId, id)),
        ...more,
      };
    }
    if (this.#stageOf(act.entityId) === id)
      return {
        ...{ empty: false, filled: met('act') },
        answers: [stage ?? this.first(act.entityId)],
      };
    const said = this.whole.answers.get(id);
    if (said)
      return { empty: false, filled: met('stated'), stated: said.stated };
    // What a paper or a customer gives stands in no field of the record.
    if (known === undefined && !kept && !this.whole.values.has(id))
      return {
        empty: true,
        filled: notKnown(
          `“${this.name(id)}” is given by another part, if it is there; how is not followed.`,
        ),
      };
    const given = this.#given(act, id);
    return { empty: !always, filled: this.#mayBe(id, given), ...more };
  }
  /** That it is given is not enough for a condition. */
  #mayBe(id: string, given: Said): ValueDomain['filled'] {
    if (given.can === 'no') return { can: 'no' };
    return given.can === 'open' || isTyped(given)
      ? given
      : notKnown(
          `“${this.name(id)}” is put in by the system; what it may be is not followed.`,
        );
  }
  ask(
    act: Act,
    stage: string | null,
    needs: readonly Rule[],
    /** These values of the record are exactly this, or one of these. */
    given?: ReadonlyMap<string, ResolvedOperand | ValueDomain>,
  ): ConditionAnswer {
    this.spend(needs.length);
    const behind = needs.map((need) => this.#behind(need));
    const answer = conditionsCan(
      [
        ...needs.map(({ want }) => want),
        ...behind.flatMap(({ asked }) => asked),
      ],
      (operand) => {
        const exactly = given?.get(operandKeyOf(operand));
        return !exactly
          ? this.domain(act, stage, operand)
          : 'status' in exactly
            ? { empty: false, filled: met('fixed'), exactly }
            : exactly;
      },
    );
    if (answer.can === 'tooMany') this.unsure.set(act.actId, act);
    const why = behind.find((one) => one.why !== undefined)?.why;
    return answer.can === 'surely' && why !== undefined
      ? { ...answer, can: 'maybe', why }
      : answer;
  }
  /** The checks at the save of a linked record, for a condition that reads its
   * values: what never passes there is never found here. */
  readonly #saves = new Map<
    Rule,
    { readonly asked: readonly AskedCondition[]; readonly why?: string }
  >();
  #behind(need: Rule) {
    const known = this.#saves.get(need);
    if (known) return known;
    const asked = new Map<Rule, AskedCondition>();
    let why: string | undefined;
    for (const { kind, relationIds, fieldId } of reads(need)) {
      if (kind !== 'path') continue;
      const links = relationIds as string[];
      const entityId = this.#end(links);
      for (const rule of this.saved(entityId)) {
        if (asked.has(rule) || !readsOwn(rule, String(fieldId))) continue;
        if (reads(rule).some((one) => one.kind !== 'field')) {
          why = `Whether that passes the save of ${this.name(entityId)} too is not followed.`;
          continue;
        }
        const over = (one: Json) => ({
          ...{ ...one, kind: 'path' },
          relationIds: links,
        });
        const there = rewritten(rule.want.predicate, (one) =>
          one.kind === 'field' ? over(one) : undefined,
        );
        // Over a link that may be empty there may be nothing to check.
        const none = reads(rule).map((one) => ({
          ...{ ...NODE, kind: 'not' },
          term: { ...NODE, kind: 'required', operand: over(one) },
        }));
        const always = links.every((one) => this.#isMust(one));
        asked.set(rule, {
          predicate: always
            ? there
            : {
                ...{ ...NODE, kind: 'any' },
                terms: [{ ...NODE, kind: 'all', terms: none }, there],
              },
          strict: false,
        });
      }
    }
    const found = {
      asked: [...asked.values()],
      ...(why === undefined ? {} : { why }),
    };
    this.#saves.set(need, found);
    return found;
  }
  /** Every set of values out of these lists, the first ones changing fastest;
   * null: more than are followed. */
  #sets<T>(
    lists: readonly (readonly [string, readonly T[], ...unknown[]])[],
    most: number,
  ): Map<string, T>[] | null {
    if (lists.reduce((all, [, one]) => all * one.length, 1) > most) return null;
    return lists.reduce<Map<string, T>[]>(
      (all, [key, list]) =>
        list.flatMap((value) =>
          all.map((one) => new Map([...one, [key, value]])),
        ),
      [new Map()],
    );
  }
  /** Answers of programs, alone or together, with which this act can never be
   * done. */
  answersWithoutWay(
    act: Act,
    stage: string | null,
  ): Told<{
    readonly id: string;
    readonly by: string;
    readonly with: ReadonlyMap<string, ResolvedOperand>;
  }> {
    const needs = this.together(act);
    const cases = casesOfValues(
      needs.map(({ want }) => want.predicate),
      (operand) => this.domain(act, stage, operand),
    );
    return whereAsked(
      [...cases].flatMap(([key, list]) =>
        list ? [[key, list, this.whole.answers.get(key)?.by] as const] : [],
      ),
      ([, , by]) => by !== undefined,
      (said) => {
        const sets = this.#sets(said, MAX_ANSWER_SETS);
        if (!sets)
          return notKnown(
            'Programs may give more answers together than are followed.',
          );
        const never = (given: ReadonlyMap<string, ResolvedOperand>) =>
          this.ask(act, stage, needs, given).can === 'never';
        // One answer that is never good is told alone, and not in every company.
        const alone = toldOr(
          said,
          ([id, list, by]) =>
            list
              .map((one) => new Map([[id, one]]))
              .filter(never)
              .map((given) => ({ id, by: by!, with: given })),
          'stated',
        );
        if (alone.can !== 'yes' || said.length === 1) return alone;
        const [id, , by] = said[0];
        return toldOr(
          [sets],
          (all) =>
            all
              .filter(never)
              .slice(0, 1)
              .map((given) => ({ id, by: by!, with: given })),
          'stated',
        );
      },
    );
  }
  /** Values without which a check never passes, always or in some case of the
   * others, though it nowhere says that they are musts. */
  impliedMusts(
    act: Act,
    stage: string | null,
    need: Rule,
  ): Told<{
    readonly need: Need;
    readonly when: string;
    /** Without it the check never passes, whatever else is filled in. */
    readonly always: boolean;
    /** Values of which one will do: told once, not once for each. */
    readonly oneOf: string;
  }> {
    return whereAsked(
      [need],
      ({ want }) => !want.there,
      () => this.#mustsOf(act, stage, need),
    );
  }
  #mustsOf(
    act: Act,
    stage: string | null,
    need: Rule,
  ): ReturnType<Walk['impliedMusts']> {
    this.spend(20);
    const saved = isMove(act) ? this.saved(act.entityId) : [];
    const found = neededValues(
      need.want,
      (operand) => {
        const domain = this.domain(act, stage, operand);
        if (operand.kind === 'path' || !domain.answers || !saved.length)
          return domain;
        // An answer that no save lets in is no case of it.
        const answers = domain.answers.filter(
          (value) =>
            this.ask(
              act,
              stage,
              saved,
              new Map([
                [
                  operandKeyOf(operand),
                  { status: 'present', scalar: { kind: 'text', value } },
                ],
              ]),
            ).can !== 'never',
        );
        return answers.length ? { ...domain, answers } : domain;
      },
      MAX_MUST_CASES,
    );
    if (!found)
      return notKnown(
        'It has more cases than are followed, so which boxes it needs is not known.',
      );
    const musts = found.flatMap(({ operand, always, example }) => {
      const path = operand.kind === 'path';
      const value = String(operand.fieldId ?? operand.relationId ?? '');
      const of = target((this.#fields.get(value) ?? {}).entity);
      if (this.#stageOf(of) === value) return [];
      return [
        {
          need: {
            ...need,
            where: path
              ? {
                  at: 'linked' as const,
                  relationId: (operand.relationIds as string[])[0]!,
                }
              : need.where,
            want: { kind: 'filled' as const, value },
          },
          always,
          oneOf: [
            value,
            ...Object.entries(example).flatMap(([key, is]) =>
              is === 'empty' && !key.includes('>') ? [key] : [],
            ),
          ]
            .sort()
            .join(' '),
          when: always
            ? ''
            : ` when ${Object.entries(example)
                // What stands behind an empty link is empty with it.
                .filter(
                  ([key, is]) =>
                    is !== 'empty' ||
                    !key.includes('>') ||
                    (key.split('>')[0] !== value &&
                      example[key.split('>')[0]!] !== 'empty'),
                )
                .map(
                  ([key, is]) =>
                    `“${this.name(key.split('>').at(-1)!)}” is ${is === 'empty' ? is : this.name(is)}`,
                )
                .join(' and ')}`,
        },
      ];
    });
    return toldOr([musts], (all) => all, 'values');
  }

  /** What a record that an act makes without its form is asked at its save,
   * with the values the act puts in. */
  #madeWrong(act: Act, stage: string | null): Said {
    return whereAsked(
      (act.makes ? [] : (act.alsoMakes ?? [])).map((made) => {
        const maker = this.#makerOf(made.entityId);
        return { made, asked: maker ? this.conditionsOf(maker) : [] };
      }),
      ({ asked }) => asked.length > 0,
      (some) =>
        worstOf(
          eachOf(some, ({ made, asked }) =>
            this.#fitsMade(act, stage, made, asked),
          ),
          'made',
        ),
    );
  }
  #makerOf(entityId: string): Act | undefined {
    return (this.#makers.get(entityId) ?? []).find(
      (one) => one.makes && one.entityId === entityId,
    );
  }
  /** These checks of the record that is made, against what goes into it; `step`
   * writes one more value there afterwards. */
  #fitsMade(
    act: Act,
    stage: string | null,
    made: Makes,
    asked: readonly Rule[],
    step?: Step,
  ): Said {
    const { entityId, copies, gives = [], each, back } = made;
    if (!copies)
      return about(
        asked[0]!,
        notKnown(
          `What “${act.label}” puts into a ${this.name(entityId)} is not stated.`,
        ),
      );
    const maker = this.#makerOf(entityId);
    const from = new Map(copies.map((one) => [one.to, one.from]));
    const put = new Map(gives.map((one) => [one.to, one.answer]));
    const written = step ? this.#written(step) : undefined;
    if (step?.copies !== undefined) from.set(step.sets!, step.copies);
    const own = (id: string) => `made ${id}`;
    const rewrite = (one: Json): Json | undefined => {
      if (one.kind === 'path') {
        const [first, ...rest] = one.relationIds as string[];
        // Over its link back it looks at the record that was pressed.
        if (first === back && back !== undefined)
          return rest.length
            ? { ...one, relationIds: rest }
            : this.#operandLike(one, String(one.fieldId));
        return { ...one, relationIds: [own(first!), ...rest] };
      }
      for (const key of ['fieldId', 'relationId'] as const)
        if (typeof one[key] === 'string') {
          const source = from.get(one[key]);
          // Copied from the pressed record: it is the same value.
          return source !== undefined && !this.#ofOther(act, source, each)
            ? this.#operandLike(one, source)
            : { ...one, [key]: own(one[key]) };
        }
      return undefined;
    };
    const needs = [
      ...this.saved(act.entityId),
      ...this.conditionsOf(act),
      ...asked.map((need) => ({
        ...need,
        want: {
          ...(need.want as Extract<Want, { kind: 'holds' }>),
          predicate: rewritten(need.want.predicate, rewrite),
        },
      })),
    ];
    const known = (operand: Json): ValueDomain => {
      const path = operand.kind === 'path';
      const raw = path
        ? (operand.relationIds as string[])[0]!
        : operandKeyOf(operand);
      if (!raw.startsWith('made ')) {
        const domain = this.domain(act, stage, operand);
        // What the new record has to have is there, or nothing is made.
        return !path &&
          copies.some(({ from, to }) => from === raw && this.#isMust(to))
          ? { ...domain, empty: false }
          : domain;
      }
      const id = raw.slice('made '.length);
      const name = `“${this.name(id)}” of the new ${this.name(entityId)}`;
      const unsure = (how: string) =>
        notKnown(`${name} ${how}; what it may be is not followed.`);
      if (path)
        return {
          empty: true,
          filled: unsure('leads to another record that is read there'),
        };
      const options = this.#options(id);
      const any = {
        ...(options ? { answers: options } : {}),
        ...this.#size(id),
      };
      if (written && id === step?.sets) return { ...any, ...written };
      const source = from.get(id);
      if (source !== undefined) {
        const of = target((this.#fields.get(source) ?? {}).entity);
        return {
          ...any,
          empty: !this.#isMust(source) || this.whole.keeps.has(source),
          filled: this.#mayBe(source, this.#there(of, source)),
        };
      }
      if (put.has(id)) {
        const answer = put.get(id);
        return answer === undefined
          ? { ...any, empty: false, filled: unsure('is put in by itself') }
          : { empty: false, filled: met('fixed'), answers: [answer] };
      }
      const stated = this.whole.answers.get(id)?.stated;
      if (stated) return { empty: false, filled: met('stated'), stated };
      const kept = this.whole.keeps.get(id);
      const itself = kept !== undefined || (maker && fillsIn(maker, id));
      return {
        ...any,
        empty: !itself || (kept !== undefined && kept.gives.kind !== 'number'),
        filled: itself ? unsure('is put in by itself') : { can: 'no' },
      };
    };
    const can = (some: readonly Rule[]) =>
      conditionsCan(
        some.map(({ want }) => want),
        known,
      );
    this.spend(needs.length);
    const answer = can(needs);
    if (answer.can === 'tooMany') this.unsure.set(act.actId, act);
    const said = decided(answer);
    const base = needs.slice(0, -asked.length);
    const need =
      asked.find(
        (_, at) => can([...base, needs[base.length + at]!]).can === answer.can,
      ) ?? asked.at(-1)!;
    return about(
      need,
      said.can === 'no'
        ? no(
            'what',
            `“${act.label}” makes a ${this.name(entityId)} with the values it copies, and they can never pass “${need.says}”.`,
          )
        : said,
    );
  }
  #ofOther(act: Act, source: string, each: string | undefined): boolean {
    if (each === undefined) return false;
    const of =
      target((this.#fields.get(source) ?? {}).entity) ||
      target((this.#relations.get(source) ?? {}).sourceEntity);
    return of !== act.entityId;
  }
  /** The same question of another value. */
  #operandLike(operand: Json, source: string): Json {
    const { fieldId, relationId, relationIds, ...rest } = operand;
    void fieldId;
    void relationId;
    void relationIds;
    return this.#relations.has(source)
      ? { ...rest, kind: 'link', relationId: source }
      : { ...rest, kind: 'field', fieldId: source };
  }

  /**
   * What only a program writes, when its owner takes it off because it broke:
   * the box is a person's again, if there is one. Told is what then stops this
   * act; a program that is on is not asked.
   */
  withoutPrograms(act: Act): Told<{
    readonly by: string;
    readonly value: string;
    readonly why: string;
  }> {
    return whereAsked(
      (act.makes ? [...this.whole.programs] : []).map(([by, own]) => ({
        by,
        mine: [...own].filter(
          (value) =>
            target((this.#fields.get(value) ?? {}).entity) === act.entityId,
        ),
      })),
      ({ mine }) => mine.length > 0,
      (some) => this.#withoutThese(act, some),
    );
  }
  #withoutThese(
    act: Act,
    some: Some<{ readonly by: string; readonly mine: readonly string[] }>,
  ): ReturnType<Walk['withoutPrograms']> {
    let unsure = false;
    const said = toldOr(
      some,
      ({ by, mine }) => {
        const need = act.needs.find(
          ({ want, where }) =>
            want.kind === 'filled' &&
            where.at === 'own' &&
            mine.includes(want.value) &&
            !showsIn(act, want.value) &&
            !fillsIn(act, want.value),
        );
        if (need?.want.kind === 'filled')
          return [
            { by, value: need.want.value, why: 'and no form shows its box' },
          ];
        const conditions = this.conditionsOf(act);
        const off = (operand: Json): ValueDomain => {
          const id = operandKeyOf(operand);
          const domain = this.domain(act, null, operand);
          if (!mine.includes(id)) return domain;
          const options = this.#options(id);
          return {
            empty: !this.#isMust(id),
            filled: showsIn(act, id) ? met('box') : { can: 'no' },
            ...(options ? { answers: options } : {}),
            ...this.#size(id),
          };
        };
        const answer = conditionsCan(
          conditions.map(({ want }) => want),
          off,
        ).can;
        if (answer === 'tooMany') this.unsure.set(act.actId, act);
        unsure ||= answer === 'maybe' || answer === 'tooMany';
        return answer === 'never'
          ? [{ by, value: mine[0]!, why: 'and no check passes without it' }]
          : [];
      },
      'box',
    );
    return unsure && said.can === 'yes'
      ? notKnown(
          'Whether its checks pass when a program is taken off is not followed.',
        )
      : said;
  }
  /** Steps a program may say yes to and that can never be done then. */
  yesWithoutWay(act: Act): Told<{
    readonly by: string;
    readonly label: string;
    readonly why: string;
  }> {
    return whereAsked(
      act.also ?? [],
      ({ ifSaid }) => ifSaid !== undefined,
      (some) =>
        toldOr(
          some,
          (step) => {
            const other = this.whole.acts.get(step.actId);
            const by = step.ifSaid!;
            if (!other)
              return [
                { by, label: step.actId, why: 'It is not there any more.' },
              ];
            const stands = this.at(other.entityId);
            const yes = yesOf(other)?.want;
            const approved =
              yes?.kind === 'yes'
                ? this.#approved(yes, other, false)
                : undefined;
            const why = !this.can(other)
              ? this.#nobody(other)
              : approved?.can === 'no'
                ? approved.why
                : step.where.at === 'linked' &&
                    other.from &&
                    ![...other.from, other.to ?? ''].some((one) =>
                      stands.has(one),
                    )
                  ? `No ${this.name(other.entityId)} ever stands where that begins.`
                  : null;
            return why === null ? [] : [{ by, label: other.label, why }];
          },
          'act',
        ),
    );
  }
  #conditions(act: Act, stage: string | null): Said {
    return whereAsked(
      this.together(act),
      () => true,
      (needs) => this.#together(act, stage, needs),
    );
  }
  #together(act: Act, stage: string | null, needs: Some<Rule>): Said {
    const answer = this.ask(act, stage, needs);
    // Too many together: one alone, or two, may still decide it.
    if (answer.can !== 'never' && answer.can !== 'tooMany')
      return about(needs[0], decided(answer));
    const alone = needs.find(
      (need) => this.ask(act, stage, [need]).can === 'never',
    );
    // Two that cannot both hold: the smallest pair is named.
    let pair: readonly Rule[] = needs;
    if (!alone)
      outer: for (const [at, one] of needs.entries())
        for (const other of needs.slice(at + 1))
          if (this.ask(act, stage, [one, other]).can === 'never') {
            pair = [one, other];
            break outer;
          }
    if (answer.can === 'tooMany') {
      if (!alone && pair === needs) return about(needs[0]!, decided(answer));
      this.unsure.delete(act.actId);
    }
    const need = alone ?? pair[0]!;
    const why = alone
      ? `No record that stands there can pass “${need.says}”.`
      : `Two checks can never both pass: ${pair.map((one) => one.says).join('; ')}.`;
    return about(
      need,
      no(this.#blames(act, stage, alone ? [need] : pair), why),
    );
  }
  /** If the values could be filled in, would it hold? Then it is a box. */
  #blames(act: Act, stage: string | null, needs: readonly Rule[]): Question {
    const free = conditionsCan(
      needs.flatMap((need) => [need.want, ...this.#behind(need).asked]),
      (operand) => {
        const own = this.domain(act, stage, operand);
        const known = this.#fields.has(String(operand.fieldId));
        return operand.kind === 'path'
          ? own
          : { ...own, filled: known ? met('box') : own.filled };
      },
    );
    if (free.can === 'never') return 'what';
    const shut = needs
      .flatMap((need) => operandsOf(need.want.predicate))
      .filter((one) => one.kind !== 'path')
      .map((one) => this.#given(act, operandKeyOf(one)))
      .find((one) => one.can === 'no');
    return shut?.question ?? 'where';
  }

  /** What the small world of a record type has to know of the design. */
  ground() {
    const { whole } = this;
    /** Of each value, the checks that read it, over whatever link, and the
     * lists of answers that are asked of it. */
    const read = new Map<string, Set<unknown>>();
    const wanted = new Map<string, (readonly string[])[]>();
    const add = <T>(map: Map<string, T[]>, key: string, one: T) =>
      map.set(key, [...(map.get(key) ?? []), one]);
    for (const { want } of [...whole.acts.values()].flatMap((a) => a.needs)) {
      if (want.kind === 'answer') add(wanted, want.value, want.values);
      if (want.kind === 'line')
        for (const one of want.answers) add(wanted, one.fieldId, [one.value]);
      if (want.kind === 'holds')
        for (const one of operandsOf(want.predicate)) {
          const id = String(one.fieldId ?? one.relationId ?? '');
          read.set(id, (read.get(id) ?? new Set()).add(want.predicate));
        }
    }
    /** Where a button copies a value to: what is told apart there is told apart
     * here too. */
    const copied = new Map<string, string[]>();
    for (const { alsoMakes = [] } of whole.acts.values())
      for (const { from, to } of alsoMakes.flatMap(({ copies = [] }) => copies))
        if (from !== to && !copied.get(from)?.includes(to))
          add(copied, from, to);
    const allOf = (id: string) => {
      const all = new Set([id]);
      for (const one of all)
        for (const to of copied.get(one) ?? []) all.add(to);
      return [...all];
    };
    /** The cases of a value that something asked tells apart; first: empty. */
    const cases = remembered((id: string) => {
      const none: ResolvedOperand = { status: 'absent' };
      const ids = allOf(id);
      const field = ({ kind, fieldId, select = 'value' }: Json) =>
        kind === 'path' || (kind === 'field' && fieldId !== id)
          ? {
              ...{ ...NODE, kind: 'field', select },
              fieldId: ids.includes(String(fieldId)) ? id : fieldId,
            }
          : undefined;
      const predicates = ids.flatMap((one) =>
        [...(read.get(one) ?? [])].map(
          (term) => rewritten(term, field) as Json,
        ),
      );
      const options = this.#options(id);
      const found = casesOfValues(predicates, () => ({
        ...{ empty: true, filled: met('box') },
        ...(options ? { answers: options } : {}),
        ...this.#size(id),
      })).get(id);
      const parts = (term: Json): readonly Json[] =>
        term.kind === 'not'
          ? parts(term.term as Json)
          : Array.isArray(term.terms)
            ? (term.terms as Json[]).flatMap(parts)
            : JSON.stringify(term).includes(`"${id}"`)
              ? [term]
              : [];
      const atoms = predicates.flatMap(parts);
      const sign = (one: ResolvedOperand) =>
        one.status === 'absent'
          ? 'empty'
          : JSON.stringify([
              atoms.map((atom) =>
                inspectValidation(atom as never, (operand) =>
                  operandKeyOf(operand as unknown as Json) === id ? one : none,
                ),
              ),
              ids
                .flatMap((of) => wanted.get(of) ?? [])
                .map(
                  (some) =>
                    one.status === 'present' &&
                    some.includes(String(one.scalar.value)),
                ),
            ]);
      const texts = (options ?? ['filled in']).map(
        (value): ResolvedOperand => ({
          ...{ status: 'present', scalar: { kind: 'text', value } },
        }),
      );
      const all = [none, ...(found ?? texts)].map(
        (one) => [sign(one), one] as const,
      );
      // The first of those that nothing tells apart stands for them.
      return { by: new Map([...all].reverse()), sign, all };
    });
    const casesOf = remembered((id: string) => {
      const { by, all } = cases(id);
      return [...new Set(all.map(([sign]) => sign))].map((one) => by.get(one)!);
    });
    /** The links over which something may stand there that keeps such a record
     * from its archive in this stage. */
    const kept = (entityId: string, stage: string) =>
      [...this.#relations].flatMap(([id, one]) => {
        const child = target(one.sourceEntity);
        const archive = (whole.of.get(child) ?? []).find(
          (act) => act.unasked && !act.after,
        );
        return target(one.targetEntity) === entityId &&
          one.archiveBehavior === 'restrict' &&
          (this.#makers.get(child) ?? []).some((maker) => this.can(maker)) &&
          !(archive && allows(archive.needs, 'linked', id, stage))
          ? [id]
          : [];
      });
    const both = <T>(make: (entityId: string, stage: string) => T) => {
      const known = remembered((key: string) => {
        const [one = '', two = ''] = key.split(' ');
        return make(one, two);
      });
      return (one: string, two: string) => known(`${one} ${two}`);
    };
    const shut = remembered((act: Act) =>
      remembered((stage: string | null) => this.stoppedAt(act, stage)),
    );
    return {
      ...{ acts: whole.acts, of: whole.of },
      link: remembered((id: string) => {
        const one = this.#relations.get(id);
        return (
          one && {
            ...{ from: target(one.sourceEntity), to: target(one.targetEntity) },
            must: one.required === true,
          }
        );
      }),
      maker: remembered((entityId: string) =>
        whole.of.get(entityId)?.find(({ makes }) => makes),
      ),
      stages: (entityId: string): readonly string[] =>
        whole.stages.get(entityId)?.states.map(({ stateId }) => stateId) ?? [
          ONLY,
        ],
      first: (entityId: string) => this.first(entityId),
      calledOff: (entityId: string, stage: string) =>
        whole.stages
          .get(entityId)
          ?.states.some(
            ({ stateId, calledOff }) => stateId === stage && calledOff,
          ) === true,
      rows: (entityId: string): readonly Stages[] =>
        whole.rows.get(entityId) ?? [],
      ends: (entityId: string, stage: string) =>
        whole.stages
          .get(entityId)
          ?.states.some(({ stateId, end }) => stateId === stage && end) ===
        true,
      stageOf: (entityId: string) => this.#stageOf(entityId),
      /** Who fills in a value: people, or the system, and what is known then. */
      value: remembered((id: string) => {
        const by = whole.keeps.get(id);
        const must = this.#isMust(id);
        if (by?.only)
          return {
            is: 'worked' as const,
            says: (values?: readonly string[]): Answer => {
              const said = this.#worked(id, values);
              return said.can === 'open'
                ? { is: 'perhaps', why: said.why }
                : { is: 'yes' };
            },
          };
        if (this.#relations.has(id)) return { is: 'link' as const };
        return this.#fields.has(id)
          ? { is: 'typed' as const, must, soft: by !== undefined }
          : { is: 'other' as const };
      }),
      cases: casesOf,
      caseOf: (id: string, value: ResolvedOperand) => {
        const { by, sign } = cases(id);
        const at = casesOf(id).indexOf(by.get(sign(value)) ?? value);
        return Math.max(value.status === 'absent' ? 0 : 1, at);
      },
      /** Nobody can ever do it there, whatever stands where. */
      shut: (act: Act, stage: string | null) => shut(act)(stage).can === 'no',
      rules: remembered((act: Act) => this.conditionsOf(act)),
      /** With the checks at the save of the record that read the same values. */
      tied: remembered((act: Act): readonly Rule[] => {
        const all = [...this.conditionsOf(act)];
        const reads = (one: Rule) =>
          operandsOf(one.want.predicate)
            .filter(({ kind }) => kind !== 'path')
            .map(operandKeyOf);
        const left = act.makes || !all.length ? [] : this.saved(act.entityId);
        for (const one of all)
          all.push(
            ...left.filter(
              (rule) =>
                !all.includes(rule) &&
                reads(rule).some((id) => reads(one).includes(id)),
            ),
          );
        return all;
      }),
      saved: this.atSave,
      operands: remembered(reads),
      ask: (...asked: Parameters<Walk['ask']>) => this.ask(...asked),
      /** Whether anybody holds the rights for it. */
      may: (act: Act) => this.can(act),
      /** Who does it, and who says yes to it, where that is asked. */
      who: (act: Act, asks: boolean) => {
        const yes = yesOf(act)?.want;
        return (
          (asks && yes?.kind === 'yes'
            ? // All that may be asked together: some may not be, then.
              [...this.#askedTogether(yes, act)]
                .sort((a, b) => b.length - a.length)
                .map((steps) => this.rights.approved(yes, act, steps))
                .find((one) => one !== undefined)
            : undefined) ?? { by: this.rights.whoDoes(act)?.[0]?.name ?? '' }
        );
      },
      kept: both(kept),
      /** Where nobody but whoever made a record does something with it: who
       * makes one, one for all that are alike in it, and of each such act
       * which of them does it. */
      madeBy: remembered((entityId: string) => {
        const some = (whole.of.get(entityId) ?? []).filter(
          (act) =>
            act.by.kind === 'person' &&
            act.by.ownOnly &&
            !act.makes &&
            !this.rights.onAll(act)?.length,
        );
        const maker = this.#makerOf(entityId);
        const makers = new Map<string, string>();
        for (const one of some.length && maker
          ? (this.rights.whoDoes(maker) ?? [])
          : []) {
          const does = some.map((act) =>
            this.rights.whoDoes(act)?.includes(one),
          );
          if (!makers.has(String(does))) makers.set(String(does), one.name);
        }
        return {
          makers: [...makers.values()],
          does: new Map(
            some.map(
              (act) =>
                [
                  act.actId,
                  (this.rights.whoDoes(act) ?? []).map(({ name }) => name),
                ] as const,
            ),
          ),
        };
      }),
      /** Whether such a record gets out of these stages, from each of them. */
      leaves: (entityId: string, stages: readonly string[]) =>
        stages.every((stage) => {
          const there = new Set([stage]);
          for (const at of there)
            for (const act of whole.of.get(entityId) ?? [])
              if (act.to && act.from?.includes(at) && this.can(act))
                there.add(act.to);
          return [...there].some((one) => !stages.includes(one));
        }),
      /** The record type a value or a link stands on. */
      stands: (id: string) =>
        target((this.#fields.get(id) ?? {}).entity) ||
        target((this.#relations.get(id) ?? {}).sourceEntity),
      name: (id: string) => this.name(id),
      spend: (units: number) => this.spend(units),
    };
  }
}

const ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const ID_KEYS = [
  ['entities', 'entityId'],
  ['fields', 'fieldId'],
  ['relations', 'relationId'],
  ['operations', 'operationId'],
  ['queries', 'queryId'],
  ['permissions', 'permissionId'],
] as const;
/** What something of the design names that was taken off, or never was. */
function goneNames(design: unknown): readonly Finding[] {
  const alive = new Map(
    ID_KEYS.flatMap(([section, key]) =>
      rows(design, section).map((row) => [String(row[key]), active(row)]),
    ),
  );
  for (const machine of rows(design, 'stateMachines'))
    for (const { stateId, transitionId } of [
      ...rows(machine, 'states'),
      ...rows(machine, 'transitions'),
    ])
      alive.set(String(stateId ?? transitionId), active(machine));
  // Some sections define what they name: a total its own field, a paper its own.
  const defined = new Set<string>();
  for (const [section, value] of Object.entries(design as Json)) {
    if (!Array.isArray(value)) continue;
    for (const row of value as Json[]) {
      if (!row || typeof row !== 'object' || !active(row)) continue;
      for (const key of ['fieldId', 'operationId', 'id'])
        if (typeof row[key] === 'string') defined.add(row[key]);
      const name = String(row.queryId ?? '');
      // What a reader of an engine gives is named after the reader.
      if (section === 'queries')
        defined.add(name.replace(':query.', ':field.'));
    }
  }
  const KIND =
    /:(entity|field|relation|operation|query|permission|state|transition)\./u;
  const own = new Set(
    [...alive.keys()].map((id) => id.slice(0, id.indexOf(':'))),
  );
  const found = new Map<string, Finding>();
  const visit = (value: unknown, at: string, subject: string): void => {
    if (typeof value === 'string') {
      if (!ID.test(value) || !KIND.test(value)) return;
      if (!own.has(value.slice(0, value.indexOf(':')))) return;
      if (alive.get(value) ?? defined.has(value)) return;
      if (found.has(`${subject} ${value}`)) return;
      found.set(`${subject} ${value}`, {
        answer: 'doesNotHold',
        question: 'what',
        block: at,
        subject,
        of: value,
        story: `${at} of “${subject}” names ${value}, which ${alive.has(value) ? 'was taken off' : 'is not there'}.`,
        cure: 'Choose another one, or take off what names it.',
      });
      return;
    }
    if (Array.isArray(value)) {
      for (const one of value) visit(one, at, subject);
      return;
    }
    if (value && typeof value === 'object')
      for (const one of Object.values(value)) visit(one, at, subject);
  };
  for (const [section, value] of Object.entries(design as Json)) {
    if (section === 'assertions' || section === 'impactAnalyses') continue;
    for (const row of Array.isArray(value) ? (value as Json[]) : [value]) {
      if (!row || typeof row !== 'object' || !active(row as Json)) continue;
      const known = row as Json;
      const name = Object.entries(known).find(
        ([key, v]) => /Id$/u.test(key) && typeof v === 'string',
      )?.[1];
      visit(known, section, String(name ?? known.roleKey ?? section));
    }
  }
  return [...found.values()];
}

/** Workflows that can start each other with nobody in between. */
function rounds(
  whole: Whole,
  name: (id: string) => string,
  can: (act: Act) => boolean,
) {
  const found: Finding[] = [];
  const next = (run: Runs): Runs[] =>
    whole.runs.filter((other) =>
      run.does.some((id) => {
        const act = whole.acts.get(id);
        if (!act) return false;
        const by = other.startedBy;
        return 'makes' in by
          ? act.makes === true && act.entityId === by.makes
          : 'entersStage' in by
            ? act.entityId === by.entityId &&
              (act.to === by.entersStage ||
                (act.makes === true &&
                  whole.stages.get(act.entityId)?.initial === by.entersStage))
            : false;
      }),
    );
  for (const run of whole.runs) {
    const path = new Map<Runs, Runs>();
    const queue = [run];
    for (const at of queue)
      for (const to of next(at)) {
        if (path.has(to)) continue;
        path.set(to, at);
        queue.push(to);
      }
    if (!path.has(run)) continue;
    const ring = [run];
    for (let at = path.get(run)!; at !== run; at = path.get(at)!)
      ring.unshift(at);
    if (ring.some((one) => one.runId < run.runId)) continue;
    const decides = ring.some((one) => one.decides);
    found.push({
      answer: decides ? 'notKnown' : 'doesNotHold',
      question: 'whole',
      block: run.block,
      subject: run.runId,
      entityIds: [
        ...new Set(
          ring.flatMap(({ does }) =>
            does.flatMap((id) => whole.acts.get(id)?.entityId ?? []),
          ),
        ),
      ],
      story: `${ring.map((one) => `“${one.label}”`).join(' starts ')} starts “${run.label}” again, with nobody in between.${decides ? ' Whether it stops by itself stands in its code; the platform stops it after a few rounds.' : ''}`,
      cure: 'Let one of them start from something else, or put a person in between.',
    });
  }
  for (const run of whole.runs) {
    const { startedBy: by } = run;
    const began =
      'makes' in by ? by.makes : 'entersStage' in by ? by.entityId : null;
    /** The stages it can find its own record in by what it does itself. */
    const stands = new Set<string>();
    if ('makes' in by) stands.add(whole.stages.get(by.makes)?.initial ?? ONLY);
    if ('entersStage' in by) stands.add(by.entersStage);
    for (const at of stands)
      for (const id of [...run.does, ...run.proposes]) {
        const act = whole.acts.get(id);
        if (act?.to && act.entityId === began && act.from?.includes(at))
          stands.add(act.to);
      }
    const quoted = (ids: readonly string[]) =>
      [...new Set(ids)].map((one) => `“${name(one)}”`).join(', ');
    for (const id of [...run.does, ...run.proposes]) {
      const act = whole.acts.get(id);
      const alone = run.does.includes(id);
      const tell = (
        answer: Finding['answer'],
        question: Question,
        story: string,
        cure: string,
      ) =>
        found.push({
          ...{ answer, question, block: run.block, subject: run.runId, of: id },
          ...{ story: `“${run.label}” ${story}`, cure },
          entityIds: [
            ...new Set(
              [began, act?.entityId ?? null].filter((one) => one !== null),
            ),
          ],
        });
      // What a run may do or propose has to be there.
      if (!act) {
        tell(
          'doesNotHold',
          'what',
          `starts, and what it wants to do (${name(id)}) is not there any more.`,
          'Save the workflow again with something that is there, or take it off.',
        );
        continue;
      }
      // And possible, by itself or for the person it puts it before.
      if (!can(act)) {
        tell(
          'doesNotHold',
          'who',
          alone
            ? `starts and does “${act.label}”. That can never be done.`
            : `asks somebody to do “${act.label}” and waits for the answer. Nobody can ever do it.`,
          'Let somebody do that, or let the workflow ask for something else.',
        );
        continue;
      }
      if (alone && (!act.unattended || yesOf(act))) {
        tell(
          'doesNotHold',
          'who',
          `starts and does “${act.label}” by itself. ${yesOf(act) ? 'That needs a yes from somebody, and nobody is asked' : 'That takes a person who reads it and says yes, and nobody is asked'}: the workflow stands still there.`,
          'Let the workflow put it before a person instead of doing it.',
        );
        continue;
      }
      if (
        act.entityId === began &&
        !act.makes &&
        act.from &&
        !act.from.some((at) => stands.has(at))
      )
        tell(
          'notKnown',
          'when',
          `starts while the record is ${[...stands].map(name).join(' or ')}, and “${act.label}” begins at ${act.from.map(name).join(' or ')}. Whether it waits until then stands in its own code.`,
          'Let the workflow start when the record gets there.',
        );
      if (!act.makes) continue;
      const said = run.fills?.find((one) => one.act === id);
      const always = (value: string) => said?.always.includes(value);
      const omitted = (value: string) =>
        run.fills !== undefined &&
        !always(value) &&
        !said?.perhaps.includes(value);
      const never: string[] = [];
      const left: string[] = [];
      const possible: string[] = [];
      for (const {
        want,
        where,
        otherwise,
        sometimes,
        whenAnyBlank,
      } of act.needs) {
        if (
          want.kind !== 'filled' ||
          want.asked === false ||
          where.at !== 'own' ||
          otherwise !== 'refuse' ||
          fillsIn(act, want.value) ||
          always(want.value)
        )
          continue;
        // A default with every destination supplied never runs. One with an
        // omitted destination always runs. Anything in between is uncertain.
        if (whenAnyBlank?.every(always)) continue;
        const required = !sometimes || whenAnyBlank?.some(omitted);
        if (!required) possible.push(want.value);
        else if (omitted(want.value)) never.push(want.value);
        else left.push(want.value);
      }
      if (never.length) {
        tell(
          'doesNotHold',
          'what',
          `does “${act.label}”, which needs ${quoted(never)}, and states that it never fills that in. It is refused every time.`,
          'Let the workflow fill it in and state it, or make it optional.',
        );
        continue;
      }
      const missing = [
        ...(left.length ? [`needs ${quoted(left)}`] : []),
        ...(possible.length ? [`may need ${quoted(possible)}`] : []),
      ];
      if (missing.length || act.needs.some(({ want }) => want.kind === 'holds'))
        tell(
          'notKnown',
          'open',
          `does “${act.label}”${missing.length ? `, which ${missing.join(' and ')}` : ''}. ${run.fills ? 'It states which boxes it fills in. The check cannot tell whether the record will accept those values.' : 'What it puts in stands in its own code.'}`,
          run.fills
            ? 'Have the workflow fill in each box whenever the record needs it.'
            : 'Let the workflow state what it fills in.',
        );
    }
  }
  return found;
}

export interface CheckInput {
  /** Who works there, by role and company. Absent: taken for granted. */
  readonly people?: readonly Person[];
  /** The owner's companies. Absent: those the people work in, or one. */
  readonly companies?: readonly Company[];
  readonly most?: number;
}
/** Whether the people, the settings and what is filled in are the same, so that
 * one answer serves both companies. */
const likeOf = (company: Company | undefined, people?: readonly Person[]) =>
  JSON.stringify([
    company?.settings,
    company?.setUp,
    people?.map(({ roles }) =>
      roles.flatMap(({ roleKey, companies }) =>
        companies === 'all' || !company || companies.includes(company.name)
          ? [roleKey]
          : [],
      ),
    ),
  ]);

/** The check of one design, for every company of its owner. */
export function checkConfig(
  design: unknown,
  { people, companies, most = MAX_CONFIG_WORK }: CheckInput = {},
): ConfigReport {
  const takes = [
    ...(people
      ? []
      : [
          'Who works there was not given: one owner is taken for granted, and for each role as many people as are needed.',
        ]),
    ...(rows(design, 'logicBlocks').length
      ? [
          'When a company’s own program breaks, its owner takes it off or mends it.',
        ]
      : []),
  ];
  const named: readonly (Company | undefined)[] =
    companies ??
    [
      ...new Set(
        people?.flatMap(({ roles }) =>
          roles.flatMap((one) =>
            one.companies === 'all' ? [] : one.companies,
          ),
        ),
      ),
    ].map((name) => ({ name }));
  // An answer that names its company is another answer in each.
  const statements = statementsOf(design);
  const each = statements.some(({ acts }) =>
    acts?.some((act) => act.inside?.answers.some((one) => one.company)),
  );
  const alike = new Map<string, (Company | undefined)[]>();
  for (const company of named.length ? named : [undefined]) {
    const key = `${likeOf(company, people)}${each ? (company?.name ?? '') : ''}`;
    alike.set(key, [...(alike.get(key) ?? []), company]);
  }
  try {
    const groups = [...alike.values()];
    const walk = (some: (typeof groups)[number], elsewhere?: Set<string>) =>
      walked(design, statements, people, takes, most, some[0], elsewhere);
    const reports = groups.map((some) => walk(some));
    const found = groups.map((some, at) => {
      const names = some.flatMap((one) => (one ? [one.name] : []));
      const elsewhere = new Set(
        reports.flatMap(({ can }, other) =>
          other === at ? [] : can.map(({ act }) => act.actId),
        ),
      );
      const own = reports[at]!;
      const absent = own.findings.some(
        ({ nobody, subject }) => nobody && elsewhere.has(subject),
      );
      return { names, report: absent ? walk(some, elsewhere) : own };
    });
    return found.length === 1 ? found[0]!.report : ofAll(found, named.length);
  } catch (error) {
    if (!(error instanceof TooLarge)) throw error;
    return {
      verdict: 'notKnown',
      findings: [
        {
          ...{ answer: 'notKnown', question: 'open', block: 'the check' },
          subject: 'the whole design',
          story: 'The design is too large to follow to the end.',
          cure: 'Check its parts one by one.',
        },
      ],
      types: new Map(
        rows(design, 'entities')
          .filter(active)
          .map(({ entityId }) => [String(entityId), 'notKnown'] as const),
      ),
      ...{ asked: 0, takes, hints: [], can: [] },
      ...{ waiting: new Map(), because: new Map(), ways: new Map() },
    };
  }
}

const RANK = { holds: 0, notKnown: 1, doesNotHold: 2 } as const;
const worst = (some: readonly ConfigReport['verdict'][]) =>
  some.reduce((one, other) => (RANK[other] > RANK[one] ? other : one), 'holds');
/** One answer out of those for each company: it holds where it holds in all;
 * what is wrong in one of them says in which. */
function ofAll(
  found: readonly {
    readonly names: readonly string[];
    readonly report: ConfigReport;
  }[],
  many: number,
): ConfigReport {
  const reports = found.map(({ report }) => report);
  const because = new Map<Reason, number>();
  for (const [one, many] of reports.flatMap((one) => [...one.because]))
    because.set(one, (because.get(one) ?? 0) + many);
  const findings = new Map<string, { one: Finding; names: string[] }>();
  for (const { names, report } of found)
    for (const one of report.findings) {
      const known = findings.get(keyOf(one));
      if (known) known.names.push(...names);
      else findings.set(keyOf(one), { one, names: [...names] });
    }
  const can = new Map<string, PossibleAct>();
  for (const { can: some } of reports)
    for (const one of some) {
      const known = can.get(one.act.actId) ?? one;
      can.set(one.act.actId, {
        act: one.act,
        stages: [...new Set([...known.stages, ...one.stages])],
        by: [...new Set([...known.by, ...one.by])],
        with: new Map([...one.with, ...known.with]),
      });
    }
  const waiting = new Map<string, string[]>();
  for (const report of reports)
    for (const [id, labels] of report.waiting)
      waiting.set(id, [...new Set([...(waiting.get(id) ?? []), ...labels])]);
  const hints = new Map<string, Hint>();
  for (const report of reports)
    for (const one of report.hints) keepHint(hints, one);
  return {
    verdict: worst(reports.map(({ verdict }) => verdict)),
    findings: [...findings.values()].map(({ one, names }) =>
      names.length < many
        ? { ...one, story: `In ${names.join(' and ')}: ${one.story}` }
        : one,
    ),
    asked: reports.reduce((sum, { asked }) => sum + asked, 0),
    takes: reports[0]!.takes,
    hints: inOrder(hints.values()),
    types: new Map(
      [...reports[0]!.types.keys()].map((id) => [
        id,
        worst(reports.map(({ types }) => types.get(id)!)),
      ]),
    ),
    ways: new Map(
      [...reports[0]!.ways].filter(([id]) =>
        reports.every((one) => one.ways.has(id)),
      ),
    ),
    ...{ waiting, because, can: [...can.values()] },
  };
}

function walked(
  design: unknown,
  statements: readonly Statement[],
  people: readonly Person[] | undefined,
  takes: readonly string[],
  most: number,
  company: Company | undefined,
  /** Acts that are possible in another company. */
  elsewhere: ReadonlySet<string> = new Set(),
): ConfigReport {
  const whole = together(design, company, statements);
  const rights = new Rights(design, people, company?.name, whole.rights);
  const real = new Walk(design, whole, rights, most, company);
  const ground = real.ground();
  const worlds = new Map<string, World>();
  /** The small world of a record type, walked when it is first asked for. */
  const world = (entityId: string): World => {
    const known = worlds.get(entityId) ?? worldOf(ground, entityId);
    worlds.set(entityId, known);
    return known;
  };
  /** The first state in which such a record stands in a stage. */
  const stood = (entityId: string, stage: string | null): number =>
    stage === null
      ? 0
      : world(entityId).reached.findIndex(
          (_, at) => world(entityId).stageAt(at) === stage,
        );
  const story = (
    entityId: string,
    stage: string | null,
    at = stood(entityId, stage),
  ) => toldWay(real, entityId, stage, at > 0 ? world(entityId).way(at) : []);
  const findings: Finding[] = [...goneNames(design)];
  let asked = 0;
  const seen = new Set<string>();
  const add = (one: Finding) => {
    const about = one.entityId ?? whole.acts.get(one.subject)?.entityId;
    if (about) one = { ...one, entityId: about };
    const key = [one.subject, one.of, one.question, one.block].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    findings.push(one);
  };
  /** True, and perhaps meant so: told as a hint, and no answer. */
  const hints = new Map<string, Hint>();
  const hint = (
    subject: string,
    story: string,
    cure?: string,
    kind: HintKind = 'waits',
    related: readonly string[] = [],
  ) => {
    const owner = whole.acts.get(subject)?.entityId;
    const entityIds = [...(owner ? [owner] : []), ...related];
    keepHint(hints, {
      ...{ kind, subject, story },
      ...(entityIds.length && { entityIds }),
      ...(cure === undefined ? {} : { cure }),
    });
  };
  const follows = new Map<string, string[]>();
  /** It waits for something that is told elsewhere. */
  const follow = (act: Act) => {
    if (elsewhere.has(act.actId)) return;
    follows.set(act.entityId, [
      ...(follows.get(act.entityId) ?? []),
      act.label,
    ]);
  };
  const because = new Map<Reason, number>();
  /** What nobody does in this company, and somebody does in another one. */
  const absent = new Set<string>();
  /** Record types with an act that nobody can do there at all. */
  const broken = new Set<string>();
  const names = (acts: readonly Act[]) =>
    acts.map(({ label }) => `“${label}”`).join(' and ');

  const look = (act: Act, stage: string | null) => {
    const stands = stood(act.entityId, stage) >= 0;
    const waits = (need: Need) => {
      if (
        WAITS.has(need.want.kind) &&
        need.otherwise === 'refuse' &&
        askedAt(need, stage)
      )
        hint(
          act.actId,
          `“${act.label}”: ${need.says}. ${need.want.kind === 'limit' ? 'Otherwise' : 'Until then'} it is refused.`,
        );
    };
    if (act.by.kind === 'step') return;
    if (act.unasked) {
      // Nobody asked for it, so it is no fault; what it waits for is said.
      if (stands) act.needs.forEach(waits);
      return;
    }
    const here = () => `${story(act.entityId, stage)} “${act.label}”`;
    const fault = (
      question: Question,
      block: string,
      of: string,
      story: string,
      cure: string,
      later = false,
    ) =>
      add({
        ...{ answer: 'doesNotHold', question, block, subject: act.actId },
        ...(of ? { of } : {}),
        ...{ story, cure },
        ...(later && { later }),
      });
    /** Of these boxes, one that no longer makes the record, and can be used. */
    const canLater = ({ want, where }: Need, boxes: readonly Act[]) =>
      where.at === 'own'
        ? real.changedLater(act, valueOf(want), stage)
        : boxes.some((one) => !one.makes && one !== act && !isMove(one));
    const open = (need: Need | null, why: string, cure?: string) =>
      add({
        ...{ answer: 'notKnown', question: 'open' },
        ...{ block: need?.block ?? act.block, subject: act.actId },
        of: need?.says ?? 'what it does as well',
        story: `“${act.label}”: ${need ? `${need.says}. ` : ''}${why}`,
        cure: cure ?? need?.cure ?? 'Do it as an action of its own.',
      });
    const count = (one: Reason) =>
      because.set(one, (because.get(one) ?? 0) + 1);
    /** What was found; where nothing was, why, and what is not known is told. */
    const each = <T>(
      said: Told<T>,
      need: Need | null = null,
      cure?: string,
    ): readonly T[] => {
      if (said.can === 'no') return said.told;
      if (said.can === 'open') open(need, said.why, cure);
      else count(said.because);
      return [];
    };
    /** Boxes that say nothing, where a record comes there without the value: an
     * act before this one may have needed it already. */
    const silent = (what: Act, need: Need): readonly Act[] => {
      if (
        need.where.at === 'own' &&
        real.thereOnlyWith(what, stage, valueOf(need.want))
      )
        return [];
      const boxes = each(real.unmarked(what, need), need);
      if (!boxes.length || stage === null) return boxes;
      if (world(act.entityId).lacks(stage, valueOf(need.want))) return boxes;
      count('act');
      return [];
    };
    /** There and then, and never where a record comes there with it closed. */
    const onTheSpot = (need: Need) =>
      real.onTheSpot(act, stage, need) &&
      (stage === null ||
        !world(act.entityId).closedEmpty(stage, valueOf(need.want)));
    const now = real.stoppedAt(act, stage);
    const primary = stopsOf(now);
    const alone =
      act.block === 'record' &&
      real.nobodyPresses(act) &&
      real.madeOtherwise(act.entityId);
    asked += act.needs.length + 1;
    for (const { need, said } of primary) {
      const nobody = need === null && real.nobodyPresses(act);
      // It never passes there, and is done in another stage.
      if (
        said.question === 'what' &&
        need?.want.kind === 'holds' &&
        stage !== null &&
        [...(world(act.entityId).done.get(act.actId)?.values() ?? [])].some(
          ({ sure }) => sure,
        )
      ) {
        hint(
          act.actId,
          `“${act.label}” is there while it is ${real.name(stage)} too, and never works then: ${need.says}.`,
          `Let “${act.label}” not be there while it is ${real.name(stage)}, or let what stops it change.`,
          'neverThere',
        );
        continue;
      }
      if (nobody && alone) {
        hint(
          act.actId,
          `“${act.label}”: ${said.why} A ${real.name(act.entityId)} is made by another action.`,
          'Give one role every right the action takes, if somebody should do it by hand.',
          'nobodyHere',
        );
        continue;
      }
      broken.add(act.entityId);
      // Another company of the owner does it: said once, for this one.
      if (nobody && elsewhere.has(act.actId)) absent.add(act.label);
      else
        add({
          ...(nobody ? { nobody: true as const } : {}),
          ...{ answer: 'doesNotHold', question: said.question },
          ...{ block: need?.block ?? act.block, subject: act.actId },
          ...(need && valueOf(need.want) ? { of: valueOf(need.want) } : {}),
          story: `${story(act.entityId, stage)} “${act.label}”: ${need ? `${need.says}. ` : ''}${said.why}`,
          cure:
            need?.cure ??
            (said.question === 'who'
              ? 'Give one role every right the action takes.'
              : 'Take the step off the action.'),
        });
    }
    // On every way there, not only on a good one.
    for (const need of act.needs) {
      if (
        need.otherwise === 'warn' ||
        !askedAt(need, stage) ||
        primary.some((p) => p.need === need)
      )
        continue;
      const { want, block, says, cure } = need;
      const value = valueOf(want);
      const boxes = stands ? silent(act, need) : [];
      if (need.untold !== undefined && boxes.length && !onTheSpot(need)) {
        open(
          need,
          whereUntold(
            need.untold,
            `The box for “${real.name(value)}” may stay empty.`,
          ),
        );
        continue;
      }
      // An engine's refusal of a box that stands there and may be used.
      if (
        stands &&
        need.untold === undefined &&
        want.kind === 'refused' &&
        [act, ...(whole.of.get(act.entityId) ?? [])].some((one) =>
          showsIn(one, value),
        )
      )
        fault(
          'refused',
          block,
          value,
          `${here()}: ${says}. There is a box for “${real.name(value)}”, and whoever fills it in is refused.`,
          cure,
        );
      if (boxes.length && onTheSpot(need))
        hint(
          act.actId,
          `“${act.label}”: ${says}. The box for “${real.name(value)}” may stay empty; whoever is refused can fill it in there, and press again.`,
          `Let “${act.label}” ask for it itself.`,
          'fillIn',
        );
      else if (boxes.length)
        fault(
          'marked',
          block,
          value,
          `${here()}: ${says}. The box in ${names(boxes)} may stay empty, and does not say that it is needed ${boxes.includes(act) ? 'there' : `for “${act.label}”`}.`,
          boxes.includes(act)
            ? cure
            : `Let “${act.label}” ask for it itself, or make it a must.`,
          canLater(need, boxes),
        );
      // One that links here can get such a line whenever somebody adds it.
      if (stands && want.kind === 'line' && need.where.at !== 'here')
        fault(
          'marked',
          block,
          want.answers[0]?.fieldId ?? want.relationId,
          `${here()}: ${says}. That record can be made without one, and nothing there says that it is needed for “${act.label}”.`,
          'Let the rule only warn, or let the other record not go on without that line.',
        );
      const said = real.meets(act, need, true);
      if (said.can === 'open') open(need, said.why);
      else if (said.can === 'yes') {
        count(said.because);
        if (stands) waits(need);
        // All conditions together say what stops it.
      } else if (want.kind !== 'holds')
        fault(
          said.question,
          block,
          value,
          `${here()}: ${says}. ${said.why}`,
          cure,
        );
    }
    if (now.can === 'yes') count(now.because);
    else if (stands && now.can === 'open')
      for (const { need, why } of now.opens) open(need, why);
    if (stands)
      for (const { says, cure } of act.tells ?? [])
        hint(act.actId, `“${act.label}”: ${says}`, cure, 'tells');
    if (!stands || primary.length) return;
    for (const step of act.also ?? []) {
      const other = step.mayStay ? undefined : whole.acts.get(step.actId);
      if (!other) continue;
      // What it does as well asks what that asks.
      const also = `“${act.label}” also does “${other.label}”`;
      for (const { otherwise, want, says } of other.needs)
        if (otherwise === 'refuse' && want.kind !== 'met')
          hint(
            act.actId,
            `${also}: ${says}. Until then it is refused.`,
            undefined,
            'waits',
            [other.entityId],
          );
      if (other.from && (isMove(other) || step.sets) && !step.madeBy)
        hint(
          act.actId,
          `${also}, which begins at ${real.names(other.from)}. Elsewhere it is refused.`,
          undefined,
          'waits',
          [other.entityId],
        );
      if (world(act.entityId).yesOf.get(act)?.has(other))
        fault(
          'marked',
          'approval',
          other.actId,
          `${here()} also does “${other.label}” on ${real.name(other.entityId)}, and that needs a yes. “${act.label}” has no place to ask for it, and nothing says that it has to be given there first.`,
          `Take the approval off “${other.label}”, or let “${act.label}” need the yes itself.`,
        );
    }
    for (const need of real.conditionsOf(act)) {
      const { block, says } = need;
      const all = real.ask(act, stage, [need]);
      if (all.can === 'never') continue;
      hint(
        act.actId,
        `“${act.label}”: ${says}. ${all.can !== 'tooMany' && all.canFail === 'never' ? 'It always does, so it checks nothing.' : 'Until then it is refused.'}`,
      );
      // An edit asks what the form that made the record asked already.
      const twice =
        !act.makes &&
        !isMove(act) &&
        act.shows.length > 0 &&
        (whole.of.get(act.entityId) ?? []).some(
          (one) =>
            one.makes &&
            one.needs.some(({ want }) => sameRule(want, need.want)),
        );
      const told = new Set<string>();
      for (const { need: must, when, always, oneOf } of twice
        ? []
        : each(
            real.impliedMusts(act, stage, need),
            need,
            'Make two checks of it.',
          )) {
        if (told.has(oneOf)) continue;
        const boxes = silent(asItStood(act), must);
        if (!boxes.length) continue;
        told.add(oneOf);
        const name = `“${real.name(valueOf(must.want))}”`;
        // Whoever is refused puts it right on the spot.
        if (onTheSpot(must))
          hint(
            act.actId,
            `“${act.label}”: ${says}, and it does not pass while ${name} is empty${when}. ${always ? 'Whoever is refused can fill it in there.' : 'No box can say so by itself.'}`,
            always
              ? `Make ${name} a must, or let “${act.label}” ask for it itself.`
              : `Write beside ${name} when it is needed; the check may stay as it is.`,
            'fillIn',
          );
        else
          fault(
            'marked',
            block,
            valueOf(must.want),
            `${here()}: ${says}, and it never passes while ${name} is empty${when}. The box in ${names(boxes)} may stay empty, and does not say so.`,
            `Make ${name} a must, or let the check pass while it is empty.`,
            canLater(must, boxes),
          );
      }
    }
    for (const { id, by, with: said } of each(
      real.answersWithoutWay(act, stage),
      null,
      'Let the programs state fewer answers.',
    ))
      fault(
        'what',
        'own code',
        id,
        `“${by}” may answer ${[...said].map(([key, one]) => `“${real.name(sayCase(one))}” for “${real.name(key)}”`).join(' and ')}. Then “${act.label}” can never pass its checks.`,
        'Let the program not answer that, or change the check.',
      );
    for (const { need, step, other, value } of each(real.writtenNeeds(act))) {
      const must = { ...need, want: { kind: 'filled', value } } as const;
      const name = `“${real.name(value)}”`;
      if (each(real.unmarked(asItStood(other), must), need).length)
        fault(
          'marked',
          need.block,
          value,
          `${here()} writes “${step.today ? 'the day it is' : real.name(String(step.to ?? step.copies))}” for “${real.name(step.sets!)}” on ${real.name(other.entityId)}. Then ${need.says}, and it does not while ${name} is empty there. “${act.label}” does not ask for it.`,
          `Let “${act.label}” write another value, or fill in ${name} as well.`,
        );
    }
    for (const { by, value, why } of each(real.withoutPrograms(act)))
      fault(
        'where',
        'own code',
        value,
        `Only “${by}” fills in “${real.name(value)}”. When it breaks and the owner takes it off, “${act.label}” needs that value, ${why}: nothing can be saved, with the program or without it.`,
        `Show “${real.name(value)}” on the form, or make it no must.`,
      );
    for (const { by, label, why } of each(real.yesWithoutWay(act)))
      fault(
        'what',
        'own code',
        by,
        `“${by}” may ask for “${label}” when somebody presses “${act.label}”. ${why} The whole press is refused then.`,
        'Take that step off the rule, or let the other record get there.',
      );
  };
  for (const act of whole.acts.values())
    for (const stage of act.makes
      ? [null]
      : (act.from ?? real.at(act.entityId)))
      if (stage === null || real.at(act.entityId).has(stage)) look(act, stage);
  const time = inTime({
    ...{ real, ground, world, whole, elsewhere, broken, story },
    asked: rows(design, 'entities')
      .filter(active)
      .map(({ entityId }) => String(entityId)),
  });
  for (const one of time.findings)
    if (
      one.answer === 'doesNotHold' ||
      !findings.some(
        ({ answer, subject, entityId }) =>
          answer === 'notKnown' &&
          (subject === one.subject || entityId === one.subject),
      )
    )
      add(one);
  for (const { subject, story, cure, kind, entityIds } of time.hints)
    hint(subject, story, cure, kind, entityIds);
  for (const act of time.follows) follow(act);
  for (const [reason, many] of time.because)
    because.set(reason, (because.get(reason) ?? 0) + many);

  if (absent.size)
    hint(
      company?.name ?? '',
      `In ${company?.name ?? 'one company'} nobody holds the rights for ${[...absent].map((one) => `“${one}”`).join(', ')}. In another company somebody does.`,
      'Give somebody there a role with these rights, if that work is done there too.',
      'nobodyHere',
    );
  for (const act of real.unsure.values())
    add({
      answer: 'notKnown',
      question: 'open',
      block: 'the check',
      subject: act.actId,
      story: `“${act.label}”: its conditions have more cases together than are followed.`,
      cure: 'Ask for fewer values in its checks.',
    });

  // The whole: every stage is reached, and has a way on.
  for (const row of [...whole.rows.values()].flat()) {
    const { entityId, states } = row;
    const of = `${row.label ?? real.name(entityId)} of ${real.name(entityId)}`;
    const acts = (whole.of.get(entityId) ?? []).flatMap(({ beside = [] }) =>
      beside.filter((one) => one.row === row.row),
    );
    for (const { stateId, label, end } of states) {
      asked += 1;
      const comes =
        stateId === row.initial || acts.some(({ to }) => to === stateId);
      const goes = acts.some(
        ({ from, to }) =>
          to !== undefined &&
          to !== stateId &&
          from?.includes(stateId) !== false,
      );
      // Not reached all the same: that follows from what stops its acts.
      if (comes && (end || goes)) continue;
      add({
        ...{ answer: 'doesNotHold', question: 'whole', block: 'stage' },
        ...{ entityId, subject: stateId },
        story: comes
          ? `Once ${of} is “${label}”, no action leads on from there, and that is no end.`
          : `Nothing ever brings ${of} to “${label}”.`,
        cure: comes
          ? `Add an action that leads on from “${label}”, or say that it ends there.`
          : `Add an action that leads to “${label}”.`,
      });
    }
  }
  for (const [entityId, { states }] of whole.stages) {
    const acts = whole.of.get(entityId) ?? [];
    const fault = (subject: string, story: string, cure: string) =>
      add({
        ...{ answer: 'doesNotHold', question: 'whole', block: 'stage' },
        ...{ entityId, subject, story, cure },
      });
    for (const { stateId, label, end } of states) {
      asked += 1;
      const reached = stood(entityId, stateId) >= 0;
      // An engine's stage that no part of this design uses.
      if (
        !reached &&
        acts.some((act) => act.by.kind === 'step' && act.to === stateId)
      )
        continue;
      const structurally =
        real.at(entityId).has(stateId) ||
        [...whole.acts.values()].some((act) =>
          act.also?.some((s) => whole.acts.get(s.actId)?.to === stateId),
        );
      if (!structurally)
        fault(
          stateId,
          `Nothing ever brings a ${real.name(entityId)} to “${label}”.`,
          `Add an action that leads to “${label}”, or take the stage off.`,
        );
      // Not reached: that follows from a fault.
      else if (
        reached &&
        !end &&
        !acts.some((act) => act.to && act.from?.includes(stateId))
      )
        fault(
          stateId,
          `${story(entityId, stateId)} “${label}” is no end, and no action leads on from it.`,
          `Add an action that leads on from “${label}”, or say that the work ends there.`,
        );
    }
  }
  findings.push(
    ...rounds(
      whole,
      (id) => real.name(id),
      (act) => real.can(act),
    ),
  );
  const all = rows(design, 'entities')
    .filter(active)
    .map((one) => String(one.entityId));
  for (const entityId of all)
    if (real.given(entityId))
      add({
        ...{ entityId, answer: 'notKnown', question: 'open' },
        ...{ block: 'the check', subject: entityId },
        story: `Nothing in the design says who makes a ${real.name(entityId)}.`,
        cure: 'Let the engine that makes it state it.',
      });
  for (const { block, subject, why, entityId, entityIds } of whole.open)
    add({
      ...(entityId ? { entityId } : { entityIds: entityIds ?? all }),
      answer: 'notKnown',
      question: 'open',
      block,
      subject,
      story: why,
      cure: 'Let the block state it.',
    });
  const bad = findings.some(({ answer }) => answer === 'doesNotHold');
  const types = verdictsOf(
    design,
    whole,
    findings,
    new Set(follows.keys()),
    // A person has to read why, on the type itself (KIND-1).
    (entityId, other) => {
      const why = findings.find(
        (one) =>
          one.answer === 'notKnown' &&
          (one.entityId === other || one.entityIds?.includes(other)),
      )?.story;
      findings.push({
        ...{ entityId, answer: 'notKnown', question: 'open' },
        ...{ block: 'the check', subject: entityId, of: other },
        story: `An action of ${real.name(entityId)} looks at ${real.name(other)} or does something there, and that is not known${why === undefined ? '.' : `: ${why}`}`,
        cure: `See what is not known of ${real.name(other)}.`,
      });
    },
  );
  return {
    verdict: bad ? 'doesNotHold' : findings.length ? 'notKnown' : 'holds',
    findings,
    waiting: new Map(
      [...follows].map(([id, labels]) => [id, [...new Set(labels)]]),
    ),
    asked,
    takes,
    hints: inOrder(hints.values()),
    because,
    types,
    ways: new Map(
      [...types].flatMap(([id, said]) =>
        said === 'holds' ? [[id, world(id).ways()] as const] : [],
      ),
    ),
    can: [...whole.acts.values()].flatMap((act): PossibleAct[] => {
      if (!all.includes(act.entityId) || act.runs) return [];
      const own = world(act.entityId);
      const stages = act.unasked
        ? own.stagesReached().filter((one) => {
            // Put away it can be where nothing that links to it stays for ever.
            const there = own.statesAt(one);
            const archive = whole.acts.get(act.after ?? act.actId)!;
            const free = own.archived(there, archive);
            return (
              !ground.shut(act, one) &&
              there.every((at) => {
                const need = free.has(at)
                  ? undefined
                  : own.stops(at, archive)?.need;
                return free.has(at) || (need && need.want.kind !== 'none');
              })
            );
          })
        : [...(own.done.get(act.actId)?.keys() ?? [])];
      if (!stages.length) return [];
      const asks = real.together(act);
      return [
        {
          ...{ act, stages },
          by: (rights.whoDoes(act) ?? []).map(({ name }) => name),
          with: new Map(
            asks.length
              ? stages.flatMap((stage) => {
                  const said = real.ask(act, stage, asks);
                  return said.can !== 'tooMany' && said.example
                    ? [[stage, said.example] as const]
                    : [];
                })
              : [],
          ),
        },
      ];
    }),
  };
}

/** A way in words: who makes and presses what. */
function toldWay(
  real: Walk,
  entityId: string,
  stage: string | null,
  way: readonly WayStep[],
): string {
  const name = real.name(entityId);
  if (stage === null) return `Somebody wants to make a ${name}.`;
  const said = way.map(({ act, record, entityId: of, values }) => {
    const on = of === entityId ? '' : ` on ${record}`;
    return act.makes
      ? `makes a ${record}`
      : !isMove(act) && Object.keys(values).length
        ? `changes ${Object.keys(values)
            .map((id) => `“${real.name(id)}”`)
            .join(' and ')}${on}`
        : `presses “${act.label}”${on}`;
  });
  const where = stage === ONLY ? '' : ` It is ${real.name(stage)} now.`;
  return `${said.length ? `Somebody ${said.join(', ')}` : `There is a ${name}`}.${where}`;
}

/**
 * What the walks say: an act that no way reaches, a state with no way on, and
 * what is found only over something that is not followed. What waits for a fault
 * that is told elsewhere is a consequence of it (`follows`).
 */
function inTime({
  real,
  ground,
  world,
  whole,
  elsewhere,
  broken,
  story,
  asked,
}: {
  readonly real: Walk;
  readonly ground: Ground;
  readonly world: (entityId: string) => World;
  readonly whole: Whole;
  readonly elsewhere: ReadonlySet<string>;
  readonly broken: ReadonlySet<string>;
  readonly story: (
    entityId: string,
    stage: string | null,
    at?: number,
  ) => string;
  readonly asked: readonly string[];
}) {
  const findings: Finding[] = [];
  const hints: Hint[] = [];
  const follows: Act[] = [];
  const because = new Map<Reason, number>();
  const count = (one: Reason, many = 1) =>
    because.set(one, (because.get(one) ?? 0) + many);
  const never: {
    act: Act;
    at: number;
    block: Block;
    types: ReadonlySet<string>;
  }[] = [];
  const says = ({ need, why }: Block) =>
    [need?.says, why.replace(/\.$/u, '')].filter(Boolean).join('. ');
  const shutAt = (act: Act) =>
    (act.makes ? [null] : (act.from ?? [...real.at(act.entityId)])).every(
      (stage) => ground.shut(act, stage),
    );
  for (const entityId of asked) {
    const own = world(entityId);
    const acts = (whole.of.get(entityId) ?? []).filter(
      (act) => !act.unasked && act.by.kind === 'person',
    );
    if (own.cut)
      findings.push({
        ...{ answer: 'notKnown', question: 'open', block: 'the check' },
        ...{ subject: entityId, entityId },
        story: `${real.name(entityId)}, with what it waits for, can stand in more ways than are followed (${String(MAX_WALK_STATES)}).`,
        cure: 'Let fewer records wait for each other.',
      });
    const blocked = new Set<Act>();
    for (const act of acts) {
      const by = own.done.get(act.actId);
      if (by) {
        const all = [...by.values()];
        if (all.some(({ sure }) => sure)) count('act');
        else
          findings.push({
            ...{ answer: 'notKnown', question: 'open', block: act.block },
            subject: act.actId,
            of: 'what stands before it',
            story: `“${act.label}”: ${own.whyNot(all[0]!.at) || (all[0]!.edge.why ?? '')}`,
            cure: 'Let what is not followed state itself.',
          });
        continue;
      }
      blocked.add(act);
      if (shutAt(act) || own.cut || elsewhere.has(act.actId)) continue;
      const found = own.stopped(act);
      if (!found) {
        follows.push(act);
        continue;
      }
      const { block, at } = found;
      const { where } = block.need ?? {};
      const link =
        where && where.at !== 'own'
          ? ground.link(where.relationId.split(' ')[0]!)
          : undefined;
      never.push({
        ...{ act, at, block },
        types: new Set([
          ...block.waitsFor.map((n) => own.slots[n]!.entityId),
          ...(link ? [where!.at === 'here' ? link.from : link.to] : []),
          ...(block.need?.want.kind === 'settled'
            ? block.need.want.by.map((id) => whole.acts.get(id)?.entityId ?? '')
            : []),
          ...(block.need?.want.kind === 'holds'
            ? ground
                .operands(block.need as Rule)
                .flatMap(({ kind, relationIds }) =>
                  kind === 'path'
                    ? [ground.link((relationIds as string[])[0]!)?.to ?? '']
                    : [],
                )
            : []),
        ]),
      });
    }
    if (own.cut) continue;
    for (const act of acts)
      for (const stage of blocked.has(act) || act.makes
        ? []
        : own.stagesReached()) {
        if (
          act.from?.includes(stage) === false ||
          own.done.get(act.actId)!.has(stage) ||
          ground.shut(act, stage)
        )
          continue;
        const found = own.stopped(act, stage);
        if (!found) continue;
        const words = own.words(found.at, found.block.waitsFor);
        hints.push({
          ...{ kind: 'neverThere', subject: act.actId },
          story: `“${act.label}” is there while it is ${real.name(stage)} too, and never works then: ${says(found.block)}.${words ? ` There ${words}.` : ''}`,
          cure: `Let “${act.label}” not be there while it is ${real.name(stage)}, or let what stops it change.`,
        });
      }
    for (const act of acts)
      for (const { id, value } of blocked.has(act) ? [] : own.hopeless(act))
        hints.push({
          kind: 'otherAnswer',
          subject: act.actId,
          story: `“${act.label}” is refused while “${real.name(id)}” is ${real.name(value)}, wherever the other records stand: only another answer leads on.`,
          cure: `Let “${act.label}” wait for something that can still come then.`,
        });
    // From every state that was reached something leads on to an end.
    const stuck = own.stuck();
    const archive = (whole.of.get(entityId) ?? []).find(
      (one) => one.unasked && !one.after,
    );
    const freed = own.archived(stuck.never, archive);
    const stages = new Map<string, { at: number; hard: boolean }>();
    for (const at of own.lastOf([...stuck.never, ...stuck.put])) {
      const stage = own.stageAt(at)!;
      const hard = !freed.has(at) && !stuck.put.includes(at);
      const known = stages.get(stage);
      if (!known || (hard && !known.hard)) stages.set(stage, { at, hard });
    }
    if (!stuck.never.length && !stuck.unsure.length)
      count('wayOut', own.stagesReached().length);
    for (const [stage, { at, hard }] of stages) {
      const [first] = acts
        .filter(
          (act) =>
            (act.to !== undefined
              ? act.from?.includes(stage)
              : isMove(act) && act.from?.includes(stage) !== false) &&
            !blocked.has(act),
        )
        .sort((a, b) => Number(a.cancels ?? false) - Number(b.cancels ?? false))
        .flatMap((act) => {
          const block = own.stops(at, act);
          return block && (block.need || block.why) ? [{ act, block }] : [];
        });
      // Something beside its stages stands open, and its stage shuts that in.
      const [shut] = own.shutOut(at);
      if (shut) {
        const there = own.words(at, [0]);
        const never = `“${shut.label}” is there only while it is ${real.names(shut.from!)}, and it never gets there any more: ${there}`;
        const cure = `Let “${shut.label}” be done while it is “${real.name(stage)}” too, or let the record not get there before.`;
        if (hard)
          findings.push({
            ...{ answer: 'doesNotHold', question: 'when' },
            ...{ block: shut.block, subject: shut.actId, of: stage, cure },
            story: `${story(entityId, stage, at)} There ${there}. ${never} for ever.${own.kept(at)}`,
            way: own.way(at),
          });
        else
          hints.push({
            ...{ kind: 'onlyArchive', subject: shut.actId, cure },
            story: `${never}, and only Archive is left${freed.has(at) ? '' : ', of what it waits for'}.`,
          });
        continue;
      }
      // Nothing there can ever be done, and that is told already.
      if (!first) continue;
      const { act, block } = first;
      const words = own.words(at, [...block.waitsFor, 0]);
      const never = `${says(block)}. ${words ? `When ${words}, that` : 'That'} never comes any more`;
      const back = onlyBack(acts, ground.first(entityId), stage);
      const cure = `${back ? 'If the work is not over there: let' : 'Let'} that be changed while it is “${real.name(stage)}”, or add ${back ? 'another way on' : 'a way to call it off'}.`;
      if (!hard)
        hints.push({
          kind: 'onlyArchive',
          subject: act.actId,
          story: `“${act.label}”: ${never}, and only Archive is left${freed.has(at) ? '' : ', of what it waits for'}.`,
          cure,
        });
      else
        findings.push({
          ...{ answer: 'doesNotHold', question: 'when' },
          ...{ block: block.need?.block ?? act.block, subject: act.actId },
          of: valueOf(block.need?.want ?? { kind: 'some' }) || stage,
          story: `${story(entityId, stage, at)} “${act.label}”: ${never}. Nothing there can be changed or tied to another one, and nothing else leads on: it ${back ? `stays “${real.name(stage)}”` : 'is stuck'} for ever.${own.kept(at)}`,
          cure,
          ...(back && { back }),
          way: own.way(at),
        });
    }
    if (
      stuck.unsure.length &&
      !findings.some((one) => acts.some(({ actId }) => actId === one.subject))
    )
      findings.push({
        ...{ answer: 'notKnown', question: 'open', block: 'the check' },
        ...{ subject: entityId, entityId },
        story: `Whether every ${real.name(entityId)} gets on from “${real.name(own.stageAt(stuck.unsure[0]!) ?? '')}” is not known. ${own.whyNot(stuck.unsure[0]!)}`,
        cure: 'Let what is not followed state itself.',
      });
  }
  /** Which of those that never happen wait for each other. */
  for (const one of never) {
    const reach = new Set([one]);
    let fault = false;
    let ring: (typeof never)[number] | undefined;
    for (const at of reach) {
      fault ||= [...at.types].some(
        (id) => id !== at.act.entityId && broken.has(id),
      );
      for (const other of never)
        if (at.types.has(other.act.entityId)) {
          if (other === one) ring ??= at;
          reach.add(other);
        }
    }
    if (!ring && (fault || reach.size > 1)) {
      follows.push(one.act);
      continue;
    }
    const { act, at, block } = one;
    const own = world(act.entityId);
    const words = own.words(at, [...block.waitsFor, 0]);
    findings.push({
      ...{ answer: 'doesNotHold', question: ring ? 'order' : 'when' },
      ...{ block: block.need?.block ?? act.block, subject: act.actId },
      ...(block.need && valueOf(block.need.want)
        ? { of: valueOf(block.need.want) }
        : {}),
      story: `${story(act.entityId, own.stageAt(at), at)} “${act.label}”: ${says(block)}. ${words ? `There ${words}. ` : ''}${
        ring
          ? ring === one
            ? 'It waits for itself.'
            : `That waits in its turn: “${ring.act.label}” on ${real.name(ring.act.entityId)}: ${says(ring.block)}.`
          : 'On no way it can ever be done.'
      }`,
      cure:
        block.need?.cure ??
        'Let it begin where the other record stands by then, or take the step off.',
      way: own.way(at),
    });
  }
  return { findings, hints, follows, because };
}

/** A return leads to a stage this record must already have visited. Reaching
 * the destination some other way does not make a forward step a return. */
function onlyBack(acts: readonly Act[], first: string, stage: string): boolean {
  const moves = acts.filter(({ to }) => to !== undefined);
  const reaches = (without?: string) => {
    const seen = new Set(first === without ? [] : [first]);
    for (const at of seen) {
      if (at === stage) return true;
      for (const { from, to } of moves)
        if (to !== without && from?.includes(at) !== false) seen.add(to!);
    }
    return false;
  };
  const out = new Set(
    moves.flatMap(({ from, to }) =>
      to !== stage && from?.includes(stage) !== false ? [to!] : [],
    ),
  );
  return out.size > 0 && reaches() && [...out].every((to) => !reaches(to));
}

/** What an act waits for in a set-up that is right. */
const WAITS: ReadonlySet<Want['kind']> = new Set([
  ...(['stage', 'some', 'answer', 'line', 'none', 'yes', 'settled'] as const),
  'made',
  'limit',
  'changed',
]);
/** The same rule, whatever its message says. */
const sameRule = (one: Want, other: Want): boolean =>
  one.kind === 'holds' &&
  other.kind === 'holds' &&
  JSON.stringify(one.predicate) === JSON.stringify(other.predicate);
const valueOf = (want: Want): string => ('value' in want ? want.value : '');
/**
 * The answer for each record type by itself. It holds only when nothing it
 * touches is “not known”: what its own acts look at, do or make elsewhere.
 */
export function verdictsOf(
  design: unknown,
  whole: Whole,
  findings: readonly Finding[],
  waits: ReadonlySet<string>,
  /** Told of each type that is “not known” for another one alone, and which. */
  tell?: (entityId: string, other: string) => void,
): ReadonlyMap<string, ConfigReport['verdict']> {
  const said = new Map<string, ConfigReport['verdict']>(
    rows(design, 'entities')
      .filter(active)
      .map(({ entityId }) => [
        String(entityId),
        waits.has(String(entityId)) ? 'doesNotHold' : 'holds',
      ]),
  );
  for (const one of findings)
    for (const id of [one.entityId, one.subject, ...(one.entityIds ?? [])])
      if (id !== undefined && said.has(id))
        said.set(id, worst([said.get(id)!, one.answer]));
  const of = owners(design);
  const relations = new Map(
    rows(design, 'relations').map((one) => [String(one.relationId), one]),
  );
  const touches = new Map<string, Set<string>>();
  for (const act of whole.acts.values()) {
    if (act.unasked || act.by.kind === 'step') continue;
    const mine = touches.get(act.entityId) ?? new Set<string>();
    touches.set(act.entityId, mine);
    for (const { actId } of act.also ?? [])
      mine.add(whole.acts.get(actId)?.entityId ?? '');
    for (const { entityId } of act.alsoMakes ?? []) mine.add(entityId);
    for (const { want, where } of act.needs) {
      if (where.at !== 'own') {
        const link = relations.get(where.relationId.split(' ')[0]!);
        const side = where.at === 'linked' ? 'targetEntity' : 'sourceEntity';
        if (link) mine.add(target(link[side]));
      }
      if (want.kind === 'holds')
        for (const { kind, fieldId } of operandsOf(want.predicate))
          if (kind === 'path') mine.add(of.get(String(fieldId)) ?? '');
    }
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const [id, others] of touches) {
      if (said.get(id) !== 'holds') continue;
      const other = [...others].find((one) => said.get(one) === 'notKnown');
      if (other === undefined) continue;
      said.set(id, 'notKnown');
      tell?.(id, other);
      grew = true;
    }
  }
  return said;
}

/** Every fault once, whatever its story says now. */
const keyOf = ({ answer, question, block, subject, of }: Finding) =>
  // Which other type a type is not known for may change, and it is no new one.
  [answer, question, block, subject, block === 'the check' ? '' : of].join('|');
/**
 * What one change brings, and what it cures: a design that was not good before
 * is never refused for that when somebody changes something else. A change may
 * be of the design or of the people (somebody leaves, a role is taken away).
 */
export function configChange(
  before: Pick<ConfigReport, 'findings'>,
  after: Pick<ConfigReport, 'findings'>,
): { readonly brings: readonly Finding[]; readonly cures: readonly Finding[] } {
  const less = (one: typeof before, other: typeof before) => {
    const known = new Set(other.findings.map(keyOf));
    return one.findings.filter((finding) => !known.has(keyOf(finding)));
  };
  return { brings: less(after, before), cures: less(before, after) };
}
