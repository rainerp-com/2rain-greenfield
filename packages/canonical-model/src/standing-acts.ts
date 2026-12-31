/**
 * STANDING-YES-1: what an owner can sign beforehand for a program of theirs, read
 * from the design alone and for every type alike: a move, a change of named
 * fields, a button that makes one record. It gives a form its shape: by which
 * amount one can be counted and what the act asks. The one judge is the database
 * (`standing_act_never`, `standing_yes_offer`): it is asked for each act before an
 * owner fills in anything, and it says which fields may be named, what the act
 * sets off, and every word that is signed. Nothing here gives a right.
 */
import { approvalAmountChoices } from './approval-amount.js';
import { PLAIN_ACT } from './app-alone.js';
import type { AskedKind } from './asked-fields.js';
import { recordReadQuery } from './record-read-query.js';
import { natureOfAct, proposalProblem } from './workflow-rests.js';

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

/** What a button says of itself that makes one record and nothing beside it. */
const ONE_RECORD: ReadonlySet<string> = new Set([
  'backLinkRelationId',
  'entityId',
  'header',
  'kind',
  'repeat',
  'stampFieldIds',
]);
/** What a button may say beside what it makes. */
const ONE_BUTTON: ReadonlySet<string> = new Set([
  'gateStateIds',
  'gateWhen',
  'label',
  'lifecycle',
  'operationId',
  'readyStateIds',
  'schemaVersion',
  'sourceEntityId',
  'target',
]);
/** What a move may say of itself and still only move the record. One with a
 * meaning calls it off, and frees what hangs on it. */
const ONE_MOVE: ReadonlySet<string> = new Set([
  'argumentFields',
  'conditions',
  'fromState',
  'kind',
  'label',
  'orderKey',
  'permission',
  'schemaVersion',
  'toState',
  'transitionId',
]);
/** Sections that define, store or show, that only ask and may refuse, or that
 * only narrow who may; any other that names an act does something with it. */
const HARMLESS =
  /^(?:assertions|changeHistories|documentTemplate(?:Pointers|Revisions)|entities|fields|fileImports|firstPages|formulaRules|mapPlacements|menuCounts|modules|operationRoleNarrowings|ownPages|permissions|queries|recordCodes|staffRoles|stateMachines|storageMappings|surfaces|workflows)$/u;
const without = (one: unknown, key: string | undefined): Row =>
  Object.fromEntries(
    Object.entries(isRow(one) ? one : {}).filter(([name]) => name !== key),
  );
/** Whose slip an act issues, and what it is put back from, is no more than its
 * name: an operation without the places that say it. */
const actsOn = (one: Row): Row => {
  const { documentPosting, lineStock } = one;
  const slip = isRow(lineStock) ? lineStock.slip : undefined;
  return {
    ...one,
    ...(isRow(lineStock) &&
      isRow(slip) && {
        lineStock: { ...lineStock, slip: without(slip, 'issueOperation') },
      }),
    ...(isRow(documentPosting) && {
      documentPosting: without(documentPosting, 'issueOperation'),
    }),
  };
};
/** Whether another part of the design names the act, by its operation or by its
 * move: a rule that books, a hold that it places or frees. A part that is new
 * counts until somebody has looked. */
const elsewhere = (design: unknown, ids: readonly string[]): boolean =>
  Object.keys(isRow(design) ? design : {}).some(
    (section) =>
      !HARMLESS.test(section) &&
      rowsOf(design, section).some(
        (one) =>
          one.operationId !== ids[0] &&
          ids.some((id) => id && named(actsOn(one), id)),
      ),
  );
const generationOf = (design: unknown, actId: string): Row =>
  rowsOf(design, 'documentGenerations').find(
    (one) => one.operationId === actId,
  ) ?? {};
/** Whether something is booked for as long as a record stands in this stage. */
const bookedIn = (design: unknown, stateId: string): boolean =>
  rowsOf(design, 'operations').some(
    ({ booking, precondition }) =>
      isRow(booking) &&
      booking.releaseOutsideStates === true &&
      named(precondition, stateId),
  );
/** What a document of goods, and a slip, say of themselves beside a plain act. */
const STOCK_KEY: Readonly<Record<string, string>> = {
  goods: 'documentPosting',
  slip: 'lineStock',
};
const plain = (one: unknown, keys: ReadonlySet<string>): boolean =>
  Object.keys(isRow(one) ? one : {}).every((key) => keys.has(key));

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
  const heldLines = new Set(
    rowsOf(design, 'operations').flatMap(({ lineStock }) =>
      isRow(lineStock) && isRow(lineStock.host)
        ? [String(lineStock.host.lineEntity)]
        : [],
    ),
  );
  const followed = new Set(
    rowsOf(design, 'recordFollowers').flatMap(({ operationId }) =>
      rowsOf(design, 'documentGenerations')
        .filter((one) => one.operationId === operationId)
        .flatMap((one) => [
          String(one.sourceEntityId),
          isRow(one.target) ? String(one.target.entityId) : '',
        ]),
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
    const found = moves.get(target(effect.transition));
    const button = rowsOf(design, 'documentGenerations').find(
      (one) => one.operationId === actId,
    );
    const makes = button?.target;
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
      !plain(without(operation, STOCK_KEY[kind]), PLAIN_ACT) ||
      !plain(found?.move, ONE_MOVE) ||
      !plain(
        without(button, kind === 'bill' ? 'rules' : undefined),
        ONE_BUTTON,
      ) ||
      // Somebody agrees to words before it, and no program does.
      (kind === 'move' && named(found!.move, 'wordsAgreed')) ||
      elsewhere(design, [actId, String(found?.move.transitionId ?? '')]) ||
      (kind === 'move' && bookedIn(design, target(found!.move.fromState))) ||
      (kind !== 'move' && [typeId, made].some((one) => heldLines.has(one))) ||
      [typeId, made].some((one) => followed.has(one)) ||
      // Lines, and what else a button may do, are counted by nothing yet.
      (kind === 'make' && !plain(makes, ONE_RECORD))
    )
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
