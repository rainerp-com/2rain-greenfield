/**
 * SAY-1: the button that bills the lines of a record (`documentGenerations`,
 * `target.kind: 'bill'`, `lines.kind: 'relation'`), as it works today. Every need
 * stands in the code of the engine; the place is beside it. `B` is
 * `packages/postgres-provider/src/docgen-bill.ts`.
 *
 * What is stated was pressed on PostgreSQL (`config-papers.proof.ts`). A button
 * with a part that was not is “not known”, and `billGap` says which part.
 */
import { billStagesOf } from './bill-stages.js';
import { operandsOf } from './config-condition.js';
import {
  CALENDAR,
  OWN,
  registerConfigBlock,
  type Makes,
  type Nature,
  type Need,
  type Statement,
  type Want,
  type Where,
} from './config-contract.js';
import { TAXED_BY } from './document-tax-schema.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { mustBeGiven } from './older-may-lack.js';
import { active, rows, target, type Json } from './record-fact.js';

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const nameOf = (design: unknown, id: unknown) =>
  `“${String(
    live(design, 'fields').find(({ fieldId }) => fieldId === id)?.label ??
      labelOf(
        design,
        target(
          live(design, 'relations').find(({ relationId }) => relationId === id)
            ?.targetEntity,
        ),
      ),
  )}”`;
const isMust = (design: unknown, id: unknown) =>
  live(design, 'fields').find(({ fieldId }) => fieldId === id)?.presence ===
  'required';
/** CHANGE-MUST: the same of a new record, where older ones may lack it. */
const isAsked = (design: unknown, id: unknown) =>
  mustBeGiven(live(design, 'fields').find(({ fieldId }) => fieldId === id));
/** Whether a form of its type shows this field, or this link. */
export const isShown = (design: unknown, id: string): boolean => {
  const of = target(
    live(design, 'fields').find(({ fieldId }) => fieldId === id)?.entity ??
      live(design, 'relations').find(({ relationId }) => relationId === id)
        ?.sourceEntity,
  );
  const reads = new Set(
    live(design, 'queries')
      .filter(({ sourceEntity }) => target(sourceEntity) === of)
      .map(({ queryId }) => queryId),
  );
  return !live(design, 'surfaces').some(
    ({ form, dataSource }) =>
      form !== undefined &&
      reads.has(target(dataSource)) &&
      ((form as Json).omit as readonly string[] | undefined)?.includes(id) ===
        true,
  );
};
const typeOfLines = (design: unknown, relationId: unknown) =>
  target(
    live(design, 'relations').find((one) => one.relationId === relationId)
      ?.sourceEntity,
  );
const typeOfLink = (design: unknown, relationId: unknown) =>
  target(
    live(design, 'relations').find((one) => one.relationId === relationId)
      ?.targetEntity,
  );
const itemOf = (design: unknown, goal: Json) =>
  live(design, 'openItems').find(
    ({ entityId }) => entityId === goal.documentEntityId,
  );
/** Every field that an expression reads, however deep. */
const fieldsIn = (term: unknown): readonly string[] =>
  !term || typeof term !== 'object'
    ? []
    : [
        ...(Array.isArray(term) || typeof (term as Json).fieldId !== 'string'
          ? []
          : [String((term as Json).fieldId)]),
        ...Object.values(term).flatMap(fieldsIn),
      ];
/** The boxes that a check or a program of the company has a say in: those it
 * names, and with one that is worked out all that it is worked out from; `but`:
 * leave out what its own checks alone say of this one. */
