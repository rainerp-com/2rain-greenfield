/**
 * HOLD-EDIT-1: change how an existing record type takes and holds stock,
 * instead of choosing once forever. The change is the existing
 * `extendLifecycle` kind, widened with `stock` (move by move: each named
 * action now holds, releases or leaves the stock; the take steps; the names
 * allowed before the approval), so the moves a change adds and what they do
 * to held stock travel in one member.
 *
 * Every time a lifecycle with a "Lines take stock" setting grows, every
 * fact the binding derives from the lifecycle is derived again here, by the
 * same functions a fresh declaration uses (`derivedHold`,
 * `lineStockLeaveMoves`, `reopenMoves`, `lineStockApprovalGate`), and
 * checked by the same rules (`stockGateProblem`, rule B), so compile,
 * activation and load (`lineStockDeclarationProblem`) agree with apply.
 *
 * Records in flight. Publishing moves no stock: nothing is held or released
 * by the change itself. A record keeps what it holds until its next move,
 * and that move follows the new rule; a request waiting for an approval
 * follows the rule in force when it is decided. Because a record may stand
 * anywhere the old rule let it, rule B(i) is checked again from every step
 * a record could stand at under the old rule (`lineStockReachableSteps`):
 * a change that lets such a record reach a take step holding nothing is
 * refused, naming the way.
 *
 * Attributes. The binding is edited in place: every attribute this change
 * does not derive is kept as it is, including ones other settings add, and
 * an edit that would remove one is refused by name (`lostStockAttribute`).
 */
import { askedOfNobody } from '../../../canonical-model/src/older-may-lack.js';
import {
  CUSTOMER_DECISION_STOCK_REFUSAL,
  LINE_STOCK_DECLINED_PREFIX,
  customerDecisionStaffOnly,
  lineStockApprovalGate,
  lineStockCancellingMoves,
  lineStockEndingMoves,
  lineStockInFlightOf,
  lineStockLeaveMoves,
  lineStockReachableSteps,
  lineStockRuleCOf,
  lineStockStepsOf,
  lineStockUnheldTakePath,
  linesFollowProblem,
  lineStockSetsProblem,
  returnsByLine,
  type LineStockBinding,
  type SetsProblem,
  SET_PLACES,
  soldAmounts,
} from '../../../canonical-model/src/line-stock.js';
import type { LineStockMoveRole } from '../patch.js';
import { orderedOnDerived, withOrderedOn } from './ordered-on.js';
import {
  LINE_STOCK_SENTENCES,
  heldLinesLabel,
  moveLabelOf,
  recordMoves,
  reopenMoves,
  stockGateProblem,
} from './line-stock.js';
import { itemFlowsOf } from '@north-star/canonical-model';
import { LINK_DEPENDENT_REGISTRY } from '../../../canonical-model/src/link-set-dependents.js';
import { relationLabels } from '../relation-labels.js';
import { lineMover } from './declare-cost-plan.js';
import { addField } from './field.js';
import { addLink } from './link.js';
import {
  MOVE_KIND_SENTENCES,
  derivedHold,
  releasesWithCancels,
} from './move-meaning.js';
import {
  type Json,
  type Outcome,
  list,
  push,
  refusal,
  slug,
} from './shared.js';

/** The `stock` part of an `extendLifecycle` member. */
export interface LineStockEdit {
  readonly lines: string;
  readonly moves?:
    | readonly { readonly action: string; readonly does: LineStockMoveRole }[]
    | undefined;
  readonly takeIn?: readonly string[] | undefined;
  readonly beforeApproval?:
    | {
        readonly take?: readonly string[] | undefined;
        readonly hold?: readonly string[] | undefined;
      }
    | undefined;
  readonly waitsFrom?: string | null | undefined;
  readonly linesFollow?:
    | {
        readonly held: boolean;
        readonly putBack: boolean;
        readonly help: boolean;
      }
    | undefined;
  readonly itemLater?: true | undefined;
  readonly sets?:
    | {
        readonly thing: string;
        readonly quantity: string;
        readonly amount?: string | undefined;
      }
    | null
    | undefined;
}

