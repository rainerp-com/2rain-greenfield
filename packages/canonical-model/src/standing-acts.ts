/**
 * STANDING-YES-1: the shape of what an owner may sign beforehand for a program of
 * theirs, read from the design alone and for every type alike: a move, a change of
 * named fields, a button that makes one record. By which amount one can be counted
 * and what the act asks: that is all a form needs. The one judge is the database
 * (`standing_act_never`, `standing_yes_offer`): it is asked for each act before an
 * owner fills in anything, and it says which fields may be named, what the act
 * sets off, and every word that is signed. Nothing here gives a right.
 */
import { approvalAmountChoices } from './approval-amount.js';
import type { AskedKind } from './asked-fields.js';
import { gatheredCostOperation } from './gathered-cost.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { preparedOffers } from './prepared-acts.js';
import { entryOfActId } from './step-catalog.js';
import { recordReadQuery } from './record-read-query.js';

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** The live rows of a section; one that is a thing and no list is one row. */
const rowsOf = (from: unknown, key: string): readonly Row[] => {
  const rows = isRow(from) ? from[key] : undefined;
  return (Array.isArray(rows) ? rows : [rows])
    .filter(isRow)
    .filter(({ lifecycle }) => lifecycle !== 'retired');
};
const target = (value: unknown): string =>
  isRow(value) && typeof value.targetId === 'string' ? value.targetId : '';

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
  readonly kind:
    | 'move'
    | 'set'
    | 'make'
    | 'slip'
    | 'bill'
    | 'goods'
    | 'issue'
    | 'entry'
    | 'pay';
  /** The operation that it runs, where it is an act of an engine. */
  readonly runs?: string;
  /** By what one act is counted beside its number: an amount that the owner picks
   * (or none), the quantity of what it moves, what the lines it makes or the paper
   * it issues come to, or nothing at all. It follows from what the act is. */
  readonly counts: 'amount' | 'quantity' | 'total' | 'nothing';
  readonly permission: string;
  /** What the audit names it by: of a button, the making of what it makes. */
  readonly writes: string;
  /** The other types whose records it leaves behind. */
  readonly reads: readonly string[];
  /** By what one act can be counted beside its number. */
  readonly amounts: readonly StandingAmount[];
  /** Yes-or-no fields that can keep programs away from a record. */
  readonly keepsAway: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
  /** What the act asks of whoever does it, and nobody but a person answers. */
  readonly asks: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly required: boolean;
    readonly kind: AskedKind | string;
  }[];
}

const generationOf = (design: unknown, actId: string): Row =>
  rowsOf(design, 'documentGenerations').find(
    (one) => one.operationId === actId,
  ) ?? {};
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
  if (isRow(operation.lineStock)) return 'slip';
  const posting = operation.documentPosting;
  return isRow(posting) &&
    GOODS.has(posting.effect) &&
    !('gathers' in posting) &&
    !('stockBinding' in operation)
    ? 'goods'
    : null;
};
/** How an act issues a paper, where the design says that it is this act that does. */
const issuedBy = (design: unknown, operation: Row): Row | undefined =>
  isRow(operation.effect) &&
  target(operation.effect.capability) ===
    'northstar.openitem:capability.open_item_issue'
    ? rowsOf(design, 'openItems').find(
        ({ issue }) =>
          isRow(issue) && issue.operationId === operation.operationId,
      )
    : undefined;
/** The operation by which an act of an engine writes into the books on its one type; the database has the same closed list (`standing_runs`). */
function runsOf(design: unknown, actId: string): [Row, string] | null {
  const [offer, ...more] = preparedOffers(design).get(actId) ?? [];
  const kind = entryOfActId(actId)?.kind;
  if (!offer || more.length) return null;
  const typeId = offer.offer.entityId;
  const found =
    kind === 'turnBack'
      ? rowsOf(design, 'operations').find(
          ({ documentPosting: posting }) =>
            isRow(posting) &&
            posting.engine === JOURNAL_ENGINE &&
            isRow(posting.header) &&
            posting.header.entity === typeId,
        )
      : kind === 'costsWait' || kind === 'costsBack'
        ? gatheredCostOperation(design, typeId, 'wait')
        : kind === 'payWhole'
          ? rowsOf(design, 'operations').find(
              ({ operationId }) => operationId === offer.offer.operationIds[2],
            )
          : undefined;
  return found ? [found, typeId] : null;
}
const yesOrNo = (design: unknown, typeId: string): StandingAct['keepsAway'] =>
  rowsOf(design, 'fields').flatMap((one) =>
    target(one.entity) === typeId &&
    isRow(one.fieldType) &&
    one.fieldType.kind === 'booleanFieldType'
      ? [{ fieldId: String(one.fieldId), label: String(one.label) }]
      : [],
  );