function ruledBoxes(design: unknown, but?: string): ReadonlySet<string> {
  const ruled = new Set([
    ...live(design, 'formulaRules').flatMap(({ predicate, askedWhen }) =>
      operandsOf(predicate)
        .map((one) => one.fieldId ?? one.relationId)
        .filter((id) => id !== but || askedWhen !== undefined),
    ),
    ...live(design, 'logicBlocks').flatMap((block) =>
      rows(block, 'uses').flatMap((use) =>
        [...rows(use, 'inputs'), ...rows(use, 'sets')].map(
          ({ fieldId }) => fieldId,
        ),
      ),
    ),
  ]);
  const worked = [
    ...['derivedDecimals', 'derivedTotals'].flatMap((section) =>
      live(design, section).map((one) => [
        ...[one.fieldId, ...fieldsIn(one.expression)],
        ...['amountOffFieldId', 'percentOffFieldId'].map(
          (key) => (one.pricing as Json | undefined)?.[key],
        ),
      ]),
    ),
    ...live(design, 'rollups').map((one) => [
      one.fieldId,
      one.aggregandFieldId,
    ]),
    ...live(design, 'resolvedValues').map((one) => [
      ...[one.fieldId, one.referenceValueFieldId, one.basisFieldId],
    ]),
  ].map((all) => all.filter((id) => id !== undefined));
  for (let before = -1; before !== ruled.size;) {
    before = ruled.size;
    for (const all of worked)
      if (all.some((id) => ruled.has(id))) for (const id of all) ruled.add(id);
  }
  return ruled as ReadonlySet<string>;
}
/** Whoever does it can keep to what an engine takes only where nothing else has
 * a say in these boxes. Beside a check or a program of the company both have to
 * be possible at once. Where the engine's own condition is said (`passes`, of one
 * box) the check of a design holds the two against each other; else, and beside a
 * program or a value that is worked out, it is “not known”. */
export function keptTo(
  design: unknown,
  boxes: readonly string[],
  limit: Want,
  passes?: (box: string) => unknown,
): Want {
  const ruled = boxes.length ? ruledBoxes(design) : undefined;
  const box = boxes.find((id) => ruled!.has(id));
  if (box === undefined) return limit;
  if (passes && boxes.length === 1 && limit.kind === 'limit')
    if (!ruledBoxes(design, box).has(box))
      return { ...limit, passes: passes(box) };
  return {
    kind: 'open',
    why: `A check or a program of the company has a say in ${nameOf(design, box)} too; whether it leaves anything that this act takes is not followed.`,
  };
}
const V6 = { schemaVersion: 'v6' } as const;
const cellOf = (fieldId: string) => ({
  ...{ ...V6, kind: 'field', fieldId, select: 'value' },
});
/** What an engine takes: anything that is there; an amount from nothing upwards,
 * or above it. An empty one is none of these. */
export const isGiven = (box: string) => ({
  ...{ ...V6, kind: 'required', operand: cellOf(box) },
});
const beside = (operator: string) => (box: string) => ({
  ...{ ...V6, kind: 'comparison', operator, left: cellOf(box) },
  right: {
    ...{ ...V6, kind: 'literal' },
    scalar: {
      ...{ kind: 'decimal', value: '0', precision: 18, scale: 2 },
      ...{ currency: null, unit: null },
    },
  },
});
const orEmpty = (test: (box: string) => unknown) => (box: string) => ({
  ...{ ...V6, kind: 'any' },
  terms: [{ ...V6, kind: 'not', term: isGiven(box) }, test(box)],
});
/** The box itself takes no more than two decimals. */
const inCents = (design: unknown, box: string): boolean => {
  const { scale } = (live(design, 'fields').find(
    ({ fieldId }) => fieldId === box,
  )?.fieldType ?? {}) as Json;
  return typeof scale === 'number' && scale <= 2;
};
export const notBelowNothing = beside('greaterThanOrEqual');
export const aboveNothing = beside('greaterThan');

/** What the engine says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** What a button may say of itself and of its lines, as it was pressed. */
const PARTS = [
  ...['kind', 'documentEntityId', 'counterpartyRelationId', 'currency'],
  ...['lines', 'earned', 'fenceFieldIds', 'holdStateIds', 'draftNameFieldId'],
  'dated',
];
const LINE_PARTS = [
  ...['kind', 'relationId', 'amountFieldId', 'copy', 'words', 'lock'],
];

/** What stands there at all; to ask for it is not to read it. */
const keysOf = (one: Json) =>
  Reflect.ownKeys(one)
    .map(String)
    .filter((key) => key !== 'schemaVersion');