export const HOLD_EDIT_SENTENCES = Object.freeze({
  /**
   * Review B1 (orchestrator ruling 2): a move a customer presses on a link
   * would newly hold, release or leave the take steps; names both.
   */
  customerDecided: (link: string, move: string, becomes: string) =>
    `The customer link ${link} lets a customer press ${move}, and this change would make ${move} ${becomes}. ${CUSTOMER_DECISION_STOCK_REFUSAL} Take ${move} off the link first, or leave what ${move} does as it is.`,
  noStock: (record: string) =>
    `Choose lines of ${record} that take stock; these lines do not.`,
  noAction: (action: string) =>
    `This lifecycle has no action ${action}; choose an action by its label.`,
  noState: (step: string) =>
    `This lifecycle has no step ${step}; choose a step by its label.`,
  twice: (action: string) =>
    `Say what ${action} does to held stock only once in one change.`,
  releaseWithoutHold:
    'A move can release held stock only when another move holds it. Choose a move that holds stock too.',
  /**
   * Review H1 (owner ruling 2): with no hold move left, no move of a record
   * that holds stock today would ever release it.
   */
  holdRemoved: (record: string) =>
    `A ${record} may hold stock now, and with no move that holds stock no move would ever release it again. Removing the hold from a record type is not available yet: keep at least one move that holds stock.`,
  /** Review L4: a cancelling move always releases. */
  cancelsReleases: (action: string) =>
    `${action} cancels the record, so it always releases held stock; it cannot leave held stock as it is.`,
  /**
   * Review M2 (owner ruling 4): the first hold on a record type with
   * records already open.
   */
  firstHold: (record: string, moves: readonly string[]) =>
    `${record} records already past ${moves.join(', ')} hold nothing: they take stock without a hold until they pass ${moves.length === 1 ? 'it' : 'one of them'} again.`,
  /** Review M1 (owner ruling 5): a form opened before another change. */
  stale: (what: string) =>
    `Someone changed this since you opened it: ${what}. Open the form again to see the change, then choose.`,
  /** Review L7: follow-up (ii), Take everywhere again, is not built. */
  takeEverywhere:
    'Keep at least one step ticked where Take works; making Take work at every step again is not available yet.',
  /** WAITING-STOCK-1: only lines that can be ordered for can wait. */
  waitsUnordered: (record: string) =>
    `Say first on what the lines of ${record} are ordered when they are short (Add to ${record}). Only then can they wait for stock.`,
  waitsNowhere: (step: string) =>
    `Nothing is held for a record at ${step}, so its lines cannot wait for stock from there on. Choose a step before the record ends.`,
  /** LINES-FOLLOW-1: what each choice needs first. */
  follow: {
    held: (record: string) =>
      `No move of ${record} holds stock, so there is no hold that could follow its line. Say first which move holds stock.`,
    putBack: (record: string) =>
      `Only a whole slip of ${record} can come back now. Say first that part of a slip can come back (Add to ${record}).`,
    putBackAlone: (record: string) =>
      `Parts of ${record} can go back with the change of their line only where its held stock follows it. Tick that as well.`,
    help: (record: string) =>
      `Nothing is held for the lines of ${record}, so they have nothing to help each other with. Say first which move holds stock.`,
  },
  itemLater: {
    already: (record: string) =>
      `The item of a line of ${record} can be chosen later already.`,
    words: (record: string) =>
      `The lines of ${record} have no text field, so a line without an item would say nothing. Add one first.`,
    held: (record: string) =>
      `Something else in this design reads the item of a line of ${record} where it was made, so it cannot be chosen later.`,
  },
  /** SETS-1: what lines that stand for a set need. */
  sets: {
    already: (record: string) =>
      `The lines of ${record} stand for their parts by that link already.`,
    none: (record: string) =>
      `No line of ${record} stands for its parts, so there is nothing to take off.`,
    lines: (record: string) =>
      `Choose a link on another lines table of ${record}: the one whose lines are sold, not the one its parts are written on.`,
    thing: () =>
      'Choose a link to a parts list whose lines name an item, or to an Item that such a list says it makes. Say first that lines can contain another list.',
    quantity: () => 'Choose a number on the same lines for how many.',
    of: (record: string) =>
      `The link from a part of ${record} to its line cannot be used.`,
    each: (record: string) =>
      `The number that says how many of a part of ${record} one needs cannot be used: it must be an optional decimal with at least ${String(SET_PLACES)} more places than the quantity of the part.`,
    place: (record: string) =>
      `The parts of ${record} come from one place, named on the record, with no most for one slip. These lines say it for each line.`,
    required: (record: string) =>
      `The parts of ${record} are written by themselves, so they can fill a required text with the item’s name and nothing else that is required. Choose a lines table without another required field or link.`,
    measured: (record: string) =>
      `The quantity of the parts of ${record} is worked out or entered in another unit. It must be a plain number.`,
    twice: (record: string) =>
      `Another lines table of ${record} is made of the parts of these lines already, so goods would leave twice.`,
    amount: () =>
      'Choose an amount in a currency on the lines that are sold, or none.',
    counted: (record: string) =>
      `The lines of ${record} that would name a set count as needed in Buying already, and so do their parts: everything would be bought twice. Take that off first, or let these lines take their own goods from stock.`,
    holds: (record: string) =>
      `Both lines tables of ${record} hold stock, and not by the same moves. Say first that they hold and release by the same ones.`,
  } satisfies Record<
    SetsProblem | 'already' | 'none' | 'counted' | 'holds',
    (record: string) => string
  >,
  lost: (record: string, path: string) =>
    `This change would drop ${path} from how the ${record} takes stock. Nothing is dropped without being named; keep a move that holds stock, or change that setting on its own first.`,
  /**
   * Rule B(i) from a step a record may stand at now: it got there under the
   * rule in force, holding nothing, and the change lets it reach a take
   * step still holding nothing.
   */
  inFlight: (
    record: string,
    start: string,
    step: string,
    way: readonly string[],
  ) =>
    `A ${record} already at ${start} may hold nothing there under the rule in force today or an earlier one, and nothing is held for it when this change is published. ${way.length ? `On the way ${way.join(' → ')} it` : 'It'} would reach ${step}, where Take works, with nothing held. Keep a move on that way as a move that holds stock, or leave the hold where it is. New ${record} records are not the problem; only one already standing at ${start} is.`,
  /** The card: what publishing does to records in flight. */
  inFlightCard:
    'Nothing is held or released when this change is published: a record keeps what it holds until its next move, and that move follows the new rule. A request waiting for an approval follows the rule in force when it is decided: an approval asked for or given before the publish no longer lets its move run, so the move is approved again and then follows the new rule.',
  /** The card: the safe default for a new action nobody answered for. */
  leavesByDefault: (moves: readonly string[]) =>
    `${moves.join(', ')} ${moves.length === 1 ? 'leaves' : 'leave'} held stock as it is (the default for a new action): ${moves.length === 1 ? 'it neither holds nor releases' : 'they neither hold nor release'}. Say otherwise in the same change.`,
});

