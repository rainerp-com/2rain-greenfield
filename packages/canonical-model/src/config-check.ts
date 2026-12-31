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
import { checkAct, heldBehaviors, type ActValue } from './act-behavior.js';
import type { StatedAnswer } from './code-ring.js';
import { alsoOf, waitsFound } from './config-blocks.js';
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
  met,
  namedKeys,
  notKnown,
  type Act,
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
  VALIDATION_NODE_VERSION,
  type ResolvedOperand,
} from './formula-validation.js';
import { OWNER_SEAT_ROLE } from './time-clock.js';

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
}
/** True, and nothing is stopped by it: what an act waits for in a set-up that is
 * right, or what a person should know. */
export interface Hint {
  /** The act, or the company, it is about. */
  readonly subject: string;
  readonly story: string;
  readonly cure?: string;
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
/** Sets of answers of programs, of stuck values and of a check's cases that are
 * followed; ways inside an act. Past each, “not known”. */
export const MAX_ANSWER_SETS = 5_000;
export const MAX_STUCK_SETS = 2_000;
export const MAX_MUST_CASES = 4_000;
export const MAX_WAYS_INSIDE = 1_000;
class TooLarge extends Error {}

/** A record type without stages stands in this one from its first day. */
const ONLY = '*';
interface No {
  readonly can: 'no';
  readonly question: Question;
  readonly why: string;
  /** Records of types it waits for, to follow a ring. */
  readonly waitsFor?: readonly {
    entityId: string;
    stateIds: readonly string[];
  }[];
}
/** The one way to answer: met for a reason, not met, or not known. */
export type Said = Met | NotKnown | No;
const no = (
  question: Question,
  why: string,
  waitsFor?: No['waitsFor'],
): No => ({ can: 'no', question, why, ...(waitsFor ? { waitsFor } : {}) });
type Some<T> = readonly [T, ...T[]];
/** What was found wrong; none is no answer: then there is a reason. */
export type Told<T> =
  Met | NotKnown | { readonly can: 'no'; readonly told: Some<T> };
const toldOr = <T>(found: readonly T[], because: Reason): Told<T> => {
  const [first, ...rest] = found;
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
/** Of several, the worst: what is not met, then what is not known. */
const worstOf = (all: readonly Said[], because: Reason): Said =>
  all.find(({ can }) => can === 'no') ??
  all.find(({ can }) => can === 'open') ??
  met(because);
type Step = NonNullable<Act['also']>[number];
interface Answered {
  readonly need: Need | null;
  readonly said: Said;
}
const firstOf = (all: readonly Answered[], because: Reason): Answered =>
  all.find(({ said }) => said.can === 'no') ??
  all.find(({ said }) => said.can === 'open') ?? {
    need: null,
    said: met(because),
  };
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

/** Everything a design's blocks state, put together once. */
export interface Whole {
  readonly acts: ReadonlyMap<string, Act>;
  readonly of: ReadonlyMap<string, readonly Act[]>;
  readonly stages: ReadonlyMap<string, Stages>;
  /** Filled in at a save, by nobody else (`only`) or where nobody did. */
  readonly keeps: ReadonlyMap<
    string,
    { readonly only: boolean; readonly gives: Gives }
  >;
  /** Of a value a program alone fills in: all it may be, and whose it is. */
  readonly answers: ReadonlyMap<
    string,
    { readonly stated: StatedAnswer; readonly by: string }
  >;
  /** What only a company's own program writes, by the program's name. */
  readonly programs: ReadonlyMap<string, ReadonlySet<string>>;
  readonly values: ReadonlyMap<string, Value>;
  /** Rights that stand in no design, and the right that brings each. */
  readonly rights: ReadonlyMap<string, string>;
  readonly runs: readonly Runs[];
  readonly open: NonNullable<Statement['open']>;
}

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
  const base = {
    block: 'inside of an act',
    where: { at: 'own' as const },
    otherwise: 'refuse' as const,
    cure: 'Choose another answer, or bring the value to the act.',
  };
  const says = `“${contract.label}” has to be possible inside`;
  const never = (why: string): Need => ({
    ...base,
    says,
    want: { kind: 'never', why },
  });
  const open = (why: string): Need => ({
    ...base,
    says,
    want: { kind: 'open', why },
  });
  const own =
    answers.find((one) => one.company === company?.name) ??
    answers.find((one) => one.company === undefined);
  if (!own)
    return {
      needs: [open('Nobody has said what this company chose for it.')],
      values: [],
    };
  const needs: Need[] = [];
  const chosen: Record<string, string> = { ...own.chosen };
  // An answer that is a setting is read there. A copy of it can be wrong.
  for (const choice of contract.choices) {
    if (choice.setting === undefined) continue;
    const is = company?.settings?.[choice.setting];
    const said = chosen[choice.id];
    if (is === undefined)
      needs.push(
        open(
          `“${choice.label}” is a setting of the company (${choice.setting}), and what it says there is not given.`,
        ),
      );
    else if (said !== undefined && said !== is)
      needs.push(
        never(
          `“${choice.label}” is answered “${said}” here, and the setting of the company says “${is}”.`,
        ),
      );
    else chosen[choice.id] = is;
  }
  const { faults } = checkAct(contract, { chosen });
  needs.push(
    ...faults.map((one) =>
      one.fault === 'not checked' ? open(one.says) : never(one.says),
    ),
  );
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
  if (shut && shut.setting === undefined)
    return {
      needs: [...needs, open(`“${shut.label}” is not answered.`)],
      values,
    };
  let ways: Record<string, string>[] = [chosen];
  for (const choice of left)
    ways = ways.flatMap((way) =>
      choice.answers.map((one) => ({ ...way, [choice.id]: one.id })),
    );
  if (ways.length > MAX_WAYS_INSIDE)
    return {
      needs: [...needs, open('It has more ways inside than are followed.')],
      values,
    };
  const told = new Set<string>();
  const tell = (need: Need) => {
    const key = JSON.stringify([need.want, need.refusal]);
    if (told.has(key)) return;
    told.add(key);
    needs.push(need);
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
    const held = heldBehaviors(contract, way);
    const sure = new Set(
      held.fills.filter(({ said }) => !said.mayFail).map(({ value }) => value),
    );
    for (const { value, said } of held.needs) {
      const words = `${named(value)} is needed inside${said.neededWhen ? ' in some cases' : ''} (${said.refusal!})`;
      if (sure.has(value) || showsIn(act, value)) {
        const because = sure.has(value) ? 'stated' : 'box';
        tell({ ...base, says: words, want: { kind: 'met', because } });
        continue;
      }
      const known = contract.values[value];
      const to =
        binds[value] ??
        (typeof known === 'object' && known.is === 'setUp' ? value : undefined);
      tell({
        ...base,
        says: words,
        refusal: said.refusal!,
        ...(to === undefined
          ? {
              want: {
                kind: 'never',
                why: `Nothing of the record is ${named(value)}, and the action does not ask for it.`,
              },
            }
          : {
              want: { kind: 'filled', value: to },
              cure: 'Mark the box, or let the action ask for it.',
            }),
      });
    }
    for (const { value, said, by } of held.refuses)
      if (binds[value] !== undefined)
        tell({
          ...base,
          says: `${named(value)} is taken from nobody inside: ${by} (${said.refusal!})`,
          refusal: said.refusal!,
          want: { kind: 'refused', value: binds[value] },
          cure: 'Take the box off, or choose an answer that uses it.',
        });
  }
  return { needs, values };
}

/** What every block says of this design, asked once for all companies. */
const statementsOf = (design: unknown): readonly Statement[] =>
  configBlocks().map((block) => block.states(design));

export function together(
  design: unknown,
  company?: Company,
  statements = statementsOf(design),
): Whole {
  const acts = new Map<string, Act>();
  const stages = new Map<string, Stages>();
  const keeps = new Map<string, { only: boolean; gives: Gives }>();
  const answers = new Map<string, { stated: StatedAnswer; by: string }>();
  const programs = new Map<string, Set<string>>();
  const byOthers = new Set<string>();
  const values = new Map<string, Value>();
  const rights = new Map<string, string>();
  const runs: Runs[] = [];
  const open: NonNullable<Statement['open']>[number][] = [];
  const more = new Map<string, Need[]>();
  for (const said of statements) {
    for (const act of said.acts ?? []) acts.set(act.actId, act);
    for (const one of said.stages ?? []) stages.set(one.entityId, one);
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
  const also = alsoOf(design);
  for (const [actId, act] of acts) {
    const inside = act.inside ? insideOf(act, company) : undefined;
    for (const one of inside?.values ?? []) values.set(one.id, one);
    acts.set(actId, {
      ...act,
      needs: [
        ...act.needs,
        ...(more.get(actId) ?? []),
        ...(inside?.needs ?? []),
      ],
      ...(also.has(actId) ? { also: also.get(actId)! } : {}),
      by:
        act.by.kind === 'person' && act.inside?.contract.rights
          ? {
              ...act.by,
              rights: joined(act.by.rights, act.inside.contract.rights),
            }
          : act.by,
    });
  }
  // Whoever presses an act takes the rights of what it does as well; and where
  // that is a record every company shares, a role gives nobody the press.
  for (const [actId, act] of acts) {
    if (!act.also || act.by.kind !== 'person') continue;
    const steps = act.also.flatMap((step) => {
      const by = acts.get(step.actId)?.by;
      return by?.kind === 'person' && !step.mayStay ? [by] : [];
    });
    acts.set(actId, {
      ...act,
      by: {
        ...act.by,
        rights: joined(act.by.rights, ...steps.map((by) => by.rights)),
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
        const { want } = need;
        if (
          want.kind !== 'filled' ||
          want.asked === false ||
          need.where.at !== 'own' ||
          need.otherwise === 'warn'
        )
          return [];
        // The company has it or not, whoever makes the record.
        if (values.get(want.value)?.is === 'setUp') return [need];
        const pair = copies.find(({ to }) => to === want.value);
        if (pair)
          // The button asks for its own copies; what else needs them does not.
          return act.needs.some(
            (one) => one.want.kind === 'filled' && one.want.value === pair.from,
          )
            ? []
            : [
                {
                  ...need,
                  want: made.each
                    ? {
                        kind: 'open',
                        why: 'It is copied from each record that links here, and nobody has said that it is filled in there.',
                      }
                    : { kind: 'filled', value: pair.from },
                },
              ];
        const put =
          gives.some(({ to }) => to === want.value) ||
          fillsIn(maker!, want.value);
        return put || keeps.has(want.value)
          ? [
              {
                ...need,
                want: put
                  ? { kind: 'met', because: 'made' }
                  : {
                      kind: 'open',
                      why: 'Something fills it in by itself, and what it may be is not followed.',
                    },
              },
            ]
          : [
              {
                ...need,
                want: {
                  kind: 'never',
                  why: `“${act.label}” makes that record and does not put it in.`,
                },
              },
            ];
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
    ...{ runs, open },
  };
}
const joined = (...all: readonly (readonly ActRight[])[]): ActRight[] => [
  ...new Map(
    all.flat().map((one) => [one.permissionId, one] as const),
  ).values(),
];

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
  /** As many people as are needed. */
  readonly many: boolean;
}
class Rights {
  readonly #byName: ReadonlySet<string>;
  readonly #there: ReadonlySet<string>;
  /** Whoever can hold rights: people, or one for each role and the owner. */
  readonly who: readonly Worker[];
  readonly #roles: ReadonlyMap<string, 'all' | readonly string[]>;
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
    this.who = people
      ? people.map((one) => ({
          name: one.name,
          owner: one.seat === 'owner',
          // A role is held in a company, and gives nothing in another one.
          roleKeys: one.roles
            .filter(
              ({ companies }) =>
                companies === 'all' ||
                company === undefined ||
                companies.includes(company),
            )
            .map(({ roleKey }) => roleKey),
          many: false,
        }))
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
    return this.#there.has(permissionId) || this.platform.has(permissionId);
  }
  holds(one: Worker, permissionId: string, not: readonly string[] = []) {
    const by = this.platform.get(permissionId) ?? permissionId;
    if (!this.#there.has(by)) return false;
    if (one.owner && !not.includes(OWNER_SEAT_ROLE)) return true;
    return one.roleKeys.some(
      (key) =>
        !not.includes(key) &&
        this.#roles.has(key) &&
        selectionHolds(this.#roles.get(key)!, by, this.#byName),
    );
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
        by.rights.every(({ permissionId, to }) =>
          this.holds(one, permissionId, to === 'press' ? not : []),
        )
      );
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
              (right) =>
                right.to !== 'read' || this.holds(one, right.permissionId),
            ))) &&
        (approver.kind === 'owner'
          ? one.owner
          : this.holds(one, permissionId) &&
            (approver.kind === 'anybody' ||
              one.roleKeys.includes(approver.roleKey))),
    );
  }
  /** Whether everybody's step has a person of its own, for some asker. */
  approved(
    want: Extract<Want, { kind: 'yes' }>,
    act: Act,
    asked: readonly Approver[] = want.steps,
  ): boolean {
    const askers = this.whoDoes(act) ?? this.who;
    const steps = asked.map((one) =>
      this.mayApprove(one, want.permissionId, act),
    );
    const settle = (at: number, taken: readonly unknown[]): boolean =>
      at === steps.length ||
      steps[at]!.some(
        (one) =>
          (one.many || !taken.includes(one)) &&
          settle(at + 1, want.severalByOne ? taken : [...taken, one]),
      );
    return askers.some((asker) => settle(0, want.alone ? [] : [asker]));
  }
}

/** A check before an action reads the record as it stood: what the action asks
 * for itself comes too late for it. A condition of the action does read it. */
const asItStood = (act: Act): Act => (act.to ? { ...act, shows: [] } : act);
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
/** Nobody presses it: a record as it stands. */
const NOBODYS: Act = {
  ...{ actId: '', block: '', label: '', entityId: '' },
  by: { kind: 'step', says: '' },
  ...{ shows: [], fills: [], needs: [] },
};

/** Whether a need is asked while the record stands there. */
const askedAt = (need: Need, stage: string | null): boolean =>
  !need.whileIn || (stage !== null && need.whileIn.includes(stage));