/** Why this button is not stated; null: it is, and nothing is left out. */
export function billGap(design: unknown, button: Json): string | null {
  const goal = button.target as Json;
  if (goal.kind !== 'bill') return String(goal.kind);
  const lines = (goal.lines ?? {}) as Json;
  if (lines.kind !== 'relation') return `lines, ${String(lines.kind)}`;
  const more =
    keysOf(lines).find((key) => !LINE_PARTS.includes(key)) ??
    keysOf(goal).find((key) => !PARTS.includes(key)) ??
    ['rules'].find((key) => button[key] !== undefined);
  if (more) return more;
  if (!['field', 'pressDay'].includes(String((goal.earned as Json)?.kind)))
    return 'earned';
  if (typeof (goal.currency as Json).fieldId !== 'string') return 'currency';
  const item = itemOf(design, goal);
  const into = item?.lines as Json | undefined;
  if (!item || !into) return 'documentEntityId';
  // A button beside it that bills an agreed price shuts this one (`pressStop`).
  if (
    live(design, 'documentGenerations').some(
      (one) =>
        one.sourceEntityId === button.sourceEntityId &&
        ((one.rules as Json | undefined)?.marks !== undefined ||
          ((one.target as Json).lines as Json | undefined)?.share !==
            undefined),
    )
  )
    return 'an agreed price beside it';
  // Its lines say a kind or a tax, and the button says none.
  const says = live(design, 'openItemPostings').find(
    (one) => one.openItemEntityId === item.entityId,
  )?.counterRole as Json | undefined;
  if (says?.lineRoleFieldId ?? says?.lineAccountFieldId) return 'role';
  if (
    live(design, 'documentTaxes').some((one) =>
      [one.openItemEntityId, one.entityId].includes(item.entityId),
    )
  )
    return 'a tax for its lines';
  // B, `priceSuppliedLine`: the paper works out its own amounts.
  if (
    live(design, 'derivedDecimals').some(
      ({ fieldId }) => fieldId === into.amountFieldId,
    )
  )
    return 'a line that works out its own amount';
  return null;
}