/**
 * The five lists of a binding a customer decision may not join, each with
 * what joining it makes of the move (review B1, orchestrator ruling 2).
 */
const DECIDED_LISTS = [
  ['reopenMoves', undefined, 'reopen the record and release its stock'],
  ['placeMoves', 'hold', 'hold stock'],
  ['releaseMoves', 'hold', 'release held stock'],
  ['approvedMoves', 'hold', 'hold stock again after an approval'],
  ['leaveMoves', 'takeIn', 'leave the steps where Take works'],
] as const;

const listOf = (
  host: Json | undefined,
  group: 'hold' | 'takeIn' | undefined,
  key: string,
): readonly unknown[] => {
  const holder = group === undefined ? host : host?.[group];
  const value = isObject(holder) ? holder[key] : undefined;
  return Array.isArray(value) ? value : [];
};

/**
 * Review B1 (orchestrator ruling 2): the refusal for the first customer-
 * decided move that `next` newly puts on one of the five lists (compared
 * list by list with the binding before the member) where the shared
 * predicate, reading the authored definition with the candidate binding
 * cut to those new memberships, finds it pressed by staff only; or null.
 */
function newlyStaffOnly(
  authored: Json,
  operations: readonly Json[],
  binding: Json,
  next: Json,
  beforeOperation: Json | undefined,
  links: readonly Json[],
  entityId: string,
  label: (operationId: string) => string,
): string | null {
  const beforeHost = isObject(beforeOperation?.lineStock)
    ? ((beforeOperation.lineStock as Json).host as Json | undefined)
    : undefined;
  for (const link of links) {
    const purpose = link.purpose as Json;
    for (const operationId of [
      purpose.approveOperationId,
      purpose.declineOperationId,
    ]) {
      // BATCH-249A (review L1): a decided move already on `leaveMoves`
      // from outside the take steps joins it, for this check, when the
      // change makes its from-step a take step: the shared predicate counts
      // a leave move only from a take step, so apply names the link and
      // the move instead of compile's bare refusal.
      const from = fromStateOf(authored, String(operationId));
      const newlyTakeStep =
        from !== undefined &&
        listOf(next, 'takeIn', 'states').includes(from) &&
        !listOf(beforeHost, 'takeIn', 'states').includes(from);
      const joined = DECIDED_LISTS.filter(
        ([key, group]) =>
          listOf(next, group, key).includes(operationId) &&
          (!listOf(beforeHost, group, key).includes(operationId) ||
            (key === 'leaveMoves' && newlyTakeStep)),
      );
      // Each new membership on its own, so the refusal says which.
      for (const [key, , becomes] of joined) {
        const only = (k: string) => (k === key ? [operationId] : []);
        const cut: Json = { ...next, reopenMoves: only('reopenMoves') };
        if (isObject(next.hold))
          cut.hold = {
            ...next.hold,
            placeMoves: only('placeMoves'),
            releaseMoves: only('releaseMoves'),
            approvedMoves: only('approvedMoves'),
          };
        if (isObject(next.takeIn))
          cut.takeIn = { ...next.takeIn, leaveMoves: only('leaveMoves') };
        const candidate: Json = {
          ...authored,
          operations: operations.map((o) => {
            if (o === binding)
              return {
                ...o,
                lineStock: { ...(o.lineStock as Json), host: cut },
              };
            if (!isObject(o.lineStock)) return o;
            const rest = { ...o };
            delete rest.lineStock;
            return rest;
          }),
        };
        if (
          customerDecisionStaffOnly(
            candidate,
            entityId,
            String(operationId),
          ) === 'stock'
        )
          return HOLD_EDIT_SENTENCES.customerDecided(
            String(link.label ?? link.definitionId ?? 'on this record'),
            label(String(operationId)),
            becomes,
          );
      }
    }
  }
  return null;
}

