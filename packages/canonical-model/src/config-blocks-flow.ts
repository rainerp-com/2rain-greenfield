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
import {
  OWN,
  registerConfigBlock,
  type Makes,
  type Nature,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { active, rows, target, type Json } from './record-fact.js';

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
const ids = (value: unknown) => (value as readonly string[] | undefined) ?? [];

/** What the engine says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const MUST = 'MODULE_REQUIRED_FIELD_MISSING';
/** `requireAmountAsApproved`: opened, and not pressed. */
const amountOfYes = (design: unknown, entityId: string) =>
  live(design, 'stateMachines')
    .filter((machine) => target(machine.entity) === entityId)
    .flatMap((machine) => rows(machine, 'transitions'))
    .some((move) => (move.approval as Json | undefined)?.amount !== undefined);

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
    ({ from, to }) => !isMust(design, from) && !isMust(design, to),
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
}

/** What a button that makes a record asks beside its own copies; null: it is
 * another kind of button. */
export function statedMake(design: unknown, button: Json): StatedMake | null {
  const goal = button.target as Json;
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
  const keeps = (says: string, cure: string, ...values: readonly string[]) =>
    ask(says, { kind: 'limit', values }, cure);
  const open = (says: string, why: string) =>
    ask(says, { kind: 'open', why }, 'Let the engine state it.');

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
          { kind: 'limit', values: [String(one.from)] },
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
      keeps(
        `one line at least needs more ${nameOf(design, short.neededFieldId)} than ${nameOf(design, short.haveFieldId)}`,
        'Type what is needed on a line; an empty box counts as nothing.',
      );
    }
    // The first list stands with the button itself.
    const into = from(design, list.toRelationId);
    if (!at) continue;
    const pairs = rows(list, 'map').map(pairOf);
    for (const { from: one, to } of pairs)
      if (isMust(design, to))
        ask(
          `${nameOf(design, one)} has to be filled in on every line, because each new ${labelOf(design, into)} needs it`,
          { kind: 'filled', value: one },
          `Make ${nameOf(design, one)} a must on those lines, or optional on ${labelOf(design, into)}.`,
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
        { kind: 'filled', value },
        `Let ${nameOf(design, value)} be filled in while the button is there.`,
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
    sees: linked?.sees ?? [],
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
} {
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
    if (isMust(design, to))
      ask(
        `${nameOf(design, one)} has to be filled in on each ${of}, because the new ${labelOf(design, String(goal.entityId))} needs it`,
        { kind: 'filled', value: one },
        `Make ${nameOf(design, one)} a must on ${of}.`,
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
    // C, `NO_LINES`: such a one is left out. A statement cannot ask for a line of
    // a linked record, so whether one has any is not known.
    ask(
      `a ${of} without a line to copy is left out, because ${theirs} makes it with its lines`,
      { kind: 'open', why: 'Lines of a linked record are not followed.' },
      `Add a line to the ${of}.`,
    );
    const loose = listsOf(one.target as Json)
      .flatMap((list) => rows(list, 'map').map(pairOf))
      .find((pair) => isMust(design, pair.to) && !isMust(design, pair.from));
    if (loose)
      ask(
        `${nameOf(design, loose.from)} may be empty on a line of a ${of}, and each new line needs it`,
        { kind: 'open', why: 'Lines of a linked record are not followed.' },
        'Make that box a must there.',
        OWN,
        MUST,
      );
  }
  return {
    needs,
    header,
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
      gateWhen
      target:create(entityId header(from to options(from)) lines(${LIST})
        moreLines(${LIST}) perLine(relationId) perLinked(relationId stateIds)
        ownLine(toRelationId map(from to)
          unit(toFieldId itemRelationId baseUnitFieldId)))`,
    operations: 'operationId lifecycle permission@ref',
    stateMachines: 'entity@ref lifecycle transitions(approval(amount))',
    formulaRules: 'lifecycle',
  },
  quiet: {
    'which answer it becomes is not followed; that it has one is': {
      documentGenerations: `target:create(header(options(to))
        lines(map(options(to))) moreLines(map(options(to))))`,
    },
    'the other lines are left where they are, and it says how many': {
      documentGenerations: `target:create(lines(only(fieldId optionIds))
        moreLines(only(fieldId optionIds)))`,
    },
  },
  open: {
    'documentGenerations.target:create.lines.unit':
      'engine: lines of a type of ours, counted in the unit of their ware',
    'documentGenerations.target:create.moreLines.unit':
      'engine: lines of a type of ours, counted in the unit of their ware',
  },
  states: (): Statement => ({}),
});
