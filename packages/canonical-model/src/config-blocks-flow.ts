/**
 * SAY-FLOW: a button that makes a record from another one (`documentGenerations`,
 * `target.kind: 'create'`), as it works today: what it asks beside the values it
 * copies, which stand with the button itself (`button`, `config-blocks.ts`).
 * Every need stands in the code of the engine; the place is beside it. `E` is
 * `packages/postgres-provider/src/docgen-capability-executor.ts`, `C` is
 * `docgen-copied-lines.ts`, `L` is `docgen-per-linked.ts`, beside it.
 *
 * What is stated was pressed on PostgreSQL (`config-flow.proof.ts`). What was not
 * is “not known”, by its own name.
 */
import { keptTo } from './config-blocks-bills.js';
import {
  alwaysFilled,
  filledOnEach,
  filledWhileThere,
  hintsForChecks,
  makerOf,
  readForChecks,
} from './config-blocks-checks.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Act,
  type Makes,
  type Nature,
  type Need,
  type Statement,
  type Value,
  type Want,
  type Where,
} from './config-contract.js';
import { TAXED_BY } from './document-tax-schema.js';
import {
  alwaysAgree,
  lineMoveProblem,
  type LineMoveDeclaration,
} from './line-move.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { mustBeGiven } from './older-may-lack.js';
import {
  boundTakeBacks,
  takeBackProblem,
  type TakeBackDeclaration,
} from './press-undo.js';
import { active, rows, target, type Json } from './record-fact.js';
import { workflowRestsBecause } from './workflow-rests.js';

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const fieldOf = (design: unknown, id: unknown) =>
  live(design, 'fields').find(({ fieldId }) => fieldId === id);
const linkOf = (design: unknown, id: unknown) =>
  live(design, 'relations').find(({ relationId }) => relationId === id);
const labelOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const nameOf = (design: unknown, id: unknown) =>
  `“${String(
    fieldOf(design, id)?.label ??
      labelOf(design, target(linkOf(design, id)?.targetEntity)),
  )}”`;
/** The type a link stands on: of a list, its lines. */
const from = (design: unknown, relationId: unknown) =>
  target(linkOf(design, relationId)?.sourceEntity);
const isMust = (design: unknown, id: unknown) =>
  fieldOf(design, id)?.presence === 'required' ||
  linkOf(design, id)?.required === true;
/** CHANGE-MUST: the same of a new record, where older ones may lack it. */
const isAsked = (design: unknown, id: unknown) =>
  mustBeGiven(fieldOf(design, id) ?? linkOf(design, id));
const ids = (value: unknown) => (value as readonly string[] | undefined) ?? [];

/** What the engine says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const MUST = 'MODULE_REQUIRED_FIELD_MISSING';
/** `requireAmountAsApproved`, `movesByAmount`: opened, and not pressed. Of steps in
 * an order it is what their conditions read. */
const amountOfYes = (design: unknown, entityId: string) =>
  live(design, 'stateMachines')
    .filter((machine) => target(machine.entity) === entityId)
    .flatMap((machine) => rows(machine, 'transitions'))
    .some(
      ({ approval }) =>
        (approval as Json | undefined)?.amount !== undefined ||
        rows((approval as Json | undefined)?.inOrder, 'steps').some(
          ({ when }) => when !== undefined,
        ),
    );

/** Every list a button copies, its first one first. */
const listsOf = (goal: Json): readonly Json[] => [
  ...(goal.lines ? [goal.lines as Json] : []),
  ...rows(goal, 'moreLines'),
];
/** The number of a new line is the engine's. */
const numbersOf = (design: unknown, entityId: string) =>
  live(design, 'fields')
    .filter(
      (one) =>
        target(one.entity) === entityId &&
        String(one.fieldId).endsWith('_line_number'),
    )
    .map((one) => ({ to: String(one.fieldId) }));
const pairOf = ({ from, to }: Json) => ({ from: String(from), to: String(to) });
type Put = Pick<Makes, 'copies' | 'gives'>;
/** What goes into a new record. An answer that becomes another one is no copy:
 * it is put in, and which one is not followed. Where it may be empty, and a check
 * of the new record reads it, what goes in is not stated at all. */
const putInto = (
  design: unknown,
  pairs: readonly Json[],
  ...gives: readonly { readonly to: string }[]
): Put => {
  const became = pairs.filter(({ options }) => options !== undefined);
  const loose = became.filter(
    ({ from, to }) => !isMust(design, from) && !isAsked(design, to),
  );
  const rules = JSON.stringify(live(design, 'formulaRules'));
  return loose.some(({ to }) => rules.includes(`"${String(to)}"`))
    ? {}
    : {
        copies: pairs.filter((one) => !became.includes(one)).map(pairOf),
        gives: [
          ...became
            .filter((one) => !loose.includes(one))
            .map(({ to }) => ({ to: String(to) })),
          ...gives,
        ],
      };
};

export interface StatedMake {
  readonly needs: readonly Need[];
  /** Rights it takes beside its own, of the engine behind it. */
  readonly inside: readonly string[];
  /** Types of which whoever presses it has to see one. */
  readonly sees: readonly string[];
  /** What goes into the new record, and into the lines of its first list. */
  readonly record: Put;
  readonly line: Put;
  readonly alsoMakes: readonly Makes[];
  /** What it leaves out without refusing anything. */
  readonly tells?: Act['tells'];
  /** The same button once more, where it makes a record that it need not make:
   * an act of its own, with what that takes beside the first one's. */
  readonly apart?: {
    readonly label: string;
    readonly needs: readonly Need[];
    readonly inside: readonly string[];
    readonly sees: readonly string[];
    readonly alsoMakes: readonly Makes[];
  };
}

/** What a button asks beside its own copies, that makes a record, undoes what a
 * press made, moves lines, or gathers what is billed; null: it is another kind. */