/** The step `operationId`'s move leaves, read from the authored lifecycle. */
function fromStateOf(authored: Json, operationId: string): string | undefined {
  const operation = (
    Array.isArray(authored.operations) ? (authored.operations as Json[]) : []
  ).find((o) => o.operationId === operationId);
  const transitionId = targetOf(
    isObject(operation?.effect) ? operation.effect.transition : undefined,
  );
  if (transitionId === undefined) return undefined;
  for (const machine of Array.isArray(authored.stateMachines)
    ? (authored.stateMachines as Json[])
    : []) {
    const found = (
      Array.isArray(machine.transitions) ? (machine.transitions as Json[]) : []
    ).find((t) => t.transitionId === transitionId);
    if (found) return targetOf(found.fromState);
  }
  return undefined;
}

const invalid = (message: string) =>
  refusal('CUSTOMIZE_LINE_STOCK_INVALID', message);

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What reads the item of a line when it acts, or copied it when it was made:
 * a line that is billed or whose parts are out keeps its item, so for the
 * action that chooses it these do not hold the link in place. */
const ITEM_DEPENDENTS = {
  ...LINK_DEPENDENT_REGISTRY,
  ...Object.fromEntries(
    [
      'operations[].lineStock.host.item',
      'documentGenerations[].target.lines.words.link.relationId',
      'surfaces[].list.figures.sums[].rows.match',
    ].map((path) => [
      path,
      {
        class: 'emit' as const,
        reason: 'read again when it acts (LINES-FOLLOW-1)',
      },
    ]),
  ),
};

/** LINES-FOLLOW-1: the item of a line may be chosen later. Writes the choice
 * into `host`, or says why it cannot be made. */
function chooseItemLater(
  authored: Json,
  host: Json,
  recordLabel: string,
): string | null {
  if (host.itemLater) return HOLD_EDIT_SENTENCES.itemLater.already(recordLabel);
  const link = list(authored, 'relations').find(
    (r) => r.relationId === host.item,
  );
  const texts = list(authored, 'fields').filter(
    (f) =>
      f.lifecycle !== 'retired' &&
      (f.entity as Json).targetId === host.lineEntity &&
      (f.fieldType as Json).kind === 'textFieldType',
  );
  const words = texts.find((f) => f.presence === 'required') ?? texts[0];
  if (!link || !words) return HOLD_EDIT_SENTENCES.itemLater.words(recordLabel);
  askedOfNobody(link);
  const setter = lineMover(
    authored,
    String(host.item),
    String(host.lineEntity),
    `Choose “${relationLabels(authored)(String(host.item))}”`,
    ITEM_DEPENDENTS,
  );
  if (!setter) return HOLD_EDIT_SENTENCES.itemLater.held(recordLabel);
  push(authored, 'operations', setter);
  host.itemLater = { setBy: setter.operationId, words: words.fieldId };
  return null;
}

/** SETS-1: the lines of another table stand for the parts these lines take.
 * Adds the link and the number each part keeps, or takes the choice off: what
 * was written stays as plain lines. Returns why it cannot be made. */
function chooseSets(
  authored: Json,
  host: Json,
  sets: NonNullable<LineStockEdit['sets']> | null,
  recordLabel: string,
): string | Outcome | null {
  const said = HOLD_EDIT_SENTENCES.sets;
  const now = isObject(host.sets) ? host.sets : undefined;
  if (sets === null) {
    if (!now) return said.none(recordLabel);
    delete host.sets;
    return null;
  }
  if (
    now?.thing === sets.thing &&
    now.quantity === sets.quantity &&
    now.amount === sets.amount
  )
    return said.already(recordLabel);
  const relations = list(authored, 'relations');
  const from = targetOf(
    relations.find((r) => r.relationId === sets.thing)?.sourceEntity,
  );
  const parent = relations.find(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      r.lifecycle !== 'retired' &&
      from !== undefined &&
      targetOf(r.sourceEntity) === from,
  );
  if (!from || !parent) return said.lines(recordLabel);
  const sold =
    sets.amount === undefined
      ? undefined
      : soldAmounts(authored, from, String(parent.relationId)).find(
          ({ amount }) => amount === sets.amount,
        );
  if (sets.amount !== undefined && !sold) return said.amount();
  const chosen = {
    thing: sets.thing,
    quantity: sets.quantity,
    ...sold,
    lines: String(parent.relationId),
  };
  const asked = host as unknown as LineStockBinding['host'];
  // Goods of their own leave from those lines; without that, both would count.
  const takesItself = list(authored, 'operations').some(
    (o) =>
      o.lifecycle !== 'retired' &&
      isObject(o.lineStock) &&
      isObject(o.lineStock.host) &&
      o.lineStock.host.lines === chosen.lines,
  );
  if (
    !takesItself &&
    itemFlowsOf(authored).some(
      (flow) =>
        flow.direction === 'demand' && flow.parentRelationId === chosen.lines,
    )
  )
    return said.counted(recordLabel);
  const wrong = lineStockSetsProblem(
    authored,
    { ...asked, sets: { ...chosen, of: sets.thing, each: sets.quantity } },
    true,
  );
  if (wrong) return said[wrong](recordLabel);
  const own = String(host.lineEntity);
  const quantity = list(authored, 'fields').find(
    (f) => f.fieldId === host.quantity,
  )?.fieldType as Json | undefined;
  // As exact as a field can say it: a third for ten million is still whole.
  const places = Math.max(9, Number(quantity?.scale ?? 0) + SET_PLACES);
  const of = `${own.replace(':entity.', ':relation.')}_part_of`;
  const each = `${own.replace(':entity.', ':field.')}_for_one`;
  const link = list(authored, 'relations').find((r) => r.relationId === of);
  if (!link) {
    const refused = addLink(authored, {
      kind: 'addLink',
      entity: own,
      target: from,
      label: 'Part of',
    });
    if (refused) return refused;
  }
  if (!list(authored, 'fields').some((f) => f.fieldId === each)) {
    const refused = addField(
      authored,
      {
        kind: 'addField',
        entity: own,
        field: { label: 'For one', type: 'decimal', scale: places },
      },
      [],
    );
    if (refused) return refused;
  }
  host.sets = { ...chosen, of, each };
  const still = lineStockSetsProblem(authored, asked);
  return still ? said[still](recordLabel) : null;
}

