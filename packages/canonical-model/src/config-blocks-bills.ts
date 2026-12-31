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
const itemOf = (design: unknown, goal: Json) =>
  live(design, 'openItems').find(
    ({ entityId }) => entityId === goal.documentEntityId,
  );
/** What the engine says in a sentence of its own, all under one code. */
const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
/** What a button may say of itself and of its lines, as it was pressed. */
const PARTS = [
  ...['kind', 'documentEntityId', 'counterpartyRelationId', 'currency'],
  ...['lines', 'earned', 'fenceFieldIds', 'holdStateIds', 'draftNameFieldId'],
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
    ['rules', 'readyStateIds'].find((key) => button[key] !== undefined);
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
    return 'taxCode';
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
    ask(says, { kind: 'limit', values }, cure);
  const currency = String((goal.currency as Json).fieldId);
  const customer = String(goal.counterpartyRelationId);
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
  /** A line may stay without it until the press: whoever is refused fills it in
   * there. But its box has to be there. */
  const onLines = (id: string, why: string) => {
    ask(
      `the lines need a box for ${nameOf(design, id)}, ${why}`,
      { kind: 'filled', value: id, asked: false },
      `Show ${nameOf(design, id)} on the lines.`,
      { ...here, none: 'meets' },
    );
    keeps(
      `${nameOf(design, id)} has to be filled in on every line it bills, ${why}`,
      `Make ${nameOf(design, id)} a must on the lines.`,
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
  keeps(
    `one line at least needs a ${nameOf(design, amount)} above nothing`,
    'Type an amount on a line.',
  );
  keeps(
    `${nameOf(design, amount)} of a line may not be below nothing, nor have more than 2 decimals`,
    'Type an amount of nothing or more; what is given back is credited.',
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
    if (isMust(design, to))
      onLines(from, 'because the line of the paper needs it');
  // B, “has no words for …, which the invoice line requires”.
  const words = lines.words as Json | undefined;
  if (words && isMust(design, words.toFieldId)) {
    const from = [
      words.ownFieldId,
      (words.link as Json | undefined)?.relationId,
    ].filter((one) => typeof one === 'string');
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
    needs,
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
              gives: given(goal.draftNameFieldId),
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
        draftNameFieldId
        earned:field(fieldId) earned:pressDay
        lines:relation(relationId amountFieldId copy(from to)
          words(toFieldId ownFieldId link(relationId)) lock=notIssued|notOnInvoice))`,
    openItems: `entityId counterpartyRelationId currencyFieldId lifecycle
      lines(relationId amountFieldId) issue(operationId)`,
    operations: `operationId lifecycle
      effect:updateRecordEffect effect:archiveRecordEffect
      effect:transitionStateEffect(transition@ref)`,
    surfaces: 'dataSource@ref lifecycle=active|retired form(omit)',
    queries: 'queryId sourceEntity@ref lifecycle=active|retired',
  },
  quiet: {
    'when it has to be written once more before it is issued': {
      documentGenerations: 'target:bill(fenceFieldIds holdStateIds)',
    },
    'what the thing it chose is called: that has a name': {
      documentGenerations:
        'target:bill(lines:relation(words(link(nameFieldId codeFieldId))))',
    },
  },
  open: Object.fromEntries(
    Object.entries({
      'lines:taken': 'engine: billing what was taken from stock',
      'lines:time': 'engine: billing clocked time',
      'lines:relation.role': 'engine: which kind of income a line is',
      'lines:relation.taxCode': 'engine: the tax that is set for a line',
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
      const keeps = (
        actId: unknown,
        refusal: string,
        says: string,
        cure: string,
        ...values: readonly string[]
      ) => ({
        actId: String(actId),
        need: {
          ...{ block: 'billed lines', says, cure, refusal, where: OWN },
          want: { kind: 'limit', values },
          otherwise: 'refuse',
        } satisfies Need,
      });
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
          (item.issue as Json).operationId,
          SAID,
          `what a line was billed from has to be as it was when “${String(button.label)}” wrote it`,
          `Press “${String(button.label)}” once more; it writes the line again.`,
        ),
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