export function statedMake(design: unknown, button: Json): StatedMake | null {
  const goal = button.target as Json;
  if (goal.kind === 'takeBack') return statedUndo(design, button);
  if (goal.kind === 'moveLines') return statedLineMove(design, button);
  if (goal.kind === 'collect') return statedCollect(design, button);
  if (goal.kind !== 'create') return null;
  const label = `“${String(button.label)}”`;
  const source = String(button.sourceEntityId);
  const needs: Need[] = [];
  const ask = (
    says: string,
    want: Want,
    cure: string,
    where: Where = OWN,
    refusal = SAID,
  ) =>
    needs.push({
      ...{ block: 'made record', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  const keeps = (says: string, cure: string) =>
    ask(says, { kind: 'limit', values: [] }, cure);
  const open = (says: string, why: string) =>
    ask(says, { kind: 'open', why }, 'Let the engine state it.');
  const there = filledWhileThere(button);

  if (amountOfYes(design, source))
    open(
      `the amount of the ${labelOf(design, source)} has to be the one that somebody said yes to`,
      'What becomes of it when it changes afterwards was not pressed.',
    );
  // E, `becomes`, `NO_PARTNER`: an answer that came later has none beside it.
  const answers = (pairs: readonly Json[], where?: Where) => {
    for (const one of pairs.filter(({ options }) => options !== undefined)) {
      const known = rows(one, 'options').map((pair) => String(pair.from));
      const all = rows(fieldOf(design, one.from)?.fieldType, 'options')
        .filter(active)
        .map(({ optionId }) => String(optionId));
      if (all.some((id) => !known.includes(id)))
        ask(
          `${nameOf(design, one.from)} may not hold an answer that ${label} has no partner for`,
          keptTo(design, [String(one.from)], {
            kind: 'limit',
            values: [String(one.from)],
          }),
          `Say what each answer of ${nameOf(design, one.from)} becomes on the new record.`,
          where,
        );
    }
  };
  const each = goal.perLinked as Json | undefined;
  const line = goal.perLine as Json | undefined;
  answers(
    rows(goal, 'header'),
    each || line
      ? {
          at: 'here',
          relationId: String((each ?? line)!.relationId),
          none: 'meets',
        }
      : OWN,
  );

  // E, “nothing new to raise on this record”.
  if (line) {
    ask(
      `${label} needs at least one line, and makes one for each`,
      { kind: 'some' },
      'Let lines be added while the button is there.',
      { at: 'here', relationId: String(line.relationId) },
    );
    keeps(
      `${label} makes one of each line once`,
      'Add a line, or archive what was made of one.',
    );
  }

  const lists = listsOf(goal);
  const alsoMakes: Makes[] = [];
  for (const [at, list] of lists.entries()) {
    const relationId = String(list.fromRelationId);
    const here = { at: 'here', relationId, none: 'meets' } as const;
    answers(rows(list, 'map'), here);
    // C, `copiedLines`: more is needed than there is; an empty one is nothing.
    const short = list.shortfall as Json | undefined;
    if (short) {
      // E, “no line of this record is short”: of all its lists together.
      if (lists.length === 1)
        ask(
          `${label} needs at least one line`,
          { kind: 'some' },
          'Let lines be added while the button is there.',
          { at: 'here', relationId },
        );
      ask(
        `the lines need a box for ${nameOf(design, short.neededFieldId)}, or no line is ever short`,
        { kind: 'filled', value: String(short.neededFieldId), asked: false },
        `Show ${nameOf(design, short.neededFieldId)} on the lines.`,
        here,
      );
      ask(
        `one line at least needs more ${nameOf(design, short.neededFieldId)} than ${nameOf(design, short.haveFieldId)}`,
        keptTo(
          design,
          [String(short.neededFieldId), String(short.haveFieldId)],
          { kind: 'limit', values: [] },
        ),
        'Type what is needed on a line; an empty box counts as nothing.',
      );
    }
    // The first list stands with the button itself.
    const into = from(design, list.toRelationId);
    if (!at) continue;
    const pairs = rows(list, 'map').map(pairOf);
    for (const { from: one, to } of pairs)
      if (isAsked(design, to))
        ask(
          `${nameOf(design, one)} has to be filled in on every line, because each new ${labelOf(design, into)} needs it`,
          filledOnEach(design, one),
          `Let a check of the company ask for ${nameOf(design, one)} on those lines.`,
          here,
          MUST,
        );
    alsoMakes.push({
      entityId: into,
      ...putInto(
        design,
        rows(list, 'map'),
        ...givenTo(design, list, into),
        ...(short ? [{ to: String(short.toFieldId) }] : []),
      ),
      each: relationId,
    });
  }
  // E, `tooManyLines`.
  if (lists.length)
    keeps(
      `${label} takes over at most 100 lines at once`,
      'Put the rest on another record.',
    );

  // E, “leaves something empty that the new line is made from”: any of them,
  // also one that may stay empty on both sides.
  const own = goal.ownLine as Json | undefined;
  if (own) {
    const pairs = rows(own, 'map').map(pairOf);
    const unit = own.unit as Json | undefined;
    const into = from(design, own.toRelationId);
    const item = unit && String(unit.itemRelationId);
    for (const value of new Set([
      ...pairs.map((one) => one.from),
      ...(item ? [item] : []),
    ]))
      ask(
        `${nameOf(design, value)} has to be filled in, because ${label} makes a line from it`,
        // Empty, the button is not there: then it asks nobody.
        {
          kind: 'filled',
          value,
          ...(there.has(value) ? { asked: false } : {}),
        },
        `Let ${label} be there only while ${nameOf(design, value)} is filled in.`,
      );
    if (unit)
      ask(
        `${nameOf(design, unit.baseUnitFieldId)} of ${nameOf(design, item)} has to be filled in, because the new line is counted in it`,
        { kind: 'filled', value: String(unit.baseUnitFieldId) },
        `Fill in ${nameOf(design, unit.baseUnitFieldId)} there.`,
        { at: 'linked', relationId: item! },
      );
    alsoMakes.push({
      entityId: into,
      copies: pairs,
      gives: [
        ...givenTo(design, own, into),
        ...(unit ? [{ to: String(unit.toFieldId) }] : []),
      ],
    });
  }

  const linked = each ? statedLinked(design, goal, each, label) : undefined;
  return {
    needs: [...needs, ...(linked?.needs ?? [])],
    inside: linked?.inside ?? [],
    ...(linked ? { tells: linked.tells } : {}),
    sees: [
      ...(linked?.sees ?? []),
      // Each new record and line is saved by whoever presses, checks and all.
      ...readForChecks(
        design,
        ...[
          String(goal.entityId),
          ...lists.map((list) => from(design, list.toRelationId)),
          ...(own ? [from(design, own.toRelationId)] : []),
          ...(linked?.alsoMakes ?? []).map(({ entityId }) => entityId),
        ].map((entityId) => makerOf(design, entityId)?.operationId),
      ),
    ],
    record: putInto(design, [
      ...rows(goal, 'header'),
      ...(linked?.header ?? []),
    ]),
    line: putInto(
      design,
      rows(goal.lines, 'map'),
      ...lists
        .slice(0, 1)
        .flatMap(({ shortfall }) =>
          shortfall ? [{ to: String((shortfall as Json).toFieldId) }] : [],
        ),
    ),
    alsoMakes: [...alsoMakes, ...(linked?.alsoMakes ?? [])],
  };
}
const givenTo = (design: unknown, list: Json, into: string) => [
  ...[list.toRelationId, list.backLinkRelationId]
    .filter((to) => typeof to === 'string')
    .map((to) => ({ to })),
  ...numbersOf(design, into),
];

/** L and C, `withCopies`: one for each record that links here. Where that type
 * has a button of its own that makes the same with its lines, it is made as that
 * one makes it, and only where that one could be pressed. */
function statedLinked(
  design: unknown,
  goal: Json,
  each: Json,
  label: string,
): Pick<StatedMake, 'needs' | 'inside' | 'sees' | 'alsoMakes'> & {
  readonly header: readonly Json[];
  readonly tells: NonNullable<Act['tells']>;
} {
  const tells: { says: string; cure: string }[] = [];
  const relationId = String(each.relationId);
  const linked = from(design, relationId);
  const of = labelOf(design, linked);
  const here = { at: 'here', relationId } as const;
  const needs: Need[] = [];
  const ask = (
    says: string,
    want: Want,
    cure: string,
    where: Where = OWN,
    refusal = SAID,
  ) =>
    needs.push({
      ...{ block: 'made record', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  ask(
    `${label} needs at least one ${of} that links here`,
    { kind: 'some' },
    `Let a ${of} be made that links here.`,
    here,
  );
  ask(
    `${label} makes one for each ${of} once, and for at most 50 at a time`,
    { kind: 'limit', values: [] },
    'Archive what was made of one, or make some one by one first.',
  );
  // `ownButton`: those that copy into the table of the first one, with all lists.
  const makers = live(design, 'documentGenerations').filter((one) => {
    const made = one.target as Json;
    return (
      one.sourceEntityId === linked &&
      made.kind === 'create' &&
      made.entityId === goal.entityId &&
      !made.perLine &&
      !made.perLinked &&
      made.lines !== undefined
    );
  });
  const table = (one: Json) =>
    listsOf(one.target as Json).map((list) => String(list.toRelationId));
  const first = makers[0] && table(makers[0])[0];
  const own = makers.filter((one) => table(one).includes(first!));
  const mapped = new Set(rows(goal, 'header').map(({ to }) => String(to)));
  const header = own
    .flatMap((one) => rows(one.target, 'header'))
    .filter(({ to }) => !mapped.has(String(to)) && mapped.add(String(to)));
  for (const { from: one, to } of header.map(pairOf))
    if (isAsked(design, to))
      ask(
        `${nameOf(design, one)} has to be filled in on each ${of}, because the new ${labelOf(design, String(goal.entityId))} needs it`,
        filledOnEach(design, one),
        `Let a check of the company ask for ${nameOf(design, one)} on each ${of}.`,
        { ...here, none: 'meets' },
        MUST,
      );
  for (const one of own) {
    const theirs = `“${String(one.label)}”`;
    const gate = ids(one.gateStateIds);
    const both = ids(each.stateIds).filter((id) => gate.includes(id));
    if (gate.length && !both.length)
      ask(
        `${theirs} of the ${of} makes it with its lines, and has to be there too`,
        {
          kind: 'never',
          why: `${theirs} is not there in any of the stages that ${label} takes.`,
        },
        `Let ${theirs} be there in those stages as well.`,
      );
    else if (gate.length)
      ask(
        `${theirs} of the ${of} makes it with its lines, and has to be there too`,
        { kind: 'stage', stateIds: both, one: true },
        `Let ${theirs} be there in those stages as well.`,
        here,
      );
    if (one.gateWhen)
      ask(
        `${theirs} of each ${of} has to be there by its own condition too`,
        { kind: 'open', why: 'Which of them that leaves out was not pressed.' },
        'Let the engine state it.',
      );
    // C, `NO_LINES`: such a one is left out, and with none left nothing is made.
    const copied = listsOf(one.target as Json).map((list) =>
      String(list.fromRelationId),
    );
    ask(
      `one ${of} at least needs a line to copy, because ${theirs} makes it with its lines`,
      copied.length === 1
        ? { kind: 'line', relationId: copied[0]!, one: true, answers: [] }
        : {
            kind: 'open',
            why: 'A line of any of its lists is enough, and that is not followed.',
          },
      `Add a line to the ${of}.`,
      here,
    );
    tells.push({
      says: `a ${of} without a line to copy is left out, and that is said.`,
      cure: `Add a line to the ${of}.`,
    });
    const loose = listsOf(one.target as Json)
      .flatMap((list) => rows(list, 'map').map(pairOf))
      .find(
        (pair) =>
          isAsked(design, pair.to) &&
          !isMust(design, pair.from) &&
          !alwaysFilled(design, pair.from),
      );
    if (loose)
      ask(
        `${nameOf(design, loose.from)} may be empty on a line of a ${of}, and each new line needs it`,
        { kind: 'open', why: 'Lines of a linked record are not followed.' },
        'Let a check of the company ask for it there.',
        OWN,
        MUST,
      );
  }
  return {
    needs,
    header,
    tells,
    sees: [linked],
    inside: own.map((one) =>
      target(
        live(design, 'operations').find(
          ({ operationId }) => operationId === one.operationId,
        )?.permission,
      ),
    ),
    // What it puts into their lines comes from farther than a statement looks.
    alsoMakes: [...new Set(own.flatMap(table))].map((id) => ({
      entityId: from(design, id),
    })),
  };
}

/** Whoever presses it holds the right of this act too. */
const rightOf = (design: unknown, operationId: unknown) =>
  target(operationOf(design, String(operationId))?.permission);
const machineOf = (design: unknown, entityId: string) =>
  live(design, 'stateMachines').find((one) => target(one.entity) === entityId);
const moveOf = (design: unknown, operationId: unknown) => {
  const move = target(
    (operationOf(design, String(operationId))?.effect as Json | undefined)
      ?.transition,
  );
  return live(design, 'stateMachines')
    .flatMap((machine) => rows(machine, 'transitions'))
    .find(({ transitionId }) => transitionId === move);
};
/** A button that makes nothing, and what it asks. */
const beside = (
  needs: readonly Need[],
  inside: readonly string[],
  sees: readonly string[],
): StatedMake => ({
  ...{ needs, sees, record: {}, line: {}, alsoMakes: [] },
  inside: [...new Set(inside)].filter(Boolean),
});
/** As its owner declared it: without what the compiler writes beside. */
const written = (button: Json, beside: string): Json => ({
  ...button,
  target: Object.fromEntries(
    Object.entries(button.target as Json).filter(([key]) => key !== beside),
  ),
});
const asked = (needs: Need[]) => {
  const ask = (
    says: string,
    want: Want,
    cure: string,
    where: Where = OWN,
    refusal = SAID,
  ) =>
    needs.push({
      ...{ block: 'made record', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  return {
    ask,
    keeps: (says: string, cure: string) =>
      ask(says, { kind: 'limit', values: [] }, cure),
  };
};

/**
 * `packages/postgres-provider/src/press-taken-back.ts`, `told`: it calls off all
 * that one press made, as long as nothing has happened with it, by the actions of
 * those types, and leads the record back. Every state it leads to can be reached
 * by those actions one by one, so nothing new is said of where records stand.
 */
function statedUndo(design: unknown, button: Json): StatedMake {
  const goal = button.target as Json;
  const label = `“${String(button.label)}”`;
  const needs: Need[] = [];
  const { ask, keeps } = asked(needs);
  const declared = written(button, 'made') as unknown as TakeBackDeclaration;
  const problem = takeBackProblem(design, declared);
  if (problem !== null) {
    ask(
      `${label} has to fit what it undoes`,
      { kind: 'never', why: problem },
      'Let what it makes be called off by an action that asks for nothing.',
    );
    return beside(needs, [], []);
  }
  const press = String(goal.pressOperationId);
  const does = `“${String(operationOf(design, press)?.label ?? press)}”`;
  const move = moveOf(design, press);
  // The buttons it presses: itself, or those that are steps of the action.
  const steps = move ? stepsOfMove(mergedSteps(design), move) : [];
  const presses = [press, ...steps.map((step) => String(step.operationId))];
  const linked = live(design, 'documentGenerations').flatMap((one) => {
    const { kind, perLinked, backLinkRelationId, entityId } =
      one.target as Json;
    return presses.includes(String(one.operationId)) &&
      kind === 'create' &&
      one.sourceEntityId === button.sourceEntityId &&
      perLinked === undefined &&
      typeof backLinkRelationId === 'string'
      ? [
          {
            ...{ relationId: backLinkRelationId, entityId: String(entityId) },
            by: String(one.operationId),
          },
        ]
      : [];
  });
  for (const { relationId, entityId, by } of linked)
    ask(
      `${label} needs a ${labelOf(design, entityId)} that ${does} made, and that stands where it began`,
      {
        ...{ kind: 'stage', one: true, madeBy: [by] },
        stateIds: [target(machineOf(design, entityId)?.initialState)],
      },
      `Press ${does} first.`,
      { at: 'here', relationId },
    );
  const back = goal.backOperationId;
  const stage = target(move?.toState);
  if (back !== undefined && stage)
    ask(
      `the record has to stand where ${does} led it`,
      { kind: 'stage', stateIds: [stage] },
      'Bring it back there first.',
    );
  keeps(
    `nothing may have happened with what ${does} made: no change, no link to it, no time on it`,
    'Call those records off on their own pages.',
  );
  keeps(
    `${label} undoes only what ${does} was pressed for by itself, and not as a part of another action`,
    'Undo that action.',
  );
  keeps(`${label} asks why, and that has to be said`, 'Type a reason.');
  const [bound] = boundTakeBacks(design, [declared]);
  const types = (bound!.target as unknown as Json).made as readonly {
    readonly entityId: string;
    readonly callOffOperationIds: readonly string[];
  }[];
  /** Slips of stock wait by themselves, and were not pressed. */
  const slip = types.find(({ callOffOperationIds }) =>
    callOffOperationIds.every(
      (id) => (moveOf(design, id)?.meaning ?? '') !== 'cancels',
    ),
  );
  if (slip)
    ask(
      `a ${labelOf(design, slip.entityId)} is called off by an act that is not marked so`,
      { kind: 'open', why: 'What holds it was not pressed.' },
      'Let the engine state it.',
    );
  return {
    // One that somebody made by hand links here as well.
    tells: [
      {
        says: `it takes back only what ${does} made; what somebody made by hand stays.`,
      },
    ],
    ...beside(
      needs,
      [
        // Nothing happened with one, so it stands where it began: that act alone.
        ...types.map(({ entityId, callOffOperationIds }) => {
          const first = target(machineOf(design, entityId)?.initialState);
          return rightOf(
            design,
            live(design, 'operations').find(
              ({ operationId }) =>
                callOffOperationIds.includes(String(operationId)) &&
                target(moveOf(design, operationId)?.fromState) === first,
            )?.operationId,
          );
        }),
        rightOf(design, back),
      ],
      [
        ...types.map(({ entityId }) => entityId),
        ...readForChecks(
          design,
          ...types.flatMap(({ callOffOperationIds }) => callOffOperationIds),
          ...(back === undefined ? [] : [back]),
        ),
      ],
    ),
  };
}

/** `creation`, `readHeaders` (`lines-moved.ts`): what a new record takes over from
 * the one its lines come from. A name is typed. */
function takenOver(design: unknown, source: string, goal: Json): Makes {
  const title = live(design, 'queries')
    .filter(
      (one) =>
        one.queryType === 'resolve' && target(one.sourceEntity) === source,
    )
    .flatMap((one) => rows(one, 'resolveMatchKeys'))
    .filter(({ authority }) => authority === 'advisory')
    .map(({ field, orderKey }) => ({
      id: target(field),
      at: Number(orderKey),
    }))
    .sort((a, b) => a.at - b.at)[0]?.id;
  /** Read of the record by what its lines work out (`headerDependents`). */
  const lines = new Set(
    live(design, 'relations')
      .filter(
        (one) =>
          one.ownership === 'parentScopedChild' &&
          target(one.targetEntity) === source,
      )
      .map(({ relationId }) => relationId),
  );
  const readOver = (term: unknown): readonly string[] =>
    !term || typeof term !== 'object'
      ? []
      : [
          ...((term as Json).kind === 'path' &&
          lines.has(ids((term as Json).relationIds)[0])
            ? [String((term as Json).fieldId)]
            : []),
          ...Object.values(term).flatMap(readOver),
        ];
  const all = new Set([
    ...alwaysAgree(design, source),
    ...ids(goal.sameIds),
    ...ids(goal.copyIds),
    ...live(design, 'derivedDecimals').flatMap(({ expression }) =>
      readOver(expression),
    ),
    ...live(design, 'fields')
      .filter(
        (one) => target(one.entity) === source && one.presence === 'required',
      )
      .map(({ fieldId }) => String(fieldId)),
    ...live(design, 'relations')
      .filter(
        (one) => target(one.sourceEntity) === source && one.required === true,
      )
      .map(({ relationId }) => String(relationId)),
  ]);
  return {
    entityId: source,
    copies: [...all]
      .filter((id) => id !== title && !isWorked(design, id))
      .map((id) => ({ from: id, to: id })),
    gives: title ? [{ to: title }] : [],
  };
}

/**
 * `packages/postgres-provider/src/lines-moved.ts`, `planMove`: it moves lines that
 * somebody ticks to another record of the type, or into a new one.
 */
function statedLineMove(design: unknown, button: Json): StatedMake {
  const goal = button.target as Json;
  const label = `“${String(button.label)}”`;
  const source = String(button.sourceEntityId);
  const of = labelOf(design, source);
  const needs: Need[] = [];
  const { ask, keeps } = asked(needs);
  const declared = written(
    button,
    'agreeIds',
  ) as unknown as LineMoveDeclaration;
  const problem = lineMoveProblem(design, declared);
  if (problem !== null) {
    ask(
      `${label} has to fit the lines it moves`,
      { kind: 'never', why: problem },
      'Choose its lines and its stages again.',
    );
    return beside(needs, [], []);
  }
  const relationId = String(goal.linesRelationId);
  ask(
    `${label} needs at least one line, and somebody who ticks it`,
    { kind: 'some' },
    'Let lines be added while the button is there.',
    { at: 'here', relationId },
  );
  keeps(
    `${label} moves at most 100 lines at once, with what goes along`,
    'Tick fewer.',
  );
  const alike = [
    ...new Set([...alwaysAgree(design, source), ...ids(goal.sameIds)]),
  ];
  keeps(
    `the other ${of} has to be of the same company, stand in a stage of ${label}${alike.length ? ` and say the same for ${alike.map((id) => nameOf(design, id)).join(' and ')}` : ''}`,
    `Choose another ${of}, or name a new one.`,
  );
  // `structure-guard.ts`, 159 and 217: where lines name lists like their own.
  const tablesOf = [
    relationId,
    ...rows(goal, 'along').map((one) => one.relationId),
  ].map((id) => from(design, id));
  if (
    live(design, 'operations').some(
      ({ structure }) =>
        structure !== undefined &&
        tablesOf.some((table) =>
          JSON.stringify(structure).includes(`"${table}"`),
        ),
    )
  )
    keeps(
      `the other ${of} may not come to contain itself by a line that goes there`,
      `Choose another ${of}, or leave that line.`,
    );
  // “would have more than 3 lines of”: the most that a total of it counts.
  for (const one of live(design, 'rollups'))
    if (
      [
        relationId,
        ...rows(goal, 'along').map((along) => along.relationId),
      ].includes(one.relationId)
    )
      keeps(
        `the other ${of} has at most ${String(one.maximumLines)} ${labelOf(design, from(design, one.relationId))} afterwards, because “${String(one.label)}” counts them`,
        `Choose another ${of}, or name a new one.`,
      );
  // `judged`, `still`: what holds a line, or all of them.
  const tables = [
    relationId,
    ...rows(goal, 'along').map((one) => String(one.relationId)),
  ].map((id) => from(design, id));
  const held = [source, ...tables].some(
    (entityId) =>
      live(design, 'operations').some((op) =>
        [op.lineStock, op.booking, op.timeClock].some(
          (one) =>
            one !== undefined && JSON.stringify(one).includes(`"${entityId}"`),
        ),
      ) ||
      live(design, 'documentGenerations').some(
        (one) =>
          one !== button &&
          one.sourceEntityId === source &&
          (one.target as Json).kind !== 'moveLines' &&
          JSON.stringify(one.target).includes(relationId),
      ),
  );
  if (held)
    ask(
      'a line that something stands on stays: a bill, stock, a booking, a clock',
      { kind: 'open', why: 'Which lines those are was not pressed.' },
      'Let the engine state it.',
    );
  // Into a new one: made by its own form's action (`creation`), in the same press.
  const fresh = makerOf(design, source);
  const more: Need[] = [];
  asked(more).keeps(
    `the new ${of} needs a name`,
    'Type one beside the lines that go there.',
  );
  return {
    ...beside(
      needs,
      // Each line is edited, by whoever may edit one.
      tables.map((entityId) =>
        target(
          live(design, 'operations').find(
            ({ effect }) =>
              (effect as Json).kind === 'updateRecordEffect' &&
              target((effect as Json).entity) === entityId,
          )?.permission,
        ),
      ),
      tables,
    ),
    // `lineMoveProblem` takes none of a type that nobody adds.
    apart: {
      label: `${String(button.label)}, into a new one`,
      needs: more,
      inside: [target(fresh?.permission)],
      sees: readForChecks(design, fresh?.operationId),
      alsoMakes: [takenOver(design, source, goal)],
    },
  };
}

/** What of a record type a button gathers by, as it was pressed. */
const GATHERED = [
  ...['entityId', 'counterpartyRelationId', 'currency', 'billableStateIds'],
  ...['earnedFieldId', 'quantity', 'price', 'copy', 'words'],
];
/** Something of the program works it out, so no box asks for it. */
const isWorked = (design: unknown, id: string) =>
  [
    'derivedDecimals',
    'derivedTotals',
    'rollups',
    'calculatedDisplayFields',
  ].some((section) =>
    live(design, section).some(({ fieldId }) => fieldId === id),
  );

/**
 * `packages/postgres-provider/src/docgen-collect.ts`, `executeCollect`, read and
 * not changed: a draft bill gathers the records of its customer, in its currency
 * and days, each once. Which records those are hangs on what other records say,
 * and no statement can ask that: it stays “not known”, and what the bill itself
 * has to say, and what stops the whole press, is stated.
 */
function statedCollect(design: unknown, button: Json): StatedMake {
  const goal = button.target as Json;
  const label = `“${String(button.label)}”`;
  const paper = String(button.sourceEntityId);
  const needs: Need[] = [];
  const sees: string[] = [];
  const { ask, keeps } = asked(needs);
  const open = (says: string, why: string) =>
    ask(says, { kind: 'open', why }, 'Let the engine state it.');
  const item = live(design, 'openItems').find(
    ({ entityId }) => entityId === paper,
  );
  if (!item) {
    ask(
      `${label} fills a bill`,
      { kind: 'never', why: `A ${labelOf(design, paper)} is no bill.` },
      'Put the button on a bill.',
    );
    return beside(needs, [], []);
  }
  const draft = String((item.states as Json).draft);
  // “only fills a draft invoice”.
  ask(
    `${label} fills a ${labelOf(design, paper)} only while it is a draft`,
    { kind: 'stage', stateIds: [draft] },
    'Make a new one.',
  );
  // “Choose the customer and currency of this invoice first”, “Set the period”.
  const there = filledWhileThere(button);
  const [first, last] = [goal.periodFromFieldId, goal.periodToFieldId].map(
    String,
  ) as [string, string];
  for (const value of [
    ...[String(item.counterpartyRelationId), String(item.currencyFieldId)],
    ...[first, last],
  ])
    ask(
      `${nameOf(design, value)} has to be filled in, because ${label} gathers by it`,
      { kind: 'filled', value, ...(there.has(value) ? { asked: false } : {}) },
      `Let ${label} be there only while ${nameOf(design, value)} is filled in.`,
    );
  ask(
    `${nameOf(design, first)} may not be after ${nameOf(design, last)}`,
    keptTo(design, [first, last], { kind: 'limit', values: [first, last] }),
    'Type a first day on or before the last one.',
  );
  keeps(`${label} gathers at most 200 records at once`, 'Take fewer days.');
  if (item.dueTerms !== undefined)
    open(
      `the days to pay have to be known for all that ${label} gathers`,
      'What a customer or an order says of them was not pressed.',
    );
  if (
    live(design, 'documentTaxes').some((one) =>
      [one.openItemEntityId, one.entityId].includes(paper),
    )
  )
    open(
      `each line that ${label} makes needs a tax that is set`,
      'What is set for it was not pressed.',
    );
  const says = live(design, 'openItemPostings').find(
    (one) => one.openItemEntityId === paper,
  )?.counterRole as Json | undefined;
  if (says?.lineRoleFieldId ?? says?.lineAccountFieldId)
    open(
      `each line that ${label} makes has to say what it is booked as`,
      'What the button says of it was not pressed.',
    );
  for (const one of rows(goal, 'sources')) {
    const type = String(one.entityId);
    const of = labelOf(design, type);
    const due = nameOf(design, one.earnedFieldId);
    open(
      `${label} needs a ${of} of the same customer, in the same currency, with a ${due.slice(1, -1)} in those days, and on no bill yet`,
      `Which records those are is not followed. A ${of} without one of them is left out, and that is said.`,
    );
    if (amountOfYes(design, type))
      open(
        `the amount of each ${of} has to be the one that somebody said yes to`,
        'What becomes of it when it changes afterwards was not pressed.',
      );
    const quantity = one.quantity as Json;
    const price = one.price as Json;
    const part =
      // What stands there at all; to ask for it is not to read it.
      Reflect.ownKeys(one)
        .map(String)
        .find((key) => !GATHERED.includes(key)) ??
      (quantity.kind === 'field' ? undefined : 'quantity') ??
      (price.kind === 'field' ? undefined : 'price');
    if (part) {
      open(
        `${label} asks for more of a ${of} (“${part}”)`,
        'What it needs for that was not pressed.',
      );
      continue;
    }
    // `priceOf`: one of them empty, and nothing is gathered at all.
    for (const value of [quantity.fieldId, price.fieldId].map(String)) {
      if (noBox(design, type, value) && !isWorked(design, value))
        open(
          `each ${of} needs a ${nameOf(design, value)}, or ${label} refuses them all`,
          'A form leaves it out, and who else fills it in is not followed.',
        );
      else if (!isMust(design, value) && !alwaysFilled(design, value))
        ask(
          `a ${of} without a ${nameOf(design, value)} stops ${label} for all of them`,
          keptTo(design, [value], { kind: 'limit', values: [] }),
          `Let a check of the company ask for ${nameOf(design, value)} on each ${of}.`,
        );
    }
    ask(
      `no ${of} may come to less than nothing`,
      keptTo(design, [quantity.fieldId, price.fieldId].map(String), {
        kind: 'limit',
        values: [],
      }),
      'What is given back is credited.',
    );
    for (const { from: id, to } of rows(one, 'copy').map(pairOf))
      if (
        isAsked(design, to) &&
        !isMust(design, id) &&
        !alwaysFilled(design, id)
      )
        open(
          `${nameOf(design, id)} has to be filled in on each ${of}, because the line of the bill needs it`,
          'It stands on another record, and was not pressed.',
        );
    const words = one.words as Json | undefined;
    const chosen = (words?.link as Json | undefined)?.relationId;
    const itself = words?.ownFieldId;
    if (words && isAsked(design, words.toFieldId)) {
      // `readableWords`: a line says only what whoever presses may read.
      if (itself !== undefined) sees.push(type);
      if (chosen !== undefined)
        sees.push(target(linkOf(design, chosen)?.targetEntity));
      keeps(
        `each ${of} has to have words for the line of the bill`,
        `Fill in what a ${of} is called.`,
      );
    }
  }
  const lines = (item.lines as Json | undefined)?.relationId;
  return {
    // On one that is no draft it is refused before anything else is asked.
    ...beside(
      needs.map((need) =>
        need.want.kind === 'stage' ? need : { ...need, whileIn: [draft] },
      ),
      ...([[], sees] as const),
    ),
    // What it puts into them hangs on other records.
    alsoMakes: lines ? [{ entityId: from(design, lines) }] : [],
  };
}

/** What it gathered asks of the acts around it, and what its bill does. */
function afterCollect(
  design: unknown,
  button: Json,
): NonNullable<Statement['needs']>[number][] {
  const paper = String(button.sourceEntityId);
  const label = `“${String(button.label)}”`;
  const issue = live(design, 'openItems').find(
    ({ entityId }) => entityId === paper,
  )?.issue as Json | undefined;
  const about = (
    actId: unknown,
    refusal: string,
    says: string,
    cure: string,
    want: Want = { kind: 'limit', values: [] },
  ) => ({
    actId: String(actId),
    need: {
      ...{ block: 'made record', says, cure, refusal, where: OWN, want },
      otherwise: 'refuse',
    } satisfies Need,
  });
  return [
    // `suppliedLineRefusal`.
    ...(issue
      ? [
          about(
            issue.operationId,
            SAID,
            `what ${label} put on it has to be as it was then`,
            `Press ${label} once more; it takes a line off or writes it again.`,
          ),
        ]
      : []),
    // `requireCollectedUnchanged`: on an issued bill it stays as it is.
    ...rows(button.target, 'sources').flatMap((one) => {
      const type = String(one.entityId);
      const billable = ids(one.billableStateIds);
      return live(design, 'operations').flatMap((op) => {
        const effect = op.effect as Json;
        const move = moveOf(design, op.operationId);
        const leaves =
          effect.kind === 'transitionStateEffect' &&
          billable.includes(target(move?.fromState)) &&
          !billable.includes(target(move?.toState));
        return (['updateRecordEffect', 'archiveRecordEffect'].includes(
          String(effect.kind),
        ) &&
          target(effect.entity) === type) ||
          leaves
          ? [
              about(
                op.operationId,
                'DOCGEN_LINE_INVOICED',
                `a ${labelOf(design, type)} on an issued ${labelOf(design, paper)} keeps what it was billed by`,
                `Make the ${labelOf(design, paper)} void first, or credit it.`,
              ),
            ]
          : [];
      });
    }),
  ];
}

const MAKES: Nature = {
  ...{ money: true, stock: true, givesRight: true },
  changed: {
    by: ['declareDocumentGeneration'],
    but: 'what it copies and where to',
  },
  takenOff: { none: 'No change takes a button off a live design.' },
};
const LIST = `fromRelationId toRelationId backLinkRelationId
  map(from to options(from)) shortfall(neededFieldId haveFieldId toFieldId)`;
/** The act itself stands with the other buttons (`button`), as `statedMake` gives
 * it; here is what of a design it reads. */
registerConfigBlock({
  block: 'made record',
  nature: MAKES,
  reads: {
    documentGenerations: `operationId label lifecycle sourceEntityId gateStateIds
      gateWhen(facts(kind=choice|field|link|yes field link is=empty|filled))
      target:create(entityId header(from to options(from)) lines(${LIST})
        moreLines(${LIST}) perLine(relationId) perLinked(relationId stateIds)
        ownLine(toRelationId map(from to)
          unit(toFieldId itemRelationId baseUnitFieldId)))
      target:takeBack(pressOperationId backOperationId)
      target:collect(periodFromFieldId periodToFieldId
        sources(entityId earnedFieldId billableStateIds quantity:field(fieldId)
          price:field(fieldId) copy(from to)
          words(toFieldId ownFieldId link(relationId))))
      target:moveLines(linesRelationId along(relationId byRelationId)
        sameIds copyIds)`,
    operations: 'operationId label lifecycle permission@ref',
    stateMachines: `entity@ref lifecycle initialState@ref
      transitions(transitionId approval(amount inOrder(steps(when)))
        meaning=cancels toState@ref fromState@ref)`,
    formulaRules:
      'lifecycle boundOperationIds predicate@condition effect=refuse',
    queries: `queryType tier readModel sourceEntity@ref lifecycle
      legalEntityScope resolveMatchKeys(authority field@ref orderKey)`,
    rollups: 'fieldId lifecycle relationId label maximumLines',
    derivedTotals: 'fieldId lifecycle expression@expression',
    derivedDecimals: 'fieldId lifecycle expression@expression',
  },
  quiet: {
    'which answer it becomes is not followed; that it has one is': {
      documentGenerations: `target:create(header(options(to))
        lines(map(options(to))) moreLines(map(options(to))))`,
    },
    'how it finds what it gathers: that is said to be not known': {
      documentGenerations: `target:collect(sources(counterpartyRelationId
        currency(fieldId code)))`,
    },
    'what the line of the bill says; whether it has to is asked': {
      documentGenerations: `target:collect(sources(words(
        link(nameFieldId codeFieldId))))`,
    },
    'the other lines are left where they are, and it says how many': {
      documentGenerations: `target:create(lines(only(fieldId optionIds))
        moreLines(only(fieldId optionIds)))`,
    },
  },
  open: {
    ...Object.fromEntries(
      Object.entries({
        'quantity:duration': 'engine: how long something took, as its number',
        'price:linked': 'engine: a price that stands on another record',
        'price:calculated': 'engine: a price that a formula or a table gives',
        role: 'engine: which kind of income a gathered line is',
        [TAXED_BY]: 'engine: the tax that is set for a gathered line',
      }).map(([key, why]) => [
        `documentGenerations.target:collect.sources.${key}`,
        why,
      ]),
    ),
    // Written by the compiler from what is read here.
    'documentGenerations.target:takeBack.made': 'what the compiler works out',
    'documentGenerations.target:moveLines.agreeIds':
      'what the compiler works out',
    'documentGenerations.target:create.lines.unit':
      'engine: lines of a type of ours, counted in the unit of their ware',
    'documentGenerations.target:create.moreLines.unit':
      'engine: lines of a type of ours, counted in the unit of their ware',
  },
  states: (design): Statement => ({
    needs: live(design, 'documentGenerations').flatMap((button) =>
      (button.target as Json).kind === 'collect'
        ? afterCollect(design, button)
        : [],
    ),
  }),
});
/** Who reads what a check of the company looks at. Whoever makes a record, or does
 * an action, holds the right with the act itself (`record`, `stage`, `button`). */
registerConfigBlock({
  block: 'read by a check',
  nature: {
    ...{ money: false, stock: false, givesRight: false },
    changed: { none: 'No change alters a check of a live design.' },
    takenOff: { none: 'No change takes a check off a live design.' },
  },
  reads: {
    formulaRules: 'boundOperationIds predicate@condition lifecycle',
    relations: 'relationId sourceEntity@ref targetEntity@ref lifecycle',
    queries:
      'queryType tier readModel sourceEntity@ref lifecycle legalEntityScope',
    operations: `operationId lifecycle effect:createRecordEffect(entity@ref)
      effect:updateRecordEffect(entity@ref) effect:transitionStateEffect`,
    entities: 'entityId label lifecycle',
    rollups: 'fieldId lifecycle relationId',
    derivedTotals: 'fieldId lifecycle expression@expression',
  },
  states: (design): Statement => ({ needs: hintsForChecks(design) }),
});

// --------------------------------------------------------------- workflows

/** “New Probe”, “Cool”: as people know the act. */
const actName = (design: unknown, op: Json) => {
  const effect = op.effect as Json;
  const move = live(design, 'stateMachines')
    .flatMap((machine) => rows(machine, 'transitions'))
    .find(({ transitionId }) => transitionId === target(effect.transition));
  return `“${String(
    move?.label ??
      op.label ??
      (effect.kind === 'createRecordEffect'
        ? `New ${labelOf(design, target(effect.entity))}`
        : op.operationId),
  )}”`;
};
const operationOf = (design: unknown, id: string) =>
  live(design, 'operations').find(({ operationId }) => operationId === id);
const permissionOf = (design: unknown, queryId: unknown) =>
  target(
    live(design, 'queries').find((one) => one.queryId === queryId)?.permission,
  );

/** Whether a yes to what a workflow proposes is taken at all: never in a store
 * where people sign in (0394, `staff_store_mode`), and no page opens it. */
export const ANSWERS_OPEN = Object.freeze({
  id: 'workflowAnswersOpen',
  label: 'taking answers to what a workflow asks',
  is: 'setUp',
}) satisfies Value;

interface Trigger {
  readonly kind: string;
  readonly recordTypeId?: string;
  readonly toStateId?: string;
  readonly fromStateId?: string;
  readonly fieldId?: string;
  readonly fieldContract?: Json;
  readonly offset?: Json;
  readonly each?: Json;
}
const triggerOf = (one: Json): Trigger =>
  typeof one.trigger === 'string'
    ? { kind: one.trigger }
    : (one.trigger as unknown as Trigger);
/** The record type whose records start it. */
const startsOn = ({ kind, recordTypeId, each }: Trigger) =>
  kind === 'clock'
    ? (each?.recordTypeId as string | undefined)
    : kind === 'mail'
      ? undefined
      : recordTypeId;

/** `WORKFLOW_LOST_ITS_GROUND`: why nothing can start it any more, or null. */
function lostGround(design: unknown, trigger: Trigger): string | null {
  const type = startsOn(trigger);
  if (type === undefined) return null;
  if (!live(design, 'entities').some(({ entityId }) => entityId === type))
    return 'The record type that starts it is not there any more.';
  const { toStateId, fromStateId, fieldId } = trigger;
  if (toStateId !== undefined) {
    const moves = live(design, 'stateMachines')
      .filter((machine) => target(machine.entity) === type)
      .flatMap((machine) => rows(machine, 'transitions'));
    if (
      !moves.some(
        (move) =>
          target(move.toState) === toStateId &&
          (fromStateId === undefined || target(move.fromState) === fromStateId),
      )
    )
      return `No action brings a ${labelOf(design, type)} to the stage that starts it.`;
  }
  if (fieldId !== undefined && !fieldOf(design, fieldId))
    return 'The box that starts it is not there any more.';
  return null;
}
/** Whether nobody and nothing can put a value there: no form shows it. */
const noBox = (design: unknown, type: string, fieldId: string) => {
  const reads = new Set(
    live(design, 'queries')
      .filter(({ sourceEntity }) => target(sourceEntity) === type)
      .map(({ queryId }) => queryId),
  );
  return live(design, 'surfaces').some(
    ({ form, dataSource }) =>
      form !== undefined &&
      reads.has(target(dataSource)) &&
      ids((form as Json).omit).includes(fieldId),
  );
};

/**
 * What a workflow asks, as far as a design says it: what starts it, what it may
 * do by itself, and what of an act it puts before a person. What it asks when it
 * starts is asked of the record that starts it (`Runs.needs`); one that a clock or
 * an email starts has none, so an act of its own stands for that, and so does one
 * for each yes that it asks for. The workflow may state its fields and waits.
 * The values and the path its code takes on each run remain unknown.
 *
 * `G` is `packages/postgres-provider/src/workflow-gateway.ts`, `R` is
 * `packages/canonical-model/src/workflow-rests.ts`.
 */
function statedWorkflow(
  design: unknown,
  one: Json,
): Pick<Statement, 'acts' | 'values' | 'open'> & {
  readonly starts: readonly Need[];
} {
  const workflowId = String(one.workflowId);
  const thing = `workflow ${workflowId}`;
  const trigger = triggerOf(one);
  const type = startsOn(trigger);
  const grants = one.grants as Json;
  const declared = grants.states !== undefined;
  const calendarWait = rows(grants.states, 'waits').some(
    (wait) => wait.for === 'day' || wait.untilDay === true,
  );
  const does = ids(grants.operations);
  /** Workflows that make a record which may start this one, by a value of it;
   * the check follows only those that start with the record or its stage. */
  const again = ['conditionOnRecord', 'scheduledOnField'].includes(trigger.kind)
    ? rows(design, 'workflows').filter((other) =>
        ids((other.grants as Json).operations).some(
          (id) =>
            target((operationOf(design, id)?.effect as Json)?.entity) === type,
        ),
      )
    : [];
  const proposes = ids(grants.proposes);
  const needs: Need[] = [];
  const ask = (
    says: string,
    want: Want,
    cure: string,
    refusal?: string,
    more: Partial<Need> = {},
  ) =>
    needs.push({
      ...{ block: 'workflow run', says, where: OWN, want, cure },
      ...(refusal === undefined ? {} : { refusal }),
      ...{ otherwise: 'refuse', ...more },
    });

  // What is told of an act that is gone stands with the runs already.
  const gone = [...does, ...proposes].some((id) => !operationOf(design, id));
  const rests =
    lostGround(design, trigger) ??
    (gone ? null : workflowRestsBecause(design, { grants }));
  if (rests)
    ask(
      'it has to fit the design, or it rests and nothing starts it',
      { kind: 'never', why: rests },
      'Save the workflow again so that it fits, or take it off.',
      WORKFLOW_RESTS,
    );
  // G, `linksTriggerType`: a new record is tied to the one that began it alone.
  for (const id of does) {
    const op = operationOf(design, id);
    const effect = op?.effect as Json | undefined;
    if (!op || effect?.kind !== 'createRecordEffect') continue;
    const made = target(effect.entity);
    const other = live(design, 'relations').find(
      (link) =>
        target(link.sourceEntity) === made &&
        mustBeGiven(link) &&
        target(link.targetEntity) !== type,
    );
    if (other)
      ask(
        `${actName(design, op)} needs a ${labelOf(design, target(other.targetEntity))}`,
        {
          kind: 'never',
          why: `A workflow ties a new record only to the one that started it${type === undefined ? ', and none starts this one' : `, a ${labelOf(design, type)}`}.`,
        },
        `Make that link optional, or let a ${labelOf(design, target(other.targetEntity))} start the workflow.`,
        'operation-receipt-link-refused',
      );
  }
  if (trigger.kind === 'scheduledOnField' && type !== undefined) {
    const { fieldContract, offset, fieldId } = trigger;
    if (noBox(design, type, String(fieldId)))
      ask(
        `${nameOf(design, fieldId)} has to be filled in, because it starts by it`,
        {
          kind: 'open',
          why: 'A form leaves it out, and who else fills it in is not followed.',
        },
        `Show ${nameOf(design, fieldId)} on the form.`,
      );
    // `resolveUnbounded`, `needsZone`.
    if (
      fieldContract?.logicalType === 'date' ||
      (offset?.unit === 'civilDays' && Number(offset.amount) > 0)
    )
      ask(
        'a day is told by the business calendar of the company, and without one it never starts',
        { kind: 'filled', value: CALENDAR.id },
        'Have the business calendar of the company set up before anybody works there.',
        'calendar.undeclared',
      );
  }
  const nobody = { kind: 'person', rights: [] } as const;
  const onRecord = onItsRecord(design, trigger);
  const acts: Act[] = onRecord
    ? []
    : [
        {
          ...{ actId: thing, block: 'workflow run', label: workflowId },
          ...{ entityId: thing, makes: true as const },
          ...{ by: nobody, shows: [], fills: [], needs },
        },
      ];
  const said = proposes.flatMap((id) => {
    const op = operationOf(design, id);
    if (!op || rests) return [];
    const name = actName(design, op);
    const more: Need[] = [
      {
        ...{ block: 'workflow run', where: OWN, otherwise: 'refuse' },
        says: 'a yes is taken only where people do not sign in; elsewhere every answer is closed',
        want: { kind: 'filled', value: ANSWERS_OPEN.id },
        refusal: 'closed',
        cure: `Let ${name} be done on the record itself, or let the workflow do without it.`,
      },
    ];
    const move = live(design, 'stateMachines')
      .flatMap((machine) => rows(machine, 'transitions'))
      .find(
        ({ transitionId }) =>
          transitionId === target((op.effect as Json).transition),
      );
    // `workflow-answers.ts`, `yes`: whoever gives it fills in what the act asks
    // for. A program may not (`workflow-compile.ts`).
    for (const { targetId } of rows(move, 'argumentFields'))
      if (isMust(design, targetId))
        more.push({
          ...{ block: 'workflow run', where: OWN, otherwise: 'refuse' },
          says: `${nameOf(design, targetId)} has to be filled in beside “Say yes”, because ${name} asks for it`,
          want: { kind: 'limit', values: [] },
          refusal: MUST,
          cure: `Fill in ${nameOf(design, targetId)} there.`,
        });
    return [
      {
        ...{ actId: `${thing} ${id}`, block: 'workflow run' },
        label: `Yes to ${name.replaceAll(/[“”]/gu, '')}, which ${workflowId} asks for`,
        ...{ entityId: `${thing} ${id}`, makes: true as const },
        // Whoever says yes does the act, and may read all that it rests on.
        by: {
          kind: 'person' as const,
          rights: [
            { permissionId: target(op.permission), to: 'press' as const },
            ...[...new Set([target(op.readBack), ...ids(grants.queries)])]
              .map((query) => permissionOf(design, query))
              .concat(
                readForChecks(design, id).map((type) =>
                  permissionOf(
                    design,
                    live(design, 'queries').find(
                      (one) =>
                        one.queryType === 'get' &&
                        one.tier === 'q0' &&
                        !one.readModel &&
                        target(one.sourceEntity) === type,
                    )?.queryId,
                  ),
                ),
              )
              .filter((right, at, all) => right && all.indexOf(right) === at)
              .map((permissionId) => ({ permissionId, to: 'read' as const })),
          ],
        },
        ...{ shows: [], fills: [], needs: more },
      },
    ];
  });
  const types = [
    type,
    ...[...does, ...proposes].map((id) => {
      const op = operationOf(design, id);
      return op && (target((op.effect as Json).entity) || undefined);
    }),
  ].filter((id): id is string => id !== undefined);
  const questions = [
    ...(does.length
      ? [
          declared
            ? 'which values it puts into a new record'
            : 'what it puts into a new record, which has to have every must of it and pass its checks',
          'whether it asks for a yes first, which only somebody who approves releases can give',
        ]
      : []),
    ...(ids(grants.queries).length || grants.reads
      ? [
          'what it reads, which the workflow and whoever approved it have to be allowed',
        ]
      : []),
    ...(proposes.length ? ['on which record it proposes something'] : []),
    ...(again.length
      ? [
          `whether what ${again.map((other) => `“${String(other.workflowId)}”`).join(' and ')} makes starts it again`,
        ]
      : []),
  ];
  const why = declared
    ? `The workflow “${workflowId}” states which boxes it fills in and what it may wait for. Its code still decides ${questions.length ? `${questions.join(', ')}, and ` : ''}which steps it takes on each run.`
    : `What the workflow “${workflowId}” does stands in its own code and in no declaration: ${[...questions, 'for what it waits: for a day it needs the business calendar of the company, and stops without one'].join('; ')}.`;
  return {
    acts: [...acts, ...said],
    starts: onRecord ? needs : [],
    // How a record that stands for one of them is called.
    values: [
      {
        id: thing,
        label: `start of the workflow “${workflowId}”`,
        is: 'inAct',
      },
      ...said.map(({ entityId, label }) => ({
        ...{ id: entityId, label: `“${label}”`, is: 'inAct' as const },
      })),
    ],
    open: [
      {
        block: 'workflow run',
        subject: workflowId,
        ...(types.length ? { entityIds: [...new Set(types)] } : {}),
        why: calendarWait
          ? `${why} A wait for a day needs the company’s business calendar and stops without one.`
          : why,
      },
    ],
  };
}
const WORKFLOW_RESTS = 'workflow rests';
/** Whether a record that is there starts it: then it is asked what is needed. */
const onItsRecord = (design: unknown, trigger: Trigger): boolean =>
  lostGround(design, trigger) === null &&
  trigger.recordTypeId !== undefined &&
  live(design, 'entities').some(
    ({ entityId }) => entityId === trigger.recordTypeId,
  );
/** What each workflow needs of the record that starts it, by its name. */
export const runNeeds = (
  design: unknown,
): ReadonlyMap<string, readonly Need[]> =>
  new Map(
    rows(design, 'workflows')
      .map(
        (one) =>
          [String(one.workflowId), statedWorkflow(design, one).starts] as const,
      )
      .filter(([, needs]) => needs.length > 0),
  );
registerConfigBlock({
  block: 'workflow run',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: { by: ['saveWorkflow'] },
    takenOff: { by: ['saveWorkflow'] },
  },
  reads: {
    workflows: `workflowId grants(operations proposes queries reads
        states(waits(for=answer|day|record|time untilDay)))
      trigger:recordCreated(recordTypeId)
      trigger:recordTransitioned(recordTypeId toStateId fromStateId)
      trigger:conditionOnRecord(recordTypeId)
      trigger:scheduledOnField(recordTypeId fieldId fieldContract(logicalType=date|dateTime)
        offset(unit=civilDays|hours|minutes amount))`,
    relations: 'sourceEntity@ref targetEntity@ref required lifecycle',
    operations: 'operationId label lifecycle permission@ref readBack@ref',
    queries: 'queryId permission@ref sourceEntity@ref lifecycle',
    surfaces: 'dataSource@ref lifecycle form(omit)',
  },
  quiet: {
    'it only starts it less often: it is looked at as if it always did': {
      workflows: `trigger:conditionOnRecord(condition@condition triggerVersion=v1
          rearm=once|eachTimeTurnsTrue)
        trigger:scheduledOnField(fieldContract(
          zoneSource=companyBusinessCalendar|perRecordIana) triggerVersion=v1
          offset(direction=before|at|after))`,
    },
  },
  open: {
    'workflows.grants.papers': 'engine: what a paper is read into',
    'workflows.trigger:mail':
      'an email starts it, once somebody chose its mailbox on the list of clocks',
    'workflows.trigger:file':
      'a file starts it, once somebody let it begin on the list of clocks',
    'workflows.trigger:clock':
      'a clock starts it, once somebody set one on the list of clocks',
    'workflows.trigger:engineFactChanged':
      'what an engine tells starts it, and whether what it does starts it again',
  },
  states: (design): Statement => {
    const all = rows(design, 'workflows').map((one) =>
      statedWorkflow(design, one),
    );
    return {
      acts: all.flatMap(({ acts = [] }) => acts),
      values: [
        CALENDAR,
        ANSWERS_OPEN,
        ...all.flatMap(({ values = [] }) => values),
      ],
      open: all.flatMap(({ open = [] }) => open),
    };
  },
});