/**
 * What this path derives, and so may leave out when a fact no longer
 * applies: the hold and each derived list in it (a hold is dropped only
 * when no move holds any more), and the approval names.
 */
const DERIVED_HOLD = [
  'placeMoves',
  'releaseMoves',
  'holdingStates',
  'waitingStates',
  'approvedMoves',
  'declineMoves',
  'inFlight',
] as const;
const DERIVED_TAKE_IN = ['field', 'states', 'leaveMoves'] as const;
const DERIVED_BEFORE = ['takeStates', 'holdMoves'] as const;
const DROPPABLE = new Set([
  'hold',
  ...DERIVED_HOLD.map((k) => `hold.${k}`),
  'orderedOn.waits',
  'orderedOn.waits.from',
  'orderedOn.waits.states',
  'linesFollow',
  'linesFollow.held',
  'linesFollow.putBack',
  'linesFollow.help',
  'sets',
  'sets.lines',
  'sets.thing',
  'sets.quantity',
  'sets.of',
  'sets.each',
  'sets.amount',
  'sets.currency',
  'beforeApproval',
  ...DERIVED_BEFORE.map((k) => `beforeApproval.${k}`),
]);

const without = (value: unknown, keys: readonly string[]): Json =>
  Object.fromEntries(
    Object.entries(isObject(value) ? value : {}).filter(
      ([key]) => !keys.includes(key),
    ),
  );

/**
 * The first attribute of `before` (a binding's host) that `after` no longer
 * has, as a dotted path, unless it is a derived fact this path may leave
 * out (`DROPPABLE`, with nothing else inside it); or null.
 */
export function lostStockAttribute(
  before: Json,
  after: Json,
  path = '',
): string | null {
  for (const [key, value] of Object.entries(before)) {
    const at = path ? `${path}.${key}` : key;
    if (!Object.hasOwn(after, key)) {
      const allDerived = (v: unknown, p: string): boolean =>
        DROPPABLE.has(p) &&
        (!isObject(v) ||
          Object.entries(v).every(([k, inner]) =>
            allDerived(inner, `${p}.${k}`),
          ));
      if (allDerived(value, at)) continue;
      const inner = isObject(value)
        ? Object.keys(value).find((k) => !DROPPABLE.has(`${at}.${k}`))
        : undefined;
      return inner === undefined ? at : `${at}.${inner}`;
    }
    if (isObject(value) && isObject(after[key])) {
      const lost = lostStockAttribute(value, after[key], at);
      if (lost) return lost;
    }
  }
  return null;
}

/**
 * After `entityId`'s lifecycle changed (states or actions added, meanings
 * said) or the owner said how its stock is held (`stock`): every "Lines
 * take stock" binding on the record type is derived again from the
 * lifecycle, with the owner's move-by-move answer applied to the one on
 * `stock.lines`. `before` is the definition as it was before this member.
 * Writes nothing unless every binding passes; returns the refusal or null.
 */