/** The whole of what the engine asks, for the act that the button is. */
export function statedBill(
  design: unknown,
  button: Json,
): {
  readonly needs: readonly Need[];
  readonly alsoMakes: readonly Makes[];
  /** Types whoever presses it has to be able to read: a line says only what
   * they may (`readableWords`). */
  readonly sees: readonly string[];
  /** `billStop`: a button that names no stages bills in all but those in which
   * the work was called off. Absent: the button says them, or there are none. */
  readonly from?: readonly string[];
} | null {
  if (billGap(design, button) !== null) return null;
  const goal = button.target as Json;
  const lines = goal.lines as Json;
  const item = itemOf(design, goal)!;
  const into = item.lines as Json;
  const label = `“${String(button.label)}”`;
  const linesOf = typeOfLines(design, lines.relationId);
  const needs: Need[] = [];
  const ask = (says: string, want: Want, cure: string, where: Where = OWN) =>
    needs.push({
      ...{ block: 'billed lines', says, where, want, cure, refusal: SAID },
      otherwise: 'refuse',
    });
  const keeps = (says: string, cure: string, ...values: readonly string[]) =>
    ask(says, keptTo(design, values, { kind: 'limit', values }), cure);
  const currency = String((goal.currency as Json).fieldId);
  const customer = String(goal.counterpartyRelationId);
  // PICK-1, `billDayAtPress`: nobody types the day, so a calendar says it.
  if (goal.dated !== undefined)
    needs.push({
      ...{ block: 'billed lines', where: OWN, otherwise: 'refuse' },
      refusal: 'calendar.undeclared',
      says: 'the business calendar of the company says which day it is',
      want: { kind: 'filled', value: CALENDAR.id },
      cure: 'Have the business calendar of the company set up before anybody works there.',
    });
  // B, “has no customer or currency to bill”.
  for (const value of [customer, currency])
    ask(
      `${nameOf(design, value)} has to be filled in, because ${label} bills to it`,
      { kind: 'filled', value },
      `Let ${nameOf(design, value)} be filled in while the button is there.`,
    );
  // `requireLiveNames`.
  keeps(
    `${nameOf(design, customer)} may not be archived, or merged into another`,
    'Restore that record, or choose the one that stayed.',
    customer,
  );
  const here = {
    at: 'here',
    relationId: String(lines.relationId),
  } as const;
  // B, “Nothing new to bill”.
  ask(
    `${label} needs at least one line`,
    { kind: 'some' },
    'Let lines be added while the button is there.',
    here,
  );
  /** The same of a box on its lines, held against what their own save asks. */
  const onEach = (
    box: string,
    says: string,
    cure: string,
    passes?: (box: string) => unknown,
  ) =>
    ask(
      says,
      keptTo(design, [box], { kind: 'limit', values: [] }, passes),
      cure,
      { ...here, none: 'meets' },
    );
  /** A line may stay without it until the press: whoever is refused fills it in
   * there. But its box has to be there. */
  const onLines = (id: string, why: string) => {
    ask(
      `the lines need a box for ${nameOf(design, id)}, ${why}`,
      { kind: 'filled', value: id, asked: false },
      `Show ${nameOf(design, id)} on the lines.`,
      { ...here, none: 'meets' },
    );
    onEach(
      id,
      `${nameOf(design, id)} has to be filled in on every line it bills, ${why}`,
      `Make ${nameOf(design, id)} a must on the lines.`,
      isGiven,
    );
  };
  const amount = String(lines.amountFieldId);
  // B, “Every line on … is 0.00 or blank”, “has a negative amount”, “is not a
  // number with at most 2 decimals”.
  ask(
    `the lines need a box for ${nameOf(design, amount)}`,
    { kind: 'filled', value: amount, asked: false },
    `Show ${nameOf(design, amount)} on the lines.`,
    { ...here, none: 'meets' },
  );
  onEach(
    amount,
    `one line at least needs a ${nameOf(design, amount)} above nothing`,
    'Type an amount on a line.',
    aboveNothing,
  );
  onEach(
    amount,
    `${nameOf(design, amount)} of a line may not be below nothing, nor have more than 2 decimals`,
    'Type an amount of nothing or more; what is given back is credited.',
    // Its box may take more decimals than the paper does: then that is open.
    inCents(design, amount) ? orEmpty(notBelowNothing) : undefined,
  );
  // B, “Nothing new to bill”: a line is billed once.
  keeps(
    `${label} bills a line once`,
    'Add a line, or make the paper void that has it.',
  );
  // `workGone`: opened, and not pressed.
  keeps(
    `${label} bills nothing where all the work it was started for is called off`,
    'Make that work anew, or bill it before.',
  );
  // B, “has no date it was earned”.
  const earned = goal.earned as Json;
  if (earned.kind === 'field') {
    const id = String(earned.fieldId);
    const of = target(
      live(design, 'fields').find(({ fieldId }) => fieldId === id)?.entity,
    );
    const why = `because ${label} says by it when it was earned`;
    if (of === linesOf) onLines(id, why);
    else
      ask(
        `${nameOf(design, id)} has to be filled in, ${why}`,
        { kind: 'filled', value: id },
        `Let ${nameOf(design, id)} be filled in while the button is there.`,
      );
  }
  // B, `requiredLineFields`: “which the invoice line requires”.
  const copies = rows(lines, 'copy').map(({ from, to }) => ({
    ...{ from: String(from), to: String(to) },
  }));
  for (const { from, to } of copies)
    if (isAsked(design, to))
      onLines(from, 'because the line of the paper needs it');
  // B, “has no words for …, which the invoice line requires”.
  const words = lines.words as Json | undefined;
  const chosen = words?.link as Json | undefined;
  const sees: string[] = [];
  if (words && isAsked(design, words.toFieldId)) {
    const from = [words.ownFieldId, chosen?.relationId].filter(
      (one) => typeof one === 'string',
    );
    sees.push(
      ...(words.ownFieldId === undefined ? [] : [linesOf]),
      ...(chosen ? [typeOfLink(design, chosen.relationId)] : []),
    );
    // `lineWords`: the name of the one it chose, and else its code.
    const names = [chosen?.nameFieldId, chosen?.codeFieldId].filter(
      (one) => typeof one === 'string',
    );
    if (names.length && !names.some((id) => isMust(design, id)))
      keeps(
        `what a line chose has to have ${names.map((id) => nameOf(design, id)).join(' or ')}${words.ownFieldId === undefined ? '' : ', or the line says itself what it is'}`,
        `Make ${nameOf(design, names[0])} a must there.`,
      );
    // One of them will do, and the first that a form shows is asked for.
    onLines(
      from.find((one) => isShown(design, one)) ?? from[0]!,
      `${from.length > 1 ? 'or what else says what it is, ' : ''}because the line of the paper has to say it`,
    );
  }
  const given = (...ids: readonly unknown[]) =>
    ids.filter((to) => typeof to === 'string').map((to) => ({ to }));
  /** The engine writes past the rules of the company for these types, and does
   * not ask them: then what it puts in is not said, and the check is open. */
  const ruled = (entityId: string) => {
    const makes = new Set(
      live(design, 'operations')
        .filter(({ effect }) => target((effect as Json).entity) === entityId)
        .map(({ operationId }) => operationId),
    );
    return live(design, 'formulaRules').some((one) =>
      ((one.boundOperationIds as readonly string[] | undefined) ?? []).some(
        (id) => makes.has(id),
      ),
    );
  };
  const paper = String(item.entityId);
  const itsLines = typeOfLines(design, into.relationId);
  const stages = billStagesOf(design, String(button.sourceEntityId));
  return {
    ...{ needs, sees },
    ...(button.gateStateIds || !stages.length
      ? {}
      : {
          from: stages.filter((one) => !one.cancelled).map(({ id }) => id),
        }),
    alsoMakes: [
      {
        entityId: paper,
        ...(ruled(paper)
          ? {}
          : {
              copies: [
                { from: customer, to: String(item.counterpartyRelationId) },
                { from: currency, to: String(item.currencyFieldId) },
              ],
              gives: given(
                goal.draftNameFieldId,
                // PICK-1: its day too, where nobody is asked for it.
                goal.dated === undefined ? undefined : item.documentDateFieldId,
              ),
            }),
      },
      {
        entityId: itsLines,
        ...(ruled(itsLines)
          ? {}
          : {
              copies: [
                { from: amount, to: String(into.amountFieldId) },
                ...copies,
              ],
              gives: given(into.relationId, words?.toFieldId),
              each: String(lines.relationId),
            }),
      },
    ],
  };
}
const labelOf = (design: unknown, entityId: unknown) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );

/** The acts of this type that can take back what is billed (`billedMove`). */
const backOf = (
  design: unknown,
  entityId: string,
  { gateStateIds }: Json,
): readonly string[] => {
  const machine = live(design, 'stateMachines').find(
    (one) => target(one.entity) === entityId,
  );
  const off = new Set(
    billStagesOf(design, entityId)
      .filter(({ cancelled }) => cancelled)
      .map(({ id }) => id),
  );
  const gate = gateStateIds as readonly string[] | undefined;
  const back = new Set(
    rows(machine, 'transitions')
      .filter((move) => {
        const [from, to] = [target(move.fromState), target(move.toState)];
        return (
          from !== to &&
          (move.meaning === 'cancels' ||
            off.has(to) ||
            to === target(machine!.initialState) ||
            (gate?.includes(from) === true && !gate.includes(to)))
        );
      })
      .map(({ transitionId }) => transitionId),
  );
  return live(design, 'operations')
    .filter(({ effect }) => back.has(target((effect as Json).transition)))
    .map(({ operationId }) => String(operationId));
};

/** Where a record can stand after it was billed, and what issuing its bill is
 * refused for there (`#suppliedFence`: its stage, and the values it froze). */
function sinceBilled(
  design: unknown,
  button: Json,
): {
  /** Stages that hold no line of it, though the work goes on. */
  readonly lost: readonly string[];
  /** Whether the work can be called off. */
  readonly off: boolean;
  /** An action that writes a frozen value where the button is there no more. */
  readonly writes?: string;
} {
  const goal = button.target as Json;
  const stages = billStagesOf(design, String(button.sourceEntityId));
  const billed = (button.gateStateIds ??
    stages.filter((one) => !one.cancelled).map(({ id }) => id)) as string[];
  const holds = (
    (goal.holdStateIds as string[] | undefined)?.length
      ? goal.holdStateIds
      : billed
  ) as readonly string[];
  const merged = mergedSteps(design);
  const moves = rows(
    live(merged, 'stateMachines').find(
      (one) => target(one.entity) === button.sourceEntityId,
    ),
    'transitions',
  );
  const there = new Set(billed);
  for (const stage of there)
    for (const move of moves)
      if (target(move.fromState) === stage) there.add(target(move.toState));
  const gone = stages.filter(({ id }) => there.has(id) && !holds.includes(id));
  const frozen = [
    ...[goal.counterpartyRelationId, (goal.currency as Json).fieldId],
    ...((goal.fenceFieldIds as string[] | undefined) ?? []),
    ...((goal.earned as Json).kind === 'field'
      ? [(goal.earned as Json).fieldId]
      : []),
  ];
  const writes = moves.find(
    (move) =>
      there.has(target(move.fromState)) &&
      !billed.includes(target(move.toState)) &&
      [
        ...rows(move, 'argumentFields').map(target),
        ...rows(move.approval, 'argumentFields').map(target),
        ...stepsOfMove(merged, move).map(
          (step) => (step.setField as Json | undefined)?.fieldId,
        ),
      ].some((id) => frozen.includes(id)),
  );
  return {
    lost: gone.filter((one) => !one.cancelled).map(({ label }) => label),
    off: gone.some((one) => one.cancelled),
    ...(writes ? { writes: String(writes.label) } : {}),
  };
}

