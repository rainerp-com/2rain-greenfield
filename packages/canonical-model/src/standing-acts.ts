/**
 * STANDING-YES-1: what an owner can sign beforehand for a program of theirs, read
 * from the design alone and for every type alike: a move, a change of named
 * fields, a button that makes one record. It says which fields may be named, by
 * which amount one can be counted, and what a stage opens. The database asks the
 * same design again (`standing_yes_never`) and has the last word; nothing here
 * gives a right.
 */
import { approvalAmountChoices } from './approval-amount.js';
import { namedFields, type NamedField } from './app-alone.js';
import type { AskedKind } from './asked-fields.js';
import { lineStockBindings } from './line-stock.js';
import { recordReadQuery } from './record-read-query.js';
import { natureOfAct, proposalProblem } from './workflow-rests.js';

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rowsOf = (from: unknown, key: string): readonly Row[] => {
  const rows = isRow(from) ? from[key] : undefined;
  return Array.isArray(rows)
    ? rows.filter(isRow).filter(({ lifecycle }) => lifecycle !== 'retired')
    : [];
};
const target = (value: unknown): string =>
  isRow(value) && typeof value.targetId === 'string' ? value.targetId : '';
const named = (value: unknown, id: string) =>
  (JSON.stringify(value) ?? '').includes(`"${id}"`);

export interface StandingAmount {
  readonly fieldId: string;
  readonly label: string;
  /** The one currency it is in; absent: each record names its own, or none. */
  readonly currencyCode?: string;
  readonly currencyFieldId?: string;
}
export interface StandingAct {
  readonly actId: string;
  readonly label: string;
  /** The type whose record the program names. */
  readonly typeId: string;
  readonly typeLabel: string;
  readonly kind: 'move' | 'set' | 'make' | 'slip' | 'bill' | 'goods';
  /** By what one act is counted beside its number: an amount that the owner picks
   * (or none), the quantity of what it moves, what the lines it makes come to, or
   * nothing at all. It follows from what the act is. */
  readonly counts: 'amount' | 'quantity' | 'total' | 'nothing';
  readonly permission: string;
  /** What the audit names it by: of a button, the making of what it makes. */
  readonly writes: string;
  /** The other types whose records it leaves behind. */
  readonly reads: readonly string[];
  /** What it may be let to fill in; only of a change. */
  readonly fields: readonly NamedField[];
  /** By what one act can be counted beside its number. */
  readonly amounts: readonly StandingAmount[];
  /** Yes-or-no fields that can keep programs away from a record. */
  readonly keepsAway: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
  /** What the stage a move leads to opens, in words. */
  readonly opens: readonly string[];
  /** What the act asks of whoever does it, and nobody but a person answers. */
  readonly asks: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly required: boolean;
    readonly kind: AskedKind | string;
  }[];
}

/** What a button says of itself that makes one record and nothing beside it. */
const ONE_RECORD: ReadonlySet<string> = new Set([
  'backLinkRelationId',
  'entityId',
  'header',
  'kind',
  'repeat',
  'stampFieldIds',
]);
/** Sections that define, store or show; any other that names a stage goes by it. */
const ONLY_SHOWS =
  /^(?:assertions|changeHistories|documentTemplate(?:Pointers|Revisions)|entities|fields|fileImports|firstPages|mapPlacements|menuCounts|modules|ownPages|permissions|queries|recordCodes|staffRoles|stateMachines|storageMappings|surfaces)$/u;
/** Whether another part of the design names a move: it does something with it, as a
 * rule that books does. A part that is new counts until somebody has looked. */
const elsewhere = (design: unknown, transitionId: string): boolean =>
  Object.entries(isRow(design) ? design : {}).some(
    ([section, rows]) =>
      !ONLY_SHOWS.test(section) &&
      section !== 'operations' &&
      section !== 'workflows' &&
      Array.isArray(rows) &&
      rows.some(
        (one) =>
          isRow(one) && one.lifecycle !== 'retired' && named(one, transitionId),
      ),
  );
const OPENS: readonly (readonly [RegExp, string])[] = [
  [/^workflows$/u, 'a workflow starts when a record comes there'],
  [
    /bill|rhythm|openItem|generation|progress|price/iu,
    'what is billed or made from a record goes by it',
  ],
  [/outside|customerLink|roleRead/iu, 'who sees a record goes by it'],
  [/stock|booking|custody|structure|supply/iu, 'stock or bookings go by it'],
  [/^formulaRules$/u, 'a rule of yours asks it'],
];

const generationOf = (design: unknown, actId: string): Row =>
  rowsOf(design, 'documentGenerations').find(
    (one) => one.operationId === actId,
  ) ?? {};
