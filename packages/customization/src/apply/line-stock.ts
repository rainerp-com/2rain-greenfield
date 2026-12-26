/**
 * PARTS-FROM-STOCK slice 1: apply "Lines take stock" (`declareLineStock`,
 * `docs/design-notes/PARTS-FROM-STOCK.md` §4.2).
 *
 * Everything is written on a copy and committed only when every check
 * passes, as `bindRatePlan` does. The slip, its lines and the return are
 * minted with the ordinary Customize builders (record type, line table,
 * links, lifecycle), each in its own module (N4), and then every path that
 * could make, edit, ready, archive or restore one by hand is taken out
 * (A2): only the draft step makes or readies a slip.
 *
 * Apply says in a sentence what the compiler would refuse; the compiler and
 * the kernel's declaration checks stay the authority.
 */
import { COMPANY_ACCESS_INDEX, itemFlowsOf } from '@north-star/canonical-model';
import { orderedOnDerived } from './ordered-on.js';
import { INVENTORY_DOCUMENT_POSTING_ENGINE } from '../../../canonical-model/src/inventory-document-posting.js';
import {
  CUSTOMER_DECISION_STOCK_REFUSAL,
  customerDecisionStaffOnly,
  lineStockApprovalGate,
  lineStockCancellingMoves,
  lineStockEndingMoves,
  lineStockLeaveMoves,
  lineStockUnheldTakePath,
} from '../../../canonical-model/src/line-stock.js';
import {
  MOVE_KIND_SENTENCES,
  derivedHold,
  releasesWithCancels,
} from './move-meaning.js';
import {
  LINE_STOCK_DRAFT_CAPABILITY,
  deriveLineStockIds,
  hasStockCostInputs,
  takesAtCost,
  lineEntityOfRelation,
  type DeclareLineStock,
  type RecordedLineStockIds,
} from '../line-stock.js';
import {
  isLineEntity,
  linkTarget,
  recordComposition,
  statePrecondition,
} from './editor.js';
import { declareEnteredUnits } from './entered-units.js';
import { addField } from './field.js';
import { declareLifecycle } from './lifecycle.js';
import { addLineTable } from './line-table.js';
import { addLink } from './link.js';
import { addRecordType } from './record-type.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  push,
  RECORD_ACTION_DISPLAY_LIMIT,
  refusal,
  version,
} from './shared.js';

const POSTING_ENGINE = INVENTORY_DOCUMENT_POSTING_ENGINE.capabilityId;

const invalid = (message: string) =>
  refusal('CUSTOMIZE_LINE_STOCK_INVALID', message);

const ref = (kind: string, targetId: string) => ({
  kind,
  schemaVersion: version,
  targetId,
});

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;

const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';

/** Refusal sentences (design §7.1), each said once here. */
export const LINE_STOCK_SENTENCES = Object.freeze({
  notCompanyOwned:
    "Choose a record type that belongs to one company; stock comes from that company's stock.",
  isLineTable: 'Choose the record type itself, not its lines.',
  lines: 'Choose a lines table of this record type.',
  item: 'Choose a link on these lines to an Item.',
  quantity: 'Choose a number field on these lines for how many are used.',
  limitPerSlip:
    'Choose a separate required decimal on these lines for the maximum per slip. It must fit the quantity precision.',
  location:
    'Choose a link to a Location on the lines or on the record, for where stock comes from.',
  unit: 'Choose a text or choice field on these lines for the unit.',
  duplicate:
    'These lines already take stock. Change that setting instead of adding another.',
  costObject: (record: string) =>
    `${record} needs a title field before it can carry stock costs.`,
  unguardable: (record: string, block: string) =>
    `${record}'s lifecycle is also moved by ${block}, so stock cannot be kept in step with it. Remove that, or choose another record type.`,
  // Only the explicit button action is available.
  takeLater:
    'Taking stock on a move or per line is coming soon; choose a button for now.',
  costReads:
    'Include the stock cost records in this release before choosing moving average cost.',
  costSource:
    'First add a record that brings goods in at a cost, such as an arrival with a unit cost. Then lines can take stock at moving average cost.',
  costObjectLink: (record: string) =>
    `To record part costs on each ${record}, take stock with cost and mark ${record} as a cost object first.`,
  movesLater:
    'Moves that wait for stock are coming soon; leave them out for now.',
  catalog: 'The recorded stock IDs do not match this record type.',
  takeIn: (record: string) =>
    `Choose states of ${record}'s lifecycle in which the button prepares a slip.`,
  // APPROVAL-COMPOSES-1 (review fix): with an approval, stock waits for it.
  approvalSteps: (record: string) =>
    `${record}'s lifecycle has an approval. Choose the steps in which Take works; a step reached only through the approval takes nothing before it.`,
  takeBeforeApproval: (step: string, how: string | null) =>
    `Take at ${step} could run before the approval: ${how === null ? 'every new record starts there' : `the move ${how} reaches it without one`}. Choose other steps, or allow Take before the approval at ${step}.`,
  holdBeforeApproval: (move: string) =>
    `The hold on ${move} would run before the approval. Choose another move, or allow the hold before the approval on ${move}.`,
  notBeforeApproval: (what: string) =>
    `${what} is reached only through the approval; leave it out of "before the approval".`,
  noApproval: (record: string) =>
    `${record}'s lifecycle has no approval; leave out "before the approval".`,
  holdLifecycle:
    'Give this record type a lifecycle first; stock is held when the record moves.',
  holdMoves:
    'Choose moves of this record type for holding and releasing stock. A move cannot do both, and a move back to the start cannot hold.',
  // APPROVAL-COMPOSES-1 (review round 4, rule B(iii)).
  holdEnding: (record: string, moves: readonly string[]) =>
    `${moves.join(', ')} ${moves.length === 1 ? 'ends' : 'end'} the ${record}: no move leaves that step. Name ${moves.length === 1 ? 'it' : 'each'} as a move that releases the hold.`,
  // Rule B(i): the way, by move labels, that reaches a take step unheld.
  holdUnheldTake: MOVE_KIND_SENTENCES.unheldTake,
  // APPROVAL-COMPOSES-1 (review round 5, ruling 1).
  secondHold: (record: string, held: string, lines: string) =>
    `${record} already holds stock for its ${held}. For now a record type holds stock for one lines table only, so ${lines} cannot hold stock too; leave the hold out for ${lines}.`,
  enteredUnits:
    'To enter another unit, the lines need a required decimal for the stock quantity, an optional text field for the stock unit, and their own optional decimal and text fields for what the person enters.',
  // RETURN-PART-2
  partReturnsAlready: (record: string) =>
    `Part of a ${record} slip can already be put back.`,
  // PART-FOR-JOB-1
  orderedOnAlready: (record: string) =>
    `What a ${record} is short of can already be ordered for it.`,
  orderedOnTarget: (record: string) =>
    `Choose another record type you built whose lines count as On order, to order what a ${record} is short of.`,
  orderedOnLifecycle: (record: string) =>
    `${record} needs a lifecycle first: what arrives for it is held until a move ends or cancels it.`,
  // DROP-SHIP-1
  directAlready: (record: string) =>
    `The supplier can already deliver what is ordered for a ${record} to the customer.`,
  directFirst: (record: string) =>
    `First let what a ${record} is short of be ordered for it, and take its lines from stock with cost.`,
  directArrival: (order: string) =>
    `What comes on ${order} has to be received at its own cost against its lines first.`,
  directBack: (arrival: string) =>
    `First let goods of ${arrival} go back to the supplier: that is how a delivery to the customer is taken back.`,
  directAddress: (record: string) =>
    `Choose a text field of ${record} that holds the address to deliver to.`,
  tooManyActions: (record: string) =>
    `The ${record} page already shows the most actions it can; taking stock needs one more.`,
});

/** The slip's and the return's machines: what the draft step moves. */
export interface LineStockShape {
  readonly ids: RecordedLineStockIds;
  readonly noun: string;
  readonly recordLabel: string;
}

const sentenceCase = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** A label whose Customize slug is exactly `local` (no `custom_`). */
const labelForLocal = (local: string) => local.replaceAll('_', ' ');