class Walk {
  /** Acts whose conditions have more cases together than are walked: whatever
   * came of it, it is said to be not known. */
  readonly unsure = new Map<string, Act>();
  /** For each record type, the stages a record of it comes to stand in. */
  readonly reached = new Map<string, Set<string>>();
  /** The acts whose step writes a value on another record. */
  readonly #writers = new Map<string, Act[]>();
  /** For each act, the stages it can be done in; `null`: it makes the record. */
  readonly possible = new Map<string, Set<string | null>>();
  /** The first act that led to a stage, for the story. */
  readonly #cameBy = new Map<string, { act: Act; from: string | null }>();
  #left: number;
  readonly #relations: ReadonlyMap<string, Json>;
  readonly #fields: ReadonlyMap<string, Json>;
  readonly #machines: ReadonlyMap<string, Json>;
  readonly #allowed: ReadonlyMap<string, readonly string[]>;
  readonly #labels: ReadonlyMap<string, string>;
  readonly #makers = new Map<string, Act[]>();
  readonly #givers = new Map<string, Act[]>();
  constructor(
    readonly design: unknown,
    readonly whole: Whole,
    readonly rights: Rights,
    /** Every stage that a move leads to counts as reached. */
    readonly free: boolean,
    most: number,
    readonly company?: Company,
  ) {
    this.#left = most;
    for (const act of whole.acts.values())
      for (const { sets } of act.also ?? [])
        if (sets) this.#add(this.#writers, sets, act);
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
    this.#labels = new Map([
      // A box that another section brings: a file, a total.
      ...Object.values(design as Json).flatMap((section) =>
        Array.isArray(section)
          ? (section as Json[]).flatMap((row) =>
              typeof row?.fieldId === 'string' && typeof row.label === 'string'
                ? [[row.fieldId, row.label] as const]
                : [],
            )
          : [],
      ),
      ...rows(design, 'stateMachines').map(
        (m) => [stateFieldIdOf(m), 'the stage'] as const,
      ),
      ...rows(design, 'entities').map(
        (e) => [String(e.entityId), String(e.label)] as const,
      ),
      ...rows(design, 'fields').map(
        (f) => [String(f.fieldId), String(f.label)] as const,
      ),
      ...rows(design, 'stateMachines').flatMap((m) =>
        rows(m, 'states').map(
          (s) => [String(s.stateId), String(s.label)] as const,
        ),
      ),
      ...rows(design, 'fields').flatMap((f) =>
        rows(f.fieldType, 'options').map(
          (o) => [String(o.optionId), String(o.label)] as const,
        ),
      ),
    ]);
    for (const act of whole.acts.values()) {
      if (act.makes) this.#add(this.#makers, act.entityId, act);
      for (const { entityId } of act.alsoMakes ?? [])
        this.#add(this.#makers, entityId, act);
      for (const { value } of act.shows) this.#add(this.#givers, value, act);
    }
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
  first(entityId: string): string {
    return this.whole.stages.get(entityId)?.initial ?? ONLY;
  }
  /** Nothing of the design makes one: an engine or an import does. */
  given(entityId: string): boolean {
    return !this.#makers.has(entityId);
  }
  at(entityId: string): ReadonlySet<string> {
    return this.reached.get(entityId) ?? new Set();
  }

  run(): this {
    for (const type of rows(this.design, 'entities').filter(active)) {
      const id = String(type.entityId);
      if (this.given(id) || this.free) this.#reach(id, this.first(id));
    }
    const acts = [...this.whole.acts.values()];
    for (let grew = true; grew;) {
      grew = false;
      for (const act of acts) {
        const from = this.#stagesOf(act);
        const can = this.possible.get(act.actId) ?? new Set();
        for (const stage of from) {
          if (can.has(stage)) continue;
          if (stage !== null && !this.at(act.entityId).has(stage)) continue;
          if (act.after && !this.possible.get(act.after)?.has(stage)) continue;
          if (!this.free && this.stoppedAt(act, stage).can === 'no') continue;
          can.add(stage);
          this.possible.set(act.actId, can);
          grew = true;
          for (const { entityId } of act.alsoMakes ?? [])
            this.#reach(entityId, this.first(entityId), act, stage);
          if (act.makes)
            this.#reach(act.entityId, this.first(act.entityId), act, null);
          if (act.to) this.#reach(act.entityId, act.to, act, stage);
          // A step moves the other record too.
          for (const step of act.also ?? []) {
            const other = this.whole.acts.get(step.actId);
            if (
              other?.to &&
              (!other.from ||
                other.from.some((one) => this.at(other.entityId).has(one)))
            )
              this.#reach(other.entityId, other.to, act, stage);
          }
        }
      }
    }
    return this;
  }
  #reach(entityId: string, stage: string, act?: Act, from?: string | null) {
    const set = this.reached.get(entityId) ?? new Set();
    if (set.has(stage)) return;
    set.add(stage);
    this.reached.set(entityId, set);
    if (act)
      this.#cameBy.set(`${entityId} ${stage}`, { act, from: from ?? null });
  }
  #stagesOf(act: Act): readonly (string | null)[] {
    return act.makes ? [null] : (act.from ?? [...this.at(act.entityId)]);
  }

  /** Whether somebody can do this act in this stage; if not, what stops it. */
  stoppedAt(act: Act, stage: string | null): Stand {
    this.spend(1 + act.needs.length);
    const who = this.rights.whoDoes(act);
    const answers: Answered[] = [
      {
        need: null,
        said:
          who && !who.length
            ? no('who', this.#nobody(act))
            : met(who ? 'right' : 'act'),
      },
      ...act.needs
        .filter(
          (need) =>
            need.otherwise !== 'warn' &&
            !need.sometimes &&
            // All conditions of an act are asked together, below.
            need.want.kind !== 'holds' &&
            askedAt(need, stage),
        )
        .map((need) => ({ need, said: this.meets(act, stage, need, false) })),
      this.#conditions(act, stage),
      this.#madeWrong(act, stage),
      ...this.#alsoDone(act, stage),
    ];
    const [stop, ...stops] = answers.flatMap(({ need, said }) =>
      said.can === 'no' ? [{ need, said }] : [],
    );
    if (stop) return { can: 'no', stops: [stop, ...stops] };
    const [first, ...opens] = answers.flatMap(({ need, said }) =>
      said.can === 'open' ? [{ need, why: said.why }] : [],
    );
    return first ? { can: 'open', opens: [first, ...opens] } : met('right');
  }
  /** What an act does as well, one after another, each after its own move. */
  #alsoDone(act: Act, stage: string | null): Answered[] {
    /** Where a record that a step made stands by now, by that step's act. */
    const made = new Map<string, ReadonlySet<string>>();
    return (act.also ?? []).map((step) => this.#step(act, stage, step, made));
  }
  #step(
    act: Act,
    stage: string | null,
    step: Step,
    made: Map<string, ReadonlySet<string>>,
  ): Answered {
    const alone = (said: Said): Answered => ({ need: null, said });
    if (step.mayStay) return alone(met('notAsked'));
    const other = this.whole.acts.get(step.actId);
    if (!other)
      return alone(
        no(
          'what',
          `“${act.label}” also does something that is not there any more (${step.actId}).`,
        ),
      );
    const words = this.name(other.entityId);
    if (step.madeBy && !this.#madeIn(step.madeBy, other.entityId)?.copies)
      return alone(
        notKnown(
          `“${act.label}” also does “${other.label}” on what an engine has just made; what stands in it then is not stated.`,
        ),
      );
    const stands = step.madeBy
      ? (made.get(step.madeBy) ?? new Set([this.first(other.entityId)]))
      : this.#standsFor(act, step.where, other.entityId);
    if (step.madeBy && other.to) made.set(step.madeBy, new Set([other.to]));
    // Whatever that one asks is asked of this press too.
    const yes = yesOf(other);
    if (yes?.want.kind === 'yes') {
      const said = this.#approved(yes.want, other, false);
      if (said.can === 'no')
        return {
          need: yes,
          said: {
            ...said,
            why: `“${act.label}” also does “${other.label}”. ${said.why}`,
          },
        };
    }
    const there = other.to !== undefined && stands.has(other.to);
    const waitsFor = [
      { entityId: other.entityId, stateIds: [...(other.from ?? [])] },
    ];
    if (!there && !this.free && !step.sets && !this.can(other))
      return alone(
        no(
          'order',
          `“${act.label}” also does “${other.label}” on ${words}, and that can never be done.`,
          waitsFor,
        ),
      );
    const written = this.#writtenWrong(act, stage, step, other);
    if (written.said.can !== 'yes') return written;
    // Pressed on its own record, it finds it where this act has brought it.
    const at =
      step.where.at === 'own' && !step.madeBy && stage !== null
        ? new Set([stage, act.to ?? stage])
        : stands;
    if (!there && other.from && !other.from.some((one) => at.has(one)))
      return alone(
        at === stands
          ? no(
              'when',
              `“${act.label}” also does “${other.label}” on the linked ${words}, which never stands where that ${step.sets ? 'can be written' : 'begins'} when “${act.label}” is pressed.`,
              waitsFor,
            )
          : notKnown(
              `“${act.label}” also does “${other.label}”, and that begins at ${other.from.map((one) => this.name(one)).join(' or ')}.`,
            ),
      );
    const apart = this.#apart(act, stage, step, other);
    // Where it was done before, the press goes on; if not, it is refused.
    if (apart.can === 'no' && there) return alone(notKnown(apart.why));
    if (apart.can !== 'yes') return alone(apart);
    return step.madeBy && !step.sets
      ? this.#onMade(act, step, other)
      : alone(met('act'));
  }
  #madeIn(actId: string, entityId: string): Makes | undefined {
    return this.whole.acts
      .get(actId)
      ?.alsoMakes?.find((one) => one.entityId === entityId);
  }
  /** What a step asks of the record it finds only because this act made it. */
  #onMade(act: Act, step: Step, other: Act): Answered {
    const made = this.#madeIn(step.madeBy!, other.entityId);
    const put = new Set([
      ...[...(made?.copies ?? []), ...(made?.gives ?? [])].map(({ to }) => to),
      ...(act.also ?? []).flatMap((one) =>
        one.madeBy === step.madeBy && one.sets ? [one.sets] : [],
      ),
    ]);
    const need = other.needs.find(
      ({ want, otherwise, where }) =>
        otherwise === 'refuse' &&
        want.kind !== 'met' &&
        !(want.kind === 'filled' && where.at === 'own' && put.has(want.value)),
    );
    return need
      ? {
          need,
          said: notKnown(
            `“${act.label}” does “${other.label}” on what it has just made, and whether that is there then is not followed.`,
          ),
        }
      : { need: null, said: met('made') };
  }
  /** Two demands on one record in one press: what this act asks of the record a
   * link names, and what its step asks of the very same one. */
  #apart(act: Act, stage: string | null, step: Step, other: Act): Said {
    const { where } = step;
    if (where.at !== 'linked' || step.madeBy) return met('notAsked');
    const names = (ids: readonly string[]) =>
      ids.map((one) => this.name(one)).join(' or ');
    /** The step comes after the move itself. */
    const now = act.to ?? stage;
    let unsure: string | undefined;
    for (const { want, where: at } of this.stageNeeds(other)) {
      if (want.kind !== 'stage' || at.at === 'own') continue;
      const relation = this.#relations.get(at.relationId);
      if (!relation) continue;
      const entityId = target(
        at.at === 'linked' ? relation.targetEntity : relation.sourceEntity,
      );
      const asked = `“${act.label}” also does “${other.label}”, which needs`;
      if (at.at === 'here') {
        // The record that is pressed is one of those that link there.
        if (at.relationId !== where.relationId || want.one || now === null)
          continue;
        if (!want.stateIds.includes(now))
          return no(
            'when',
            `${asked} every ${this.name(entityId)} to be ${names(want.stateIds)}, and this one is ${this.name(now)} then.`,
          );
        continue;
      }
      if (
        entityId === act.entityId &&
        now !== null &&
        !want.stateIds.includes(now)
      )
        unsure ??= `${asked} a ${this.name(entityId)} that is ${names(want.stateIds)}, and this one is ${this.name(now)} then.`;
      for (const { want: mine, where: own } of this.stageNeeds(act)) {
        if (mine.kind !== 'stage' || own.at !== 'linked') continue;
        const link = this.#relations.get(own.relationId);
        if (
          target(link?.targetEntity) !== entityId ||
          mine.stateIds.some(
            (one) => want.stateIds.includes(one) && this.at(entityId).has(one),
          )
        )
          continue;
        const same = act.needs.some(
          (one) =>
            one.same?.over === where.relationId &&
            one.same.theirs === at.relationId &&
            one.same.own === own.relationId,
        );
        const why = `It needs the linked ${this.name(entityId)} to be ${names(mine.stateIds)}. ${asked} ${same ? 'that very one' : 'one that may be the same'} to be ${names(want.stateIds)}.`;
        if (same) return no('when', why);
        unsure ??= why;
      }
    }
    return unsure === undefined ? met('act') : notKnown(unsure);
  }
  readonly #stageNeeds = new Map<string, readonly Need[]>();
  /** What an act asks of the stage of other records: said as such, or by a check
   * that reads the stage over a link. */
  stageNeeds(act: Act): readonly Need[] {
    const known = this.#stageNeeds.get(act.actId);
    if (known) return known;
    const said = act.needs.filter(
      ({ want, otherwise }) => want.kind === 'stage' && otherwise === 'refuse',
    );
    for (const need of this.conditionsOf(act)) {
      if (need.want.kind !== 'holds') continue;
      for (const operand of operandsOf(need.want.predicate)) {
        if (operand.kind !== 'path') continue;
        const links = operand.relationIds as string[];
        const entityId = target(
          this.#relations.get(links.at(-1)!)?.targetEntity,
        );
        const machine = this.#machines.get(entityId);
        if (!machine || stateFieldIdOf(machine) !== operand.fieldId) continue;
        const all = this.whole.stages.get(entityId)?.states ?? [];
        const stateIds = all
          .map(({ stateId }) => stateId)
          .filter(
            (value) =>
              this.ask(
                act,
                act.from?.[0] ?? null,
                [need],
                new Map([
                  [
                    operandKeyOf(operand),
                    { status: 'present', scalar: { kind: 'text', value } },
                  ],
                ]),
              ).can !== 'never',
          );
        if (stateIds.length < all.length)
          said.push({
            ...need,
            // More than one link is no single record: `waitsForEver`.
            where: { at: 'linked', relationId: links.join(' ') },
            want: { kind: 'stage', stateIds },
          });
      }
    }
    this.#stageNeeds.set(act.actId, said);
    return said;
  }
  /** Where the record a step acts on can stand when this act is pressed: what
   * the act itself waits for over the same link narrows it. */
  #standsFor(
    act: Act,
    where: Need['where'],
    entityId: string,
  ): ReadonlySet<string> {
    const stands = this.at(entityId);
    if (where.at !== 'linked') return stands;
    const asked = this.stageNeeds(act).flatMap(({ want, where: at }) =>
      want.kind === 'stage' &&
      at.at === 'linked' &&
      at.relationId === where.relationId
        ? [want.stateIds]
        : [],
    );
    return asked.length
      ? new Set(
          [...stands].filter((one) => asked.every((ids) => ids.includes(one))),
        )
      : stands;
  }
  /** What a step writes on a record: what it is, or that nobody can say. */
  #written(step: Step): ReadonlyMap<string, ValueDomain> {
    const { sets, to } = step;
    if (sets === undefined) return new Map();
    const of = this.name(sets);
    const scalar =
      typeof to === 'boolean'
        ? ({ kind: 'boolean', value: to } as const)
        : ({ kind: 'text', value: to ?? '' } as const);
    return new Map([
      [
        sets,
        to === undefined
          ? {
              empty: false,
              filled: notKnown(
                step.today
                  ? `“${of}” becomes the day it is, and whether that fits is not followed.`
                  : `“${of}” is copied from “${this.name(step.copies ?? '')}”, and whether that fits is not followed.`,
              ),
            }
          : {
              ...{ empty: false, filled: met('fixed') },
              exactly: { status: 'present', scalar },
            },
      ],
    ]);
  }
  /** Against the checks at that record's save: never taken, or not known. */
  #writtenWrong(
    act: Act,
    stage: string | null,
    step: Step,
    other: Act,
  ): Answered {
    const given = this.#written(step);
    const needs = this.conditionsOf(other).filter(
      ({ want }) =>
        step.sets !== undefined &&
        operandsOf((want as { predicate: unknown }).predicate).some(
          (one) => operandKeyOf(one) === step.sets,
        ),
    );
    if (!needs.length) return { need: null, said: met('notAsked') };
    if (step.madeBy) {
      const maker = this.whole.acts.get(step.madeBy);
      const made = this.#madeIn(step.madeBy, other.entityId);
      return maker && made && maker.entityId === act.entityId
        ? this.#fitsMade(maker, stage, made, needs, step)
        : {
            need: needs[0]!,
            said: notKnown('Whether that passes there is not followed.'),
          };
    }
    return firstOf(
      needs.map((need) => {
        const answer = decided(this.ask(other, null, [need], given));
        return {
          need,
          said:
            answer.can === 'yes'
              ? met('fixed')
              : answer.can === 'open'
                ? answer
                : no(
                    'what',
                    `“${act.label}” writes “${step.today ? 'the day it is' : this.name(String(step.to ?? step.copies))}” for “${this.name(step.sets!)}” on ${this.name(other.entityId)}, and that never passes there.`,
                  ),
        };
      }),
      'fixed',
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
    const found = (act.also ?? []).flatMap((step) => {
      const other = step.mayStay ? undefined : this.whole.acts.get(step.actId);
      const given = this.#written(step);
      // What was just made has nobody before its boxes: `#fitsMade`.
      if (!other || !given.size || step.madeBy) return [];
      return this.conditionsOf(other).flatMap((need) => {
        if (need.want.kind !== 'holds') return [];
        const reads = operandsOf(need.want.predicate).map(operandKeyOf);
        if (!reads.includes(step.sets!)) return [];
        const needed = neededValues(
          need.want,
          (operand) =>
            given.get(operandKeyOf(operand)) ??
            this.domain(other, null, operand),
          MAX_MUST_CASES,
        );
        if (!needed) this.unsure.set(act.actId, act);
        return (needed ?? []).map(({ operand }) => ({
          ...{ need, step, other },
          value: operandKeyOf(operand),
        }));
      });
    });
    return toldOr(found, 'notAsked');
  }
  nobodyPresses(act: Act): boolean {
    return this.rights.whoDoes(act)?.length === 0;
  }
  /** Whether a value that is needed can still be put right before this act. */
  stillOpen(act: Act, stage: string | null, must: Need): Said {
    const { want, where } = must;
    // On another record nobody stands before the box when it is needed.
    return want.kind === 'filled' &&
      where.at === 'own' &&
      (showsIn(asItStood(act), want.value) ||
        this.#changers(act.entityId, want.value, stage).length > 0)
      ? met('box')
      : no('when', 'It can no longer be filled in there.');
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
  meets(act: Act, stage: string | null, need: Need, everyWay: boolean): Said {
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
      case 'changed': {
        const said = this.#mendable(act, stage, want.values);
        // Asked of every way: what if it does not agree? Of one, it can be so.
        return said.can === 'yes'
          ? said
          : everyWay
            ? no(
                'when',
                `When that is not so, nothing can be changed while it is ${this.name(stage ?? '')}: no act changes ${want.values.map((one) => `“${this.name(one)}”`).join(' or ')} there, and no other action leads on.`,
              )
            : notKnown('Whether it is so from the first day is not followed.');
      }
      case 'limit': {
        const by = want.values.find((id) => this.whole.keeps.get(id)?.only);
        return by === undefined ? met('limit') : this.#worked(by);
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
          : met('notAsked');
      }
      case 'settled': {
        const acts = want.by.flatMap((id) => this.whole.acts.get(id) ?? []);
        if (!acts.length)
          return no('what', 'Nothing in this design settles that.');
        return acts.some((one) => this.can(one))
          ? met('act')
          : no(
              acts.some((one) => this.nobodyPresses(one)) ? 'who' : 'order',
              `“${acts[0]!.label}” would settle that, and nobody can ever do it.`,
              acts.map((one) => ({
                entityId: one.entityId,
                stateIds: [...(one.from ?? [])],
              })),
            );
      }
      case 'holds':
        return decided(this.ask(act, stage, [need]));
      case 'filled':
        if (where.at !== 'own')
          return this.#elsewhere(where, want, { act, stage, everyWay });
        return this.#fits(
          this.#given(act, stage, want.value, everyWay),
          act.entityId,
          want.value,
        );
      case 'none':
        return this.#gone(stage, where);
      case 'line':
        return this.#hasLine(where, want);
      case 'some':
      case 'stage':
      case 'answer':
        if (where.at !== 'own')
          return this.#elsewhere(where, want, { act, stage, everyWay });
        if (want.kind === 'some') return met('act');
        if (want.kind === 'stage')
          return stage !== null && want.stateIds.includes(stage)
            ? met('act')
            : no('when', `It is ${this.name(stage ?? '')} then.`);
        return this.#fits(
          this.#given(act, stage, want.value, everyWay, want.values),
          act.entityId,
          want.value,
          want.values,
        );
    }
  }
  can(act: Act): boolean {
    return (this.possible.get(act.actId)?.size ?? 0) > 0;
  }
  /** Whether the yes can be given: with some of the steps that can be asked
   * together, or (`everyWay`) with whichever are. */
  #approved(
    want: Extract<Want, { kind: 'yes' }>,
    act: Act,
    everyWay: boolean,
  ): Said {
    const sets = this.#askedTogether(want, act).map((steps) =>
      this.rights.approved(want, act, steps),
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
      const answer = conditionsCan(
        [
          ...this.saved(act.entityId).map(
            ({ want: one }) => one as unknown as AskedCondition,
          ),
          ...maybe.map((one) =>
            asked.includes(one)
              ? { predicate: one.when, strict: false }
              : {
                  predicate: {
                    schemaVersion: VALIDATION_NODE_VERSION,
                    kind: 'not',
                    term: one.when,
                  },
                  strict: true,
                },
          ),
        ],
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
  /** A linked record needs a line with these answers: can anybody write one? */
  #hasLine(where: Need['where'], want: Extract<Want, { kind: 'line' }>): Said {
    if (where.at === 'own' || !this.#relations.has(want.relationId))
      return no('what', 'The lines it looks at are not there any more.');
    const lines = { at: 'here', relationId: want.relationId } as const;
    return worstOf(
      want.answers.map(({ fieldId, value }) =>
        this.#elsewhere(lines, {
          ...{ kind: 'answer', value: fieldId },
          values: [value],
        }),
      ),
      'act',
    );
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
  /** The acts that change this value on a record that stands in this stage. */
  #changers(entityId: string, value: string, stage: string | null) {
    return (this.#givers.get(value) ?? []).filter(
      (one) =>
        one.entityId === entityId &&
        !one.makes &&
        stage !== null &&
        (one.from ?? [stage]).includes(stage) &&
        (this.free || this.possible.get(one.actId)?.has(stage) === true),
    );
  }
  /**
   * Whether the record gets out of here without this act: to a stage where what
   * is wrong can be put right (`opens`), or to another outcome (`#outcome`). A
   * way that only leads round to here again is none.
   */
  #otherWay(
    act: Act,
    stage: string | null,
    opens: (stage: string) => boolean,
    /** What each act on the way has to pass with these values. */
    passes: (other: Act, stage: string) => boolean = () => true,
  ): Said {
    const none = no('when', 'No other action leads on.');
    if (stage === null) return none;
    const next = new Map<string, readonly string[]>();
    const from = (
      start: string,
      enters: (to: string) => boolean = () => true,
    ) => {
      const seen = new Set([start]);
      for (const at of seen) {
        const to =
          next.get(at) ??
          (this.whole.of.get(act.entityId) ?? []).flatMap((one) =>
            one.to !== undefined &&
            one.actId !== act.actId &&
            (one.from ?? []).includes(at) &&
            this.possible.get(one.actId)?.has(at) === true &&
            passes(one, at)
              ? [one.to]
              : [],
          );
        next.set(at, to);
        this.spend();
        for (const one of to) if (enters(one)) seen.add(one);
      }
      return seen;
    };
    return [...from(stage)].some(
      (at) =>
        at !== stage &&
        (opens(at) ||
          !from(at, this.#outcome(act.entityId, stage, at)).has(stage)),
    )
      ? met('wayOut')
      : none;
  }
  /** How many actions each stage is away from the first one. */
  #far(entityId: string): ReadonlyMap<string, number> {
    const known = this.#steps.get(entityId);
    if (known) return known;
    const steps = new Map([[this.first(entityId), 0]]);
    for (const [at, far] of steps)
      for (const one of this.whole.of.get(entityId) ?? []) {
        this.spend();
        if (one.to && one.from?.includes(at) && !steps.has(one.to))
          steps.set(one.to, far + 1);
      }
    this.#steps.set(entityId, steps);
    return steps;
  }
  readonly #steps = new Map<string, ReadonlyMap<string, number>>();
  /**
   * A record that got to `at` is out of `stage` when it cannot come back to it,
   * or only by beginning again: “Declined”, from where somebody may ask once
   * more. Then these are the stages it can come back over without that.
   */
  #outcome(entityId: string, stage: string, at: string) {
    const far = this.#far(entityId);
    const [here, there] = [far.get(stage) ?? 0, far.get(at) ?? 0];
    return (to: string) => there < here || (far.get(to) ?? 0) >= here;
  }
  #mendable(act: Act, stage: string | null, values: readonly string[]): Said {
    const here = (at: string | null) =>
      values.some(
        (value) => this.#changers(act.entityId, value, at).length > 0,
      );
    return here(stage) ||
      // It stands on another record: whoever changes it there helps.
      values.some((value) =>
        (this.#givers.get(value) ?? []).some(
          (one) => one.entityId !== act.entityId && !one.makes && this.can(one),
        ),
      )
      ? met('box')
      : this.#otherWay(act, stage, here);
  }

  /**
   * Another record that this act waits for can come to stand where it never
   * gets to what is asked, this one stands before the act then, and it can
   * neither be tied to another one nor go on by itself: stuck for ever. Every
   * pair of stages the two come to stand in together is walked. An archive of
   * the other record frees this one; of this one, it is a way out as well, and
   * then no fault: `archive`, when nothing else is left.
   */
  waitsForEver(
    act: Act,
    stage: string | null,
    need: Need,
  ): Told<{
    readonly where: string;
    readonly words: string;
    readonly archive: boolean;
  }> {
    const { want, where } = need;
    if (stage === null || !act.to || act.by.kind === 'step')
      return met('notAsked');
    if (this.#leadsBack(act, stage) || where.at === 'own')
      return met('notAsked');
    if (where.relationId.includes(' '))
      return notKnown(
        'It looks at that through another record; whether it can wait for ever is not followed.',
      );
    const relation = this.#relations.get(where.relationId);
    if (!relation) return notKnown('The link it looks over is not there.');
    const entityId = target(
      where.at === 'linked' ? relation.targetEntity : relation.sourceEntity,
    );
    const pair = (own: string, other: string) => `${own} ${other}`;
    const own = this.whole.of.get(act.entityId) ?? [];
    const does = (one: Act, at: string) =>
      (one.from ?? [at]).includes(at) &&
      this.possible.get(one.actId)?.has(at) === true;
    let others: readonly string[];
    /** What this act, or another one of the own record, asks of the other. */
    let asks: (one: Act) => readonly (readonly string[])[];
    /** To where the other record goes while the own one stands so. */
    let moves: (at: string, other: string) => readonly string[];
    let words: (other: string) => string;
    if (want.kind === 'stage' && !want.one) {
      if (!this.whole.stages.has(entityId))
        return notKnown(`${this.name(entityId)} has no stages.`);
      others = [...this.at(entityId)];
      asks = (one) =>
        this.stageNeeds(one).flatMap((n) =>
          n.want.kind === 'stage' &&
          n.where.at === where.at &&
          n.where.relationId === where.relationId
            ? [n.want.stateIds]
            : [],
        );
      const back = where.at === 'linked' ? 'here' : 'linked';
      const theirs = (this.whole.of.get(entityId) ?? []).filter(({ to }) => to);
      moves = (at, other) => {
        // Tied to another record, or let go: then nothing is stuck.
        const changes =
          where.at === 'linked'
            ? this.#changers(act.entityId, where.relationId, at)
            : this.#changers(entityId, where.relationId, other);
        if (changes.some((one) => this.#free(one, at, other, where)))
          return others;
        if (where.at === 'here' && this.#leaves(entityId, other, where, at))
          return others;
        return theirs
          .filter(
            (one) =>
              does(one, other) &&
              this.stageNeeds(one).every(
                (n) =>
                  n.want.kind !== 'stage' ||
                  n.want.one ||
                  n.where.at !== back ||
                  n.where.relationId !== where.relationId ||
                  n.want.stateIds.includes(at),
              ),
          )
          .map(({ to }) => to!);
      };
      words = (other) => `${this.name(entityId)} is ${this.name(other)}`;
    } else if (want.kind === 'answer' && where.at === 'here') {
      const known = this.#machines.get(entityId);
      // A line's own stage, or a value nobody types, is no answer that sticks.
      if (
        (known && stateFieldIdOf(known) === want.value) ||
        this.whole.keeps.has(want.value)
      )
        return notKnown(
          `Nobody types “${this.name(want.value)}”; whether it can stay wrong for ever is not followed.`,
        );
      const options = this.#options(want.value);
      const bad = options?.find((one) => !want.values.includes(one));
      if (options && bad === undefined && this.#isMust(want.value))
        return met('must');
      others = ['good', 'bad'];
      asks = (one) =>
        one.needs.some(
          (n) =>
            n.want.kind === 'answer' &&
            n.want.value === want.value &&
            n.where.at === 'here' &&
            n.where.relationId === where.relationId &&
            n.otherwise === 'refuse' &&
            n.want.values.every((one) => want.values.includes(one)),
        )
          ? [['good']]
          : [];
      const writers = (this.whole.of.get(entityId) ?? []).filter((one) =>
        showsIn(one, want.value),
      );
      // One more good line does not mend the bad one.
      moves = (at, other) =>
        writers.some(
          (one) =>
            this.can(one) &&
            (other === 'good' || !one.makes) &&
            one.needs.every(
              (n) =>
                n.want.kind !== 'stage' ||
                n.where.at !== 'linked' ||
                n.where.relationId !== where.relationId ||
                n.want.stateIds.includes(at),
            ),
        ) || this.#leaves(entityId, this.first(entityId), where, at)
          ? others
          : [];
      words = () =>
        `a line of ${this.name(entityId)} says ${bad === undefined ? 'nothing' : `“${this.name(bad)}”`} for “${this.name(want.value)}”`;
    } else return met('notAsked');
    /** All pairs that follow from these, with this act or without it. */
    const follow = (
      from: Iterable<readonly [string, string]>,
      without?: Act,
      enters: (to: string) => boolean = () => true,
    ): Map<string, readonly [string, string]> => {
      const seen = new Map(
        [...from].map((one) => [pair(...one), one] as const),
      );
      const add = (at: string, other: string) => {
        if (!seen.has(pair(at, other))) seen.set(pair(at, other), [at, other]);
      };
      for (const [, [at, other]] of seen) {
        this.spend();
        for (const to of moves(at, other)) add(at, to);
        for (const one of own) {
          if (!one.to || one === without || !does(one, at)) continue;
          if (!asks(one).every((some) => some.includes(other))) continue;
          let next: string | undefined = other;
          for (const step of one.also ?? []) {
            const does = this.whole.acts.get(step.actId);
            if (
              !does?.to ||
              does.entityId !== entityId ||
              step.where.at !== where.at ||
              step.where.relationId !== where.relationId
            )
              continue;
            if ((does.from ?? []).includes(next)) next = does.to;
            else if (next !== does.to && !step.mayStay) next = undefined;
            if (next === undefined) break;
          }
          if (next !== undefined && enters(one.to)) add(one.to, next);
        }
      }
      return seen;
    };
    const makers = own.filter((one) => one.makes && this.can(one));
    const first = this.first(act.entityId);
    const starts = (makers.length ? makers : [undefined]).flatMap((maker) =>
      others
        .filter(
          (other) =>
            !maker || asks(maker).every((some) => some.includes(other)),
        )
        .map((other) => [first, other] as const),
    );
    const passes = (other: string) =>
      asks(act).every((some) => some.includes(other));
    for (const [at, other] of follow(starts).values()) {
      if (at !== stage || passes(other)) continue;
      const on = [...follow([[at, other]], act).values()];
      const free = on.some(
        ([own, now]) =>
          (act.from?.includes(own) && passes(now)) ||
          (own !== stage &&
            ![
              ...follow(
                [[own, now]],
                act,
                this.#outcome(act.entityId, stage, own),
              ).values(),
            ].some(([back]) => back === stage)),
      );
      if (free) continue;
      // What links here and is stuck itself keeps this one from it.
      const archive = this.#archive(act.entityId);
      const kept =
        where.at === 'here' &&
        archive?.needs.some(
          (n) =>
            n.want.kind === 'none' &&
            n.where.at === 'here' &&
            n.where.relationId === where.relationId,
        );
      return {
        can: 'no',
        told: [
          {
            ...{ where: other, words: words(other) },
            archive: on.some(
              ([own]) =>
                archive !== undefined &&
                !kept &&
                this.possible.get(archive.actId)?.has(own) === true,
            ),
          },
        ],
      };
    }
    return met('wayOut');
  }
  /** What takes a record away without ending its work. */
  #archive(entityId: string): Act | undefined {
    return (this.whole.of.get(entityId) ?? []).find(
      (one) => one.unasked && !one.after,
    );
  }
  /** Whether somebody can archive a record that links here over this link, from
   * a stage of its own, while this one stands so. */
  #leaves(
    entityId: string,
    from: string | null,
    where: Need['where'],
    stage: string | null,
  ): boolean {
    const archive = this.#archive(entityId);
    const at = archive && this.possible.get(archive.actId);
    return (
      archive !== undefined &&
      at !== undefined &&
      (from === null ? at.size > 0 : at.has(from)) &&
      archive.needs.every(
        (need) =>
          where.at === 'own' ||
          need.where.at !== 'linked' ||
          need.where.relationId !== where.relationId ||
          need.want.kind !== 'stage' ||
          stage === null ||
          !askedAt(need, from) ||
          need.want.stateIds.includes(stage),
      )
    );
  }
  /** An action that only takes a record back to where it was before: nobody
   * stands still because it is refused. */
  #leadsBack(act: Act, stage: string): boolean {
    const far = this.#far(act.entityId);
    return (far.get(act.to!) ?? 0) < (far.get(stage) ?? 0);
  }
  /** Whether a link can be changed while the two stand so. */
  #free(one: Act, own: string, other: string, where: Need['where']): boolean {
    const [mine, theirs] = where.at === 'linked' ? [own, other] : [other, own];
    return one.needs.every(
      (n) =>
        !askedAt(n, mine) ||
        n.want.kind !== 'stage' ||
        n.where.at !== 'linked' ||
        n.want.stateIds.includes(theirs),
    );
  }

  /** Filled in once on a page of its own: can somebody, and is it? */
  #setUp({ id, label, ...value }: Extract<Value, { is: 'setUp' }>): Said {
    const { page, permissionId } = value;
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
    return this.company?.setUp
      ? no(
          'where',
          `“${label}” is not filled in yet.${page === undefined ? '' : ` It stands on another page, “${page}”.`}`,
        )
      : notKnown(
          `“${label}” is filled in${on || ' once for the company'}; nobody has said whether it is.`,
        );
  }

  /** Whether a value is given when a record stands before this act. */
  #given(
    act: Act,
    stage: string | null,
    id: string,
    everyWay: boolean,
    values?: readonly string[],
  ): Said {
    const other = this.whole.values.get(id);
    if (other?.is === 'setUp') return this.#setUp(other);
    const wrong = this.#asked(id, act.entityId, values);
    if (wrong.can !== 'yes') return wrong;
    const kept = this.whole.keeps.get(id);
    // An action asks for it all the same; a form of its type does not.
    if (showsIn(act, id) && (act.to !== undefined || !kept?.only))
      return met(this.#isMust(id) ? 'must' : 'box');
    if (kept?.only) return this.#worked(id, values);
    if (fillsIn(act, id)) return this.#starts(act, id, values);
    const givers = (this.#givers.get(id) ?? []).filter(
      (one) => one.actId !== act.actId && one.entityId === act.entityId,
    );
    if (stage === null || !givers.length) {
      const by = this.#putIn(act.entityId, id, values);
      return by.can !== 'no' && stage !== null
        ? by
        : kept
          ? this.#worked(id, values)
          : no(
              'where',
              `No form, button or step lets anybody fill in “${this.name(id)}”.`,
            );
    }
    // The stages in which it can be typed, and the ways a record begins with it.
    const open = new Set<string>();
    let begins = false;
    for (const giver of givers)
      if (giver.makes) begins ||= this.can(giver) || this.free;
      else
        for (const at of giver.from ?? this.at(act.entityId))
          if (this.free || this.possible.get(giver.actId)?.has(at))
            open.add(at);
    const filledBy = [...(this.#makers.get(act.entityId) ?? [])];
    if (open.has(stage)) return met('box');
    if (!begins && !open.size)
      return no(
        'who',
        `“${this.name(id)}” has a box, and nobody can ever use it.`,
      );
    // Some way there on which it could be given is enough to go on; asked of
    // every way, one without it is a fault.
    const without = filledBy.some(
      (maker) =>
        this.can(maker) &&
        !showsIn(maker, id) &&
        !fillsIn(maker, id) &&
        !this.#surelyPutIn(maker, act.entityId, id),
    );
    if (!everyWay)
      return begins ||
        [...open].some((at) => this.#leads(act.entityId, at, stage))
        ? met('box')
        : this.#tooLate(act, id, stage, open);
    if (begins && !without) return met(this.#isMust(id) ? 'must' : 'box');
    const start = this.first(act.entityId);
    if (open.has(start) || !this.#leads(act.entityId, start, stage, open))
      return met('box');
    return this.#tooLate(act, id, stage, open);
  }
  #tooLate(
    act: Act,
    id: string,
    stage: string,
    open: ReadonlySet<string>,
  ): Said {
    const only = open.size
      ? `while the record is ${[...open].map((one) => this.name(one)).join(' or ')}`
      : 'when the record is made';
    return no(
      'when',
      `“${this.name(id)}” can be filled in only ${only}, and a record can stand in ${this.name(stage)} without it.`,
    );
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
    const may = gives.answers.kind === 'oneOf' ? gives.answers.values : [''];
    if (gives.answers.kind !== 'oneOf' && !values) return met('stated');
    return may.every((one) => (values ? values.includes(one) : one !== ''))
      ? met('stated')
      : notKnown(
          `${name} is given by a program, which may also answer ${values ? 'something else' : 'nothing'}.`,
        );
  }
  /** The value it starts with is a fixed one: one of the asked answers? */
  #starts(act: Act, id: string, values?: readonly string[]): Said {
    const is = act.fills.find(({ value }) => value === id)?.is;
    if (!values) return met('fixed');
    return is && values.includes(String(is.value))
      ? met('fixed')
      : notKnown(
          `“${this.name(id)}” starts with a value of its own; whether that is one of the asked answers is not followed.`,
        );
  }
  /** Whether a record of a type gets this value without a person before a box:
   * a starting value, or a copy of whatever makes it. */
  #putIn(entityId: string, id: string, values?: readonly string[]): Said {
    const makers = (this.#makers.get(entityId) ?? []).filter(
      (one) => this.can(one) || this.free,
    );
    const starts = makers.find((one) => fillsIn(one, id));
    if (starts) return this.#starts(starts, id, values);
    const copies = makers.filter((one) => putIn(one, entityId, id));
    if (!copies.length) return no('where', '');
    return !values && copies.some((one) => this.#surelyPutIn(one, entityId, id))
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
    if (givers.some((one) => this.can(one) || this.free))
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
  /** What a person can type has to pass the save of its own record as well:
   * filled in, or with one of the asked answers. */
  #fits(
    given: Said,
    entityId: string,
    id: string,
    values?: readonly string[],
  ): Said {
    if (given.can !== 'yes' || !['box', 'must'].includes(given.because))
      return given;
    const needs = this.saved(entityId).filter(({ want }) =>
      operandsOf((want as { predicate: unknown }).predicate).some(
        (one) => one.kind !== 'path' && operandKeyOf(one) === id,
      ),
    );
    const maker = (this.whole.of.get(entityId) ?? []).find(
      ({ makes }) => makes,
    );
    if (!needs.length) return given;
    if (!maker) return notKnown(this.#nobodyMakes(entityId));
    const domain = this.domain(maker, null, this.#operandLike({}, id));
    const ways: readonly ValueDomain[] = values
      ? values.map((value) => ({
          ...{ empty: false, filled: met('box') },
          exactly: { status: 'present', scalar: { kind: 'text', value } },
        }))
      : [{ ...domain, empty: false }];
    const answers = ways.map((way) =>
      decided(this.ask(maker, null, needs, new Map([[id, way]]))),
    );
    return (
      answers.find(({ can }) => can === 'yes') ??
      answers.find(({ can }) => can === 'open') ??
      no(
        'what',
        `The checks at the save of ${this.name(entityId)} never take ${values ? `${values.map((one) => `“${this.name(one)}”`).join(' or ')} for ` : ''}“${this.name(id)}”.`,
      )
    );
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
  /** Whether a record gets from one stage to another, not over `closed`. */
  #leads(
    entityId: string,
    from: string,
    to: string,
    closed: ReadonlySet<string> = new Set(),
  ): boolean {
    const seen = new Set([from]);
    for (const at of seen)
      for (const act of this.whole.of.get(entityId) ?? []) {
        this.spend();
        if (
          act.to &&
          !closed.has(at) &&
          (act.from ?? []).includes(at) &&
          (this.free || this.possible.get(act.actId)?.has(at))
        )
          seen.add(act.to);
      }
    return seen.has(to);
  }

  /** A need about other records: the one it links to, or those that link here.
   * `at`: seen from this act of the own record. */
  #elsewhere(
    where: Exclude<Need['where'], { at: 'own' }>,
    want: Want,
    at?: {
      readonly act: Act;
      readonly stage: string | null;
      readonly everyWay: boolean;
    },
  ): Said {
    const [id, parent] = where.relationId.split(' ');
    const relation = this.#relations.get(id!);
    if (!relation)
      return no('what', 'The link it looks over is not there any more.');
    const through = parent ? this.#relations.get(parent) : undefined;
    const entityId =
      where.at === 'linked'
        ? target(relation.targetEntity)
        : target(through ? through.targetEntity : relation.sourceEntity);
    const stands = this.at(entityId);
    const words = this.name(entityId);
    if (!stands.size)
      return where.at === 'here' && where.none
        ? met('notAsked')
        : no('who', `Nobody can ever make a ${words}.`, [
            { entityId, stateIds: [this.first(entityId)] },
          ]);
    const lines = (field?: string) =>
      where.at === 'here' && at
        ? this.#linesOpen(at, relation, entityId, field)
        : met('act');
    const comes = (stateIds: readonly string[]) =>
      this.given(entityId)
        ? notKnown(this.#nobodyMakes(entityId))
        : stateIds.some((one) => stands.has(one))
          ? met('act')
          : no(
              'when',
              `No ${words} ever gets to ${stateIds.map((one) => this.name(one)).join(' or ')}.`,
              [{ entityId, stateIds }],
            );
    if (want.kind === 'some')
      return this.given(entityId)
        ? notKnown(this.#nobodyMakes(entityId))
        : lines();
    if (want.kind === 'stage') {
      const known = this.whole.stages.get(entityId);
      if (!known) return notKnown(`${words} has no stages.`);
      if (!want.stateIds.some((s) => known.states.some((k) => k.stateId === s)))
        return no('what', `${words} has none of the asked stages any more.`);
      const said = comes(want.stateIds);
      // A record that links to none passes, so its type goes on; one that does
      // link is asked about below, on every way (`everyWay`).
      return said.can === 'no' &&
        where.at === 'linked' &&
        relation.required !== true &&
        !this.free &&
        !at?.everyWay
        ? met('notAsked')
        : said;
    }
    if (want.kind !== 'answer' && want.kind !== 'filled')
      return notKnown(`What is asked of ${words} there is not followed.`);
    const values = want.kind === 'answer' ? want.values : undefined;
    const machine = this.#machines.get(entityId);
    if (values && machine && stateFieldIdOf(machine) === want.value)
      return comes(values);
    const given = this.#there(entityId, want.value, values);
    const typed =
      given.can === 'yes' && ['box', 'must'].includes(given.because);
    return worstOf(
      [
        this.#fits(given, entityId, want.value, values),
        ...(typed ? [lines(want.value)] : []),
      ],
      given.can === 'yes' ? given.because : 'box',
    );
  }
  /** Whether whatever links here can be archived while this record stands so. */
  #gone(stage: string | null, where: Need['where']): Said {
    const relation =
      where.at === 'own' ? undefined : this.#relations.get(where.relationId);
    if (!relation) return met('notAsked');
    const entityId = target(relation.sourceEntity);
    if (!this.at(entityId).size) return met('notAsked');
    if (this.given(entityId)) return notKnown(this.#nobodyMakes(entityId));
    return this.#leaves(entityId, null, where, stage)
      ? met('act')
      : no(
          'when',
          `A ${this.name(entityId)} that links to it can no longer be taken away.`,
        );
  }
  /** Whether lines can still be added or filled in, or could on every way. */
  #linesOpen(
    {
      act,
      stage,
      everyWay,
    }: { act: Act; stage: string | null; everyWay: boolean },
    relation: Json,
    entityId: string,
    field?: string,
  ): Said {
    const good = met(field ? 'box' : 'act');
    const writers = (this.whole.of.get(entityId) ?? []).filter((one) =>
      field ? showsIn(one, field) : one.makes,
    );
    // A line is written while its record stands in certain stages: the need
    // of the writer that looks over this very link.
    const open = new Set<string>();
    for (const writer of writers) {
      if (!this.free && !this.can(writer)) continue;
      const limits = writer.needs.filter(
        (need) =>
          need.where.at === 'linked' &&
          need.where.relationId === relation.relationId &&
          need.want.kind === 'stage',
      );
      if (!limits.length) return good;
      for (const { want } of limits)
        if (want.kind === 'stage') for (const s of want.stateIds) open.add(s);
    }
    if (stage === null || open.has(stage)) return good;
    const start = this.first(act.entityId);
    const late = no(
      open.size ? 'when' : writers.length ? 'who' : 'where',
      `${field ? `“${this.name(field)}” of ${this.name(entityId)}` : this.name(entityId)} can be written only ${open.size ? `while ${this.name(act.entityId)} is ${[...open].map((s) => this.name(s)).join(' or ')}` : 'by nobody'}, and it stands in ${this.name(stage)}.`,
    );
    const inTime = everyWay
      ? open.size > 0 &&
        (open.has(start) || !this.#leads(act.entityId, start, stage, open))
      : [...open].some((at) => this.#leads(act.entityId, at, stage));
    return inTime ? good : late;
  }

  /** Where a needed value is typed, if no box there says that it is a must:
   * on the act itself, on its own record, or on the one it looks at. */
  unmarked(act: Act, need: Need): Told<Act> {
    const { want } = need;
    if (want.kind !== 'filled' && want.kind !== 'answer')
      return met('notAsked');
    if (want.kind === 'filled' && want.asked === false) return met('notAsked');
    const id = want.value;
    // Both are answered where the need itself is (`meets`).
    if (this.whole.values.get(id)?.is === 'setUp') return met('notAsked');
    if (this.whole.keeps.get(id)?.only) return met('notAsked');
    const own = need.where.at === 'own';
    const here = own ? act.shows.filter((box) => box.value === id) : [];
    if (here.length)
      return toldOr(here.some(({ must }) => must) ? [] : [act], 'must');
    if (own && fillsIn(act, id)) return met('fixed');
    const givers = this.#givers.get(id) ?? [];
    const entityId = own
      ? act.entityId
      : target((this.#fields.get(id) ?? {}).entity) ||
        target((this.#relations.get(id) ?? {}).sourceEntity);
    const boxes = givers.filter(
      (one) =>
        one.actId !== act.actId && one.entityId === entityId && this.can(one),
    );
    if (
      boxes.some((one) => one.shows.some((box) => box.value === id && box.must))
    )
      return met('must');
    // With no box at all `meets` says what is wrong.
    return toldOr(
      boxes.filter((one) => !fillsIn(one, id)),
      boxes.length ? 'fixed' : 'notAsked',
    );
  }
  /** Every condition of an act on its record's own values, together. */
  conditionsOf(act: Act): readonly Need[] {
    return act.needs.filter(
      (need) => need.want.kind === 'holds' && need.otherwise === 'refuse',
    );
  }
  /** The checks at every save: a record that stands there passed them. */
  readonly #atSave = new Map<string, readonly Need[]>();
  saved(entityId: string): readonly Need[] {
    let saved = this.#atSave.get(entityId);
    if (!saved) {
      const edit = (this.whole.of.get(entityId) ?? []).find(
        (one) => !one.makes && !one.to && one.shows.length,
      );
      saved = edit ? this.conditionsOf(edit) : [];
      this.#atSave.set(entityId, saved);
    }
    return saved;
  }
  /** An action's own conditions with those: it can ask only what they leave
   * open. */
  together(act: Act): readonly Need[] {
    const own = this.conditionsOf(act);
    if (!own.length || act.makes || (!act.to && act.shows.length)) return own;
    return [...own, ...this.saved(act.entityId)];
  }
  domain(own: Act, stage: string | null, operand: Json): ValueDomain {
    const act = asItStood(own);
    const id = String(operand.fieldId ?? operand.relationId ?? '');
    const options = this.#options(id);
    const known = this.#fields.get(id) ?? this.#relations.get(id);
    const more = {
      ...(options ? { answers: options } : {}),
      ...this.#longest(known),
    };
    // What is worked out may stay empty, must or not; a number never does.
    const kept = this.whole.keeps.get(id);
    const always = kept?.only ? kept.gives.kind === 'number' : this.#isMust(id);
    if (operand.kind === 'path') {
      const links = (operand.relationIds as string[]).map((one) =>
        this.#relations.get(one),
      );
      const entityId = target(links.at(-1)?.targetEntity);
      const linked = links.some((one) => one?.required !== true);
      const machine = this.#machines.get(entityId);
      if (machine && stateFieldIdOf(machine) === id)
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
    const machine = this.#machines.get(act.entityId);
    if (machine && stateFieldIdOf(machine) === id)
      return {
        ...{ empty: false, filled: met('act') },
        answers: [stage ?? this.first(act.entityId)],
      };
    const said = this.whole.answers.get(id);
    if (said)
      return { empty: false, filled: met('stated'), stated: said.stated };
    // What a paper or a customer gives stands in no field of the record; its
    // own block says who gives it, or that nobody has said so yet.
    if (known === undefined && !kept && !this.whole.values.has(id))
      return {
        empty: true,
        filled: this.#outside(id)
          ? notKnown(
              `“${this.name(id)}” is given by another part; how is not followed.`,
            )
          : { can: 'no' },
      };
    const given = this.#given(act, stage, id, false);
    const is =
      given.can === 'yes' && given.because === 'fixed'
        ? act.fills.find(({ value }) => value === id)?.is
        : undefined;
    return {
      empty: !always,
      filled: this.#mayBe(id, given),
      ...(is ? { exactly: { status: 'present', scalar: is } } : {}),
      ...more,
    };
  }
  /** That it is given is not enough for a condition: only what a person types
   * can be made to fit. */
  #mayBe(id: string, given: Said): ValueDomain['filled'] {
    if (given.can === 'no') return { can: 'no' };
    return given.can === 'open' || ['box', 'must'].includes(given.because)
      ? given
      : notKnown(
          `“${this.name(id)}” is put in by the system; what it may be is not followed.`,
        );
  }
  /** The most letters its box takes. */
  #longest(field: Json | undefined): { longest?: number } {
    const most = (field?.fieldType as Json | undefined)?.maximumLength;
    return typeof most === 'number' ? { longest: most } : {};
  }
  /** Named by a part of the design other than the record's own fields. */
  #outside(id: string): boolean {
    return Object.entries(this.design as Json).some(
      ([section, value]) =>
        Array.isArray(value) &&
        !['formulaRules', 'assertions'].includes(section) &&
        (value as Json[]).some((row) => row?.fieldId === id && active(row)),
    );
  }
  ask(
    act: Act,
    stage: string | null,
    needs: readonly Need[],
    /** These values of the record are exactly this, or one of these. */
    given?: ReadonlyMap<string, ResolvedOperand | ValueDomain>,
  ): ConditionAnswer {
    this.spend(needs.length);
    const behind = needs.map((need) => this.#behind(need));
    const answer = conditionsCan(
      [
        ...needs.map(({ want }) => want as unknown as AskedCondition),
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
    Need,
    { readonly asked: readonly AskedCondition[]; readonly why?: string }
  >();
  #behind(need: Need) {
    const known = this.#saves.get(need);
    if (known) return known;
    const asked = new Map<Need, AskedCondition>();
    let why: string | undefined;
    for (const { kind, relationIds, fieldId } of operandsOf(
      (need.want as { predicate: unknown }).predicate,
    )) {
      if (kind !== 'path') continue;
      const links = relationIds as string[];
      const relation = this.#relations.get(links.at(-1)!);
      const entityId = target(relation?.targetEntity);
      for (const rule of this.saved(entityId)) {
        const { predicate } = rule.want as { predicate: unknown };
        const reads = operandsOf(predicate);
        if (
          asked.has(rule) ||
          !reads.some((one) => operandKeyOf(one) === fieldId)
        )
          continue;
        if (reads.some((one) => one.kind !== 'field')) {
          why = `Whether that passes the save of ${this.name(entityId)} too is not followed.`;
          continue;
        }
        const over = (one: Json) => ({
          ...{ ...one, kind: 'path' },
          relationIds: links,
        });
        const there = rewritten(predicate, (one) =>
          one.kind === 'field' ? over(one) : undefined,
        );
        // Over a link that may be empty there may be nothing to check.
        const none = reads.map((one) => ({
          ...{ schemaVersion: VALIDATION_NODE_VERSION, kind: 'not' },
          term: {
            ...{ schemaVersion: VALIDATION_NODE_VERSION, kind: 'required' },
            operand: over(one),
          },
        }));
        const terms = [
          { schemaVersion: VALIDATION_NODE_VERSION, kind: 'all', terms: none },
          there,
        ];
        asked.set(rule, {
          predicate: links.every(
            (one) => this.#relations.get(one)?.required === true,
          )
            ? there
            : { schemaVersion: VALIDATION_NODE_VERSION, kind: 'any', terms },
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
    lists: readonly (readonly [string, readonly T[]])[],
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
    if (!needs.length) return met('notAsked');
    const cases = casesOfValues(
      needs.map(({ want }) => (want as { predicate: unknown }).predicate),
      (operand) => this.domain(act, stage, operand),
    );
    const said = [...cases].flatMap(([key, list]) =>
      this.whole.answers.has(key) && list ? [[key, list] as const] : [],
    );
    if (!said.length) return met('notAsked');
    const sets = this.#sets(said, MAX_ANSWER_SETS);
    if (!sets)
      return notKnown(
        'Programs may give more answers together than are followed.',
      );
    const found: {
      id: string;
      by: string;
      with: ReadonlyMap<string, ResolvedOperand>;
    }[] = [];
    // One answer that is never good is told alone, and not in every company.
    for (const [key, list] of said)
      for (const one of list) {
        const given = new Map([[key, one]]);
        if (this.ask(act, stage, needs, given).can === 'never')
          found.push({
            id: key,
            by: this.whole.answers.get(key)!.by,
            with: given,
          });
      }
    if (found.length || said.length === 1) return toldOr(found, 'stated');
    const pair = sets.find(
      (given) => this.ask(act, stage, needs, given).can === 'never',
    );
    const [id] = said[0]!;
    return toldOr(
      pair ? [{ id, by: this.whole.answers.get(id)!.by, with: pair }] : [],
      'stated',
    );
  }
  /** Values without which a check never passes, always or in some case of the
   * others, though it nowhere says that they are musts. */
  impliedMusts(
    act: Act,
    stage: string | null,
    need: Need,
  ): Told<{
    readonly need: Need;
    readonly when: string;
    /** Without it the check never passes, whatever else is filled in. */
    readonly always: boolean;
    /** Values of which one will do: told once, not once for each. */
    readonly oneOf: string;
  }> {
    if (need.want.kind !== 'holds' || need.want.there) return met('notAsked');
    this.spend(20);
    const found = neededValues(
      need.want,
      (operand) => this.domain(act, stage, operand),
      MAX_MUST_CASES,
    );
    if (!found)
      return notKnown(
        'It has more cases than are followed, so which boxes it needs is not known.',
      );
    const musts = found.flatMap(({ operand, always, example }) => {
      const path = operand.kind === 'path';
      const value = String(operand.fieldId ?? operand.relationId ?? '');
      const machine = this.#machines.get(
        target((this.#fields.get(value) ?? {}).entity),
      );
      if (machine && stateFieldIdOf(machine) === value) return [];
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
    return toldOr(musts, 'values');
  }

  /** What a record that an act makes without its form is asked at its save,
   * with the values the act puts in. */
  #madeWrong(act: Act, stage: string | null): Answered {
    return firstOf(
      (act.alsoMakes ?? []).map((made) => {
        const maker = this.#makerOf(made.entityId);
        const asked = maker ? this.conditionsOf(maker) : [];
        return asked.length && !act.makes
          ? this.#fitsMade(act, stage, made, asked)
          : { need: null, said: met('notAsked') };
      }),
      'notAsked',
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
    asked: readonly Need[],
    step?: Step,
  ): Answered {
    const { entityId, copies, gives = [], each, back } = made;
    if (!copies)
      return {
        need: asked[0]!,
        said: notKnown(
          `What “${act.label}” puts into a ${this.name(entityId)} is not stated.`,
        ),
      };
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
          predicate: rewritten(
            (need.want as { predicate: unknown }).predicate,
            rewrite,
          ),
        },
      })),
    ];
    const known = (operand: Json): ValueDomain => {
      const path = operand.kind === 'path';
      const raw = path
        ? (operand.relationIds as string[])[0]!
        : operandKeyOf(operand);
      if (!raw.startsWith('made ')) return this.domain(act, stage, operand);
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
      const any = options ? { answers: options } : {};
      const wrote = written?.get(id);
      if (wrote) return { ...any, ...wrote };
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
      if (kept || (maker && fillsIn(maker, id)))
        return {
          ...any,
          empty: kept !== undefined && kept.gives.kind !== 'number',
          filled: unsure('is put in by itself'),
        };
      return { empty: true, filled: { can: 'no' } };
    };
    const can = (some: readonly Need[]) =>
      conditionsCan(
        some.map(({ want }) => want as unknown as AskedCondition),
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
    return {
      need: said.can === 'yes' ? null : need,
      said:
        said.can === 'no'
          ? no(
              'what',
              `“${act.label}” makes a ${this.name(entityId)} with the values it copies, and they can never pass “${need.says}”.`,
            )
          : said,
    };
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
   * Values with which a record stands before this act for ever: they fail its
   * checks, nobody can change them there, no other action leads on, and
   * a record can really get there with them.
   */
  stuck(
    act: Act,
    stage: string | null,
  ): Told<{
    readonly need: Need;
    readonly given: ReadonlyMap<string, ResolvedOperand>;
  }> {
    if (stage === null || !act.to || act.by.kind === 'step')
      return met('notAsked');
    const needs = this.conditionsOf(act).filter(
      ({ want }) => want.kind === 'holds' && !want.there,
    );
    if (!needs.length) return met('notAsked');
    const acts = this.whole.of.get(act.entityId) ?? [];
    // Somebody else's action may write it; whether that helps is not followed.
    const written = (value: string) =>
      (this.#writers.get(value) ?? []).some((one) => this.can(one));
    const machine = this.#machines.get(act.entityId);
    const state = machine && stateFieldIdOf(machine);
    const changes = (value: string, at: string) =>
      this.#changers(act.entityId, value, at).length > 0 ||
      // Nobody can say what it is by then: the check itself is “not known”.
      (this.whole.keeps.has(value) && !this.whole.answers.has(value));
    const predicates = acts.flatMap((one) =>
      this.conditionsOf(one).map(
        ({ want }) => (want as { predicate: unknown }).predicate,
      ),
    );
    const mine = new Set(
      needs.flatMap(({ want }) =>
        operandsOf((want as { predicate: unknown }).predicate)
          .filter(({ kind }) => kind !== 'path')
          .map(operandKeyOf),
      ),
    );
    const locked = [
      ...casesOfValues(predicates, (operand) =>
        operand.kind === 'path'
          ? { empty: true, filled: met('box') }
          : this.domain(act, stage, operand),
      ),
    ].filter(
      ([key, list]) =>
        mine.has(key) &&
        key !== state &&
        // What no block has stated is not known, and no reason to say no.
        (this.#fields.has(key) ||
          this.#relations.has(key) ||
          this.whole.values.has(key)) &&
        list &&
        !changes(key, stage),
    ) as (readonly [string, readonly ResolvedOperand[]])[];
    const far = this.#fixedThere(act, stage, needs);
    if (!locked.length) return far;
    const sets = this.#sets(locked, MAX_STUCK_SETS);
    if (!sets)
      return notKnown(
        'It hangs on more values than are followed, so whether a record can get stuck there is not known.',
      );
    const passes =
      (given: ReadonlyMap<string, ResolvedOperand>) =>
      (one: Act, at: string): boolean =>
        this.ask(one, at, this.conditionsOf(one), given).can !== 'never';
    for (const given of sets) {
      this.spend(10);
      if (passes(given)(act, stage)) continue;
      const opens = (at: string) =>
        [...given.keys()].some((key) => changes(key, at)) ||
        // From another stage the same act may be another question.
        (act.from!.includes(at) && passes(given)(act, at));
      if (this.#otherWay(act, stage, opens, passes(given)).can === 'yes')
        continue;
      if (!this.#comesWith(act.entityId, stage, given, changes)) continue;
      const need =
        needs.find(
          (one) => this.ask(act, stage, [one], given).can === 'never',
        ) ?? needs[0]!;
      const by = [...given.keys()].find(written);
      return by === undefined
        ? toldOr([{ need, given }], 'wayOut')
        : notKnown(
            `Nobody changes “${this.name(by)}” there but a step of another action; whether that helps in time is not followed.`,
          );
    }
    return far.can === 'yes' ? met('wayOut') : far;
  }
  /** A value of a linked record that nobody changes there, wherever it stands,
   * while the link cannot be changed here: wrong once, it may stay wrong. */
  #fixedThere(act: Act, stage: string, needs: readonly Need[]): Met | NotKnown {
    for (const { want } of needs)
      for (const { kind, relationIds, fieldId } of operandsOf(
        (want as { predicate: unknown }).predicate,
      )) {
        if (kind !== 'path') continue;
        const links = relationIds as string[];
        const entityId = target(
          this.#relations.get(links.at(-1)!)?.targetEntity,
        );
        const machine = this.#machines.get(entityId);
        const id = String(fieldId);
        if (
          (machine && stateFieldIdOf(machine) === id) ||
          this.#changers(act.entityId, links[0]!, stage).length ||
          [...this.at(entityId)].every(
            (at) => this.#changers(entityId, id, at).length > 0,
          )
        )
          continue;
        return notKnown(
          `“${this.name(id)}” of ${this.name(entityId)} cannot be changed everywhere there; whether it stays wrong for ever is not followed.`,
        );
      }
    return met('box');
  }
  /** Whether a record can come to stand in a stage with exactly these values. */
  #comesWith(
    entityId: string,
    stage: string,
    given: ReadonlyMap<string, ResolvedOperand>,
    changes: (value: string, at: string) => boolean,
  ): boolean {
    const keys = [...given.keys()];
    const all = 2 ** keys.length - 1;
    const mask = (test: (key: string) => boolean) =>
      keys.reduce((sum, key, at) => sum + (test(key) ? 2 ** at : 0), 0);
    const only = (some: number) =>
      new Map([...given].filter((_, at) => some & (2 ** at)));
    const seen = new Set<string>();
    const queue: (readonly [string, number])[] = [];
    const stand = (at: string, has: number) => {
      const own = has | mask((key) => changes(key, at));
      const name = `${at} ${String(own)}`;
      if (seen.has(name)) return;
      if (
        this.ask({ ...NOBODYS, entityId }, at, this.saved(entityId), only(own))
          .can === 'never'
      )
        return;
      seen.add(name);
      queue.push([at, own]);
    };
    const makers = this.#makers.get(entityId) ?? [];
    for (const maker of makers) {
      if (!this.can(maker)) continue;
      const has = mask(
        (key) =>
          showsIn(maker, key) ||
          putIn(maker, entityId, key) ||
          this.whole.answers.has(key) ||
          given.get(key)!.status === 'absent',
      );
      if (
        maker.makes &&
        this.ask(maker, null, this.conditionsOf(maker), only(has)).can ===
          'never'
      )
        continue;
      stand(this.first(entityId), has);
    }
    if (!makers.length) stand(this.first(entityId), all);
    for (const [at, has] of queue) {
      if (at === stage && has === all) return true;
      for (const act of this.whole.of.get(entityId) ?? [])
        if (
          act.to &&
          this.possible.get(act.actId)?.has(at) &&
          this.ask(act, at, this.conditionsOf(act), only(has)).can !== 'never'
        )
          stand(act.to, has | mask((key) => showsIn(act, key)));
    }
    return false;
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
    if (!act.makes) return met('notAsked');
    let unsure = false;
    const found = [...this.whole.programs].flatMap(([by, own]) => {
      const mine = [...own].filter(
        (value) =>
          target((this.#fields.get(value) ?? {}).entity) === act.entityId,
      );
      if (!mine.length) return [];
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
        if (!mine.includes(id)) return this.domain(act, null, operand);
        const options = this.#options(id);
        return {
          empty: this.#fields.get(id)?.presence !== 'required',
          filled: showsIn(act, id)
            ? met('box')
            : fillsIn(act, id)
              ? this.#mayBe(id, met('fixed'))
              : { can: 'no' },
          ...(options ? { answers: options } : {}),
        };
      };
      const answer = conditions.length
        ? conditionsCan(
            conditions.map(({ want }) => want as unknown as AskedCondition),
            off,
          ).can
        : 'surely';
      if (answer === 'tooMany') this.unsure.set(act.actId, act);
      unsure ||= answer === 'maybe' || answer === 'tooMany';
      return answer === 'never'
        ? [{ by, value: mine[0]!, why: 'and no check passes without it' }]
        : [];
    });
    if (unsure && !found.length)
      return notKnown(
        'Whether its checks pass when a program is taken off is not followed.',
      );
    return toldOr(found, 'box');
  }
  /** Steps a program may say yes to and that can never be done then. */
  yesWithoutWay(act: Act): Told<{
    readonly by: string;
    readonly label: string;
    readonly why: string;
  }> {
    const found = (act.also ?? []).flatMap((step) => {
      const other = this.whole.acts.get(step.actId);
      const by = step.ifSaid;
      if (by === undefined) return [];
      if (!other)
        return [{ by, label: step.actId, why: 'It is not there any more.' }];
      const who = this.rights.whoDoes(other);
      const stands = this.at(other.entityId);
      const yes = yesOf(other);
      const approved =
        yes?.want.kind === 'yes'
          ? this.#approved(yes.want, other, false)
          : met('notAsked');
      const why =
        who && !who.length
          ? this.#nobody(other)
          : approved.can === 'no'
            ? approved.why
            : step.where.at === 'linked' &&
                other.from &&
                !other.from.some((one) => stands.has(one)) &&
                !(other.to && stands.has(other.to))
              ? `No ${this.name(other.entityId)} ever stands where that begins.`
              : step.sets || this.can(other)
                ? null
                : 'That can never be done.';
      return why === null ? [] : [{ by, label: other.label, why }];
    });
    return toldOr(
      found,
      (act.also ?? []).some(({ ifSaid }) => ifSaid) ? 'act' : 'notAsked',
    );
  }
  #conditions(act: Act, stage: string | null): Answered {
    const needs = this.together(act);
    if (!needs.length) return { need: null, said: met('notAsked') };
    const answer = this.ask(act, stage, needs);
    // Too many together: one alone, or two, may still decide it.
    if (answer.can !== 'never' && answer.can !== 'tooMany') {
      const said = decided(answer);
      return { need: said.can === 'yes' ? null : needs[0]!, said };
    }
    const alone = needs.find(
      (need) => this.ask(act, stage, [need]).can === 'never',
    );
    // Two that cannot both hold: the smallest pair is named.
    let pair: readonly Need[] = needs;
    if (!alone)
      outer: for (const [at, one] of needs.entries())
        for (const other of needs.slice(at + 1))
          if (this.ask(act, stage, [one, other]).can === 'never') {
            pair = [one, other];
            break outer;
          }
    if (answer.can === 'tooMany') {
      if (!alone && pair === needs)
        return { need: needs[0]!, said: decided(answer) };
      this.unsure.delete(act.actId);
    }
    const need = alone ?? pair[0]!;
    const waitsFor = needs.flatMap((one) =>
      operandsOf((one.want as { predicate: unknown }).predicate).flatMap(
        (operand) => {
          if (operand.kind !== 'path') return [];
          const last = this.#relations.get(
            (operand.relationIds as string[]).at(-1)!,
          );
          return last
            ? [{ entityId: target(last.targetEntity), stateIds: [] }]
            : [];
        },
      ),
    );
    return {
      need,
      said: {
        can: 'no' as const,
        question: this.#blames(act, stage, alone ? [need] : pair),
        why: alone
          ? `No record that stands there can pass “${String(need.says)}”.`
          : `Two checks can never both pass: ${pair.map((one) => one.says).join('; ')}.`,
        ...(waitsFor.length ? { waitsFor } : {}),
      },
    };
  }
  /** If the values could be filled in, would it hold? Then it is a box. */
  #blames(act: Act, stage: string | null, needs: readonly Need[]): Question {
    const free = conditionsCan(
      needs.map(({ want }) => want as unknown as AskedCondition),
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
      .flatMap((need) =>
        operandsOf((need.want as { predicate: unknown }).predicate),
      )
      .filter((one) => one.kind !== 'path')
      .map((one) => this.#given(act, stage, operandKeyOf(one), false))
      .find((one) => one.can === 'no');
    return shut?.question ?? 'where';
  }

  /** How somebody comes to stand in a stage, in their own words. */
  story(entityId: string, stage: string | null): string {
    const said: string[] = [];
    let at: string | null = stage;
    const seen = new Set<string>();
    while (at !== null && !seen.has(at)) {
      seen.add(at);
      const by = this.#cameBy.get(`${entityId} ${at}`);
      if (!by) break;
      said.unshift(
        by.act.makes
          ? `Somebody makes a ${this.name(entityId)}`
          : by.act.entityId === entityId
            ? `presses “${by.act.label}”`
            : `“${by.act.label}” on ${this.name(by.act.entityId)} brings it there`,
      );
      if (by.act.entityId !== entityId) break;
      at = by.from;
    }
    const where =
      stage === null || stage === ONLY ? '' : ` It is ${this.name(stage)} now.`;
    return said.length
      ? `${said.join(', ')}.${where}`
      : stage === null
        ? `Somebody wants to make a ${this.name(entityId)}.`
        : `There is a ${this.name(entityId)}.${where}`;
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
  const alive = new Map<string, boolean>();
  for (const [section, key] of ID_KEYS)
    for (const row of rows(design, section))
      alive.set(String(row[key]), active(row));
  for (const machine of rows(design, 'stateMachines')) {
    for (const s of rows(machine, 'states'))
      alive.set(String(s.stateId), active(machine));
    for (const t of rows(machine, 'transitions'))
      alive.set(String(t.transitionId), active(machine));
  }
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
    const tell = (
      act: Act | undefined,
      of: string,
      answer: Finding['answer'],
      question: Question,
      story: string,
      cure: string,
    ) =>
      found.push({
        ...{ answer, question, block: run.block, subject: run.runId, of },
        ...{ story, cure },
        entityIds: [
          ...new Set(
            [began, act?.entityId ?? null].filter((id) => id !== null),
          ),
        ],
      });
    for (const id of [...run.does, ...run.proposes]) {
      const act = whole.acts.get(id);
      const alone = run.does.includes(id);
      // What a run may do or propose has to be there.
      if (!act) {
        tell(
          undefined,
          id,
          'doesNotHold',
          'what',
          `“${run.label}” starts, and what it wants to do (${name(id)}) is not there any more.`,
          'Save the workflow again with something that is there, or take it off.',
        );
        continue;
      }
      // And possible, by itself or for the person it puts it before.
      if (!can(act)) {
        tell(
          act,
          id,
          'doesNotHold',
          'who',
          alone
            ? `“${run.label}” starts and does “${act.label}”. That can never be done.`
            : `“${run.label}” asks somebody to do “${act.label}” and waits for the answer. Nobody can ever do it.`,
          'Let somebody do that, or let the workflow ask for something else.',
        );
        continue;
      }
      if (alone && (!act.unattended || yesOf(act))) {
        tell(
          act,
          id,
          'doesNotHold',
          'who',
          `“${run.label}” starts and does “${act.label}” by itself. ${yesOf(act) ? 'That needs a yes from somebody, and nobody is asked' : 'That takes a person who reads it and says yes, and nobody is asked'}: the workflow stands still there.`,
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
          act,
          id,
          'notKnown',
          'when',
          `“${run.label}” starts while the record is ${[...stands].map(name).join(' or ')}, and “${act.label}” begins at ${act.from.map(name).join(' or ')}. Whether it waits until then stands in its own code.`,
          'Let the workflow start when the record gets there.',
        );
      if (act.makes) {
        const asks = act.needs.flatMap(({ want, where, otherwise }) =>
          want.kind === 'filled' &&
          want.asked !== false &&
          where.at === 'own' &&
          otherwise === 'refuse' &&
          !whole.keeps.has(want.value) &&
          !fillsIn(act, want.value)
            ? [name(want.value)]
            : [],
        );
        if (asks.length || act.needs.some(({ want }) => want.kind === 'holds'))
          tell(
            act,
            id,
            'notKnown',
            'open',
            `“${run.label}” does “${act.label}”${asks.length ? `, which needs ${[...new Set(asks)].map((one) => `“${one}”`).join(', ')}` : ''}. What it puts in stands in its own code.`,
            'Let the workflow state what it fills in.',
          );
      }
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
          answer: 'notKnown',
          question: 'open',
          block: 'the check',
          subject: 'the whole design',
          story: 'The design is too large to follow to the end.',
          cure: 'Check its parts one by one.',
        },
      ],
      asked: 0,
      takes,
      types: new Map(
        rows(design, 'entities')
          .filter(active)
          .map(({ entityId }) => [String(entityId), 'notKnown'] as const),
      ),
      hints: [],
      waiting: new Map(),
      can: [],
      because: new Map(),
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
      const known = can.get(one.act.actId);
      can.set(
        one.act.actId,
        known
          ? {
              act: one.act,
              stages: [...new Set([...known.stages, ...one.stages])],
              by: [...new Set([...known.by, ...one.by])],
              with: new Map([...one.with, ...known.with]),
            }
          : one,
      );
    }
  const waiting = new Map<string, string[]>();
  for (const report of reports)
    for (const [id, labels] of report.waiting)
      waiting.set(id, [...new Set([...(waiting.get(id) ?? []), ...labels])]);
  return {
    verdict: worst(reports.map(({ verdict }) => verdict)),
    findings: [...findings.values()].map(({ one, names }) =>
      names.length < many
        ? { ...one, story: `In ${names.join(' and ')}: ${one.story}` }
        : one,
    ),
    asked: reports.reduce((sum, { asked }) => sum + asked, 0),
    takes: reports[0]!.takes,
    hints: [
      ...new Map(
        reports
          .flatMap(({ hints }) => hints)
          .map((one) => [`${one.subject} ${one.story}`, one] as const),
      ).values(),
    ],
    types: new Map(
      [...reports[0]!.types.keys()].map((id) => [
        id,
        worst(reports.map(({ types }) => types.get(id)!)),
      ]),
    ),
    waiting,
    can: [...can.values()],
    because: reports
      .flatMap(({ because }) => [...because])
      .reduce(
        (all, [one, many]) => all.set(one, (all.get(one) ?? 0) + many),
        new Map<Reason, number>(),
      ),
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
  const walk = (free: boolean) =>
    new Walk(design, whole, rights, free, most, company).run();
  const free = walk(true);
  const real = walk(false);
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
  const hint = (subject: string, story: string, cure?: string) =>
    hints.set(`${subject} ${story}`, {
      ...{ subject, story },
      ...(cure === undefined ? {} : { cure }),
    });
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
  const open = (act: Act, need: Need | null, why: string, cure?: string) =>
    add({
      ...{ answer: 'notKnown', question: 'open' },
      block: need?.block ?? act.block,
      subject: act.actId,
      of: need?.says ?? 'what it does as well',
      story: `“${act.label}”: ${need ? `${need.says}. ` : ''}${why}`,
      cure: cure ?? need?.cure ?? 'Do it as an action of its own.',
    });
  /** What was found; where nothing was, why, and what is not known is told. */
  const each = <T>(
    act: Act,
    need: Need | null,
    said: Told<T>,
    cure?: string,
  ): readonly T[] => {
    if (said.can === 'no') return said.told;
    if (said.can === 'open') open(act, need, said.why, cure);
    else because.set(said.because, (because.get(said.because) ?? 0) + 1);
    return [];
  };
  /** Stuck for ever, because of what another record became. */
  const stuck = new Set<string>();
  const ever = (act: Act, stage: string | null, need: Need): boolean => {
    if (stuck.has(act.actId)) return true;
    const [found] = each(act, need, real.waitsForEver(act, stage, need));
    if (!found) return false;
    stuck.add(act.actId);
    if (found.archive)
      hint(
        act.actId,
        `“${act.label}”: ${need.says}. When ${found.words}, that never comes any more, and only Archive is left.`,
        `Let that be changed while it is “${real.name(stage!)}”, or add a way to call it off.`,
      );
    else
      add({
        answer: 'doesNotHold',
        question: 'when',
        block: need.block,
        subject: act.actId,
        of: found.where,
        story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}. When ${found.words}, that never comes any more. Nothing there can be changed or tied to another one, and nothing else leads on: it is stuck for ever.`,
        cure: `Let that be changed while it is “${real.name(stage!)}”, or add a way to call it off.`,
      });
    return true;
  };
  const waits = (act: Act, stage: string | null, need: Need) => {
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
  /** What nobody does in this company, and somebody does in another one. */
  const absent = new Set<string>();
  const later: {
    act: Act;
    stage: string | null;
    said: No;
    need: Need | null;
  }[] = [];

  for (const act of whole.acts.values()) {
    const stages = act.makes
      ? [null]
      : (act.from ?? [...free.at(act.entityId)]).filter((s) =>
          free.at(act.entityId).has(s),
        );
    for (const stage of stages) {
      const stands = stage === null || real.at(act.entityId).has(stage);
      const primary =
        act.by.kind === 'step' || act.unasked
          ? []
          : stopsOf(free.stoppedAt(act, stage));
      if (act.by.kind === 'step') continue;
      if (act.unasked) {
        // Nobody asked for it, so it is no fault; what it waits for is said.
        if (stands) for (const need of act.needs) waits(act, stage, need);
        continue;
      }
      asked += act.needs.length + 1;
      for (const { need, said } of primary) {
        const nobody = need === null && real.nobodyPresses(act);
        // Another company of the owner does it: said once, for this one.
        if (nobody && elsewhere.has(act.actId)) {
          absent.add(act.label);
          continue;
        }
        add({
          ...(nobody ? { nobody: true as const } : {}),
          answer: 'doesNotHold',
          question: said.question,
          block: need?.block ?? act.block,
          subject: act.actId,
          ...(need && 'value' in need.want ? { of: need.want.value } : {}),
          story: `${free.story(act.entityId, stage)} “${act.label}”: ${need ? `${need.says}. ` : ''}${said.why}`,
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
        const boxes = stands ? each(act, need, real.unmarked(act, need)) : [];
        // An engine's refusal of a box that stands there and may be used.
        if (
          stands &&
          need.want.kind === 'refused' &&
          (act.shows.some((box) => box.value === valueOf(need.want)) ||
            (whole.of.get(act.entityId) ?? []).some((one) =>
              one.shows.some((box) => box.value === valueOf(need.want)),
            ))
        )
          add({
            answer: 'doesNotHold',
            question: 'refused',
            block: need.block,
            subject: act.actId,
            of: need.want.value,
            story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}. There is a box for “${real.name(need.want.value)}”, and whoever fills it in is refused.`,
            cure: need.cure,
          });
        if (boxes.length)
          add({
            answer: 'doesNotHold',
            question: 'marked',
            block: need.block,
            subject: act.actId,
            ...('value' in need.want ? { of: need.want.value } : {}),
            story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}. The box in ${boxes.map(({ label }) => `“${label}”`).join(' and ')} may stay empty, and does not say that it is needed ${boxes.includes(act) ? 'there' : `for “${act.label}”`}.`,
            cure: boxes.includes(act)
              ? need.cure
              : `Let “${act.label}” ask for it itself, or make it a must.`,
          });
        if (stands && need.want.kind === 'line')
          add({
            answer: 'doesNotHold',
            question: 'marked',
            block: need.block,
            subject: act.actId,
            of: need.want.answers[0]!.fieldId,
            story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}. That record can be made without one, and nothing there says that it is needed for “${act.label}”.`,
            cure: `Let the rule only warn, or let the other record not go on without that line.`,
          });
        const said = real.meets(act, stage, need, true);
        if (said.can === 'yes')
          because.set(said.because, (because.get(said.because) ?? 0) + 1);
        // Both rounds say of a condition what stops it.
        if (said.can === 'no' && need.want.kind === 'holds') continue;
        if (said.can === 'yes' && stands) {
          if (need.want.kind === 'answer' && ever(act, stage, need)) continue;
          waits(act, stage, need);
        }
        // What another record waits for is that record's own fault, or a ring.
        if (said.can === 'no' && said.waitsFor?.length) {
          follow(act);
          continue;
        }
        if (
          stands &&
          said.can === 'no' &&
          (said.question === 'when' ||
            need.want.kind === 'yes' ||
            need.sometimes)
        ) {
          add({
            answer: 'doesNotHold',
            question: said.question,
            block: need.block,
            subject: act.actId,
            ...('value' in need.want ? { of: need.want.value } : {}),
            story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}. ${said.why}`,
            cure: need.cure,
          });
        } else if (said.can === 'open') open(act, need, said.why);
      }
      const now = real.stoppedAt(act, stage);
      if (now.can === 'open' && stands)
        for (const { need, why } of now.opens) open(act, need, why);
      // What it does as well asks what that asks.
      if (stands && !primary.length)
        for (const step of act.also ?? []) {
          const other = step.mayStay ? undefined : whole.acts.get(step.actId);
          for (const need of other?.needs ?? [])
            if (need.otherwise === 'refuse' && need.want.kind !== 'met')
              hint(
                act.actId,
                `“${act.label}” also does “${other!.label}”: ${need.says}. Until then it is refused.`,
              );
          if (other?.from && other.to && !step.madeBy)
            hint(
              act.actId,
              `“${act.label}” also does “${other.label}”, which begins at ${other.from.map((one) => real.name(one)).join(' or ')}. Elsewhere it is refused.`,
            );
        }
      if (stands && !primary.length)
        for (const need of real.stageNeeds(act)) ever(act, stage, need);
      if (stands && !primary.length) {
        for (const need of real.conditionsOf(act)) {
          if (real.ask(act, stage, [need]).can === 'never') continue;
          // An edit asks what the form that made the record asked already.
          const twice =
            !act.makes &&
            !act.to &&
            act.shows.length > 0 &&
            (whole.of.get(act.entityId) ?? []).some(
              (one) =>
                one.makes &&
                one.needs.some(
                  ({ want }) =>
                    want.kind === 'holds' && sameRule(want, need.want),
                ),
            );
          const musts = twice
            ? []
            : each(
                act,
                need,
                real.impliedMusts(act, stage, need),
                'Make two checks of it.',
              );
          const told = new Set<string>();
          for (const { need: must, when, always, oneOf } of musts) {
            if (told.has(oneOf)) continue;
            const boxes = each(act, must, real.unmarked(asItStood(act), must));
            if (boxes.length) told.add(oneOf);
            const id = valueOf(must.want);
            // Needed in some case alone: no box can say that today, and whoever
            // is refused puts it right on the spot.
            if (
              boxes.length &&
              !always &&
              real.stillOpen(act, stage, must).can === 'yes'
            )
              hint(
                act.actId,
                `“${act.label}”: ${need.says}, and it does not pass while “${real.name(id)}” is empty${when}. No box can say so by itself.`,
                `Write beside “${real.name(id)}” when it is needed; the check may stay as it is.`,
              );
            else if (boxes.length)
              add({
                answer: 'doesNotHold',
                question: 'marked',
                block: need.block,
                subject: act.actId,
                of: id,
                story: `${real.story(act.entityId, stage)} “${act.label}”: ${need.says}, and it never passes while “${real.name(id)}” is empty${when}. The box in ${boxes.map(({ label }) => `“${label}”`).join(' and ')} may stay empty, and does not say so.`,
                cure: `Make “${real.name(id)}” a must, or let the check pass while it is empty.`,
              });
          }
          const all = real.ask(act, stage, [need]);
          if (all.can !== 'tooMany' && all.canFail === 'never')
            hint(
              act.actId,
              `“${act.label}”: ${need.says}. It always does, so it checks nothing.`,
            );
          else
            hint(
              act.actId,
              `“${act.label}”: ${need.says}. Until then it is refused.`,
            );
        }
        for (const { id, by, with: said } of each(
          act,
          null,
          real.answersWithoutWay(act, stage),
          'Let the programs state fewer answers.',
        ))
          add({
            answer: 'doesNotHold',
            question: 'what',
            block: 'own code',
            subject: act.actId,
            of: id,
            story: `“${by}” may answer ${[...said].map(([key, one]) => `“${real.name(sayCase(one))}” for “${real.name(key)}”`).join(' and ')}. Then “${act.label}” can never pass its checks.`,
            cure: 'Let the program not answer that, or change the check.',
          });
        for (const held of each(
          act,
          null,
          real.stuck(act, stage),
          'Ask for fewer values in one check.',
        ))
          add({
            answer: 'doesNotHold',
            question: 'when',
            block: held.need.block,
            subject: act.actId,
            of: [...held.given.keys()][0]!,
            story: `${real.story(act.entityId, stage)} ${[...held.given].map(([key, one]) => `“${real.name(key)}” is ${real.name(sayCase(one))}`).join(' and ')}, and nobody can change that any more. “${act.label}”: ${held.need.says}. It never does, and no other action leads on.`,
            cure: `Ask for it before the record gets to “${real.name(stage!)}”, let it be changed there, or give the record a way back.`,
          });
        for (const step of act.also ?? []) {
          const other = step.mayStay ? undefined : whole.acts.get(step.actId);
          if (other && yesOf(other))
            add({
              answer: 'doesNotHold',
              question: 'marked',
              block: 'approval',
              subject: act.actId,
              of: other.actId,
              story: `${real.story(act.entityId, stage)} “${act.label}” also does “${other.label}” on ${real.name(other.entityId)}, and that needs a yes. “${act.label}” has no place to ask for it, and nothing says that it has to be given there first.`,
              cure: `Take the approval off “${other.label}”, or let “${act.label}” need the yes itself.`,
            });
        }
        for (const { need, step, other, value } of each(
          act,
          null,
          real.writtenNeeds(act),
        )) {
          const boxes = each(
            act,
            need,
            real.unmarked(asItStood(other), {
              ...need,
              want: { kind: 'filled', value },
            }),
          );
          if (boxes.length)
            add({
              answer: 'doesNotHold',
              question: 'marked',
              block: need.block,
              subject: act.actId,
              of: value,
              story: `${real.story(act.entityId, stage)} “${act.label}” writes “${step.today ? 'the day it is' : real.name(String(step.to ?? step.copies))}” for “${real.name(step.sets!)}” on ${real.name(other.entityId)}. Then ${need.says}, and it does not while “${real.name(value)}” is empty there. “${act.label}” does not ask for it.`,
              cure: `Let “${act.label}” write another value, or fill in “${real.name(value)}” as well.`,
            });
        }
        for (const { by, value, why } of each(
          act,
          null,
          real.withoutPrograms(act),
        ))
          add({
            answer: 'doesNotHold',
            question: 'where',
            block: 'own code',
            subject: act.actId,
            of: value,
            story: `Only “${by}” fills in “${real.name(value)}”. When it breaks and the owner takes it off, “${act.label}” needs that value, ${why}: nothing can be saved, with the program or without it.`,
            cure: `Show “${real.name(value)}” on the form, or make it no must.`,
          });
        for (const { by, label, why } of each(
          act,
          null,
          real.yesWithoutWay(act),
        ))
          add({
            answer: 'doesNotHold',
            question: 'what',
            block: 'own code',
            subject: act.actId,
            of: by,
            story: `“${by}” may ask for “${label}” when somebody presses “${act.label}”. ${why} The whole press is refused then.`,
            cure: 'Take that step off the rule, or let the other record get there.',
          });
      }
      if (!primary.length && !real.possible.get(act.actId)?.has(stage)) {
        if (!stands) {
          follow(act);
          continue;
        }
        for (const { need, said } of stopsOf(now))
          later.push({ act, stage, said, need });
      }
    }
  }
  // What only the second round stops: a ring, or the consequence of a fault.
  const faulty = new Set(findings.map(({ subject }) => subject));
  /** The acts that would bring a record to where another waits for it. */
  const behind = (one: (typeof later)[number]) => {
    const entities = new Set(
      (one.said.waitsFor ?? []).map(({ entityId }) => entityId),
    );
    return {
      waiting: later.filter((other) => entities.has(other.act.entityId)),
      fault: [...whole.acts.values()].some(
        (act) => entities.has(act.entityId) && faulty.has(act.actId),
      ),
    };
  };
  for (const one of later) {
    const reach = new Set([one]);
    let fault = false;
    let ring: (typeof later)[number] | undefined;
    for (const at of reach) {
      const { waiting, fault: found } = behind(at);
      fault ||= found;
      for (const other of waiting) {
        if (other === one) ring ??= at;
        reach.add(other);
      }
    }
    if (!ring && fault) {
      follow(one.act);
      continue;
    }
    if (!ring && [...reach].slice(1).some((r) => r !== one)) {
      follow(one.act);
      continue;
    }
    const partner = ring && ring !== one ? ring : undefined;
    add({
      answer: 'doesNotHold',
      question: 'order',
      block: one.need?.block ?? one.act.block,
      subject: one.act.actId,
      story: `${real.story(one.act.entityId, one.stage)} “${one.act.label}”: ${one.need ? `${one.need.says}. ` : ''}${one.said.why}${partner ? ` That waits in its turn: “${partner.act.label}” on ${real.name(partner.act.entityId)}: ${partner.need?.says ?? partner.said.why}.` : ' It waits for itself.'}`,
      cure: one.need?.cure ?? 'Change one of the two.',
    });
  }

  if (absent.size)
    hint(
      company?.name ?? '',
      `In ${company?.name ?? 'one company'} nobody holds the rights for ${[...absent].map((one) => `“${one}”`).join(', ')}. In another company somebody does.`,
      'Give somebody there a role with these rights, if that work is done there too.',
    );
  for (const act of [...free.unsure.values(), ...real.unsure.values()])
    add({
      answer: 'notKnown',
      question: 'open',
      block: 'the check',
      subject: act.actId,
      story: `“${act.label}”: its conditions have more cases together than are followed.`,
      cure: 'Ask for fewer values in its checks.',
    });

  // The whole: every stage is reached, and has a way on.
  for (const [entityId, { states }] of whole.stages) {
    const acts = whole.of.get(entityId) ?? [];
    for (const { stateId, label, end } of states) {
      asked += 1;
      const engines = acts.some(
        (act) => act.by.kind === 'step' && act.to === stateId,
      );
      if (engines && !real.at(entityId).has(stateId)) {
        continue; // an engine's stage that no part of this design uses
      }
      const structurally =
        free.at(entityId).has(stateId) ||
        [...whole.acts.values()].some((act) =>
          act.also?.some((s) => whole.acts.get(s.actId)?.to === stateId),
        );
      if (!structurally) {
        add({
          answer: 'doesNotHold',
          question: 'whole',
          block: 'stage',
          entityId,
          subject: stateId,
          story: `Nothing ever brings a ${real.name(entityId)} to “${label}”.`,
          cure: `Add an action that leads to “${label}”, or take the stage off.`,
        });
        continue;
      }
      if (!real.at(entityId).has(stateId)) continue; // follows from a fault
      const on = acts.filter((act) => act.to && act.from?.includes(stateId));
      if (!on.length && !end) {
        add({
          answer: 'doesNotHold',
          question: 'whole',
          block: 'stage',
          entityId,
          subject: stateId,
          story: `${real.story(entityId, stateId)} “${label}” is no end, and no action leads on from it.`,
          cure: `Add an action that leads on from “${label}”, or say that the work ends there.`,
        });
        continue;
      }
    }
  }
  for (const wait of waitsFound(design)) {
    add({
      answer: 'doesNotHold',
      question: 'order',
      block: 'waits for each other',
      subject: wait.subject,
      story: wait.rule,
      cure: 'Change one of the two.',
    });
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
  return {
    verdict: bad ? 'doesNotHold' : findings.length ? 'notKnown' : 'holds',
    findings,
    waiting: new Map(
      [...follows].map(([id, labels]) => [id, [...new Set(labels)]]),
    ),
    asked,
    takes,
    hints: [...hints.values()],
    because,
    types: verdictsOf(design, whole, findings, new Set(follows.keys())),
    can: [...real.possible].map(([actId, stages]) => {
      const act = whole.acts.get(actId)!;
      return {
        act,
        stages: [...stages],
        by: (rights.whoDoes(act) ?? []).map(({ name }) => name),
        with: new Map(
          real.together(act).length
            ? [...stages].flatMap((stage) => {
                const said = real.ask(act, stage, real.together(act));
                return said.can !== 'tooMany' && said.example
                  ? [[stage, said.example] as const]
                  : [];
              })
            : [],
        ),
      };
    }),
  };
}

/** What an act waits for in a set-up that is right. */
const WAITS: ReadonlySet<Want['kind']> = new Set([
  ...(['stage', 'some', 'answer', 'line', 'none', 'yes', 'settled'] as const),
  'limit',
  'changed',
]);
/** The same rule, whatever its message says. */
const sameRule = (
  one: Extract<Want, { kind: 'holds' }>,
  other: Want,
): boolean =>
  other.kind === 'holds' &&
  JSON.stringify(one.predicate) === JSON.stringify(other.predicate);
const valueOf = (want: Want): string => ('value' in want ? want.value : '');
/**
 * The answer for each record type by itself. It holds only when nothing it
 * touches is “not known”: what its own acts look at, do or make elsewhere.
 */
function verdictsOf(
  design: unknown,
  whole: Whole,
  findings: readonly Finding[],
  waits: ReadonlySet<string>,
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
    for (const step of act.also ?? []) {
      const other = whole.acts.get(step.actId)?.entityId;
      if (other) mine.add(other);
    }
    for (const { entityId } of act.alsoMakes ?? []) mine.add(entityId);
    for (const { want, where } of act.needs) {
      if (where.at !== 'own') {
        const relation = relations.get(where.relationId.split(' ')[0]!);
        if (relation)
          mine.add(
            target(
              where.at === 'linked'
                ? relation.targetEntity
                : relation.sourceEntity,
            ),
          );
      }
      if (want.kind === 'holds')
        for (const operand of operandsOf(want.predicate))
          if (operand.kind === 'path') {
            const other = of.get(String(operand.fieldId));
            if (other) mine.add(other);
          }
    }
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const [id, others] of touches)
      if (
        said.get(id) === 'holds' &&
        [...others].some((one) => said.get(one) === 'notKnown')
      ) {
        said.set(id, 'notKnown');
        grew = true;
      }
  }
  return said;
}

/** Every fault once, whatever its story says now. */
const keyOf = ({ answer, question, block, subject, of }: Finding) =>
  [answer, question, block, subject, of ?? ''].join('|');
/**
 * What one change brings, and what it cures: a design that was not good before
 * is never refused for that when somebody changes something else. A change may
 * be of the design or of the people (somebody leaves, a role is taken away).
 */
export function configChange(
  before: ConfigReport,
  after: ConfigReport,
): { readonly brings: readonly Finding[]; readonly cures: readonly Finding[] } {
  const less = (one: ConfigReport, other: ConfigReport) => {
    const known = new Set(other.findings.map(keyOf));
    return one.findings.filter((finding) => !known.has(keyOf(finding)));
  };
  return { brings: less(after, before), cures: less(before, after) };
}