function opensOf(design: unknown, stateId: string, own: string): string[] {
  const found = new Set<string>();
  for (const [section, rows] of Object.entries(isRow(design) ? design : {}))
    if (!ONLY_SHOWS.test(section) && Array.isArray(rows))
      for (const one of rows)
        if (isRow(one) && one.operationId !== own && named(one, stateId))
          found.add(
            OPENS.find(([it]) => it.test(section))?.[1] ??
              'another part of the application goes by it',
          );
  return [...found].sort();
}

/** The types that these parts of a design name: by themselves, by a field of theirs
 * or by a link of theirs. What an act reads on its way is one of them. */
function typesNamed(design: unknown, ...parts: readonly unknown[]): string[] {
  const text = JSON.stringify(parts) ?? '';
  const has = (id: unknown) =>
    typeof id === 'string' && text.includes(`"${id}"`);
  return [
    ...new Set([
      ...rowsOf(design, 'entities').flatMap(({ entityId }) =>
        has(entityId) ? [String(entityId)] : [],
      ),
      ...rowsOf(design, 'fields').flatMap(({ entity, fieldId }) =>
        has(fieldId) ? [target(entity)] : [],
      ),
      ...rowsOf(design, 'relations').flatMap((one) =>
        has(one.relationId)
          ? [target(one.sourceEntity), target(one.targetEntity)]
          : [],
      ),
    ]),
  ].filter(Boolean);
}

/** A document that brings goods in, sends them back or takes them out. Finished
 * goods, a count and a correction are a person's. */