export function declareLineStock(
  authored: Json,
  patch: DeclareLineStock,
  previous: readonly { readonly kind: string }[],
): Outcome | null {
  const namespace = namespaceOf(authored);
  const entities = list(authored, 'entities');
  const relations = list(authored, 'relations');
  const fields = list(authored, 'fields');
  const host = entities.find((e) => e.entityId === patch.recordType);
  // ---- L1
  if (
    !active(host) ||
    !isTenantId(patch.recordType) ||
    host.companyOwnership !== 'entityOwned'
  )
    return invalid(LINE_STOCK_SENTENCES.notCompanyOwned);
  if (isLineEntity(authored, patch.recordType))
    return invalid(LINE_STOCK_SENTENCES.isLineTable);
  const recordLabel = String(host.label);
  // ---- L2
  const parent = relations.find((r) => r.relationId === patch.lines);
  if (
    !active(parent) ||
    parent.ownership !== 'parentScopedChild' ||
    targetOf(parent.targetEntity) !== patch.recordType
  )
    return invalid(LINE_STOCK_SENTENCES.lines);
  const lineEntityId = String(targetOf(parent.sourceEntity));
  const lineEntity = entities.find((e) => e.entityId === lineEntityId);
  if (!active(lineEntity) || lineEntityOfRelation(patch.lines) !== lineEntityId)
    return invalid(LINE_STOCK_SENTENCES.lines);
  // COST-OBJECT-SOURCES-2 (review L5): these lines already take stock. The
  // same member, repeating every recorded choice, may only add the record's
  // cost link to an issue taken with cost; anything else stays refused below.
  const recorded = recordedLineStock(authored, patch.lines);
  if (recorded) {
    const edit = patch.direct
      ? upgradeToDirect(authored, patch, recorded, recordLabel)
      : patch.orderedOn
        ? upgradeToOrderedOn(authored, patch, recorded, recordLabel)
        : patch.partReturns
          ? upgradeToPartReturns(authored, patch, recorded, recordLabel)
          : addCostObjectLink(authored, patch, recorded, recordLabel);
    if (edit !== undefined) return edit;
  }
  if (patch.direct)
    return invalid(LINE_STOCK_SENTENCES.directFirst(recordLabel));
  // ---- L3
  const link = (relationId: string, source: string, family: string) => {
    const relation = relations.find((r) => r.relationId === relationId);
    return (
      active(relation) &&
      relation.ownership === 'reference' &&
      relation.cardinality === 'manyToOne' &&
      targetOf(relation.sourceEntity) === source &&
      targetOf(relation.targetEntity) === `${namespace}:entity.${family}`
    );
  };
  if (!link(patch.item, lineEntityId, 'item'))
    return invalid(LINE_STOCK_SENTENCES.item);
  // ---- L4
  const quantity = fields.find((f) => f.fieldId === patch.quantity);
  const quantityType = quantity?.fieldType as Json | undefined;
  if (
    !active(quantity) ||
    targetOf(quantity.entity) !== lineEntityId ||
    !(
      quantityType?.kind === 'integerFieldType' ||
      (quantityType?.kind === 'exactDecimalFieldType' &&
        Number(quantityType.scale) <= 9)
    )
  )
    return invalid(LINE_STOCK_SENTENCES.quantity);
  const scale =
    quantityType.kind === 'exactDecimalFieldType'
      ? Number(quantityType.scale)
      : 0;
  if (patch.limitPerSlip !== undefined) {
    const limit = fields.find((f) => f.fieldId === patch.limitPerSlip);
    const type = limit?.fieldType as Json | undefined;
    if (
      patch.limitPerSlip === patch.quantity ||
      !active(limit) ||
      limit.presence !== 'required' ||
      targetOf(limit.entity) !== lineEntityId ||
      type?.kind !== 'exactDecimalFieldType' ||
      !(Number(type.scale) <= scale)
    )
      return invalid(LINE_STOCK_SENTENCES.limitPerSlip);
  }
  // ---- L5
  if (
    !link(
      patch.location.link,
      patch.location.on === 'line' ? lineEntityId : patch.recordType,
      'location',
    )
  )
    return invalid(LINE_STOCK_SENTENCES.location);
  // ---- L15
  if (patch.unit !== undefined) {
    const unit = fields.find((f) => f.fieldId === patch.unit);
    const kind = (unit?.fieldType as Json | undefined)?.kind;
    if (
      !active(unit) ||
      targetOf(unit.entity) !== lineEntityId ||
      (kind !== 'textFieldType' && kind !== 'enumFieldType')
    )
      return invalid(LINE_STOCK_SENTENCES.unit);
  }
  // ---- the button take
  if (patch.take.when !== 'button')
    return invalid(LINE_STOCK_SENTENCES.takeLater);
  if ((patch.settledOn?.length ?? 0) > 0 || patch.putBackOn.length > 0)
    return invalid(LINE_STOCK_SENTENCES.movesLater);
  if (patch.costing === 'withCost' && !hasStockCostInputs(authored))
    return invalid(LINE_STOCK_SENTENCES.costReads);
  if (patch.costing === 'withCost' && !takesAtCost(authored))
    return invalid(LINE_STOCK_SENTENCES.costSource);
  if (
    patch.costObjectLink !== undefined &&
    (patch.costing !== 'withCost' ||
      !((authored.costObjects ?? []) as Json[]).some(
        (c) => c.entityId === patch.recordType,
      ))
  )
    return invalid(LINE_STOCK_SENTENCES.costObjectLink(recordLabel));
  // ---- L8: one block per line table
  if (
    previous.some(
      (member) =>
        member.kind === 'declareLineStock' &&
        (member as DeclareLineStock).lines === patch.lines,
    )
  )
    return invalid(LINE_STOCK_SENTENCES.duplicate);
  // ---- L13
  const hostTarget = linkTarget(authored, patch.recordType);
  if (!hostTarget?.companyOwned)
    return invalid(LINE_STOCK_SENTENCES.costObject(recordLabel));
  // ---- L11: the record's lifecycle, when it has one, moves only by its own moves
  const machine = list(authored, 'stateMachines').find(
    (m) => targetOf(m.entity) === patch.recordType && m.lifecycle !== 'retired',
  );
  if (machine) {
    const mover = foreignMover(authored, machine);
    if (mover)
      return invalid(LINE_STOCK_SENTENCES.unguardable(recordLabel, mover));
  }
  // ---- APPROVAL-COMPOSES-1: the take states are the record's own states
  const takeStates = patch.take.when === 'button' ? patch.take.inStates : [];
  if (takeStates !== undefined && takeStates.length > 0) {
    const known = new Set(
      ((machine?.states as Json[] | undefined) ?? []).map((st) =>
        String(st.stateId),
      ),
    );
    if (
      !machine ||
      new Set(takeStates).size !== takeStates.length ||
      takeStates.some((st) => !known.has(st))
    )
      return invalid(LINE_STOCK_SENTENCES.takeIn(recordLabel));
  }
  // ---- CUSTOM-RESERVATION-SOURCE-1: the hold moves are the record's own.
  // APPROVAL-COMPOSES-1 (review round 4, rule A): both lists are exactly
  // what the owner declared; nothing is guessed into either. MOVE-KIND-1:
  // the moves the owner declared as cancelling the record join the releases
  // (a stored fact, never a label).
  if (patch.hold) {
    const held = heldLinesLabel(authored, patch.recordType, patch.lines);
    if (held !== undefined)
      return invalid(
        LINE_STOCK_SENTENCES.secondHold(
          recordLabel,
          held,
          String(lineEntity.label),
        ),
      );
    if (!machine) return invalid(LINE_STOCK_SENTENCES.holdLifecycle);
    const moves = recordMoves(authored, machine);
    const releaseOn = patch.hold.releaseOn ?? [];
    const all = [...patch.hold.on, ...releaseOn];
    // MOVE-KIND-1: a move the owner declared as cancelling the record
    // releases; it cannot hold.
    const cancelling = lineStockCancellingMoves(
      machine,
      list(authored, 'operations'),
    );
    const holdsAndCancels = patch.hold.on.find((m) => cancelling.includes(m));
    if (holdsAndCancels !== undefined)
      return invalid(
        MOVE_KIND_SENTENCES.holdsAndCancels(
          moveLabelOf(authored, holdsAndCancels),
        ),
      );
    if (
      new Set(all).size !== all.length ||
      all.some((m) => !moves.has(m)) ||
      patch.hold.on.some((m) => moves.get(m) === targetOf(machine.initialState))
    )
      return invalid(LINE_STOCK_SENTENCES.holdMoves);
    // Rule B(iii): every move that ends the record releases, by name (a
    // cancelling move releases by its meaning).
    const unreleased = lineStockEndingMoves(
      machine,
      list(authored, 'operations'),
    ).filter(
      (m) =>
        !(releaseOn as readonly string[]).includes(m) &&
        !cancelling.includes(m),
    );
    if (unreleased.length)
      return invalid(
        LINE_STOCK_SENTENCES.holdEnding(
          recordLabel,
          unreleased.map((m) => moveLabelOf(authored, m)),
        ),
      );
  }
  // ---- APPROVAL-COMPOSES-1 (review fix; rule B(ii)): an approval gates
  // the stock
  const early = approvalGateProblem(authored, machine, patch, recordLabel);
  if (early) return invalid(early);
  // ---- Rule B(i): no way reaches a take step holding nothing.
  if (patch.hold && machine) {
    const takeStates =
      patch.take.when === 'button' ? (patch.take.inStates ?? []) : [];
    const unheld = lineStockUnheldTakePath(
      machine,
      list(authored, 'operations'),
      patch.hold.on,
      releasesWithCancels(
        machine,
        list(authored, 'operations'),
        patch.hold.releaseOn ?? [],
      ),
      takeStates,
    );
    if (unheld)
      return invalid(
        LINE_STOCK_SENTENCES.holdUnheldTake(
          String(
            (
              (machine.states as Json[]).find(
                (st) => st.stateId === unheld.state,
              ) ?? {}
            ).label ?? unheld.state,
          ),
          unheld.moves.map((m) => moveLabelOf(authored, m)),
        ),
      );
  }
  // ---- recorded IDs
  const ids = patch.ids ?? deriveLineStockIds(lineEntityId);
  const noun = (patch.noun ?? String(lineEntity.label)).trim().toLowerCase();
  const taken = new Set<string>([
    ...entities.map((e) => String(e.entityId)),
    ...list(authored, 'operations').map((o) => String(o.operationId)),
    ...list(authored, 'permissions').map((p) => String(p.permissionId)),
    ...((authored.formulaRules as Json[] | undefined) ?? []).map((r) =>
      String(r.ruleId),
    ),
  ]);
  const minted = [
    ids.slipEntityId,
    ids.slipLineEntityId,
    ids.returnEntityId,
    ids.issueOperationId,
    ids.returnOperationId,
    ids.takeOperationId,
    ids.putBackOperationId,
    ...ids.discardOperationIds,
    ids.issuePermissionId,
    ids.returnPermissionId,
    ids.draftPermissionId,
    ...ids.guardRuleIds,
  ];
  const collision = minted.find((value) => taken.has(value));
  if (collision)
    return refusal('CUSTOMIZE_DUPLICATE_LABEL', `${collision} already exists.`);

  const work = structuredClone(authored);
  // STOCK-DIMENSIONS-1: the person's quantity in any unit; the existing
  // exact conversion writes the stock quantity and the item's own unit,
  // which are what the draft step copies onto the slip.
  if (patch.enteredUnits) {
    if (patch.unit === undefined)
      return invalid(LINE_STOCK_SENTENCES.enteredUnits);
    const entered = declareEnteredUnits(
      work,
      namespace,
      lineEntityId,
      { item: patch.item, quantity: patch.quantity, unit: patch.unit },
      patch.enteredUnits,
    );
    if (entered) return entered;
  }
  const outcome = mint(work, patch, ids, {
    lineEntityId,
    noun,
    recordLabel,
    scale,
    hostLineLabel: String(lineEntity.label),
  });
  if (outcome) return outcome;
  if (patch.orderedOn) {
    const problem = addOrderedOn(work, patch, recordLabel);
    if (problem) return problem;
  }
  const decided = customerDecisionProblem(work, patch.recordType);
  if (decided) return invalid(decided);
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/**
 * HOLD-WRITERS-1 (review, lower): a customer decision link already makes a
 * move this binding now holds, releases or leaves a take step on. Said here,
 * when the hold is saved, with the sentence compile would give.
 */
function customerDecisionProblem(
  work: Json,
  recordType: string,
): string | null {
  for (const link of work.customerLinks ? list(work, 'customerLinks') : []) {
    const purpose = (link.purpose ?? {}) as Json;
    if (purpose.kind !== 'decide' || link.entityId !== recordType) continue;
    if (
      [purpose.approveOperationId, purpose.declineOperationId].some(
        (operationId) =>
          customerDecisionStaffOnly(work, recordType, String(operationId)) ===
          'stock',
      )
    )
      return `${String(link.label)} lets a customer make one of these moves. ${CUSTOMER_DECISION_STOCK_REFUSAL} Choose other moves, or change that link first.`;
  }
  return null;
}

/**
 * Review round 5, ruling 1: the label of another lines table of this record
 * type that already holds stock, read from the stored bindings (so one
 * published earlier counts too).
 */
export function heldLinesLabel(
  authored: Readonly<Record<string, unknown>>,
  recordType: string,
  lines: string,
): string | undefined {
  // Read the stored hosts as they are, without parsing the whole binding:
  // the Customize catalog calls this for every lines table, and a binding
  // that does not parse is compile's to refuse, not the catalog's to throw.
  const other = list(authored as Json, 'operations')
    .filter((o) => o.lifecycle !== 'retired')
    .map((o) => (o.lineStock as Json | undefined)?.host as Json | undefined)
    .find(
      (host) =>
        host !== undefined &&
        host !== null &&
        typeof host === 'object' &&
        (Object.hasOwn(host, 'hold') || Object.hasOwn(host, 'orderedOn')) &&
        host.entity === recordType &&
        host.lines !== lines,
    )?.lineEntity;
  return other === undefined
    ? undefined
    : String(
        list(authored as Json, 'entities').find((e) => e.entityId === other)
          ?.label ?? other,
      );
}

/**
 * APPROVAL-COMPOSES-1 (review fix): when the record's lifecycle has an
 * approval, every take step and hold move runs after it unless the owner
 * named it in `beforeApproval`, and every name there really runs before it.
 * The sentence, or null.
 */
function approvalGateProblem(
  authored: Readonly<Json>,
  machine: Json | undefined,
  patch: DeclareLineStock,
  recordLabel: string,
): string | null {
  return stockGateProblem(
    authored,
    machine,
    patch.take.when === 'button' ? patch.take.inStates : [],
    patch.hold?.on ?? [],
    patch.beforeApproval,
    recordLabel,
  );
}

/**
 * The approval check on the take steps, hold moves and the names the owner
 * allowed before the approval (HOLD-EDIT-1: shared by a fresh declaration
 * and an edit of an existing one). The sentence, or null.
 */
export function stockGateProblem(
  authored: Readonly<Json>,
  machine: Json | undefined,
  inStates: readonly string[] | undefined,
  holdOn: readonly string[],
  named:
    | {
        readonly take?: readonly string[] | undefined;
        readonly hold?: readonly string[] | undefined;
      }
    | undefined,
  recordLabel: string,
): string | null {
  const operations = list(authored, 'operations');
  const gate = lineStockApprovalGate(operations, machine, inStates, holdOn);
  if (!gate.approval)
    return named?.take?.length || named?.hold?.length
      ? LINE_STOCK_SENTENCES.noApproval(recordLabel)
      : null;
  if (!inStates?.length) return LINE_STOCK_SENTENCES.approvalSteps(recordLabel);
  const stateLabel = (stateId: string) =>
    String(
      ((machine!.states as Json[]).find((st) => st.stateId === stateId) ?? {})
        .label ?? stateId,
    );
  const moveLabel = (operationId: string) =>
    String(
      operations.find((o) => o.operationId === operationId)?.label ??
        operationId,
    );
  const take: readonly string[] = named?.take ?? [];
  const hold: readonly string[] = named?.hold ?? [];
  const missingTake = gate.takeStates.find((st) => !take.includes(st));
  if (missingTake)
    return LINE_STOCK_SENTENCES.takeBeforeApproval(
      stateLabel(missingTake),
      gate.reach.get(missingTake) ?? null,
    );
  const missingHold = gate.holdMoves.find((m) => !hold.includes(m));
  if (missingHold)
    return LINE_STOCK_SENTENCES.holdBeforeApproval(moveLabel(missingHold));
  const extraTake = take.find((st) => !gate.takeStates.includes(st));
  if (extraTake)
    return LINE_STOCK_SENTENCES.notBeforeApproval(
      `Take at ${stateLabel(extraTake)}`,
    );
  const extraHold = hold.find((m) => !gate.holdMoves.includes(m));
  if (extraHold)
    return LINE_STOCK_SENTENCES.notBeforeApproval(
      `The hold on ${moveLabel(extraHold)}`,
    );
  return null;
}

/** The take operation and issue already minted for these lines, if any. */
export function recordedLineStock(
  authored: Readonly<Json>,
  lines: string,
): { take: Json; issue: Json } | undefined {
  const operations = list(authored, 'operations');
  const take = operations.find(
    (o) =>
      active(o) &&
      ((o.lineStock as Json | undefined)?.host as Json | undefined)?.lines ===
        lines,
  );
  if (!take) return undefined;
  // A stored binding that does not parse (no slip) has no recorded issue.
  const issueId = ((take.lineStock as Json).slip as Json | undefined)
    ?.issueOperation;
  if (issueId === undefined) return undefined;
  const issue = operations.find((o) => o.operationId === issueId);
  return issue?.documentPosting ? { take, issue } : undefined;
}

/**
 * Review L5: "Lines take stock" declared without the cost link gains it by
 * the same member, every recorded choice repeated and `costObjectLink` added.
 * Only the issue's binding changes; slips already taken keep the posting the
 * release they were reviewed under gave them (COST-OBJECT-SOURCES-1 decision
 * 2). `undefined` means this is not such an edit.
 */
function addCostObjectLink(
  authored: Json,
  patch: DeclareLineStock,
  recorded: { take: Json; issue: Json },
  recordLabel: string,
): Outcome | null | undefined {
  const binding = recorded.issue.documentPosting as Json;
  if (!repeatsRecorded(patch, recorded) || patch.costObjectLink === undefined)
    return undefined;
  if (binding.costObjectLink !== undefined)
    return invalid(LINE_STOCK_SENTENCES.duplicate);
  if (
    patch.costing !== 'withCost' ||
    binding.costing !== 'movingAverage' ||
    !((authored.costObjects ?? []) as Json[]).some(
      (c) => c.entityId === patch.recordType,
    )
  )
    return invalid(LINE_STOCK_SENTENCES.costObjectLink(recordLabel));
  const work = structuredClone(authored);
  const issue = list(work, 'operations').find(
    (o) => o.operationId === recorded.issue.operationId,
  )!;
  const posting = issue.documentPosting as Json;
  posting.costObjectLink = (posting.roles as Json).costObject;
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/** The member repeats every recorded choice and asks for nothing else. */
function repeatsRecorded(
  patch: DeclareLineStock,
  recorded: { take: Json; issue: Json },
): boolean {
  const host = (recorded.take.lineStock as Json).host as Json;
  const location = host.location as Json;
  return (
    host.entity === patch.recordType &&
    host.item === patch.item &&
    host.quantity === patch.quantity &&
    host.unit === patch.unit &&
    host.limitPerSlip === patch.limitPerSlip &&
    location.on === patch.location.on &&
    location.relation === patch.location.link &&
    (patch.noun === undefined ||
      patch.noun.trim().toLowerCase() ===
        String((recorded.take.lineStock as Json).noun)) &&
    patch.enteredUnits === undefined &&
    // Review C2: the edit adds the link and nothing else. A member that also
    // asks for a hold, a take step, an approval exception, a return panel or
    // settle/put-back moves is not this edit; it falls through to the
    // "already take stock" refusal instead of being accepted with them ignored.
    patch.take.when === 'button' &&
    patch.take.inStates === undefined &&
    patch.hold === undefined &&
    patch.beforeApproval === undefined &&
    patch.returnPanel === undefined &&
    (patch.settledOn?.length ?? 0) === 0 &&
    patch.putBackOn.length === 0 &&
    (patch.ids === undefined ||
      patch.ids.issueOperationId === recorded.issue.operationId)
  );
}

/**
 * RETURN-PART-2: a published design whose slips come back whole gains part
 * returns, only by this member and with every recorded choice repeated. What
 * is taken, held or charged does not change, and returns confirmed before
 * stay what they were: everything on their slip.
 */
function upgradeToPartReturns(
  authored: Json,
  patch: DeclareLineStock,
  recorded: { take: Json; issue: Json },
  recordLabel: string,
): Outcome | null | undefined {
  const issue = recorded.issue.documentPosting as Json;
  if (
    !repeatsRecorded(patch, recorded) ||
    patch.costing !==
      (issue.costing === 'movingAverage' ? 'withCost' : 'quantityOnly') ||
    (patch.costObjectLink !== undefined) !==
      (issue.costObjectLink !== undefined)
  )
    return undefined;
  if (hasPartReturns(authored, recorded))
    return invalid(LINE_STOCK_SENTENCES.partReturnsAlready(recordLabel));
  const work = structuredClone(authored);
  const problem = addPartReturns(
    work,
    patch,
    patch.ids ?? deriveLineStockIds(lineEntityOfRelation(patch.lines)),
    String((recorded.take.lineStock as Json).noun),
    recordLabel,
  );
  if (problem) return problem;
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/**
 * PART-FOR-JOB-1: lines that already take stock can be ordered for, only by
 * this member and with every recorded choice repeated. What is taken, held or
 * charged does not change.
 */
function upgradeToOrderedOn(
  authored: Json,
  patch: DeclareLineStock,
  recorded: { take: Json; issue: Json },
  recordLabel: string,
): Outcome | null | undefined {
  const issue = recorded.issue.documentPosting as Json;
  if (
    !repeatsRecorded(patch, recorded) ||
    patch.partReturns !== undefined ||
    patch.costing !==
      (issue.costing === 'movingAverage' ? 'withCost' : 'quantityOnly') ||
    (patch.costObjectLink !== undefined) !==
      (issue.costObjectLink !== undefined)
  )
    return undefined;
  if (((recorded.take.lineStock as Json).host as Json).orderedOn !== undefined)
    return invalid(LINE_STOCK_SENTENCES.orderedOnAlready(recordLabel));
  const work = structuredClone(authored);
  const problem = addOrderedOn(work, patch, recordLabel);
  if (problem) return problem;
  const decided = customerDecisionProblem(work, patch.recordType);
  if (decided) return invalid(decided);
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/** The line table of a record type whose lines count as On order, or null. */
export function orderLineEntity(
  authored: Readonly<Json>,
  recordType: string,
): string | null {
  const found = itemFlowsOf(authored).flatMap((flow) => {
    const parent =
      flow.direction === 'supply'
        ? list(authored as Json, 'relations').find(
            (r) =>
              active(r) &&
              r.relationId === flow.parentRelationId &&
              targetOf(r.targetEntity) === recordType,
          )
        : undefined;
    return parent ? [String(targetOf(parent.sourceEntity))] : [];
  });
  return found.length === 1 ? found[0]! : null;
}

/**
 * PART-FOR-JOB-1: the order's lines gain an optional link to these lines, its
 * record a date when asked for, and the binding names both with what the
 * lifecycle derives (`lineStockArrivals`). The link and the date are ordinary
 * ones: the order's own form shows them.
 */
function addOrderedOn(
  work: Json,
  patch: DeclareLineStock,
  recordLabel: string,
): Outcome | null {
  const { recordType: order, expected } = patch.orderedOn!;
  const recorded = recordedLineStock(work, patch.lines);
  if (!recorded) return invalid(LINE_STOCK_SENTENCES.catalog);
  const type = list(work, 'entities').find((e) => e.entityId === order);
  const orderLine = orderLineEntity(work, order);
  if (
    !active(type) ||
    !isTenantId(order) ||
    type.companyOwnership !== 'entityOwned' ||
    order === patch.recordType ||
    !orderLine
  )
    return invalid(LINE_STOCK_SENTENCES.orderedOnTarget(recordLabel));
  const lineEntityId = lineEntityOfRelation(patch.lines);
  const labelOf = (entityId: string) =>
    String(
      list(work, 'entities').find((e) => e.entityId === entityId)?.label ??
        entityId,
    );
  const held = heldLinesLabel(work, patch.recordType, patch.lines);
  if (held !== undefined)
    return invalid(
      LINE_STOCK_SENTENCES.secondHold(recordLabel, held, labelOf(lineEntityId)),
    );
  const host = (recorded.take.lineStock as Json).host as Json;
  const derived = orderedOnDerived(work, patch.recordType, host);
  if (!derived)
    return invalid(LINE_STOCK_SENTENCES.orderedOnLifecycle(recordLabel));
  const before = new Set(list(work, 'relations').map((r) => r.relationId));
  const linked = addLink(work, {
    kind: 'addLink',
    entity: orderLine,
    target: lineEntityId,
    label: `For ${recordLabel}`,
  });
  if (linked) return linked;
  const relation = list(work, 'relations').find(
    (r) => !before.has(r.relationId),
  )!;
  // What was ordered stays ordered: it never keeps the line it was for.
  relation.archiveBehavior = 'retainReference';
  const expectedId = `${order.replace(':entity.', ':field.')}_expected_on`;
  if (
    expected &&
    !list(work, 'fields').some((f) => f.fieldId === expectedId && active(f))
  ) {
    const dated = addField(
      work,
      {
        kind: 'addField',
        entity: order,
        field: { label: 'Expected on', type: 'date' },
      },
      [],
    );
    if (dated) return dated;
  }
  host.orderedOn = {
    relation: relation.relationId,
    ...(expected && { expected: expectedId }),
    ...derived,
  };
  return null;
}

/** DROP-SHIP-1: the arrival that counts goods in at their own cost against the
 * lines a record's lines are ordered on, or null. */
export function directArrival(
  authored: Readonly<Json>,
  orderedRelation: string,
): {
  readonly receive: string;
  readonly entityId: string;
  readonly line: string;
  /** Its goods can go back to the supplier: that undoes a delivery. */
  readonly goesBack: boolean;
} | null {
  const relations = list(authored as Json, 'relations').filter(active);
  const orderLine = targetOf(
    relations.find((r) => r.relationId === orderedRelation)?.sourceEntity,
  );
  const operations = list(authored as Json, 'operations').filter(
    (o) => o.lifecycle !== 'retired',
  );
  const blockOf = (o: Json) => o.documentPosting as Json | undefined;
  const found = operations.flatMap((o) => {
    const block = blockOf(o);
    if (
      block?.effect !== 'receive' ||
      block.costing !== 'actual' ||
      block.gathers !== undefined
    )
      return [];
    const line = targetOf(
      relations.find(
        (r) => r.relationId === (block.lines as Json | undefined)?.relation,
      )?.sourceEntity,
    );
    return line !== undefined &&
      relations.some(
        (r) =>
          r.ownership === 'reference' &&
          targetOf(r.sourceEntity) === line &&
          targetOf(r.targetEntity) === orderLine,
      )
      ? [
          {
            receive: String(o.operationId),
            entityId: String((block.header as Json).entity),
            line: String(line),
            goesBack: operations.some(
              (b) =>
                blockOf(b)?.effect === 'sendBack' &&
                blockOf(b)?.receiveOperation === o.operationId,
            ),
          },
        ]
      : [];
  });
  return found.length === 1 ? found[0]! : null;
}

/** The text fields of a record type that can hold an address. */
export const directAddresses = (authored: Readonly<Json>, entityId: string) =>
  list(authored as Json, 'fields').filter(
    (f) =>
      active(f) &&
      targetOf(f.entity) === entityId &&
      (f.fieldType as Json | undefined)?.kind === 'textFieldType' &&
      f.fieldId !== `${entityId.replace(':entity.', ':field.')}_name` &&
      !((authored.logicalFields ?? []) as Json[]).some(
        (d) => d.fieldId === f.fieldId && d.logicalType !== 'longText',
      ),
  );

/**
 * DROP-SHIP-1: lines that can be ordered for gain "Supplier delivers it", the
 * order gains "Deliver to" and a slip's line can name the arrival it left with.
 * Only by this member and with every recorded choice repeated.
 */
function upgradeToDirect(
  authored: Json,
  patch: DeclareLineStock,
  recorded: { take: Json; issue: Json },
  recordLabel: string,
): Outcome | null | undefined {
  const issue = recorded.issue.documentPosting as Json;
  if (
    !repeatsRecorded(patch, recorded) ||
    patch.partReturns !== undefined ||
    patch.orderedOn !== undefined ||
    patch.costing !==
      (issue.costing === 'movingAverage' ? 'withCost' : 'quantityOnly') ||
    (patch.costObjectLink !== undefined) !==
      (issue.costObjectLink !== undefined)
  )
    return undefined;
  const on = ((recorded.take.lineStock as Json).host as Json).orderedOn as
    Json | undefined;
  if (!on || issue.costing !== 'movingAverage')
    return invalid(LINE_STOCK_SENTENCES.directFirst(recordLabel));
  if (on.direct !== undefined)
    return invalid(LINE_STOCK_SENTENCES.directAlready(recordLabel));
  const work = structuredClone(authored);
  const labelOf = (entityId: string) =>
    String(
      list(work, 'entities').find((e) => e.entityId === entityId)?.label ??
        entityId,
    );
  const orderLine = String(
    targetOf(
      list(work, 'relations').find((r) => r.relationId === on.relation)
        ?.sourceEntity,
    ),
  );
  const order = String(
    targetOf(
      list(work, 'relations').find(
        (r) =>
          active(r) &&
          r.ownership === 'parentScopedChild' &&
          targetOf(r.sourceEntity) === orderLine,
      )?.targetEntity,
    ),
  );
  const arrival = directArrival(work, String(on.relation));
  if (!arrival)
    return invalid(LINE_STOCK_SENTENCES.directArrival(labelOf(order)));
  if (!arrival.goesBack)
    return invalid(LINE_STOCK_SENTENCES.directBack(labelOf(arrival.entityId)));
  if (
    !directAddresses(work, patch.recordType).some(
      (f) => f.fieldId === patch.direct!.address,
    )
  )
    return invalid(LINE_STOCK_SENTENCES.directAddress(recordLabel));
  const lineEntityId = lineEntityOfRelation(patch.lines);
  const minted = (entityId: string, local: string) =>
    `${entityId.replace(':entity.', ':field.')}_${local}`;
  const before = new Set(list(work, 'relations').map((r) => r.relationId));
  const slipLine = String(
    targetOf(
      list(work, 'relations').find(
        (r) => r.relationId === (issue.lines as Json).relation,
      )?.sourceEntity,
    ),
  );
  const problem =
    addField(
      work,
      {
        kind: 'addField',
        entity: lineEntityId,
        field: { label: 'Supplier delivers it', type: 'yesNo' },
      },
      [],
    ) ??
    addField(
      work,
      {
        kind: 'addField',
        entity: order,
        field: { label: 'Deliver to', type: 'longText' },
      },
      [],
    ) ??
    addLink(work, {
      kind: 'addLink',
      entity: slipLine,
      label: 'Delivered with',
      target: arrival.line,
    });
  if (problem) return problem;
  const link = list(work, 'relations').find((r) => !before.has(r.relationId))!;
  // A slip keeps the arrival it left with, whatever becomes of that record.
  link.archiveBehavior = 'retainReference';
  const take = list(work, 'operations').find(
    (o) => o.operationId === recorded.take.operationId,
  )!;
  (((take.lineStock as Json).host as Json).orderedOn as Json).direct = {
    field: minted(lineEntityId, 'supplier_delivers_it'),
    address: {
      from: patch.direct!.address,
      to: minted(order, 'deliver_to'),
    },
    arrivalLine: link.relationId,
    receive: arrival.receive,
  };
  for (const key of Object.keys(work)) authored[key] = work[key];
  return null;
}

/** Whether the return these lines use already has lines of its own. */
export function hasPartReturns(
  authored: Readonly<Json>,
  recorded: { take: Json },
): boolean {
  const back = (recorded.take.lineStock as Json).return as Json;
  const posting = list(authored, 'operations').find(
    (o) => o.operationId === back.returnOperation,
  )?.documentPosting as Json | undefined;
  return posting?.lines !== undefined;
}

/**
 * RETURN-PART-2: gives the return its own lines (one per slip line, with the
 * quantity that comes back), the answer to "Send them again?" and, where
 * locations carry an inventory status, a place for goods that are not to be
 * offered again. A new design and an upgraded one get exactly the same parts.
 */
function addPartReturns(
  work: Json,
  patch: DeclareLineStock,
  ids: RecordedLineStockIds,
  noun: string,
  recordLabel: string,
): Outcome | null {
  const namespace = namespaceOf(work);
  const back = ids.returnEntityId;
  const lines = `${back}_lines`;
  const returnLocal = localOf(back);
  const slipLocal = localOf(ids.slipEntityId);
  const operation = (operationId: string) =>
    list(work, 'operations').find((o) => o.operationId === operationId);
  const issue = operation(ids.issueOperationId)?.documentPosting as
    Json | undefined;
  const posting = operation(ids.returnOperationId);
  const take = operation(ids.takeOperationId);
  const quantity = list(work, 'fields').find(
    (f) => f.fieldId === (issue?.roles as Json | undefined)?.quantity,
  )?.fieldType as Json | undefined;
  if (
    !issue ||
    !posting?.documentPosting ||
    !take?.lineStock ||
    quantity?.kind !== 'exactDecimalFieldType'
  )
    return invalid(LINE_STOCK_SENTENCES.catalog);
  const before = new Set(list(work, 'relations').map((r) => r.relationId));
  const slipLine = String(ids.slipLineEntityId);
  const place = `${namespace}:entity.location`;
  const heldBack = list(work, 'fields').some(
    (f) =>
      f.fieldId === `${namespace}:field.location_status` &&
      f.lifecycle !== 'retired',
  );
  const sendAgain = `${namespace}:field.${returnLocal}_send_them_again`;
  const problem =
    addField(
      work,
      {
        kind: 'addField',
        entity: back,
        field: {
          label: 'Send them again',
          type: 'choice',
          options: ['Yes', 'No'],
        },
      },
      [],
    ) ??
    addLineTable(work, {
      kind: 'addLineTable',
      entity: back,
      label: 'Lines',
      fields: [
        // Exactly what a slip line can state, so a rest can always come back.
        {
          label: 'Quantity',
          type: 'exactDecimal',
          precision: Number(quantity.precision),
          scale: Number(quantity.scale),
          required: true,
        },
        { label: 'Unit', type: 'text', required: true },
        // Of that, what the order no longer owes: written at confirm.
        {
          label: 'Not sent again',
          type: 'exactDecimal',
          precision: Number(quantity.precision),
          scale: Number(quantity.scale),
        },
      ],
    }) ??
    addLink(work, {
      kind: 'addLink',
      entity: lines,
      label: 'Slip line',
      target: slipLine,
      required: true,
    }) ??
    // On the new line, never on the return: a link added later to a type in
    // use must not point to a record every company shares.
    (heldBack
      ? addLink(work, {
          kind: 'addLink',
          entity: lines,
          label: 'Put in',
          target: place,
        })
      : null);
  if (problem) return problem;
  const made = list(work, 'relations').filter((r) => !before.has(r.relationId));
  const link = (source: string, target: string) => {
    const relation = made.find(
      (r) =>
        targetOf(r.sourceEntity) === source &&
        targetOf(r.targetEntity) === target,
    );
    if (relation && relation.ownership !== 'parentScopedChild')
      relation.archiveBehavior = 'restrict';
    return relation && String(relation.relationId);
  };
  const relation = link(lines, back);
  const originalLine = link(lines, slipLine);
  const putIn = heldBack ? link(lines, place) : undefined;
  const answer = (label: string) =>
    (
      (
        list(work, 'fields').find((f) => f.fieldId === sendAgain)?.fieldType as
          Json | undefined
      )?.options as Json[] | undefined
    )?.find((o) => o.label === label)?.optionId;
  const yes = answer('Yes');
  const no = answer('No');
  if (!relation || !originalLine || !yes || !no || (heldBack && !putIn))
    return invalid(LINE_STOCK_SENTENCES.catalog);
  const binding = posting.documentPosting as Json;
  posting.documentPosting = {
    ...binding,
    bindingVersion: 'documentStock/v7',
    lines: {
      entity: lines,
      relation,
      originalLine,
      quantity: `${lines.replace(':entity.', ':field.')}_quantity`,
      ...(putIn && { place: putIn }),
    },
  };
  const stock = take.lineStock as Json;
  take.lineStock = {
    ...stock,
    return: {
      ...(stock.return as Json),
      sendAgain: {
        field: sendAgain,
        yes,
        no,
        closed: `${lines.replace(':entity.', ':field.')}_not_sent_again`,
      },
    },
  };
  // Nobody makes or edits a return by hand, its lines included.
  scrubSurfaces(work, new Set(), [returnLocal]);
  ownedByHost(work, patch.recordType, [returnLocal]);

  // ---- the button on the slip's page, there already or not
  const slipDetail = list(work, 'surfaces').find(
    (s) => s.surfaceId === `${namespace}:surface.${slipLocal}_detail`,
  );
  const actionId = ids.putBackOperationId.replace(':operation.', ':action.');
  const button = () =>
    (
      (slipDetail?.composition as Json | undefined)?.actions as
        Json[] | undefined
    )?.find((a) => a.actionId === actionId);
  if (!button()) {
    const shown = addReturnPanel(
      work,
      {
        ids,
        noun,
        slipHost: String((stock.slip as Json).host),
        returnSlip: String((binding.roles as Json).originalIssue),
        takenAt: String((issue.roles as Json).effectiveAt),
        returnedAt: String((binding.roles as Json).effectiveAt),
      },
      `${recordLabel} ${noun} slip`,
    );
    if (shown) return shown;
  }
  const shown = button();
  if (!shown) return invalid(LINE_STOCK_SENTENCES.catalog);
  shown.label = 'Put back';
  shown.description =
    'Say how many of each line come back. Stock changes only after you confirm the return. Nothing is credited by it.';
  return null;
}

/** The pages of a record's stock documents belong to the record's workspace. */
function ownedByHost(work: Json, hostType: string, locals: readonly string[]) {
  const hostList = `${namespaceOf(work)}:surface.${localOf(hostType)}_list`;
  for (const surface of list(work, 'surfaces')) {
    const workspace = surface.workspace as Json | undefined;
    if (
      workspace?.ownerSurfaceId !== undefined &&
      locals.some((local) =>
        String(workspace.ownerSurfaceId).includes(`.${local}_`),
      )
    )
      workspace.ownerSurfaceId = hostList;
  }
}
/**
 * The first thing other than the record's own generic moves that moves its
 * machine. APPROVAL-COMPOSES-1: an approval is not one. It gates a generic
 * move, which the generic writer still performs: the "nothing waiting"
 * check, the hold and the decision's consumption all run in that move's one
 * transaction, under the record's row lock.
 */
function foreignMover(authored: Readonly<Json>, machine: Json): string | null {
  const operations = list(authored, 'operations');
  for (const operation of operations) {
    if (operation.lifecycle === 'retired') continue;
    const block = operation.documentPosting as Json | undefined;
    if (
      block &&
      (block.header as Json | undefined)?.entity === targetOf(machine.entity)
    )
      return String(operation.label ?? 'a posting');
  }
  return null;
}

interface MintContext {
  readonly lineEntityId: string;
  readonly noun: string;
  readonly recordLabel: string;
  readonly scale: number;
  readonly hostLineLabel: string;
}

function mint(
  work: Json,
  patch: DeclareLineStock,
  ids: RecordedLineStockIds,
  context: MintContext,
): Outcome | null {
  const namespace = namespaceOf(work);
  const { noun, recordLabel } = context;
  const slipLabel = `${recordLabel} ${noun} slip`;
  const returnLabel = `${recordLabel} ${noun} return`;
  const slipLocal = localOf(ids.slipEntityId);
  const returnLocal = localOf(ids.returnEntityId);
  const id = (kind: string, local: string) => `${namespace}:${kind}.${local}`;
  const name = { label: 'Name', type: 'text', required: true } as const;

  // ---- the slip, its lines and the return, with the ordinary builders
  for (const [local, label] of [
    [slipLocal, slipLabel],
    [returnLocal, returnLabel],
  ] as const) {
    const made = addRecordType(work, {
      kind: 'addRecordType',
      label: labelForLocal(local.replace(/^custom_/u, '')),
      fields: [name],
      companyOwnership: 'entityOwned',
      companyAccessIndex: COMPANY_ACCESS_INDEX,
    });
    if (made) return made;
    if (!list(work, 'entities').some((e) => e.entityId === id('entity', local)))
      return invalid(LINE_STOCK_SENTENCES.catalog);
    relabel(work, id('entity', local), local, label);
  }
  const instant = (local: string, label: string, orderKey: number) => {
    const fieldId = id(
      'field',
      `${local}_${label.toLowerCase().replace(' ', '_')}`,
    );
    push(work, 'fields', {
      classification: 'internal',
      collation: 'binary',
      defaultSemantics: 'none',
      entity: ref('entityReference', id('entity', local)),
      fieldId,
      fieldType: {
        kind: 'dateTimeFieldType',
        precision: 'millisecond',
        schemaVersion: version,
        timezoneSemantics: 'utcInstant',
      },
      kind: 'fieldDefinition',
      label,
      orderKey,
      presence: 'required',
      reportable: true,
      schemaVersion: version,
      searchable: false,
    });
    // Shown on the slip's list and record page, as a declared field is.
    for (const queryType of ['get', 'list']) {
      const query = list(work, 'queries').find(
        (q) => q.queryId === id('query', `${local}_${queryType}`),
      )!;
      const selections = query.selections as Json[];
      selections.push({
        field: ref('fieldReference', fieldId),
        kind: 'querySelection',
        orderKey:
          Math.max(
            0,
            ...selections.map((selection) => Number(selection.orderKey)),
          ) + 10,
        schemaVersion: version,
        selectionId: id('selection', `${localOf(fieldId)}_${queryType}`),
      });
    }
    return fieldId;
  };
  const takenAt = instant(slipLocal, 'Taken at', 20);
  const returnedAt = instant(returnLocal, 'Returned at', 20);

  const linked = (
    entity: string,
    label: string,
    target: string,
    archiveBehavior: 'restrict' | 'retainReference',
  ): string | Outcome => {
    const before = new Set(list(work, 'relations').map((r) => r.relationId));
    const made = addLink(work, {
      kind: 'addLink',
      entity,
      label,
      target,
      required: true,
    });
    if (made) return made;
    const relation = list(work, 'relations').find(
      (r) => !before.has(r.relationId),
    )!;
    relation.archiveBehavior = archiveBehavior;
    return String(relation.relationId);
  };
  const slipHost = linked(
    ids.slipEntityId,
    recordLabel,
    patch.recordType,
    'retainReference',
  );
  if (typeof slipHost !== 'string') return slipHost;
  const madeLines = addLineTable(work, {
    kind: 'addLineTable',
    entity: ids.slipEntityId,
    label: 'Lines',
    fields: [
      {
        label: 'Quantity',
        ...(patch.limitPerSlip === undefined
          ? { type: 'decimal' as const }
          : { type: 'exactDecimal' as const, precision: 20 + context.scale }),
        scale: context.scale,
        required: true,
      },
      { label: 'Unit', type: 'text', required: true },
      // LOT-SERIAL-2: one slip line takes one lot or serial of its item;
      // several of them are several lines. Empty for an item without one.
      { label: 'Lot or serial', type: 'text' },
    ],
  });
  if (madeLines) return madeLines;
  if (!list(work, 'entities').some((e) => e.entityId === ids.slipLineEntityId))
    return invalid(LINE_STOCK_SENTENCES.catalog);
  const slipLines = `${ids.slipLineEntityId.replace(':entity.', ':relation.')}_parent`;
  const slipLineLocal = localOf(ids.slipLineEntityId);
  const lineItem = linked(
    ids.slipLineEntityId,
    'Item',
    `${namespace}:entity.item`,
    'restrict',
  );
  if (typeof lineItem !== 'string') return lineItem;
  const lineLocation = linked(
    ids.slipLineEntityId,
    'Location',
    `${namespace}:entity.location`,
    'restrict',
  );
  if (typeof lineLocation !== 'string') return lineLocation;
  const lineHostLine = linked(
    ids.slipLineEntityId,
    `${recordLabel} line`,
    context.lineEntityId,
    'retainReference',
  );
  if (typeof lineHostLine !== 'string') return lineHostLine;
  const returnSlip = linked(
    ids.returnEntityId,
    sentenceCase(`${noun} slip`),
    ids.slipEntityId,
    'restrict',
  );
  if (typeof returnSlip !== 'string') return returnSlip;
  const returnHost = linked(
    ids.returnEntityId,
    recordLabel,
    patch.recordType,
    'retainReference',
  );
  if (typeof returnHost !== 'string') return returnHost;

  // ---- lifecycles: Draft -> Ready (the draft step) -> Taken / Returned
  // (the engine only, terminal), Ready -> Discarded (a person)
  for (const [entity, done] of [
    [ids.slipEntityId, 'Taken'],
    [ids.returnEntityId, 'Returned'],
  ] as const) {
    const made = declareLifecycle(work, {
      kind: 'declareLifecycle',
      entity,
      initial: 'Draft',
      states: [
        { label: 'Draft' },
        { label: 'Ready', role: 'attention' },
        { label: done, role: 'success' },
        { label: 'Discarded' },
      ],
      transitions: [
        { label: 'Ready', from: 'Draft', to: 'Ready' },
        { label: 'Discard', from: 'Ready', to: 'Discarded' },
      ],
    });
    if (made) return made;
  }
  const stateField = (local: string) =>
    `${namespace}:derived_state_field.machine.${local}`;
  const state = (local: string, name: string) =>
    id('state', `${local}_${name}`);

  // ---- A2: no hand path can move stock. The compiler owes every record
  // type its generic writers, the runtime runs them at o0, and release
  // verification creates a fresh record of every type, so they stay. A
  // create always starts in Draft; the others hold only in Draft:
  //   - nothing readies a Draft slip: the Ready move has no operation, and
  //     only the draft step performs it, as a declared capability move, on
  //     the slip it makes in the same transaction;
  //   - the kernel posts only from Ready, and only Ready slips wait, so a
  //     slip made by hand stays inert in Draft until someone archives it;
  //   - a Ready slip is frozen: update, archive and restore refuse outside
  //     Draft (the kernel's freeze check), and slip lines inherit the
  //     header's update precondition as their parent guard.
  const removedOperations = new Set(
    [slipLocal, returnLocal].map((local) =>
      id('operation', `${local}_action_ready`),
    ),
  );
  work.operations = list(work, 'operations').filter(
    (o) => !removedOperations.has(String(o.operationId)),
  );
  for (const local of [slipLocal, returnLocal])
    for (const [action, stateName] of [
      ['update', 'draft'],
      ['archive', 'draft'],
      ['restore', 'draft'],
    ] as const) {
      const operation = list(work, 'operations').find(
        (o) => o.operationId === id('operation', `${local}_${action}`),
      )!;
      operation.precondition = statePrecondition(
        stateField(local),
        state(local, stateName),
      );
    }
  scrubSurfaces(work, removedOperations, [slipLocal, returnLocal]);
  // The slip and return pages belong to the record's workspace: they are
  // reached from its panel, never from the menu (§4.2 item 10).
  ownedByHost(work, patch.recordType, [slipLocal, returnLocal]);

  // One fixed method for both operations. A return restores the same
  // components that were frozen by its issue.
  const costing =
    patch.costing === 'withCost' ? 'movingAverage' : 'quantityOnly';
  // ---- the engine's two operations, each confirmed by a person
  const slipModule = id('module', slipLocal);
  const returnModule = id('module', returnLocal);
  push(
    work,
    'permissions',
    {
      action: 'transition',
      kind: 'permissionDefinition',
      label: `Take ${noun} from stock on ${recordLabel}`,
      permissionId: ids.issuePermissionId,
      resource: ref('entityReference', ids.slipEntityId),
      schemaVersion: version,
    },
    {
      action: 'transition',
      kind: 'permissionDefinition',
      label: `Put ${noun} back on ${recordLabel}`,
      permissionId: ids.returnPermissionId,
      resource: ref('entityReference', ids.returnEntityId),
      schemaVersion: version,
    },
    // N4: the draft's resource is the slip, never the record.
    {
      action: 'create',
      kind: 'permissionDefinition',
      label: `Take and put back ${noun} on ${recordLabel}`,
      permissionId: ids.draftPermissionId,
      resource: ref('entityReference', ids.slipEntityId),
      schemaVersion: version,
    },
  );
  const engineOperation = (
    operationId: string,
    label: string,
    module: string,
    local: string,
    permissionId: string,
    block: Json,
  ) => ({
    confirmation: 'humanRequired',
    documentPosting: block,
    effect: {
      capability: ref('capabilityReference', POSTING_ENGINE),
      kind: 'registeredCapabilityEffect',
      schemaVersion: version,
    },
    kind: 'operationDefinition',
    label,
    module: ref('moduleReference', module),
    operationId,
    permission: ref('permissionReference', permissionId),
    precondition: statePrecondition(stateField(local), state(local, 'ready')),
    readBack: ref('queryReference', id('query', `${local}_get`)),
    schemaVersion: version,
    tier: 'o1',
  });
  const slipFieldId = (label: string) =>
    id('field', `${slipLineLocal}_${label}`);
  push(
    work,
    'operations',
    engineOperation(
      ids.issueOperationId,
      'Take from stock',
      slipModule,
      slipLocal,
      ids.issuePermissionId,
      {
        bindingVersion: 'documentStock/v3',
        engine: POSTING_ENGINE,
        header: { entity: ids.slipEntityId },
        lines: { relation: slipLines },
        state: {
          field: stateField(slipLocal),
          from: state(slipLocal, 'ready'),
          to: state(slipLocal, 'taken'),
        },
        roles: {
          effectiveAt: takenAt,
          quantity: slipFieldId('quantity'),
          unit: slipFieldId('unit'),
          item: lineItem,
          location: lineLocation,
          costObject: slipHost,
          trackingNumber: slipFieldId('lot_or_serial'),
        },
        options: {},
        effect: 'issue',
        costing,
        ...(patch.costObjectLink ? { costObjectLink: slipHost } : {}),
      },
    ),
    engineOperation(
      ids.returnOperationId,
      'Put back in stock',
      returnModule,
      returnLocal,
      ids.returnPermissionId,
      {
        bindingVersion: 'documentStock/v3',
        engine: POSTING_ENGINE,
        header: { entity: ids.returnEntityId },
        state: {
          field: stateField(returnLocal),
          from: state(returnLocal, 'ready'),
          to: state(returnLocal, 'returned'),
        },
        roles: { effectiveAt: returnedAt, originalIssue: returnSlip },
        options: {},
        effect: 'return',
        costing,
        issueOperation: ids.issueOperationId,
      },
    ),
  );

  // ---- the draft step: Take {noun} from stock (§5.1). It declares the
  // moves it performs (X30 capability moves): a slip readied in the same
  // transaction it is made in, and the guarded discard of a stale slip or
  // return (N8).
  const transition = (local: string, name: string) =>
    ref('transitionReference', id('transition', `${local}_${name}`));
  push(work, 'operations', {
    confirmation: 'none',
    effect: {
      capability: ref('capabilityReference', LINE_STOCK_DRAFT_CAPABILITY),
      kind: 'registeredCapabilityEffect',
      schemaVersion: version,
      transitions: [
        transition(slipLocal, 'ready'),
        transition(slipLocal, 'discard'),
        transition(returnLocal, 'discard'),
      ],
    },
    kind: 'operationDefinition',
    label: sentenceCase(`take ${noun} from stock`),
    module: ref('moduleReference', slipModule),
    operationId: ids.takeOperationId,
    permission: ref('permissionReference', ids.draftPermissionId),
    readBack: ref('queryReference', id('query', `${slipLocal}_get`)),
    schemaVersion: version,
    tier: 'o1',
    // The compiled binding the draft step and the "nothing waiting" checks
    // read (rung 92). Every move back into the record's initial state is
    // listed, exactly, as X3 binds every move into a guarded state.
    lineStock: {
      bindingVersion: 'lineStock/v1',
      noun,
      host: {
        entity: patch.recordType,
        lineEntity: context.lineEntityId,
        lines: patch.lines,
        item: patch.item,
        quantity: patch.quantity,
        ...(patch.limitPerSlip !== undefined && {
          limitPerSlip: patch.limitPerSlip,
        }),
        ...(patch.unit === undefined ? {} : { unit: patch.unit }),
        location: { on: patch.location.on, relation: patch.location.link },
        reopenMoves: reopenMoves(work, patch.recordType),
        ...takeInBinding(work, patch),
        ...(patch.hold && holdBinding(work, { ...patch, hold: patch.hold })),
        ...beforeApprovalBinding(work, patch),
      },
      slip: {
        issueOperation: ids.issueOperationId,
        host: slipHost,
        hostLine: lineHostLine,
      },
      return: { returnOperation: ids.returnOperationId, host: returnHost },
    },
  });
  // The return draft has its own writer and reads back the resulting return.
  push(work, 'operations', {
    confirmation: 'none',
    effect: {
      capability: ref('capabilityReference', LINE_STOCK_DRAFT_CAPABILITY),
      kind: 'registeredCapabilityEffect',
      schemaVersion: version,
      transitions: [transition(returnLocal, 'ready')],
    },
    kind: 'operationDefinition',
    label: sentenceCase(`put ${noun} back`),
    module: ref('moduleReference', returnModule),
    operationId: ids.putBackOperationId,
    permission: ref('permissionReference', ids.draftPermissionId),
    readBack: ref('queryReference', id('query', `${returnLocal}_get`)),
    schemaVersion: version,
    tier: 'o1',
  });
  // ---- surfaces on the record's page (§4.2 item 10): the Take button, and
  // a "{Noun} from stock" panel listing its slips, each opening its page.
  const hostLocal = localOf(patch.recordType);
  const detail = list(work, 'surfaces').find(
    (s) => s.surfaceId === id('surface', `${hostLocal}_detail`),
  );
  if (!detail || detail.surfaceRole !== 'record')
    return invalid(LINE_STOCK_SENTENCES.notCompanyOwned);
  const composition = recordComposition(work, detail, patch.recordType);
  const actions = composition.actions as Json[];
  if (actions.length + 2 > RECORD_ACTION_DISPLAY_LIMIT)
    return invalid(LINE_STOCK_SENTENCES.tooManyActions(recordLabel));
  actions.push({
    actionId: ids.takeOperationId.replace(':operation.', ':action.'),
    label: sentenceCase(`take ${noun} from stock`),
    description: `Prepare a slip of the ${noun} on these lines. Nothing leaves stock until a person confirms the slip.`,
    orderKey: nextOrder(actions),
    conditions: [],
    inputs: [],
    steps: [draftStep(ids.takeOperationId)],
  });
  const panels: StockPanels = {
    ids,
    noun,
    slipHost,
    returnSlip,
    takenAt,
    returnedAt,
  };
  addPanel(work, panels, composition, 'slip');
  if (patch.returnPanel) {
    const problem = addReturnPanel(work, panels, slipLabel);
    if (problem) return problem;
  }
  if (patch.partReturns) {
    const problem = addPartReturns(work, patch, ids, noun, recordLabel);
    if (problem) return problem;
  }
  const requirements = list(work, 'capabilityRequirements');
  if (!requirements.some((r) => r.capabilityId === LINE_STOCK_DRAFT_CAPABILITY))
    push(work, 'capabilityRequirements', {
      capabilityId: LINE_STOCK_DRAFT_CAPABILITY,
      capabilityVersion: 1,
      declaredEffects: ['recordMutation'],
      kind: 'capabilityRequirement',
      requiredProjections: [
        'storage',
        'policy',
        'query',
        'operation',
        'surface',
        'agent',
        'reporting',
        'verification',
      ],
      schemaVersion: version,
      supportStatus: 'supported',
    });
  return null;
}

/** What the two panels of a record's stock documents name. */
interface StockPanels {
  readonly ids: RecordedLineStockIds;
  readonly noun: string;
  readonly slipHost: string;
  readonly returnSlip: string;
  readonly takenAt: string;
  readonly returnedAt: string;
}

const draftStep = (operationId: string) => ({
  stepId: operationId.replace(':operation.', ':step.'),
  operation: ref('operationReference', operationId),
  bindings: [
    { path: ['recordId'], value: { source: 'record', field: 'recordId' } },
  ],
});

// Both panels list the documents that point to the current record. A
// row opens the selected document for review, never the parent record.
function addPanel(
  work: Json,
  panels: StockPanels,
  parent: Json,
  kind: 'slip' | 'return',
) {
  const { ids, noun, slipHost, returnSlip, takenAt, returnedAt } = panels;
  const namespace = namespaceOf(work);
  const id = (k: string, local: string) => `${namespace}:${k}.${local}`;
  const stateField = (local: string) =>
    `${namespace}:derived_state_field.machine.${local}`;
  const isReturn = kind === 'return';
  const local = localOf(isReturn ? ids.returnEntityId : ids.slipEntityId);
  const actions = parent.actions as Json[];
  const children = (parent.children ??= []) as Json[];
  const datasetId = id('dataset', `${local}_panel`);
  actions.push({
    actionId: id('action', `${local}_open`),
    presentation: { placement: 'row' },
    label: isReturn ? 'Open return' : sentenceCase(`open ${noun} slip`),
    description: isReturn
      ? 'Open the return to review, confirm or discard it.'
      : 'Open the slip to take it from stock or discard it.',
    orderKey: nextOrder(actions),
    datasetId,
    conditions: [],
    inputs: [],
    steps: [],
    navigate: {
      surface: ref('surfaceReference', id('surface', `${local}_detail`)),
      query: ref('queryReference', id('query', `${local}_get`)),
      record: { source: 'selected', field: 'recordId' },
    },
  });
  const column = (
    suffix: string,
    label: string,
    field: string,
    role: string,
    priority: number,
  ) => ({
    columnId: id('column', `${local}_panel_${suffix}`),
    label,
    orderKey: priority,
    field,
    presentation: { role, priority },
  });
  children.push({
    datasetId,
    label: isReturn ? 'Returns' : sentenceCase(`${noun} from stock`),
    orderKey: nextOrder(children),
    query: ref('queryReference', id('query', `${local}_list`)),
    parent: {
      relationId: isReturn ? returnSlip : slipHost,
      value: { source: 'record', field: 'recordId' },
      ownership: 'reference',
    },
    presentation: { selection: 'none', compact: 'scrollTable' },
    columns: [
      column(
        'name',
        isReturn ? 'Return' : 'Slip',
        id('field', `${local}_name`),
        'primary',
        10,
      ),
      column('state', 'State', stateField(local), 'secondary', 20),
      isReturn
        ? column('returned_at', 'Prepared', returnedAt, 'detail', 30)
        : column('taken_at', 'Prepared', takenAt, 'detail', 30),
    ],
  });
}

/** The slip page's "Prepare return" button and its list of returns. */
function addReturnPanel(
  work: Json,
  panels: StockPanels,
  slipLabel: string,
): Outcome | null {
  const { ids } = panels;
  const namespace = namespaceOf(work);
  const id = (k: string, local: string) => `${namespace}:${k}.${local}`;
  const state = (local: string, name: string) =>
    id('state', `${local}_${name}`);
  const slipLocal = localOf(ids.slipEntityId);
  const slipDetail = list(work, 'surfaces').find(
    (s) => s.surfaceId === id('surface', `${slipLocal}_detail`),
  );
  if (!slipDetail || slipDetail.surfaceRole !== 'record')
    return invalid(LINE_STOCK_SENTENCES.catalog);
  const slip = recordComposition(work, slipDetail, ids.slipEntityId);
  const slipActions = slip.actions as Json[];
  if (slipActions.length + 2 > RECORD_ACTION_DISPLAY_LIMIT)
    return invalid(LINE_STOCK_SENTENCES.tooManyActions(slipLabel));
  slipActions.push({
    actionId: ids.putBackOperationId.replace(':operation.', ':action.'),
    label: 'Prepare return',
    description:
      'Prepare a return for every item on this slip. Stock changes only after you confirm the return.',
    orderKey: nextOrder(slipActions),
    conditions: [
      {
        value: {
          source: 'record',
          field: `${namespace}:derived_state_field.machine.${slipLocal}`,
        },
        operator: 'equals',
        compare: state(slipLocal, 'taken'),
      },
    ],
    inputs: [],
    steps: [draftStep(ids.putBackOperationId)],
  });
  addPanel(work, panels, slip, 'return');
  return null;
}

/** The record's live moves, each with the state it enters. */
export function recordMoves(
  work: Readonly<Json>,
  machine: Json,
): Map<string, string> {
  const into = new Map(
    ((machine.transitions as Json[] | undefined) ?? []).map((t) => [
      String(t.transitionId),
      String(targetOf(t.toState)),
    ]),
  );
  const moves = new Map<string, string>();
  for (const o of list(work, 'operations')) {
    const effect = o.effect as Json;
    const to = into.get(String(targetOf(effect.transition)));
    if (
      o.lifecycle !== 'retired' &&
      effect.kind === 'transitionStateEffect' &&
      to !== undefined
    )
      moves.set(String(o.operationId), to);
  }
  return moves;
}

/** An operation's label, for a plain sentence. */
export function moveLabelOf(
  authored: Readonly<Json>,
  operationId: string,
): string {
  return String(
    list(authored, 'operations').find((o) => o.operationId === operationId)
      ?.label ?? operationId,
  );
}

/**
 * CUSTOM-RESERVATION-SOURCE-1: the hold block. APPROVAL-COMPOSES-1 (review
 * round 4): the declared moves exactly (rule A; MOVE-KIND-1: plus every
 * move declared as cancelling the record, as a release), and the facts the runtime
 * reads, derived from them by the same functions compile re-derives them
 * with: the states that hold on every way in (put-back), the steps where a
 * declined approval releases, and the approved moves that hold again only
 * after a decline (rule C).
 */
function holdBinding(
  work: Json,
  patch: DeclareLineStock & { hold: NonNullable<DeclareLineStock['hold']> },
) {
  const machine = list(work, 'stateMachines').find(
    (m) => targetOf(m.entity) === patch.recordType && m.lifecycle !== 'retired',
  );
  const operations = list(work, 'operations');
  return {
    hold: derivedHold(
      machine,
      operations,
      [...patch.hold.on],
      // MOVE-KIND-1: every move declared as cancelling the record releases.
      releasesWithCancels(machine, operations, patch.hold.releaseOn ?? []),
      patch.take.when === 'button' ? (patch.take.inStates ?? []) : [],
    ),
  };
}

/** APPROVAL-COMPOSES-1: the take states and every move out of them. */
function takeInBinding(work: Json, patch: DeclareLineStock) {
  const states = patch.take.when === 'button' ? patch.take.inStates : undefined;
  if (!states?.length) return {};
  const machine = list(work, 'stateMachines').find(
    (m) => targetOf(m.entity) === patch.recordType && m.lifecycle !== 'retired',
  )!;
  return {
    takeIn: {
      field: String(machine.machineId).replace(':', ':derived_state_field.'),
      states: [...states],
      leaveMoves: lineStockLeaveMoves(
        list(work, 'operations'),
        machine,
        states,
        reopenMoves(work, patch.recordType),
      ),
    },
  };
}

/**
 * APPROVAL-COMPOSES-1 (review fix): with an approval on the lifecycle, the
 * take steps and hold moves that run before it, exactly (apply has checked
 * they are the ones the owner named).
 */
function beforeApprovalBinding(work: Json, patch: DeclareLineStock) {
  const machine = list(work, 'stateMachines').find(
    (m) => targetOf(m.entity) === patch.recordType && m.lifecycle !== 'retired',
  );
  const gate = lineStockApprovalGate(
    list(work, 'operations'),
    machine,
    patch.take.when === 'button' ? patch.take.inStates : undefined,
    patch.hold?.on ?? [],
  );
  return gate.approval
    ? {
        beforeApproval: {
          takeStates: gate.takeStates,
          holdMoves: gate.holdMoves,
        },
      }
    : {};
}

/** Every active move into the record's initial state (the reopen moves). */
export function reopenMoves(work: Json, entityId: string): string[] {
  const machine = list(work, 'stateMachines').find(
    (m) => targetOf(m.entity) === entityId && m.lifecycle !== 'retired',
  );
  if (!machine) return [];
  const initial = targetOf(machine.initialState);
  const into = new Set(
    ((machine.transitions as Json[] | undefined) ?? [])
      .filter((t) => targetOf(t.toState) === initial)
      .map((t) => String(t.transitionId)),
  );
  return list(work, 'operations')
    .filter((o) => {
      const effect = o.effect as Json;
      return (
        o.lifecycle !== 'retired' &&
        effect.kind === 'transitionStateEffect' &&
        into.has(String(targetOf(effect.transition)))
      );
    })
    .map((o) => String(o.operationId))
    .sort();
}

/** Give a minted type its people-facing name everywhere apply wrote one. */
function relabel(work: Json, entityId: string, local: string, label: string) {
  const draftLabel = labelForLocal(local.replace(/^custom_/u, ''));
  const swap = (text: unknown) =>
    typeof text === 'string' && text.startsWith(draftLabel)
      ? label + text.slice(draftLabel.length)
      : text;
  for (const entity of list(work, 'entities'))
    if (entity.entityId === entityId) entity.label = label;
  for (const module of list(work, 'modules'))
    if (module.moduleId === entityId.replace(':entity.', ':module.'))
      module.label = label;
  for (const permission of list(work, 'permissions'))
    if (targetOf(permission.resource) === entityId)
      permission.label = swap(permission.label);
  for (const surface of list(work, 'surfaces')) {
    if (!String(surface.surfaceId).includes(`.${local}_`)) continue;
    surface.label = swap(surface.label);
    const workspace = surface.workspace as Json | undefined;
    // Reached from the record's panel, never from the menu (§4.2 item 10).
    if (workspace) {
      delete workspace.navigationModuleId;
      workspace.membership = 'contextual';
    }
  }
}

/** Drop every surface action that names an operation apply took out. */
function scrubSurfaces(
  work: Json,
  removed: ReadonlySet<string>,
  locals: readonly string[],
) {
  const names = (value: unknown): boolean =>
    JSON.stringify(value)
      .match(/"targetId":"[^"]+"/gu)
      ?.some((m) => removed.has(m.slice(12, -1))) ?? false;
  for (const surface of list(work, 'surfaces')) {
    if (
      !locals.some((local) => String(surface.surfaceId).includes(`.${local}`))
    )
      continue;
    // No form: a slip is never edited (the kernel's fixture drops it too).
    delete surface.documentEditor;
    const composition = surface.composition as Json | undefined;
    if (composition && Array.isArray(composition.actions))
      composition.actions = (composition.actions as Json[]).filter(
        (action) => !names(action),
      );
    if (composition && Array.isArray(composition.children))
      for (const child of composition.children as Json[])
        if (Array.isArray(child.actions))
          child.actions = (child.actions as Json[]).filter(
            (action) => !names(action),
          );
  }
}