/** The same shape of the acts of engines. */
function engineActs(design: unknown): readonly StandingAct[] {
  return [...preparedOffers(design).keys()].flatMap((actId): StandingAct[] => {
    const [operation, typeId] = runsOf(design, actId) ?? [];
    const type = rowsOf(design, 'entities').find(
      ({ entityId }) => entityId === typeId,
    );
    if (
      !operation ||
      !type ||
      !recordReadQuery(design as never, String(typeId))
    )
      return [];
    const runs = String(operation.operationId);
    return [
      {
        actId,
        label: entryOfActId(actId)!.button.label,
        typeId: typeId!,
        typeLabel: String(type.label ?? typeId),
        kind: entryOfActId(actId)!.kind === 'payWhole' ? 'pay' : 'entry',
        runs,
        counts: 'total',
        permission: target(operation.permission),
        writes: runs,
        reads: typesNamed(
          design,
          operation.documentPosting,
          operation.gatheredCost,
          entryOfActId(actId)!.kind === 'payWhole' &&
            rowsOf(design, 'openItemApplications').find(
              ({ applyOperationId }) => applyOperationId === runs,
            ),
        ).filter((one) => one !== typeId),
        amounts: [],
        keepsAway: yesOrNo(design, typeId!),
        asks: [],
      },
    ];
  });
}
/** The shape of every act that is of one of these kinds, for each type that has it.
 * Whether one may be signed for the database says, and nothing here does. */
export const standingActs = (design: unknown): readonly StandingAct[] => [
  ...designActs(design),
  ...engineActs(design),
];
function designActs(design: unknown): readonly StandingAct[] {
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
    const issued = issuedBy(design, operation);
    const found = moves.get(
      issued
        ? String((issued.issue as Row).transitionId)
        : target(effect.transition),
    );
    const button = rowsOf(design, 'documentGenerations').find(
      (one) => one.operationId === actId,
    );
    const makes = button?.target;
    const kind =
      effect.kind === 'transitionStateEffect' && found
        ? 'move'
        : effect.kind === 'updateRecordEffect'
          ? 'set'
          : effect.kind === 'registeredCapabilityEffect' &&
              isRow(makes) &&
              (makes.kind === 'create' || makes.kind === 'bill')
            ? makes.kind === 'create'
              ? 'make'
              : 'bill'
            : issued
              ? 'issue'
              : stockOf(operation);
    if (!kind) return [];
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
      (issued && String(issued.entityId)) ||
      (isRow(host) && String(host.entity)) ||
      (kind === 'bill' && String(generationOf(design, actId).sourceEntityId)) ||
      target(effect.entity) ||
      (found && target(found.machine.entity)) ||
      target(readBack?.sourceEntity);
    // A record that a person cannot look at is no program's either.
    if (!entities.has(typeId) || !recordReadQuery(sourceOf as never, typeId))
      return [];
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
          kind === 'bill' ||
          kind === 'slip' ||
          kind === 'goods' ||
          kind === 'issue'
            ? typesNamed(
                design,
                makes,
                billed,
                issued,
                operation.lineStock,
                operation.documentPosting,
              ).filter((one) => entities.has(one) && one !== typeId)
            : made
              ? [made]
              : [],
        counts:
          kind === 'goods'
            ? 'quantity'
            : kind === 'bill' || kind === 'issue'
              ? 'total'
              : kind === 'slip'
                ? 'nothing'
                : 'amount',
        amounts:
          kind === 'bill' ||
          kind === 'slip' ||
          kind === 'goods' ||
          kind === 'issue'
            ? []
            : amountsOf(made || typeId),
        keepsAway: yesOrNo(design, typeId),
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