export function redeclareLineStock(
  authored: Json,
  before: Readonly<Json>,
  entityId: string,
  stock: LineStockEdit | undefined,
): Outcome | null {
  const operations = list(authored, 'operations');
  const bindings = operations.filter(
    (o) =>
      o.lifecycle !== 'retired' &&
      isObject(o.lineStock) &&
      isObject(o.lineStock.host) &&
      o.lineStock.host.entity === entityId,
  );
  const recordLabel = String(
    list(authored, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
  if (
    stock &&
    !bindings.some(
      (o) => ((o.lineStock as Json).host as Json).lines === stock.lines,
    )
  )
    return invalid(HOLD_EDIT_SENTENCES.noStock(recordLabel));
  if (!bindings.length) return null;
  const machine = list(authored, 'stateMachines').find(
    (m) => targetOf(m.entity) === entityId && m.lifecycle !== 'retired',
  );
  if (!machine) return null;
  const beforeMachine = list(before, 'stateMachines').find(
    (m) => targetOf(m.entity) === entityId && m.lifecycle !== 'retired',
  );
  const beforeOperations = list(before, 'operations');
  const moves = recordMoves(authored, machine);
  const initial = targetOf(machine.initialState);
  const label = (operationId: string) => moveLabelOf(authored, operationId);
  const stateLabel = (stateId: string) =>
    String(
      (machine.states as Json[]).find((st) => st.stateId === stateId)?.label ??
        stateId,
    );
  // Actions and steps are named by label, as the rest of the change names
  // them.
  const actionId = (action: string): string | undefined => {
    const transition = (machine.transitions as Json[]).find(
      (t) => slug(String(t.label)) === slug(action),
    );
    return transition === undefined
      ? undefined
      : [...moves.keys()].find(
          (m) =>
            targetOf(
              (operations.find((o) => o.operationId === m)?.effect as Json)
                ?.transition,
            ) === transition.transitionId,
        );
  };
  const stateId = (step: string): string | undefined =>
    (machine.states as Json[])
      .map((st) => ({ id: String(st.stateId), label: String(st.label) }))
      .find((st) => slug(st.label) === slug(step))?.id;
  const cancelling = lineStockCancellingMoves(machine, operations);
  // A move's label in a way: a declined request reads "<move> declined".
  const wayLabel = (m: string) =>
    m.startsWith(LINE_STOCK_DECLINED_PREFIX)
      ? `${label(m.slice(LINE_STOCK_DECLINED_PREFIX.length))} declined`
      : label(m);
  const decided = (
    authored.customerLinks ? list(authored, 'customerLinks') : []
  ).filter(
    (l) => l.entityId === entityId && (l.purpose as Json)?.kind === 'decide',
  );
  const written: { binding: Json; host: Json }[] = [];
  for (const binding of bindings) {
    const host = (binding.lineStock as Json).host as Json;
    const edit = stock?.lines === host.lines ? stock : undefined;
    const oldHold = isObject(host.hold) ? host.hold : undefined;
    // The hold as it stood before this member (a meaning said in the same
    // member may already have rewritten `host.hold`).
    const beforeHost = (
      (
        beforeOperations.find((o) => o.operationId === binding.operationId)
          ?.lineStock as Json | undefined
      )?.host as Json | undefined
    )?.hold;
    const priorHold = isObject(beforeHost) ? beforeHost : oldHold;
    // SETS-1: parts of a line are held by the moves that hold that line's own
    // goods, from the change on that lets it stand for a set.
    const priced = edit?.sets
      ? bindings
          .map((o) => (o.lineStock as Json).host as Json)
          .find(
            (one) =>
              one !== host &&
              one.lineEntity ===
                targetOf(
                  list(authored, 'relations').find(
                    (r) => r.relationId === edit.sets!.thing,
                  )?.sourceEntity,
                ),
          )
      : undefined;
    const joins =
      !oldHold && isObject(priced?.hold) ? (priced.hold as Json) : undefined;
    const from = oldHold ?? joins;
    let place = [...((from?.placeMoves as string[] | undefined) ?? [])];
    let release = [...((from?.releaseMoves as string[] | undefined) ?? [])];
    // The owner's answer, move by move; whatever is not named keeps what
    // it does now (a hold is never dropped by default).
    const said = new Set<string>();
    // Two tables that hold do it by the same moves: what is said of one is
    // said of the other.
    const alike =
      from !== undefined &&
      bindings.some(
        (o) =>
          ((o.lineStock as Json).host as Json).lines === stock?.lines &&
          isObject(((o.lineStock as Json).host as Json).hold),
      );
    for (const { action, does } of edit?.moves ??
      (alike ? stock?.moves : undefined) ??
      []) {
      const m = actionId(action);
      if (m === undefined) return invalid(HOLD_EDIT_SENTENCES.noAction(action));
      if (said.has(m)) return invalid(HOLD_EDIT_SENTENCES.twice(action));
      said.add(m);
      place = place.filter((x) => x !== m);
      release = release.filter((x) => x !== m);
      if (does === 'holds') place.push(m);
      if (does === 'releases') release.push(m);
      if (does === 'leaves' && cancelling.includes(m) && oldHold)
        return invalid(HOLD_EDIT_SENTENCES.cancelsReleases(label(m)));
    }
    const holds = place.length > 0;
    if (!holds && edit?.moves?.some((m) => m.does === 'releases'))
      return invalid(HOLD_EDIT_SENTENCES.releaseWithoutHold);
    // Review H1 (owner ruling 2): a hold is not removed while records may
    // hold stock under it (HOLD-REMOVE, a later packet, keeps releasing).
    if (oldHold && !holds)
      return invalid(HOLD_EDIT_SENTENCES.holdRemoved(recordLabel));
    // MOVE-KIND-1: a move that cancels the record releases; it cannot hold.
    if (holds) release = releasesWithCancels(machine, operations, release);
    const both = place.find((m) => cancelling.includes(m));
    if (both !== undefined)
      return invalid(MOVE_KIND_SENTENCES.holdsAndCancels(label(both)));
    const takeStates = edit?.takeIn
      ? edit.takeIn.map((step) => ({ step, id: stateId(step) }))
      : (
          (((host.takeIn ?? (joins && priced?.takeIn)) as Json | undefined)
            ?.states as string[] | undefined) ?? []
        ).map((id) => ({ step: id, id: id as string | undefined }));
    const unknownStep = takeStates.find((st) => st.id === undefined);
    if (unknownStep)
      return invalid(HOLD_EDIT_SENTENCES.noState(unknownStep.step));
    const take = takeStates.map((st) => st.id!);
    if (new Set(take).size !== take.length)
      return invalid(LINE_STOCK_SENTENCES.takeIn(recordLabel));
    if (holds) {
      if (!from) {
        const held = heldLinesLabel(authored, entityId, String(host.lines));
        if (held !== undefined)
          return invalid(
            LINE_STOCK_SENTENCES.secondHold(
              recordLabel,
              held,
              String(
                list(authored, 'entities').find(
                  (e) => e.entityId === host.lineEntity,
                )?.label ?? host.lineEntity,
              ),
            ),
          );
      }
      if (
        new Set([...place, ...release]).size !==
          place.length + release.length ||
        [...place, ...release].some((m) => !moves.has(m)) ||
        place.some((m) => moves.get(m) === initial)
      )
        return invalid(LINE_STOCK_SENTENCES.holdMoves);
      // Rule B(iii): every move that ends the record releases, by name.
      const unreleased = lineStockEndingMoves(machine, operations).filter(
        (m) => !release.includes(m),
      );
      if (unreleased.length)
        return invalid(
          LINE_STOCK_SENTENCES.holdEnding(recordLabel, unreleased.map(label)),
        );
    }
    // Rule B(ii): the approval gates the stock, with the names the owner
    // gives now, or the ones given before.
    const stored = isObject(host.beforeApproval)
      ? host.beforeApproval
      : undefined;
    const badStep = edit?.beforeApproval?.take?.find(
      (step) => stateId(step) === undefined,
    );
    if (badStep !== undefined)
      return invalid(HOLD_EDIT_SENTENCES.noState(badStep));
    const badAction = edit?.beforeApproval?.hold?.find(
      (action) => actionId(action) === undefined,
    );
    if (badAction !== undefined)
      return invalid(HOLD_EDIT_SENTENCES.noAction(badAction));
    const named = edit?.beforeApproval
      ? {
          take: (edit.beforeApproval.take ?? []).map((step) => stateId(step)!),
          hold: (edit.beforeApproval.hold ?? []).map((action) =>
            actionId(action)!,
          ),
        }
      : stored && {
          take: (stored.takeStates as string[] | undefined) ?? [],
          hold: (stored.holdMoves as string[] | undefined) ?? [],
        };
    const early = stockGateProblem(
      authored,
      machine,
      take.length ? take : undefined,
      place,
      named,
      recordLabel,
    );
    if (early) return invalid(early);
    let inFlightStarts: ReturnType<typeof lineStockReachableSteps> | undefined;
    if (holds) {
      // Rule B(i): no way reaches a take step holding nothing, for a new
      // record ...
      const unheld = lineStockUnheldTakePath(
        machine,
        operations,
        place,
        release,
        take,
      );
      if (unheld)
        return invalid(
          LINE_STOCK_SENTENCES.holdUnheldTake(
            stateLabel(unheld.state),
            unheld.moves.map(label),
          ),
        );
      // ... nor for a record already standing where the rule in force, or
      // an earlier one, let it (review H2): the steps a record reaches under
      // the rule before this member, with rule C, and the steps the binding
      // remembers from every earlier change.
      if (priorHold && beforeMachine) {
        const standing = lineStockReachableSteps(
          beforeMachine,
          beforeOperations,
          (priorHold.placeMoves as string[] | undefined) ?? [],
          (priorHold.releaseMoves as string[] | undefined) ?? [],
          lineStockStepsOf(priorHold.inFlight),
          lineStockRuleCOf(priorHold),
        );
        inFlightStarts = standing;
        const flight = lineStockUnheldTakePath(
          machine,
          operations,
          place,
          release,
          take,
          standing,
          lineStockRuleCOf(
            derivedHold(machine, operations, place, release, take),
          ),
        );
        if (flight)
          return invalid(
            HOLD_EDIT_SENTENCES.inFlight(
              recordLabel,
              stateLabel(flight.start.state),
              stateLabel(flight.state),
              flight.moves.map(wayLabel),
            ),
          );
      }
    }
    // Derive and write, keeping every attribute not derived here.
    const gate = lineStockApprovalGate(
      operations,
      machine,
      take.length ? take : undefined,
      place,
    );
    const next: Json = { ...host };
    next.reopenMoves = reopenMoves(authored, entityId);
    if (take.length)
      next.takeIn = {
        ...without(host.takeIn, DERIVED_TAKE_IN),
        field: String(machine.machineId).replace(':', ':derived_state_field.'),
        states: take,
        leaveMoves: lineStockLeaveMoves(
          operations,
          machine,
          take,
          next.reopenMoves as string[],
        ),
      };
    if (holds) {
      const derived = derivedHold(machine, operations, place, release, take);
      // Review H2: remember where records may stand, when that is more than
      // a new record reaches (absent otherwise, so the bytes stay).
      const ruleC = lineStockRuleCOf(derived);
      const all = inFlightStarts
        ? lineStockReachableSteps(
            machine,
            operations,
            place,
            release,
            inFlightStarts,
            ruleC,
          )
        : [];
      const fresh = lineStockReachableSteps(
        machine,
        operations,
        place,
        release,
        undefined,
        ruleC,
      );
      const key = (st: { state: string; held: boolean; declined?: boolean }) =>
        `${st.held ? 1 : st.declined ? 2 : 0} ${st.state}`;
      const freshKeys = new Set(fresh.map(key));
      const remembered = all.some((st) => !freshKeys.has(key(st)));
      next.hold = {
        ...without(oldHold, DERIVED_HOLD),
        ...derived,
        ...(remembered && { inFlight: lineStockInFlightOf(all) }),
      };
    } else delete next.hold;
    // PART-FOR-JOB-1: where what arrives is held, and what lets it go.
    const waitsFrom = edit?.waitsFrom;
    if (waitsFrom && !isObject(host.orderedOn))
      return invalid(HOLD_EDIT_SENTENCES.waitsUnordered(recordLabel));
    if (isObject(host.orderedOn)) {
      const from = waitsFrom ? stateId(waitsFrom) : undefined;
      if (waitsFrom && from === undefined)
        return invalid(HOLD_EDIT_SENTENCES.noState(waitsFrom));
      // A way back added now does not stop the move that ended the record
      // from letting go, unless the owner answered for that move.
      const ended = beforeMachine
        ? lineStockEndingMoves(beforeMachine, beforeOperations)
        : [];
      const derived = orderedOnDerived(
        authored,
        entityId,
        next,
        ended.filter((m) => !said.has(m)),
        waitsFrom === undefined
          ? ((host.orderedOn.waits as Json | undefined)?.from as
              string | undefined)
          : (from ?? null),
      );
      if (!derived)
        return invalid(LINE_STOCK_SENTENCES.orderedOnLifecycle(recordLabel));
      if (derived.waits && !derived.waits.states.includes(derived.waits.from))
        return invalid(
          HOLD_EDIT_SENTENCES.waitsNowhere(stateLabel(derived.waits.from)),
        );
      next.orderedOn = withOrderedOn(host.orderedOn, derived);
    }
    if (gate.approval)
      next.beforeApproval = {
        ...without(stored, DERIVED_BEFORE),
        takeStates: gate.takeStates,
        holdMoves: gate.holdMoves,
      };
    else delete next.beforeApproval;
    if (edit?.linesFollow) {
      const said = Object.entries(edit.linesFollow).filter(([, on]) => on);
      if (said.length) next.linesFollow = Object.fromEntries(said);
      else delete next.linesFollow;
    }
    if (edit?.itemLater) {
      const refused = chooseItemLater(authored, next, recordLabel);
      if (refused) return invalid(refused);
    }
    if (edit?.sets !== undefined) {
      const refused = chooseSets(authored, next, edit.sets, recordLabel);
      if (typeof refused === 'string') return invalid(refused);
      if (refused) return refused;
    }
    const cannot = linesFollowProblem(
      next as Parameters<typeof linesFollowProblem>[0],
      returnsByLine(
        authored,
        String(((binding.lineStock as Json).return as Json).returnOperation),
      ),
    );
    if (cannot) return invalid(HOLD_EDIT_SENTENCES.follow[cannot](recordLabel));
    const lost = lostStockAttribute(host, next);
    if (lost) return invalid(HOLD_EDIT_SENTENCES.lost(recordLabel, lost));
    // Review M4 (HOLD-WRITERS-1, owner ruling 6), narrowed by review B1
    // (orchestrator ruling 2): a customer decision may not make a move this
    // change newly names. Each decided move is compared list by list with
    // the binding as it stood before this member; only a list it newly
    // joins counts (a Decline already among the leave moves stays allowed,
    // and an unrelated change of a live record type is not refused). The
    // shared predicate then reads the authored definition with this
    // candidate binding put in, cut to those new memberships, so it sees
    // each move's from-step (a leave move counts only from a take step; a
    // slip stranded elsewhere is refused by the door itself, 0203).
    const decidedProblem = newlyStaffOnly(
      authored,
      operations,
      binding,
      next,
      beforeOperations.find((o) => o.operationId === binding.operationId),
      decided,
      entityId,
      label,
    );
    if (decidedProblem) return invalid(decidedProblem);
    written.push({ binding, host: next });
  }
  const holdsBy = new Set(
    written.flatMap(({ host }) =>
      isObject(host.hold)
        ? [
            JSON.stringify([
              [...(host.hold.placeMoves as string[])].sort(),
              [...(host.hold.releaseMoves as string[])].sort(),
            ]),
          ]
        : [],
    ),
  );
  if (holdsBy.size > 1)
    return invalid(HOLD_EDIT_SENTENCES.sets.holds(recordLabel));
  for (const { binding, host } of written)
    (binding.lineStock as Json).host = host;
  return null;
}