const GOODS: ReadonlySet<unknown> = new Set([
  'issue',
  'receive',
  'sendBack',
  'takeBack',
]);
const stockOf = (operation: Row): 'goods' | 'slip' | null => {
  const effect = isRow(operation.effect) ? operation.effect : {};
  if (effect.kind !== 'registeredCapabilityEffect') return null;
  switch (target(effect.capability)) {
    case 'northstar.inventory:capability.line_stock_draft':
      return isRow(operation.lineStock) ? 'slip' : null;
    case 'northstar.inventory:capability.posting': {
      const posting = operation.documentPosting;
      return isRow(posting) &&
        GOODS.has(posting.effect) &&
        !('gathered' in posting) &&
        !('stockBinding' in operation)
        ? 'goods'
        : null;
    }
    default:
      return null;
  }
};
/** Every act of the design that an owner can sign, for each type that has it. */
export function standingActs(design: unknown): readonly StandingAct[] {
  const entities = new Map(
    rowsOf(design, 'entities').map(({ entityId, label }) => [
      String(entityId),
      String(label ?? entityId),
    ]),
  );
  const fields = rowsOf(design, 'fields');
  const labelOf = (id: string) =>
    String(fields.find(({ fieldId }) => fieldId === id)?.label ?? id);
  const moves = new Map(
    rowsOf(design, 'stateMachines').flatMap((machine) =>
      rowsOf(machine, 'transitions').map(
        (move) => [String(move.transitionId), { machine, move }] as const,
      ),
    ),
  );
  const holds = lineStockBindings(design as never).map(
    ({ binding }) => binding,
  );
  const heldLines = new Set(
    holds.map(({ host }) => String((host as unknown as Row).lineEntity)),
  );
  const sourceOf = design as Parameters<typeof approvalAmountChoices>[0];
  const amountsOf = (typeId: string): StandingAmount[] =>
    approvalAmountChoices(sourceOf, typeId).flatMap(
      ({ asksCurrency, currencyCode, fieldId }) => {
        const own = fields.find((one) => one.fieldId === fieldId);
        // A total stands on no record: nothing in the database could count it.
        if (!fieldId || !own || target(own.entity) !== typeId) return [];
        const bound = rowsOf(design, 'entities')
          .filter(({ entityId }) => entityId === typeId)
          .flatMap(({ reportSource }) => rowsOf(reportSource, 'amounts'))
          .find((one) => one.fieldId === fieldId)?.currency;
        return [
          {
            fieldId,
            label: labelOf(fieldId),
            ...(currencyCode && { currencyCode }),
            ...(asksCurrency &&
              isRow(bound) &&
              typeof bound.fieldId === 'string' && {
                currencyFieldId: bound.fieldId,
              }),
          },
        ];
      },
    );
  return rowsOf(design, 'operations').flatMap((operation): StandingAct[] => {
    const actId = String(operation.operationId);
    const effect = isRow(operation.effect) ? operation.effect : {};
    const found = moves.get(target(effect.transition));
    const makes = rowsOf(design, 'documentGenerations').find(
      (one) => one.operationId === actId,
    )?.target;
    const kind =
      effect.kind === 'transitionStateEffect' && found
        ? 'move'
        : effect.kind === 'updateRecordEffect' &&
            operation.confirmation === 'none'
          ? 'set'
          : effect.kind === 'registeredCapabilityEffect' &&
              isRow(makes) &&
              (makes.kind === 'create' || makes.kind === 'bill')
            ? makes.kind === 'create'
              ? 'make'
              : 'bill'
            : stockOf(operation);
    if (!kind || proposalProblem(design, actId) !== null) return [];
    const host =
      kind === 'slip'
        ? (operation.lineStock as Row).host
        : kind === 'goods'
          ? (operation.documentPosting as Row).header
          : null;
    const billed =
      kind === 'bill'
        ? rowsOf(design, 'openItems').find(
            ({ entityId }) => entityId === (makes as Row).documentEntityId,
          )
        : undefined;
    // What its lines come to has to stand somewhere the database can read.
    if (kind === 'bill' && !isRow(billed?.lines)) return [];
    const made =
      kind === 'make'
        ? String((makes as Row).entityId)
        : kind === 'bill'
          ? String((makes as Row).documentEntityId)
          : '';
    const readBack = rowsOf(design, 'queries').find(
      ({ queryId }) => queryId === target(operation.readBack),
    );
    const typeId =
      (isRow(host) && String(host.entity)) ||
      (kind === 'bill' && String(generationOf(design, actId).sourceEntityId)) ||
      target(effect.entity) ||
      (found && target(found.machine.entity)) ||
      target(readBack?.sourceEntity);
    // A record that a person cannot look at is no program's either.
    if (!entities.has(typeId) || !recordReadQuery(sourceOf as never, typeId))
      return [];
    if (
      natureOfAct(design, actId) === null ||
      (kind === 'move' &&
        holds.some((one) => named(one, String(found!.move.transitionId)))) ||
      // Somebody agrees to words before it, and no program does.
      (kind === 'move' && named(found!.move, 'wordsAgreed')) ||
      (kind === 'move' &&
        elsewhere(design, String(found!.move.transitionId))) ||
      (kind !== 'move' && [typeId, made].some((one) => heldLines.has(one))) ||
      // Lines, and what else a button may do, are counted by nothing yet.
      (kind === 'make' &&
        isRow(makes) &&
        Object.keys(makes).some((key) => !ONE_RECORD.has(key)))
    )
      return [];
    const all = kind === 'set' ? namedFields(design, typeId) : [];
    const asked = found ? rowsOf(found.move, 'argumentFields') : [];
    return [
      {
        actId,
        label: String(
          (kind === 'set' ? `Change a ${entities.get(typeId)!}` : null) ??
            operation.label ??
            found?.move.label ??
            rowsOf(design, 'permissions').find(
              ({ permissionId }) =>
                permissionId === target(operation.permission),
            )?.label ??
            actId,
        ),
        typeId,
        typeLabel: entities.get(typeId)!,
        kind,
        permission: target(operation.permission),
        // The draft of a bill stands in the history of the record it bills.
        writes:
          kind === 'make'
            ? String(
                rowsOf(design, 'operations').find(
                  ({ effect: one }) =>
                    isRow(one) &&
                    one.kind === 'createRecordEffect' &&
                    target(one.entity) === made,
                )?.operationId ?? actId,
              )
            : actId,
        // A draft, a slip and a document of goods are worked out from more than
        // their own record: what their parts of the design name.
        reads:
          kind === 'bill' || kind === 'slip' || kind === 'goods'
            ? typesNamed(
                design,
                makes,
                billed,
                operation.lineStock,
                operation.documentPosting,
              ).filter((one) => entities.has(one) && one !== typeId)
            : made
              ? [made]
              : [],
        fields: all,
        counts:
          kind === 'goods'
            ? 'quantity'
            : kind === 'bill'
              ? 'total'
              : kind === 'slip'
                ? 'nothing'
                : 'amount',
        amounts:
          kind === 'bill' || kind === 'slip' || kind === 'goods'
            ? []
            : amountsOf(made || typeId),
        keepsAway: fields.flatMap((one) =>
          target(one.entity) === typeId &&
          isRow(one.fieldType) &&
          one.fieldType.kind === 'booleanFieldType'
            ? [
                {
                  fieldId: String(one.fieldId),
                  label: labelOf(String(one.fieldId)),
                },
              ]
            : [],
        ),
        opens: found ? opensOf(design, target(found.move.toState), actId) : [],
        asks: asked.map((one) => {
          const id = target(one);
          const field = fields.find(({ fieldId }) => fieldId === id);
          return {
            fieldId: id,
            label: labelOf(id),
            required: true,
            kind: isRow(field?.fieldType) ? String(field.fieldType.kind) : '',
          };
        }),
      },
    ];
  });
}