const BILLS: Nature = {
  ...{ money: true, stock: false, givesRight: true },
  changed: {
    by: ['declareDocumentGeneration'],
    but: 'what it copies and where to',
  },
  takenOff: { none: 'No change takes a button off a live design.' },
};
/** What a bill that was made so asks of the acts around it: of its own Issue,
 * and of whoever changes what it was billed from. The act itself, and what it
 * needs, stands with the other buttons (`button`), as `statedBill` gives it. */
registerConfigBlock({
  block: 'billed lines',
  nature: BILLS,
  reads: {
    documentGenerations: `operationId label lifecycle sourceEntityId
      target:bill(documentEntityId counterpartyRelationId currency(fieldId)
        draftNameFieldId fenceFieldIds holdStateIds dated=pressDay
        earned:field(fieldId) earned:pressDay
        lines:relation(relationId amountFieldId copy(from to)
          words(toFieldId ownFieldId link(relationId nameFieldId codeFieldId))
          lock=notIssued|notOnInvoice))`,
    openItems: `entityId counterpartyRelationId currencyFieldId lifecycle
      lines(relationId amountFieldId) issue(operationId)`,
    operations: `operationId lifecycle
      effect:updateRecordEffect effect:archiveRecordEffect
      effect:transitionStateEffect(transition@ref)`,
    surfaces: 'dataSource@ref lifecycle=active|retired form(omit)',
    queries: 'queryId sourceEntity@ref lifecycle=active|retired',
    stateMachines: `entity@ref initialState@ref lifecycle=active|retired
      states(stateId label) transitions(transitionId label meaning=cancels
        fromState@ref toState@ref argumentFields@ref
        approval(argumentFields@ref) linkedSteps(setField(fieldId)))`,
    // `ruledBoxes`.
    formulaRules: 'predicate@condition lifecycle',
    logicBlocks: 'uses(inputs(fieldId) sets(fieldId))',
    derivedDecimals: `fieldId lifecycle expression@expression
      pricing(amountOffFieldId percentOffFieldId)`,
    derivedTotals: 'fieldId lifecycle expression@expression',
    rollups: 'fieldId lifecycle aggregandFieldId',
    resolvedValues: 'fieldId referenceValueFieldId basisFieldId lifecycle',
  },
  open: Object.fromEntries(
    Object.entries({
      'lines:taken': 'engine: billing what was taken from stock',
      'lines:time': 'engine: billing clocked time',
      'lines:relation.role': 'engine: which kind of income a line is',
      [`lines:relation.${TAXED_BY}`]: 'engine: the tax that is set for a line',
      'lines:relation.share': 'engine: a part of an agreed price',
      'lines:relation.eachCustomer': 'engine: a customer of each line',
      'earned:taken': 'engine: billing what was taken from stock',
      'earned:worked': 'engine: billing clocked time',
      'currency.code': 'engine: one currency for all it bills',
    }).map(([key, why]) => [`documentGenerations.target:bill.${key}`, why]),
  ),
  states: (design): Statement => ({
    needs: live(design, 'documentGenerations').flatMap((button) => {
      if (billGap(design, button) !== null) return [];
      const goal = button.target as Json;
      const lines = goal.lines as Json;
      const item = itemOf(design, goal)!;
      const [source, from] = [
        String(button.sourceEntityId),
        typeOfLines(design, lines.relationId),
      ] as const;
      const asks = (
        actId: unknown,
        refusal: string,
        says: string,
        cure: string,
        want: Want,
      ) => ({
        actId: String(actId),
        need: {
          ...{ block: 'billed lines', says, cure, refusal, where: OWN, want },
          otherwise: 'refuse',
        } satisfies Need,
      });
      const keeps = (
        actId: unknown,
        refusal: string,
        says: string,
        cure: string,
        ...values: readonly string[]
      ) =>
        asks(
          ...([actId, refusal, says, cure] as const),
          keptTo(design, values, { kind: 'limit', values }),
        );
      const press = `“${String(button.label)}”`;
      const issue = (item.issue as Json).operationId;
      const since = sinceBilled(design, button);
      const work = labelOf(design, source);
      const paper = labelOf(design, item.entityId);
      const day = item.documentDateFieldId;
      const posted = live(design, 'openItemPostings').some(
        (one) => one.openItemEntityId === item.entityId,
      );
      const does = (kind: string, entityId: string) =>
        live(design, 'operations').filter(
          ({ effect }) =>
            (effect as Json).kind === kind &&
            target((effect as Json).entity) === entityId,
        );
      return [
        // `suppliedLineRefusal`: edited, removed, header, source, stage.
        keeps(
          issue,
          SAID,
          `what a line was billed from has to be as it was when ${press} wrote it`,
          `Press ${press} once more, where the ${work} still has that button: it writes the line again.`,
        ),
        // The same, of the stage. Nobody holds a record back until its bill is
        // issued; pressed once more the button takes the line off.
        ...(since.lost.length
          ? [
              asks(
                issue,
                SAID,
                `the ${work} it bills has to stand in a stage that holds its lines`,
                `Let ${press} hold its lines in every stage that comes after it, or issue before the ${work} moves on.`,
                {
                  kind: 'open',
                  why: `${press} does not hold its lines while the ${work} is ${since.lost.join(' or ')}, and it can get there before this is issued; then it is refused.`,
                },
              ),
            ]
          : []),
        ...(since.writes === undefined
          ? []
          : [
              asks(
                issue,
                SAID,
                `what ${press} froze of the ${work} has to stay as it is`,
                `Let “${since.writes}” ask for nothing that ${press} freezes, or issue before.`,
                {
                  kind: 'open',
                  why: `“${since.writes}” writes a value that ${press} froze, and the button is not there afterwards; then it is refused.`,
                },
              ),
            ]),
        ...(since.off
          ? [
              keeps(
                issue,
                SAID,
                `the ${work} it bills may not be called off since`,
                `Take the line off, or put the draft away: what is called off is not billed.`,
              ),
            ]
          : []),
        // `platform.open_item_post`, where it books.
        ...(posted && typeof day === 'string'
          ? [
              keeps(
                (item.issue as Json).operationId,
                'openItemPost.unearnedSuppliedLine',
                `${nameOf(design, day)} may not be before the day that its lines were earned`,
                'Type that day or a later one.',
                day,
              ),
            ]
          : []),
        // `requireNotInvoiced`.
        ...(lines.lock ? does('updateRecordEffect', from) : []).map(
          ({ operationId }) =>
            keeps(
              operationId,
              'DOCGEN_LINE_INVOICED',
              `a line that is on ${lines.lock === 'notIssued' ? 'an issued' : 'a'} ${paper} is changed no more`,
              `Make that ${paper} void first.`,
            ),
        ),
        // `refuseBilledMove`: called off, or taken back to where it began.
        ...backOf(design, source, button).map((actId) =>
          keeps(
            actId,
            'DOCGEN_LINE_INVOICED',
            `where this calls the work off or takes it back, nothing of it may stand on an issued ${paper}`,
            `Make that ${paper} void first.`,
          ),
        ),
        // `requireChargedKept`; what still has lines is archived by nobody.
        ...does('archiveRecordEffect', from).map(({ operationId }) =>
          keeps(
            operationId,
            'DOCGEN_LINE_INVOICED',
            `what is on an issued ${paper} is not archived`,
            `Make that ${paper} void first.`,
          ),
        ),
      ];
    }),
  }),
});
