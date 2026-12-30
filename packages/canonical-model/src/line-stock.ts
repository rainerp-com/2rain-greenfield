import { z } from 'zod';

import type { ByHand, LineCredits } from './taken-billing-words.js';
import route from './line-stock-route.json' with { type: 'json' };

/**
 * PARTS-FROM-STOCK slice 1 (`docs/design-notes/PARTS-FROM-STOCK.md` §5): the
 * compiled "Lines take stock" binding. It rides the Take draft operation (a
 * `line_stock_draft` capability operation) and names everything the draft
 * step, the "nothing waiting" checks and the Stock column read: the record
 * and its lines, the slip's issue operation and the return.
 *
 * The design's `lineStock` operand (N3) is this binding read by the
 * runtime: G13 cannot count the slips, because a capability writes them,
 * and the formula grammar (shared with workflow conditions) binds neither
 * archive nor restore and has fixed messages. So the interpreter enforces
 * "nothing waiting" itself, at the points X3 runs a guard: inside the move's
 * or the line write's own transaction, after the record's row lock. The
 * tests `noneWaiting`, `allBack` and `settled` are `lineStockPosition` below.
 */
export const LINE_STOCK_BINDING_VERSION = 'lineStock/v1' as const;

/**
 * Reader rung 92 (operation family; 86-91 are reserved). A runtime that
 * cannot read the binding would skip the "nothing waiting" checks, so a
 * release declaring one is refused below it.
 */
export const LINE_STOCK_OPERATION_READER = 92;
/** Older drafters take the entire outstanding quantity. */
export const LINE_STOCK_LIMIT_OPERATION_READER = 120;
/**
 * CUSTOM-RESERVATION-SOURCE-1: a runtime below this rung would ignore the
 * binding's `hold` and never hold, release or relieve stock for the record.
 */
export const LINE_STOCK_HOLD_OPERATION_READER = 136;
/**
 * APPROVAL-COMPOSES-1: a runtime below this rung would ignore the binding's
 * `takeIn` and prepare a slip in any state, or let the record leave the
 * take states while a slip waits.
 */
export const LINE_STOCK_TAKE_IN_OPERATION_READER = 137;
/**
 * HOLD-EDIT-1 (review H2, owner ruling 3): a runtime below this rung parses
 * the binding strictly and would refuse every move of a record whose hold
 * remembers where records may stand (`hold.inFlight`), so a release that
 * writes it is refused below the rung.
 */
export const LINE_STOCK_HOLD_HISTORY_OPERATION_READER = 140;
/**
 * RETURN-PART-2: a runtime below this rung would owe again what a return says
 * is not sent again, and would put damaged goods where they were taken from.
 */
export const LINE_STOCK_RETURN_CHOICE_OPERATION_READER = 156;
/**
 * PART-FOR-JOB-1: a runtime below this rung would leave what arrives for a
 * record's line free for anybody, and would never let such a hold go.
 */
export const LINE_STOCK_ORDERED_ON_OPERATION_READER = 174;
/**
 * DROP-SHIP-1: a runtime below this rung would put on the shelf what the
 * supplier delivered to the customer, and take it from there at the average.
 */
export const LINE_STOCK_DIRECT_OPERATION_READER = 229;
/**
 * WAITING-STOCK-1: a runtime below this rung would leave free what the owner
 * said is held for the lines that wait from this step on.
 */
export const LINE_STOCK_WAITS_OPERATION_READER = 230;
/**
 * LINES-FOLLOW-1: a runtime below this rung parses the binding strictly and
 * would refuse the whole catalog; it knows no hold that follows its line.
 */
export const LINES_FOLLOW_OPERATION_READER = 266;
/**
 * SETS-1: a runtime below this rung would save a line that stands for a set
 * without its parts, and take none of them. Provisional; renumbered at merge.
 */
export const LINE_STOCK_SETS_OPERATION_READER = 291;

/** The capability the Take and Put back draft operations run on (§5.1). */
export const LINE_STOCK_DRAFT_CAPABILITY: string = route.capabilityId;

// The language schemas import this file, so it declares its own ID shape
// (as document-posting-schema.ts does) instead of importing schemas.ts.
const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

export const LineStockBinding = z.strictObject({
  bindingVersion: z.literal(LINE_STOCK_BINDING_VERSION),
  /** What the lines hold, in the business's own word, lower case. */
  noun: z.string().min(1).max(40),
  host: z.strictObject({
    entity: id,
    lineEntity: id,
    /** The line table's parent relation (line -> record). */
    lines: id,
    /** Line -> Item. */
    item: id,
    /** The line's quantity field. */
    quantity: id,
    /** Optional maximum from this particular line on each new slip. */
    limitPerSlip: id.optional(),
    unit: id.optional(),
    location: z.strictObject({
      on: z.enum(['line', 'header']),
      relation: id,
    }),
    /** Every active move into the record's initial state: each refuses while a slip waits. */
    reopenMoves: z.array(id).max(64),
    /**
     * CUSTOM-RESERVATION-SOURCE-1, APPROVAL-COMPOSES-1 (review round 4, rule
     * A: declared, not guessed): the owner names the moves that place the
     * hold and the moves that release it, and nothing else places or
     * releases one, except a declined approval and the approved move after it
     * (rule C). Posting a slip relieves the hold by what the slip takes. The
     * hold is the supplied reservation row, so every availability check that
     * counts reservations counts it.
     */
    hold: z
      .strictObject({
        placeMoves: z.array(id).min(1).max(64),
        releaseMoves: z.array(id).max(64),
        /**
         * Derived from the declared moves and re-derived at compile, exactly
         * (absent reads as none). `holdingStates` (`lineStockHoldingStates`):
         * the states in which the record holds on every way in; a confirmed
         * put-back of a record in one is held again for it.
         * `waitingStates` (`lineStockWaitingStates`): where a declined
         * approval releases the record's live hold. `approvedMoves`
         * (`lineStockApprovedMoves`): the moves needing an approval that hold
         * again, only for a record whose own hold a decline released and that
         * holds nothing now. `declineMoves` (`lineStockDeclineMoves`): the
         * moves whose declined approval may release the hold at a waiting
         * step; any other declined move keeps it.
         */
        holdingStates: z.array(id).max(64).optional(),
        waitingStates: z.array(id).max(64).optional(),
        approvedMoves: z.array(id).max(64).optional(),
        declineMoves: z.array(id).max(64).optional(),
        /**
         * HOLD-EDIT-1 (review H2, owner ruling 3): where a record of this
         * type may stand today, accumulated over every change to the hold
         * since it was declared: the steps where one may still hold
         * (`held`), hold nothing (`unheld`), or hold nothing because a
         * declined approval released its hold, so an approved move holds
         * again (`declined`). Absent means exactly the steps a new record
         * reaches under the rule in force (a hold never changed, or changed
         * without leaving anyone behind), so a binding without history keeps
         * its bytes. Written only by a change to the hold, never by the
         * owner, the form or the AI drafter. Compile and load require it to
         * contain every step a new record reaches and to differ from them,
         * and check rule B(i) again from every step it names
         * (`lineStockInFlightProblem`).
         */
        inFlight: z
          .strictObject({
            held: z.array(id).max(64),
            unheld: z.array(id).max(64),
            declined: z.array(id).max(64),
          })
          .optional(),
      })
      .optional(),
    /**
     * APPROVAL-COMPOSES-1: the Take button prepares a slip only while the
     * record is in one of `states`; `leaveMoves` is every active move of the
     * record that ends outside them (reopen moves excepted, which already
     * refuse), and each refuses while a slip waits. An approval on a move
     * into a take state is checked by the move itself, so an unapproved
     * record never takes.
     */
    takeIn: z
      .strictObject({
        /** The record's lifecycle state field (its machine's derived field). */
        field: z.string().min(1).max(200),
        states: z.array(id).min(1).max(12),
        leaveMoves: z.array(id).max(64),
      })
      .optional(),
    /**
     * APPROVAL-COMPOSES-1 (review fix): when the record's lifecycle has an
     * approval, every take step and every hold move runs only after it,
     * except the ones its owner named: `takeStates` are the take steps a
     * record can reach without the approval, `holdMoves` the hold moves that
     * run before it. Both are recomputed from the lifecycle at compile and
     * must match exactly (`lineStockApprovalGate`), so the sentence the
     * owner was shown ("nothing is taken before the approval", or "stock can
     * be taken before approval on step X") cannot become false later.
     */
    beforeApproval: z
      .strictObject({
        takeStates: z.array(id).max(64),
        holdMoves: z.array(id).max(64),
      })
      .optional(),
    /**
     * PART-FOR-JOB-1: these lines can be bought for. `relation` is the link
     * by which another record type's line (an order's) names the line of this
     * record it is bought for, `expected` a date of that order. What a
     * confirmed receipt brings in for such a line is held for it while the
     * record is at one of `arrivalStates`, and let go by `releaseMoves`; both
     * are derived (`lineStockArrivals`) and compile derives them again.
     * `keptReleases` are the moves that ended the record before a way back was
     * added: they still let go. Absent when there is none.
     *
     * WAITING-STOCK-1: goods that name no line are held for a line only where
     * the owner said that it waits: at the steps where a move of the record
     * holds, and from the step `waits.from` on. `waits.states` is derived
     * (`lineStockWaits`): the steps a record reaches only through that one.
     * Absent when the owner said nothing: then no draft takes free stock.
     */
    orderedOn: z
      .strictObject({
        relation: id,
        expected: id.optional(),
        arrivalStates: z.array(id).min(1).max(64),
        releaseMoves: z.array(id).max(64),
        keptReleases: z.array(id).min(1).max(64).optional(),
        /**
         * DROP-SHIP-1: `field` is the line's own yes/no "the supplier delivers
         * it to the customer". What a confirmed receipt (`receive`) brings in
         * for such a line leaves again in the same transaction, on a slip
         * whose line names the arrival's line by `arrivalLine`. `address` is
         * where the order reads, and keeps, the place it is delivered to.
         */
        direct: z
          .strictObject({
            field: id,
            address: z.strictObject({ from: id, to: id }),
            arrivalLine: id,
            receive: id,
          })
          .optional(),
        waits: z
          .strictObject({ from: id, states: z.array(id).min(1).max(64) })
          .optional(),
      })
      .optional(),
    /**
     * LINES-FOLLOW-1: what the company chose for a line that changes after its
     * stock was held or taken. `held`: a hold that a move placed follows its
     * line, as every other hold does; without it the hold is released first.
     * `putBack`: a line lowered below what is out asks which of it goes back,
     * and one yes does both. `help`: the lines of one record serve each other,
     * never another record's. Nothing of it when absent.
     */
    linesFollow: z
      .strictObject({
        held: z.literal(true).optional(),
        putBack: z.literal(true).optional(),
        help: z.literal(true).optional(),
      })
      .refine((said) => Object.values(said).includes(true))
      .optional(),
    /**
     * LINES-FOLLOW-1: a line may be written without its item, in the words of
     * the field `words`; until a person chooses the item with `setBy` it has
     * no stock, no cost and is on no bill.
     */
    itemLater: z.strictObject({ setBy: id, words: id }).optional(),
    /**
     * MADE-PLAN-1: the stages in which the record counts as opened. The move
     * into one keeps what its lines were planned to cost then (migration
     * 0315); `state` is the record's own stage field.
     */
    costPlan: z
      .strictObject({ state: id, states: z.array(id).min(1).max(8) })
      .optional(),
    /**
     * PARTS-BY-SECTION-1: whose cost the parts of a line are. `relation` is
     * the link of the line that names it (a section of a job, a machine of a
     * repair). `part`, a link of that record, says what it belongs to: what
     * `host`, a link of the line's record, names, or that record itself.
     * Told beside the books (migration 0334); nothing is posted for it.
     * `setBy` is the one action that puts a saved line on another such record
     * (LINK-SET-LATER, A9: lifted for this link only).
     */
    costFor: z
      .strictObject({
        relation: id,
        part: id,
        host: id.optional(),
        setBy: id.optional(),
      })
      .optional(),
    /**
     * SETS-1: these lines are also made by another lines table of the same
     * record (`lines`, its parent relation). A line there names a `thing`: a
     * parts list, or an item; as many as its `quantity` says are taken apart
     * into lines here, each naming that line (`of`) and how many one of the
     * thing needs (`each`), as it was when the line was saved. `amount` is what
     * the line is sold for, for a report of what is left of it, in `currency`:
     * its code, or the field of the line or of its record that says it.
     */
    sets: z
      .strictObject({
        lines: id,
        thing: id,
        quantity: id,
        of: id,
        each: id,
        amount: id.optional(),
        currency: z.union([id, z.string().regex(/^[A-Z]{3}$/u)]).optional(),
      })
      .optional(),
  }),
  slip: z.strictObject({
    issueOperation: id,
    /** Slip -> record (also the issue's cost object). */
    host: id,
    /** Slip line -> record line. */
    hostLine: id,
  }),
  return: z.strictObject({
    returnOperation: id,
    /** Return -> record. */
    host: id,
    /**
     * RETURN-PART-2: the return's own answer to "Send them again?". What
     * comes back with `no` is no longer owed; the ordered quantity stays
     * what it was. No answer reads as `yes`. `closed` is the return line's own
     * quantity of what that answer closed, written when the return is
     * confirmed: only what the order still owed then. Every reader takes it.
     */
    sendAgain: z
      .strictObject({ field: id, yes: id, no: id, closed: id })
      .optional(),
  }),
});
export type LineStockBinding = z.infer<typeof LineStockBinding>;

type Row = Record<string, unknown>;
const record = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const rows = (value: unknown, key: string): Row[] =>
  record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const target = (value: unknown): string | undefined =>
  record(value) && typeof value.targetId === 'string'
    ? value.targetId
    : undefined;

interface LifecycleMove {
  readonly id: string;
  readonly from: string | undefined;
  readonly to: string | undefined;
  /** The move needs a staff approval. */
  readonly approval: boolean;
  /** MOVE-KIND-1: the owner declared that the move cancels the record. */
  readonly cancels: boolean;
}

/** Every active move of `machine`'s record, with its two states. */
function lifecycleMoves(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
): LifecycleMove[] {
  if (!record(machine)) return [];
  return operations.flatMap((o) => {
    const e = record(o.effect) ? o.effect : {};
    if (o.lifecycle === 'retired' || e.kind !== 'transitionStateEffect')
      return [];
    const t = rows(machine, 'transitions').find(
      (x) => x.transitionId === target(e.transition),
    );
    return t
      ? [
          {
            id: String(o.operationId),
            from: target(t.fromState),
            to: target(t.toState),
            approval: t.approval !== undefined,
            cancels: t.meaning === 'cancels',
          },
        ]
      : [];
  });
}

/**
 * MOVE-KIND-1: every active move of `machine`'s record whose transition the
 * owner declared as cancelling the record (`meaning: 'cancels'`), sorted.
 * Never read from a label. Each is a release move of a hold, whether or not
 * its step has a way back (apply puts it there, compile requires it), and a
 * declined request for one never releases (`lineStockDeclineMoves`).
 */
export function lineStockCancellingMoves(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
): string[] {
  return [
    ...new Set(
      lifecycleMoves(machine, operations)
        .filter((m) => m.cancels)
        .map((m) => m.id),
    ),
  ].sort();
}

/**
 * MOVE-KIND-1, owner ruling 2 (review M2): a line table's own move may not be
 * marked as cancelling the record yet (a hold is the record's, keyed on its
 * header, and a line's move has no role in it). The rule compile names and
 * the first such transition, or null.
 */
export const MOVE_MEANING_LINE_TABLE = 'transition.meaning.lineTable';
export function moveMeaningProblem(
  revision: unknown,
): { readonly subject: string; readonly rule: string } | null {
  const lines = new Set(
    rows(revision, 'relations')
      .filter((r) => r.ownership === 'parentScopedChild')
      .map((r) => target(r.sourceEntity)),
  );
  for (const machine of rows(revision, 'stateMachines')) {
    if (!lines.has(target(machine.entity))) continue;
    const marked = rows(machine, 'transitions').find(
      (t) => t.meaning !== undefined,
    );
    if (marked)
      return {
        subject: String(marked.transitionId),
        rule: MOVE_MEANING_LINE_TABLE,
      };
  }
  return null;
}

/**
 * APPROVAL-COMPOSES-1 (review round 4, rule B(iii)): every active move of a
 * record into a state that no active move leaves (a cancellation, a
 * rejection or a close with no way back). Each must be a declared release
 * move, so a hold never outlives the record.
 */
export function lineStockEndingMoves(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
): string[] {
  const moves = lifecycleMoves(machine, operations);
  const leaves = new Set(moves.map((m) => m.from));
  return [
    ...new Set(
      moves
        .filter((m) => m.to !== undefined && !leaves.has(m.to))
        .map((m) => m.id),
    ),
  ].sort();
}

/**
 * PART-FOR-JOB-1: where goods that arrive for a record's line are held for it
 * and which moves let that hold go. Released by every move that ends or
 * cancels the record and by every move the owner declared as a release, so no
 * hold outlives its record. Held at every step a move still leaves, except
 * the ones a release leads to: there the record has said it needs nothing. A
 * record that starts again (its first step) can hold again.
 */
export function lineStockArrivals(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  declaredReleases: readonly string[] = [],
): { readonly arrivalStates: string[]; readonly releaseMoves: string[] } {
  const moves = lifecycleMoves(machine, operations);
  const releaseMoves = [
    ...new Set([
      ...lineStockEndingMoves(machine, operations),
      ...lineStockCancellingMoves(machine, operations),
      ...declaredReleases,
    ]),
  ].sort();
  const initial = record(machine) ? target(machine.initialState) : undefined;
  const entered = new Set(
    moves.filter((m) => releaseMoves.includes(m.id)).map((m) => m.to),
  );
  const arrivalStates = [
    ...new Set(
      moves.flatMap(({ from }) =>
        from !== undefined && (from === initial || !entered.has(from))
          ? [from]
          : [],
      ),
    ),
  ].sort();
  return { arrivalStates, releaseMoves };
}

/**
 * TAKEN-LINE-1 (d): whether this move ends a record's need for what is still
 * on order: it lets go, and what arrives where it leads is held for the record
 * no more. A release that leads back to a step where arrivals are held (Back
 * to draft) ends nothing. Both are the binding's own facts, by which arrivals
 * are held at run time, not a reading of the stages.
 */
export function endsOrderedFor(catalog: unknown, operationId: string): boolean {
  const to = (
    rows(catalog, 'operations').find((o) => o.operationId === operationId)
      ?.effect as { readonly toStateId?: unknown } | undefined
  )?.toStateId;
  return lineStockBindings(catalog).some(({ binding }) => {
    const on = binding.host.orderedOn;
    return (
      on !== undefined &&
      typeof to === 'string' &&
      on.releaseMoves.includes(operationId) &&
      !on.arrivalStates.includes(to)
    );
  });
}

/**
 * PART-FOR-JOB-1: of the moves that ended the record before a change, those
 * that no longer do: a way back does not make them stop letting go. The hold
 * is made again only by a later arrival or a move that holds. Sorted; only
 * moves that still exist and are not releases without this.
 */
export function lineStockKeptReleases(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  declaredReleases: readonly string[],
  ended: readonly string[],
): string[] {
  const moves = new Set(lifecycleMoves(machine, operations).map((m) => m.id));
  const derived = new Set(
    lineStockArrivals(machine, operations, declaredReleases).releaseMoves,
  );
  return [...new Set(ended)]
    .filter((m) => moves.has(m) && !derived.has(m))
    .sort();
}

/**
 * WAITING-STOCK-1: the steps at which a record's lines wait for free stock when
 * the owner said "from `from` on": `from` itself, and every step a record comes
 * to only after it, until a move lets go. A step a record may stand at without
 * having passed `from` is no such step. Never one where nothing is held.
 */
export function lineStockWaits(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  from: string,
  arrivals: {
    readonly arrivalStates: readonly string[];
    readonly releaseMoves: readonly string[];
  },
): string[] {
  const initial = record(machine) ? target(machine.initialState) : undefined;
  if (initial === undefined) return [];
  const into = lifecycleMoves(machine, operations)
    .filter((m) => m.to === from)
    .map((m) => m.id);
  const there = new Set<string>();
  const before = new Set<string>();
  for (const { step } of holdWalk(
    machine,
    operations,
    into,
    arrivals.releaseMoves,
    [{ state: initial, held: initial === from }],
  ).values())
    (step.held ? there : before).add(step.state);
  return [...there]
    .filter((st) => !before.has(st) && arrivals.arrivalStates.includes(st))
    .sort();
}

/** The steps at which lines of this take wait for free stock. */
export const lineStockWaitingAt = ({ host }: LineStockBinding): string[] => {
  const { hold, orderedOn } = host;
  if (!orderedOn) return [];
  const said = [
    ...(hold?.holdingStates ?? []),
    ...(orderedOn.waits?.states ?? []),
  ];
  return orderedOn.arrivalStates.filter((st) => said.includes(st));
};

/**
 * One step of the walk: the state, whether the record holds there, and
 * (rule C) whether it holds nothing because a declined approval released
 * its own hold, so an approved move holds again.
 */
type HoldStep = {
  readonly state: string;
  readonly held: boolean;
  readonly declined?: boolean;
};
const stepKey = (s: HoldStep) =>
  `${s.held ? 1 : s.declined ? 2 : 0}\u001f${s.state}`;

/**
 * HOLD-EDIT-1 (review H2): rule C as the run time applies it, for the walk.
 * At a waiting step a declined request for a decline move releases the
 * record's live hold; an approved move then holds again for it.
 */
export interface LineStockRuleC {
  readonly waitingStates: readonly string[];
  readonly approvedMoves: readonly string[];
  readonly declineMoves: readonly string[];
}

/** The rule C facts a stored hold carries (absent lists read as none). */
export function lineStockRuleCOf(hold: unknown): LineStockRuleC {
  const at = (key: string) =>
    record(hold) && Array.isArray(hold[key]) ? (hold[key] as string[]) : [];
  return {
    waitingStates: at('waitingStates'),
    approvedMoves: at('approvedMoves'),
    declineMoves: at('declineMoves'),
  };
}

/** A walk step's way in names a declined request with this prefix. */
export const LINE_STOCK_DECLINED_PREFIX = 'declined:';

/**
 * Rule B: every (state, held) pair a record can reach over the active moves,
 * from its starting state holding nothing. A declared hold move leaves the
 * record holding (it places only what is missing), a declared release move
 * leaves it holding nothing, any other move keeps what it had. Each pair
 * keeps the move and pair it was first reached by, for the plain sentence.
 */
function holdWalk(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  placeMoves: readonly string[],
  releaseMoves: readonly string[],
  /**
   * HOLD-EDIT-1: the pairs to start from; by default the starting state
   * holding nothing (a new record).
   */
  starts?: readonly HoldStep[],
  /** HOLD-EDIT-1 (review H2): follow a declined approval too. */
  ruleC?: LineStockRuleC,
): Map<string, { step: HoldStep; by: string | null; from: string | null }> {
  const seen = new Map<
    string,
    { step: HoldStep; by: string | null; from: string | null }
  >();
  if (!record(machine)) return seen;
  const initial = target(machine.initialState);
  if (initial === undefined) return seen;
  const moves = lifecycleMoves(machine, operations);
  const queue: HoldStep[] = [];
  for (const first of starts ?? [{ state: initial, held: false }]) {
    if (seen.has(stepKey(first))) continue;
    seen.set(stepKey(first), { step: first, by: null, from: null });
    queue.push(first);
  }
  while (queue.length) {
    const at = queue.shift()!;
    if (ruleC && at.held && ruleC.waitingStates.includes(at.state)) {
      const declined = moves.find(
        (m) => m.from === at.state && ruleC.declineMoves.includes(m.id),
      );
      const next: HoldStep = { state: at.state, held: false, declined: true };
      if (declined && !seen.has(stepKey(next))) {
        seen.set(stepKey(next), {
          step: next,
          by: `${LINE_STOCK_DECLINED_PREFIX}${declined.id}`,
          from: stepKey(at),
        });
        queue.push(next);
      }
    }
    for (const m of moves) {
      if (m.from !== at.state || m.to === undefined) continue;
      const held = placeMoves.includes(m.id)
        ? true
        : releaseMoves.includes(m.id)
          ? false
          : at.declined === true && ruleC?.approvedMoves.includes(m.id) === true
            ? true
            : at.held;
      const next: HoldStep =
        !held &&
        at.declined === true &&
        !releaseMoves.includes(m.id) &&
        ruleC !== undefined
          ? { state: m.to, held, declined: true }
          : { state: m.to, held };
      if (seen.has(stepKey(next))) continue;
      seen.set(stepKey(next), { step: next, by: m.id, from: stepKey(at) });
      queue.push(next);
    }
  }
  return seen;
}

/**
 * The states in which the record holds stock for its open lines on every
 * way in over the declared moves (and so can hold there).
 */
export function lineStockHoldingStates(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  placeMoves: readonly string[],
  releaseMoves: readonly string[],
): string[] {
  const walk = holdWalk(machine, operations, placeMoves, releaseMoves);
  const held = new Set<string>();
  const unheld = new Set<string>();
  for (const { step } of walk.values())
    (step.held ? held : unheld).add(step.state);
  return [...held].filter((st) => !unheld.has(st)).sort();
}

/**
 * Rule B(i): the shortest way from the starting state to a take step that
 * arrives holding nothing (every declared hold move on it comes before the
 * last declared release move, or there is none), as its move IDs in order;
 * null when every way to every take step passes a hold move after the last
 * release move. Take steps are the declared ones (`takeIn.states`).
 */
export function lineStockUnheldTakePath(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  placeMoves: readonly string[],
  releaseMoves: readonly string[],
  takeStates: readonly string[],
  /**
   * HOLD-EDIT-1: where records may stand now (`lineStockReachableSteps`
   * under the rule in force); by default a new record. The answer then
   * also names the step the way starts from.
   */
  starts?: readonly LineStockStep[],
  /**
   * HOLD-EDIT-1 (review H2): follow a declined approval (rule C) too; a
   * declined step in the answer's way is named with
   * `LINE_STOCK_DECLINED_PREFIX`.
   */
  ruleC?: LineStockRuleC,
): {
  readonly state: string;
  readonly moves: readonly string[];
  readonly start: LineStockStep;
} | null {
  const walk = holdWalk(
    machine,
    operations,
    placeMoves,
    releaseMoves,
    starts,
    ruleC,
  );
  for (const [key, entry] of walk) {
    if (entry.step.held || !takeStates.includes(entry.step.state)) continue;
    const moves: string[] = [];
    let at = walk.get(key);
    for (; at?.by != null; at = walk.get(at.from!)) moves.unshift(at.by);
    return { state: entry.step.state, moves, start: at!.step };
  }
  return null;
}

/** HOLD-EDIT-1: a step a record can stand at, and whether it holds there. */
export type LineStockStep = HoldStep;

/**
 * HOLD-EDIT-1: every (state, holding) pair a record can stand at under the
 * declared hold, from its starting state (the pairs rule B walks). A change
 * to the hold checks rule B(i) again from each of these: a record standing
 * at one when the change goes live keeps what it holds, and its next move
 * follows the new rule.
 */
export function lineStockReachableSteps(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  placeMoves: readonly string[],
  releaseMoves: readonly string[],
  /** HOLD-EDIT-1 (review H2): also from these pairs, and with rule C. */
  starts?: readonly LineStockStep[],
  ruleC?: LineStockRuleC,
): LineStockStep[] {
  const initial = record(machine) ? target(machine.initialState) : undefined;
  return [
    ...holdWalk(
      machine,
      operations,
      placeMoves,
      releaseMoves,
      starts && initial !== undefined
        ? [{ state: initial, held: false }, ...starts]
        : starts,
      ruleC,
    ).values(),
  ].map(({ step }) => step);
}

/** HOLD-EDIT-1 (review H2): steps as the binding stores them, sorted. */
export function lineStockInFlightOf(steps: readonly LineStockStep[]): {
  held: string[];
  unheld: string[];
  declined: string[];
} {
  const of = (keep: (s: LineStockStep) => boolean) =>
    [...new Set(steps.filter(keep).map((s) => s.state))].sort();
  return {
    held: of((s) => s.held),
    unheld: of((s) => !s.held && s.declined !== true),
    declined: of((s) => !s.held && s.declined === true),
  };
}

/** HOLD-EDIT-1 (review H2): the stored steps as walk pairs. */
export function lineStockStepsOf(inFlight: unknown): LineStockStep[] {
  const at = (key: string) =>
    record(inFlight) && Array.isArray(inFlight[key])
      ? (inFlight[key] as string[])
      : [];
  return [
    ...at('held').map((state) => ({ state, held: true })),
    ...at('unheld').map((state) => ({ state, held: false })),
    ...at('declined').map((state) => ({ state, held: false, declined: true })),
  ];
}

/**
 * HOLD-EDIT-1 (review H2, owner ruling 3): the check compile and load run
 * on `hold.inFlight`: every step it names is a step of the lifecycle; each
 * list is sorted without repeats; it contains every step a new record
 * reaches under the rule in force (with rule C) and names at least one
 * more (absent otherwise); and from none of them can a record reach a take
 * step holding nothing (rule B(i) again). A reason code, or null.
 */
export const LINE_STOCK_IN_FLIGHT = 'lineStock.holdInFlight';
export function lineStockInFlightProblem(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  hold: unknown,
  takeStates: readonly string[],
): string | null {
  if (!record(hold) || hold.inFlight === undefined) return null;
  const placeMoves = Array.isArray(hold.placeMoves)
    ? (hold.placeMoves as string[])
    : [];
  const releaseMoves = Array.isArray(hold.releaseMoves)
    ? (hold.releaseMoves as string[])
    : [];
  const stored = hold.inFlight;
  const known = new Set(
    rows(machine, 'states').map((st) => String(st.stateId)),
  );
  const lists = record(stored)
    ? [stored.held, stored.unheld, stored.declined]
    : [];
  if (
    lists.length !== 3 ||
    lists.some(
      (l) =>
        !Array.isArray(l) ||
        l.some((st) => !known.has(String(st))) ||
        JSON.stringify(l) !== JSON.stringify([...new Set(l)].sort()),
    )
  )
    return LINE_STOCK_IN_FLIGHT;
  const ruleC = lineStockRuleCOf(hold);
  const steps = lineStockStepsOf(stored);
  const has = new Set(steps.map(stepKey));
  const fresh = lineStockReachableSteps(
    machine,
    operations,
    placeMoves,
    releaseMoves,
    undefined,
    ruleC,
  );
  if (
    fresh.some((st) => !has.has(stepKey(st))) ||
    has.size === new Set(fresh.map(stepKey)).size ||
    lineStockUnheldTakePath(
      machine,
      operations,
      placeMoves,
      releaseMoves,
      takeStates,
      steps,
      ruleC,
    ) !== null
  )
    return LINE_STOCK_IN_FLIGHT;
  return null;
}

/** HOLD-EDIT-1 (review H2): a binding of `value` remembers in-flight steps. */
export function hasLineStockHoldHistory(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      record(lineStock.host.hold) &&
      Object.hasOwn(lineStock.host.hold, 'inFlight'),
  );
}

/**
 * Rule C: the steps at which a declined approval releases the record's live
 * hold. A step a move needing an approval leaves, that the record can hold
 * at (over the declared moves), reachable
 * without an approval (`lineStockApprovalGate`), not a take step, and from
 * which no take step can be reached without a move that needs an approval:
 * so after a decline the record passes an approved move (which holds again,
 * `lineStockApprovedMoves`) before it can take. A record past its approval
 * keeps its hold when a later approval is declined.
 */
export function lineStockWaitingStates(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  placeMoves: readonly string[],
  releaseMoves: readonly string[],
  takeStates: readonly string[],
): string[] {
  const gate = lineStockApprovalGate(
    operations as Row[],
    record(machine) ? machine : undefined,
    undefined,
    [],
  );
  if (!gate.approval) return [];
  // Every transition counts for the ways to a take step without an
  // approval: over-counting them only shrinks the released set.
  const transitions = rows(machine, 'transitions').flatMap((t) => {
    const from = target(t.fromState);
    const to = target(t.toState);
    return from !== undefined && to !== undefined && t.approval === undefined
      ? [{ from, to }]
      : [];
  });
  const takesWithoutApproval = (start: string) => {
    const seen = new Set<string>([start]);
    const queue = [start];
    while (queue.length) {
      const from = queue.shift()!;
      if (takeStates.includes(from)) return true;
      for (const t of transitions)
        if (t.from === from && !seen.has(t.to)) {
          seen.add(t.to);
          queue.push(t.to);
        }
    }
    return false;
  };
  const canHold = new Set(
    [...holdWalk(machine, operations, placeMoves, releaseMoves).values()]
      .filter(({ step }) => step.held)
      .map(({ step }) => step.state),
  );
  // A record waits for an approval only where a move needing one leaves.
  const waits = new Set(
    lifecycleMoves(machine, operations)
      .filter((m) => m.approval)
      .map((m) => m.from),
  );
  return [...canHold]
    .filter(
      (st) =>
        waits.has(st) && !gate.after.includes(st) && !takesWithoutApproval(st),
    )
    .sort();
}

/**
 * Rule C: the moves that need an approval and are neither declared hold nor
 * release moves. At run time each holds the open lines again ONLY for a
 * record that holds nothing and whose own hold a declined approval released
 * (and no declared move has placed or released since); a record that never
 * held passes through holding nothing.
 */
export function lineStockApprovedMoves(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  placeMoves: readonly string[],
  releaseMoves: readonly string[],
): string[] {
  return [
    ...new Set(
      lifecycleMoves(machine, operations)
        .filter(
          (m) =>
            m.approval &&
            !placeMoves.includes(m.id) &&
            !releaseMoves.includes(m.id),
        )
        .map((m) => m.id),
    ),
  ].sort();
}

/**
 * Rule C (review round 5, ruling 3): the moves needing an approval that lead
 * toward a take step. Only when one of these is declined, at a waiting step,
 * is the hold released. A declared release never is one (its approval is not
 * what the hold waits for), nor is a move that reaches a take step only by
 * coming back through the step it left: a declined Cancel keeps the hold.
 * MOVE-KIND-1: nor is a move declared as cancelling the record, even when
 * its step leads on (Cancelled -> Reopen) to a take step.
 */
export function lineStockDeclineMoves(
  machine: unknown,
  operations: readonly Record<string, unknown>[],
  releaseMoves: readonly string[],
  takeStates: readonly string[],
): string[] {
  const moves = lifecycleMoves(machine, operations);
  const leadsToTake = (start: LifecycleMove) => {
    const seen = new Set([start.from, start.to]);
    const queue = [start.to];
    while (queue.length) {
      const at = queue.shift();
      if (at !== undefined && takeStates.includes(at)) return true;
      for (const m of moves)
        if (m.from === at && !seen.has(m.to)) {
          seen.add(m.to);
          queue.push(m.to);
        }
    }
    return false;
  };
  return [
    ...new Set(
      moves
        .filter(
          (m) =>
            m.approval &&
            !m.cancels &&
            !releaseMoves.includes(m.id) &&
            leadsToTake(m),
        )
        .map((m) => m.id),
    ),
  ].sort();
}

/** Every operation of a definition or catalog that carries the binding. */
export function lineStockBindings(
  value: unknown,
): readonly { operationId: string; binding: LineStockBinding }[] {
  return rows(value, 'operations').flatMap((operation) =>
    Object.hasOwn(operation, 'lineStock') && operation.lifecycle !== 'retired'
      ? [
          {
            operationId: String(operation.operationId),
            binding: LineStockBinding.parse(operation.lineStock),
          },
        ]
      : [],
  );
}

/** The entities a line-stock declaration mints (slips and returns). */
export function lineStockMintedEntities(value: unknown): ReadonlySet<string> {
  const ops = rows(value, 'operations');
  const out = new Set<string>();
  for (const { binding } of lineStockBindings(value)) {
    for (const opId of [
      binding.slip.issueOperation,
      binding.return.returnOperation,
    ]) {
      const op = ops.find((o) => o.operationId === opId);
      const block =
        op && record(op.documentPosting) ? op.documentPosting : undefined;
      if (block && record(block.header)) out.add(String(block.header.entity));
    }
  }
  return out;
}

export function hasLineStock(value: unknown): boolean {
  return rows(value, 'operations').some((operation) =>
    Object.hasOwn(operation, 'lineStock'),
  );
}

/** RETURN-PART-2: a return answers "Send them again?" or names a place. */
export function hasLineStockReturnChoices(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock, documentPosting }) =>
      (record(lineStock) &&
        record(lineStock.return) &&
        Object.hasOwn(lineStock.return, 'sendAgain')) ||
      (record(documentPosting) &&
        record(documentPosting.lines) &&
        Object.hasOwn(documentPosting.lines, 'place')),
  );
}

/** PART-FOR-JOB-1: lines that an order's line can be bought for. */
export function hasLineStockOrderedOn(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      Object.hasOwn(lineStock.host, 'orderedOn'),
  );
}

/** DROP-SHIP-1: lines whose goods the supplier can deliver to the customer. */
export function hasLineStockDirect(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      record(lineStock.host.orderedOn) &&
      Object.hasOwn(lineStock.host.orderedOn, 'direct'),
  );
}

/** WAITING-STOCK-1: the owner said from which step lines wait. */
export function hasLineStockWaits(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      record(lineStock.host.orderedOn) &&
      Object.hasOwn(lineStock.host.orderedOn, 'waits'),
  );
}

/** LINES-FOLLOW-1: stock and parts follow a changed line. */
export function hasLinesFollow(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      (Object.hasOwn(lineStock.host, 'linesFollow') ||
        Object.hasOwn(lineStock.host, 'itemLater')),
  );
}

/** SETS-1: lines made by the lines of another table of the same record. */
export function hasLineStockSets(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      Object.hasOwn(lineStock.host, 'sets'),
  );
}

/** What the lines of a release's lists say they hold, by the list's type. */
const partsLists = (revision: unknown) =>
  rows(revision, 'operations').flatMap((operation) =>
    operation.lifecycle !== 'retired' && record(operation.structure)
      ? [operation.structure]
      : [],
  );

/**
 * SETS-1: what the parts of a set need of the design, by name, or null. Asked
 * by Customize, at compile and at load. The platform writes these lines, so
 * nothing on them may be required that it does not know. Lines that take stock
 * themselves may name a set as well: goods from the shelf leave from their own
 * line and are never among the parts (`partsOfLine`).
 */
/** How many more places "how many for one" has than the quantity of a part. */
export const SET_PLACES = 4;
export type SetsProblem =
  | 'lines'
  | 'thing'
  | 'quantity'
  | 'of'
  | 'each'
  | 'place'
  | 'required'
  | 'measured'
  | 'amount'
  | 'twice';
/** SETS-1: the amounts lines of a type carry, each with the currency it stands
 * in, where the line or its record says it. */
export function soldAmounts(
  revision: unknown,
  lineEntity: string,
  parent: string,
): readonly { readonly amount: string; readonly currency: string }[] {
  const source = rows(revision, 'entities').find(
    (e) => e.entityId === lineEntity,
  )?.reportSource;
  return rows(source, 'amounts').flatMap(({ fieldId, currency }) => {
    const said = record(currency) ? currency : {};
    const via = Array.isArray(said.via) ? said.via : [];
    const stands =
      said.kind === 'fixed'
        ? said.currencyCode
        : via.length === 0 || (via.length === 1 && via[0] === parent)
          ? said.fieldId
          : undefined;
    return typeof stands === 'string'
      ? [{ amount: String(fieldId), currency: stands }]
      : [];
  });
}
export function lineStockSetsProblem(
  revision: unknown,
  host: Pick<
    LineStockBinding['host'],
    | 'entity'
    | 'lineEntity'
    | 'lines'
    | 'item'
    | 'quantity'
    | 'location'
    | 'limitPerSlip'
    | 'sets'
  >,
  /** What Customize offers: the link and the number it adds are not there yet. */
  offered = false,
): SetsProblem | null {
  const { sets } = host;
  if (!sets) return null;
  const active = (row: Row | undefined): row is Row =>
    row !== undefined && row.lifecycle !== 'retired';
  const relations = rows(revision, 'relations').filter(active);
  const fields = rows(revision, 'fields').filter(active);
  const relation = (id_: string) => relations.find((r) => r.relationId === id_);
  const parent = relation(sets.lines);
  const from = target(parent?.sourceEntity);
  if (
    parent?.ownership !== 'parentScopedChild' ||
    target(parent.targetEntity) !== host.entity ||
    from === undefined ||
    from === host.lineEntity
  )
    return 'lines';
  const names = relation(sets.thing);
  const thing = target(names?.targetEntity);
  const lists = partsLists(revision).filter((s) => s.item !== undefined);
  if (
    names?.ownership !== 'reference' ||
    names.cardinality !== 'manyToOne' ||
    target(names.sourceEntity) !== from ||
    !(
      lists.some((s) => s.entity === thing) ||
      (thing === target(relation(host.item)?.targetEntity) &&
        lists.some((s) => s.makes !== undefined))
    )
  )
    return 'thing';
  const typed = (fieldId: string, owner: string, kinds: readonly string[]) => {
    const found = fields.find(
      (f) => f.fieldId === fieldId && target(f.entity) === owner,
    );
    return found &&
      record(found.fieldType) &&
      kinds.includes(String(found.fieldType.kind))
      ? found
      : undefined;
  };
  const worked = new Set(
    ['derivedDecimals', 'derivedTotals', 'rollups', 'calculatedDisplayFields']
      .flatMap((key) => rows(revision, key))
      .map((one) => one.fieldId),
  );
  if (
    !typed(sets.quantity, from, ['integerFieldType', 'exactDecimalFieldType'])
  )
    return 'quantity';
  const of = relation(sets.of);
  if (
    !offered &&
    (of?.ownership !== 'reference' ||
      of.cardinality !== 'manyToOne' ||
      of.required === true ||
      target(of.sourceEntity) !== host.lineEntity ||
      target(of.targetEntity) !== from)
  )
    return 'of';
  const each = typed(sets.each, host.lineEntity, ['exactDecimalFieldType']);
  const places = (f: Row | undefined) =>
    record(f?.fieldType) && f.fieldType.kind === 'exactDecimalFieldType'
      ? Number(f.fieldType.scale)
      : 0;
  const held = fields.find((f) => f.fieldId === host.quantity);
  // 3 made from 1 sheet: a third kept as 0.33 would take 9.90 for 30.
  if (
    !offered &&
    (!each ||
      each.presence === 'required' ||
      worked.has(sets.each) ||
      places(each) < places(held) + SET_PLACES)
  )
    return 'each';
  // One place for all parts of a record: a set names none for each of them.
  if (host.location.on !== 'header' || host.limitPerSlip !== undefined)
    return 'place';
  const known = new Set([
    host.quantity,
    host.lineEntity.replace(':entity.', ':field.') + '_line_number',
  ]);
  if (
    fields.some(
      (f) =>
        target(f.entity) === host.lineEntity &&
        f.presence === 'required' &&
        !f.numbering &&
        // A required text says the item's name (`partDeeds`).
        (f.fieldType as Row | undefined)?.kind !== 'textFieldType' &&
        !known.has(String(f.fieldId)),
    ) ||
    relations.some(
      (r) =>
        target(r.sourceEntity) === host.lineEntity &&
        r.required === true &&
        r.relationId !== host.lines &&
        r.relationId !== host.item,
    )
  )
    return 'required';
  if (
    worked.has(host.quantity) ||
    rows(revision, 'quantityEntries').some((entry) =>
      JSON.stringify(entry).includes(`"${host.quantity}"`),
    )
  )
    return 'measured';
  if (
    (sets.amount !== undefined || sets.currency !== undefined) &&
    !soldAmounts(revision, from, sets.lines).some(
      ({ amount, currency }) =>
        amount === sets.amount && currency === sets.currency,
    )
  )
    return 'amount';
  // One table of parts for the lines that name a set.
  return rows(revision, 'operations').some(
    ({ lifecycle, lineStock }) =>
      lifecycle !== 'retired' &&
      record(lineStock) &&
      record(lineStock.host) &&
      lineStock.host.lineEntity !== host.lineEntity &&
      record(lineStock.host.sets) &&
      lineStock.host.sets.lines === sets.lines,
  )
    ? 'twice'
    : null;
}

/**
 * LINES-FOLLOW-1: what a choice needs of the same setting, or null. A hold can
 * follow only where a move holds; a part can be put back only where the return
 * has lines of its own; and lines help each other only where a move holds.
 */
export function linesFollowProblem(
  host: Pick<LineStockBinding['host'], 'linesFollow' | 'hold'>,
  partReturns: boolean,
): 'held' | 'putBack' | 'putBackAlone' | 'help' | null {
  const said = host.linesFollow;
  if (said?.held && !host.hold) return 'held';
  // What is held beside the parts that are out would still refuse the line.
  if (said?.putBack && !said.held) return 'putBackAlone';
  if (said?.putBack && !partReturns) return 'putBack';
  return said?.help && !host.hold ? 'help' : null;
}

/** Whether the return of this binding names what came back line by line. */
export function returnsByLine(value: unknown, returnOperation: string) {
  const post = rows(value, 'operations').find(
    (o) => o.operationId === returnOperation,
  )?.documentPosting;
  return record(post) && record(post.lines);
}

/** MADE-PLAN-1: an older runtime would open a record and keep no plan. */
export const COST_PLAN_OPERATION_READER = 231;
export function hasCostPlan(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      Object.hasOwn(lineStock.host, 'costPlan'),
  );
}

/** PARTS-BY-SECTION-1: an older runtime would keep no place of a line. */
export const LINE_COST_OPERATION_READER = 245;
/** The actions that put a saved line on another record its parts are for, by
 * the link they change. Only the page of the line's record carries them. */
export function lineCostSetters(value: unknown): ReadonlyMap<string, string> {
  return new Map(
    rows(value, 'operations').flatMap(({ lineStock }) => {
      const host = record(lineStock) && lineStock.host;
      const costFor = record(host) && host.costFor;
      return record(costFor) && typeof costFor.setBy === 'string'
        ? [[costFor.setBy, String(costFor.relation)] as const]
        : [];
    }),
  );
}
/** LINES-FOLLOW-1: the actions that choose the item of a saved line, by the
 * link they change. */
export function lineItemSetters(value: unknown): ReadonlyMap<string, string> {
  return new Map(
    rows(value, 'operations').flatMap(({ lineStock }) => {
      const host = record(lineStock) && lineStock.host;
      const later = record(host) && host.itemLater;
      return record(later) && typeof later.setBy === 'string'
        ? [[later.setBy, String((host as Row).item)] as const]
        : [];
    }),
  );
}
/** The links of a line that one action of its own changes on a saved line
 * (LINK-SET-LATER, A9: lifted for these only). */
export const lineLinkSetters = (value: unknown): ReadonlyMap<string, string> =>
  new Map([...lineCostSetters(value), ...lineItemSetters(value)]);
export function hasLineCostFor(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      Object.hasOwn(lineStock.host, 'costFor'),
  );
}

export function hasLineStockHold(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      Object.hasOwn(lineStock.host, 'hold'),
  );
}

/**
 * HOLD-WRITERS-1 (review H1, owner ruling 1): why a move of `entityId` is
 * pressed by staff only, or null. A customer's decision on a link is written
 * by its own door (migration 0127), which neither holds nor releases stock,
 * checks no waiting slip and runs no calculation, so it may not make a move
 * that a "Lines take stock" binding of this record type names (it places,
 * releases or re-holds the hold, leaves the take steps or reopens the
 * record), nor one on a record type with a calculation that reads its step.
 * Lenient: a malformed binding is refused by its own checks. Compile, apply,
 * the Customize link form and the door's SQL re-read (migration 0205) agree.
 */
export const CUSTOMER_DECISION_STOCK_REFUSAL =
  'A move that holds or releases stock, or that waits for a parts slip, is pressed by staff; a customer decision cannot make it.';
export const CUSTOMER_DECISION_CALCULATION_REFUSAL =
  "A move on a record type with a calculation that reads the record's step is pressed by staff; a customer decision cannot make it.";
export function customerDecisionStaffOnly(
  value: unknown,
  entityId: string,
  operationId: string,
): 'stock' | 'calculation' | null {
  for (const operation of rows(value, 'operations')) {
    if (
      (operation.lifecycle ?? 'active') !== 'active' ||
      !record(operation.lineStock)
    )
      continue;
    const host = operation.lineStock.host;
    if (!record(host) || host.entity !== entityId) continue;
    const named = (group: unknown, keys: readonly string[]) =>
      record(group) &&
      keys.some(
        (key) =>
          Array.isArray(group[key]) &&
          (group[key] as unknown[]).includes(operationId),
      );
    if (
      named(host, ['reopenMoves']) ||
      named(host.hold, ['placeMoves', 'releaseMoves', 'approvedMoves']) ||
      // PART-FOR-JOB-1: these let go what arrived for the record.
      named(host.orderedOn, ['releaseMoves']) ||
      // HOLD-WRITERS-1 fix (review B1): a slip is readied only in a take
      // step and every staff move out of one refuses while it waits, so a
      // leave move counts only when it starts in a take step. A record that
      // stands outside the take steps with a slip waiting (take steps that
      // changed under it) is refused by the door itself (migration 0203,
      // platform.contact_decision_slip_waits).
      (named(host.takeIn, ['leaveMoves']) &&
        record(host.takeIn) &&
        Array.isArray(host.takeIn.states) &&
        host.takeIn.states.includes(fromStateOf(value, operationId)))
    )
      return 'stock';
  }
  // The authored package carries neither lifecycle nor the derived field.
  const machine = rows(value, 'stateMachines').find(
    (m) =>
      (m.lifecycle ?? 'active') === 'active' && target(m.entity) === entityId,
  );
  const stateFieldId = record(machine?.stateField)
    ? machine.stateField.fieldId
    : typeof machine?.machineId === 'string'
      ? machine.machineId.replace(':', ':derived_state_field.')
      : undefined;
  if (
    typeof stateFieldId === 'string' &&
    rows(value, 'logicBlocks').some((block) =>
      rows(block, 'uses').some(
        (use) =>
          use.entityId === entityId &&
          rows(use, 'inputs').some((input) => input.fieldId === stateFieldId),
      ),
    )
  )
    return 'calculation';
  return null;
}

/** The state a move of the package starts in, or undefined. */
function fromStateOf(value: unknown, operationId: string): string | undefined {
  const operation = rows(value, 'operations').find(
    (o) => o.operationId === operationId,
  );
  const effect = record(operation?.effect) ? operation.effect : {};
  const transitionId = target(effect.transition);
  for (const machine of rows(value, 'stateMachines')) {
    const found = rows(machine, 'transitions').find(
      (t) => t.transitionId === transitionId,
    );
    if (found) return target(found.fromState);
  }
  return undefined;
}

export function hasLineStockTakeIn(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      Object.hasOwn(lineStock.host, 'takeIn'),
  );
}

/**
 * APPROVAL-COMPOSES-1: every active move of `machine`'s record that ends
 * outside `states`, other than a reopen move, sorted.
 */
export function lineStockLeaveMoves(
  operations: readonly Row[],
  machine: Row,
  states: readonly string[],
  reopenMoves: readonly string[],
): string[] {
  return operations
    .filter((o) => {
      const e = record(o.effect) ? o.effect : {};
      if (o.lifecycle === 'retired' || e.kind !== 'transitionStateEffect')
        return false;
      const transition = rows(machine, 'transitions').find(
        (t) => t.transitionId === target(e.transition),
      );
      return (
        transition !== undefined &&
        !states.includes(String(target(transition.toState))) &&
        !reopenMoves.includes(String(o.operationId))
      );
    })
    .map((o) => String(o.operationId))
    .sort();
}

/**
 * APPROVAL-COMPOSES-1 (review fix): the one fact about a record's approval
 * that Take, Put back and the hold depend on. A state is "after approval"
 * when every way from the record's starting state into it crosses a move
 * that needs an approval (the starting state never is). With no approval
 * on the lifecycle nothing is gated and both lists are empty.
 *
 * - `takeStates`: the take steps (`states`, or every state when Take has no
 *   steps) that a record can be in without an approval, sorted.
 * - `holdMoves`: the hold moves that neither need an approval nor start
 *   from a state after approval, sorted.
 * - `reach`: for each state not after approval, the move that reaches it
 *   without one (`null` for the starting state), for the plain sentence.
 */
export function lineStockApprovalGate(
  operations: readonly Row[],
  machine: Row | undefined,
  states: readonly string[] | undefined,
  placeMoves: readonly string[],
): {
  readonly approval: boolean;
  readonly after: readonly string[];
  readonly takeStates: string[];
  readonly holdMoves: string[];
  readonly reach: ReadonlyMap<string, string | null>;
} {
  const transitions = rows(machine, 'transitions');
  const approval = transitions.some((t) => t.approval !== undefined);
  const all = rows(machine, 'states').map((st) => String(st.stateId));
  const initial = target(machine?.initialState);
  // Every transition counts, whether or not an operation runs it today:
  // over-counting the ways in only shrinks the gated set.
  const reach = new Map<string, string | null>();
  if (initial !== undefined) reach.set(initial, null);
  const queue = initial === undefined ? [] : [initial];
  while (queue.length) {
    const from = queue.shift()!;
    for (const t of transitions) {
      const to = target(t.toState);
      if (
        t.approval !== undefined ||
        target(t.fromState) !== from ||
        to === undefined ||
        reach.has(to)
      )
        continue;
      reach.set(to, String(t.label ?? t.transitionId));
      queue.push(to);
    }
  }
  const after = all.filter((st) => !reach.has(st));
  if (!approval)
    return { approval, after: [], takeStates: [], holdMoves: [], reach };
  const takeStates = (states ?? all).filter((st) => reach.has(st)).sort();
  const holdMoves = placeMoves
    .filter((m) => {
      const o = operations.find((x) => x.operationId === m);
      const e = o && record(o.effect) ? o.effect : {};
      const t = transitions.find(
        (x) => x.transitionId === target(e.transition),
      );
      return !(
        t !== undefined &&
        (t.approval !== undefined ||
          after.includes(String(target(t.fromState))))
      );
    })
    .sort();
  return { approval, after, takeStates, holdMoves, reach };
}

export function hasLineStockLimit(value: unknown): boolean {
  return rows(value, 'operations').some(
    ({ lineStock }) =>
      record(lineStock) &&
      record(lineStock.host) &&
      Object.hasOwn(lineStock.host, 'limitPerSlip'),
  );
}

/**
 * Review round 5, ruling 1: the run time reads a hold per record, so one
 * record type holds stock for one lines table only (per-table holds are a
 * later packet). The reason code and the words the compile diagnostic says.
 */
export const LINE_STOCK_SECOND_HOLD = 'lineStock.secondHold';
export const LINE_STOCK_SECOND_HOLD_ALTERNATIVE =
  'hold stock for one lines table of a record type only; leave out the hold on its other lines tables';

/**
 * MOVE-KIND-1: a hold whose release moves leave out a move declared as
 * cancelling the record. The reason code and the words compile says.
 */
export const LINE_STOCK_CANCEL_KEEPS = 'lineStock.cancelKeepsHold';
export const LINE_STOCK_CANCEL_KEEPS_ALTERNATIVE =
  'list every move that cancels the record among the moves that release the hold';

/**
 * TOTALS-KEPT-1: an approval on a record that takes stock without saying when
 * (Take would run before the approval), or a list of what is allowed before
 * the approval that no longer fits. The words compile says, and the approval
 * form's own refusal.
 */
export const LINE_STOCK_APPROVAL = 'lineStock.approval';
export const LINE_STOCK_APPROVAL_ALTERNATIVE =
  'choose the steps where Take works on the lines that take stock, and what is allowed before the approval, before an action of the record needs an approval';

/**
 * The same rule for one record type of a design, in words for the person who
 * sets the approval; undefined when its stock and its approvals agree.
 */
export function lineStockApprovalProblem(
  definition: unknown,
  entityId: string,
): string | undefined {
  if (!record(definition)) return undefined;
  const operations = rows(definition, 'operations').filter(
    (o) => o.lifecycle !== 'retired',
  );
  const machine = rows(definition, 'stateMachines').find(
    (m) => m.lifecycle !== 'retired' && target(m.entity) === entityId,
  );
  const named = String(
    rows(definition, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
  const quoted = (list: readonly string[]) =>
    list.map((label) => `“${label}”`).join(', ');
  for (const operation of operations) {
    const stock = operation.lineStock;
    const host = record(stock) && record(stock.host) ? stock.host : undefined;
    if (!host || host.entity !== entityId) continue;
    const takeIn = record(host.takeIn)
      ? (host.takeIn.states as string[])
      : undefined;
    const hold = record(host.hold) ? host.hold : {};
    const stored = record(host.beforeApproval) ? host.beforeApproval : {};
    const gate = lineStockApprovalGate(
      operations,
      machine,
      takeIn,
      (hold.placeMoves as string[] | undefined) ?? [],
    );
    if (!gate.approval) {
      if (host.beforeApproval === undefined) continue;
      return `${named} says what its lines may take or hold before the approval. Keep the approval, or first take those answers off under “How ${named} holds stock”.`;
    }
    if (takeIn === undefined)
      return `${named} takes stock on its lines, and Take works at every step, so stock could leave before anyone approves. First choose the steps where Take works, under “How ${named} holds stock”; then this action can need an approval.`;
    const early = gate.takeStates.filter(
      (id) => !((stored.takeStates as string[] | undefined) ?? []).includes(id),
    );
    const holds = gate.holdMoves.filter(
      (id) => !((stored.holdMoves as string[] | undefined) ?? []).includes(id),
    );
    if (early.length)
      return `Take works at ${quoted(rows(machine, 'states').flatMap((s) => (early.includes(String(s.stateId)) ? [String(s.label)] : [])))}, which a record of ${named} reaches without this approval, so stock could leave before anyone approves. First change the steps where Take works, under “How ${named} holds stock”.`;
    if (holds.length)
      return `${quoted(operations.flatMap((o) => (holds.includes(String(o.operationId)) ? [String(o.label)] : [])))} holds stock for ${named} and can be pressed without this approval. First change what it does to held stock, under “How ${named} holds stock”.`;
  }
  return undefined;
}

/** The same words for the record whose Take is `operationId`. */
export function lineStockApprovalProblemOf(
  definition: unknown,
  operationId: string,
): string | undefined {
  const { lineStock } =
    rows(definition, 'operations').find((o) => o.operationId === operationId) ??
    {};
  return record(lineStock) && record(lineStock.host)
    ? lineStockApprovalProblem(definition, String(lineStock.host.entity))
    : undefined;
}

/**
 * The declaration check (design §6, the rules compile, activation and load
 * repeat): a reason code, or null. `guardable` is the compiler's per-machine
 * X3 test (L11, L14).
 */
export function lineStockDeclarationProblem(
  revision: unknown,
  guardable: ReadonlySet<string>,
): { operationId: string; reason: string } | null {
  const entities = rows(revision, 'entities');
  const relations = rows(revision, 'relations');
  const fields = rows(revision, 'fields');
  const operations = rows(revision, 'operations');
  const machines = rows(revision, 'stateMachines');
  const queries = rows(revision, 'queries');
  const permissions = rows(revision, 'permissions');
  const active = (row: Row | undefined): row is Row =>
    row !== undefined && row.lifecycle !== 'retired';
  const entity = (entityId: string) =>
    entities.find((e) => e.entityId === entityId);
  const relation = (relationId: string) =>
    relations.find((r) => r.relationId === relationId);
  const link = (relationId: string, source: string, targetId: string) => {
    const r = relation(relationId);
    return (
      active(r) &&
      r.ownership === 'reference' &&
      r.cardinality === 'manyToOne' &&
      target(r.sourceEntity) === source &&
      target(r.targetEntity) === targetId
    );
  };
  const namespace = (entityId: string) => entityId.split(':')[0] ?? '';
  const seenLines = new Set<string>();
  /** The moves by which a record holds, for the first of its lines tables. */
  const holdingRecords = new Map<
    string,
    { readonly moves: string; readonly lines: string } | null
  >();
  /** SETS-1: the lines of one table are, or were, the parts of the other's. */
  const partsOf = (one: string, other: string) =>
    relations.some(
      (r) =>
        active(r) &&
        r.ownership === 'reference' &&
        r.relationId === `${one.replace(':entity.', ':relation.')}_part_of` &&
        target(r.sourceEntity) === one &&
        target(r.targetEntity) === other,
    );
  for (const operation of operations) {
    if (!Object.hasOwn(operation, 'lineStock')) continue;
    const operationId = String(operation.operationId);
    const fail = (reason: string) => ({ operationId, reason });
    const parsed = LineStockBinding.safeParse(operation.lineStock);
    if (!parsed.success) return fail('lineStock.shape');
    const b = parsed.data;
    if (operation.lifecycle === 'retired') continue;
    const effect = record(operation.effect) ? operation.effect : {};
    // The draft operation: the line_stock_draft capability, a person-facing
    // o1 action on the slip, never the record (N4).
    const slipEntity = (() => {
      const issue = operations.find(
        (o) => o.operationId === b.slip.issueOperation,
      );
      const block =
        issue && record(issue.documentPosting)
          ? issue.documentPosting
          : undefined;
      return block && record(block.header) ? String(block.header.entity) : '';
    })();
    const permission = permissions.find(
      (p) => p.permissionId === target(operation.permission),
    );
    const readBack = queries.find(
      (q) => q.queryId === target(operation.readBack),
    );
    if (
      effect.kind !== 'registeredCapabilityEffect' ||
      target(effect.capability) !== LINE_STOCK_DRAFT_CAPABILITY ||
      operation.tier !== 'o1' ||
      !active(permission) ||
      target(permission.resource) !== slipEntity ||
      !active(readBack) ||
      readBack.queryType !== 'get' ||
      target(readBack.sourceEntity) !== slipEntity
    )
      return fail('lineStock.draft');
    // L1: a tenant, company-owned record type.
    const host = entity(b.host.entity);
    if (
      !active(host) ||
      host.companyOwnership !== 'entityOwned' ||
      relations.some(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          target(r.sourceEntity) === b.host.entity,
      )
    )
      return fail('lineStock.recordType');
    // L2, L8
    const parent = relation(b.host.lines);
    if (
      !active(parent) ||
      parent.ownership !== 'parentScopedChild' ||
      target(parent.targetEntity) !== b.host.entity ||
      target(parent.sourceEntity) !== b.host.lineEntity ||
      !active(entity(b.host.lineEntity))
    )
      return fail('lineStock.lines');
    if (seenLines.has(b.host.lines)) return fail('lineStock.duplicate');
    seenLines.add(b.host.lines);
    const ns = namespace(b.host.entity);
    // L3, L5
    if (!link(b.host.item, b.host.lineEntity, `${ns}:entity.item`))
      return fail('lineStock.item');
    if (
      !link(
        b.host.location.relation,
        b.host.location.on === 'line' ? b.host.lineEntity : b.host.entity,
        `${ns}:entity.location`,
      )
    )
      return fail('lineStock.location');
    // L4, L15
    const field = (fieldId: string) =>
      fields.find(
        (f) =>
          f.fieldId === fieldId &&
          f.lifecycle !== 'retired' &&
          target(f.entity) === b.host.lineEntity,
      );
    const quantityType = field(b.host.quantity)?.fieldType;
    if (
      !record(quantityType) ||
      !(
        quantityType.kind === 'integerFieldType' ||
        (quantityType.kind === 'exactDecimalFieldType' &&
          Number(quantityType.scale) <= 9)
      )
    )
      return fail('lineStock.quantity');
    if (b.host.unit !== undefined) {
      const unitType = field(b.host.unit)?.fieldType;
      if (
        !record(unitType) ||
        (unitType.kind !== 'textFieldType' && unitType.kind !== 'enumFieldType')
      )
        return fail('lineStock.unit');
    }
    // The slip: its issue on documentStock, costed to the record through
    // the declared link, its lines linked back to the record's lines.
    const issue = operations.find(
      (o) => o.operationId === b.slip.issueOperation,
    );
    const issueBlock =
      issue && record(issue.documentPosting)
        ? issue.documentPosting
        : undefined;
    const issueRoles =
      issueBlock && record(issueBlock.roles) ? issueBlock.roles : {};
    const slipLines =
      issueBlock && record(issueBlock.lines)
        ? relation(String(issueBlock.lines.relation))
        : undefined;
    if (
      !active(issue) ||
      !issueBlock ||
      issueBlock.effect !== 'issue' ||
      issueRoles.costObject !== b.slip.host ||
      !link(b.slip.host, slipEntity, b.host.entity) ||
      !active(slipLines) ||
      !link(
        b.slip.hostLine,
        String(target(slipLines.sourceEntity)),
        b.host.lineEntity,
      )
    )
      return fail('lineStock.catalog');
    if (b.host.limitPerSlip !== undefined) {
      // Both the limit and the outstanding quantity must survive a write
      // to the slip without rounding, including the final partial issue.
      const limit = field(b.host.limitPerSlip);
      const limitType = limit?.fieldType;
      const scale =
        quantityType.kind === 'integerFieldType'
          ? 0
          : Number(quantityType.scale);
      const requestDigits =
        quantityType.kind === 'integerFieldType'
          ? Infinity
          : Number(quantityType.precision) - scale;
      const slipType = fields.find(
        (f) =>
          f.fieldId === issueRoles.quantity &&
          f.lifecycle !== 'retired' &&
          target(f.entity) === target(slipLines.sourceEntity),
      )?.fieldType;
      if (
        b.host.limitPerSlip === b.host.quantity ||
        limit?.presence !== 'required' ||
        !record(limitType) ||
        limitType.kind !== 'exactDecimalFieldType' ||
        !(Number(limitType.scale) <= scale) ||
        !record(slipType) ||
        slipType.kind !== 'exactDecimalFieldType' ||
        !(Number(slipType.scale) >= scale) ||
        !(
          Number(slipType.precision) - Number(slipType.scale) >=
          Math.min(
            requestDigits,
            Number(limitType.precision) - Number(limitType.scale),
          )
        )
      )
        return fail('lineStock.limitPerSlip');
    }
    const back = operations.find(
      (o) => o.operationId === b.return.returnOperation,
    );
    const returnBlock =
      back && record(back.documentPosting) ? back.documentPosting : undefined;
    if (
      !active(back) ||
      !returnBlock ||
      returnBlock.effect !== 'return' ||
      returnBlock.issueOperation !== b.slip.issueOperation ||
      !record(returnBlock.header) ||
      !link(b.return.host, String(returnBlock.header.entity), b.host.entity)
    )
      return fail('lineStock.catalog');
    // RETURN-PART-2: the answer is the return's own choice of exactly two
    // options, on a return that states its lines, and never required: a
    // return confirmed before the design asked has none.
    const again = b.return.sendAgain;
    if (again !== undefined) {
      const choice = fields.find(
        (f) =>
          f.fieldId === again.field &&
          f.lifecycle !== 'retired' &&
          target(f.entity) === String((returnBlock.header as Row).entity),
      );
      const options = rows(choice?.fieldType, 'options').map((o) => o.optionId);
      if (
        !record(returnBlock.lines) ||
        !choice ||
        choice.presence === 'required' ||
        again.yes === again.no ||
        options.length !== 2 ||
        !options.includes(again.yes) ||
        !options.includes(again.no)
      )
        return fail('lineStock.sendAgain');
      // What the answer closed is a second quantity of the return's own line,
      // as exact as the first, and empty until the return is confirmed.
      const own = returnBlock.lines;
      const [back, closed] = [own.quantity, again.closed].map((fieldId) =>
        fields.find(
          (f) =>
            f.fieldId === fieldId &&
            f.lifecycle !== 'retired' &&
            target(f.entity) === own.entity,
        ),
      );
      if (
        again.closed === own.quantity ||
        !closed ||
        closed.presence === 'required' ||
        !record(closed.fieldType) ||
        !record(back?.fieldType) ||
        closed.fieldType.kind !== 'exactDecimalFieldType' ||
        closed.fieldType.scale !== back.fieldType.scale ||
        closed.fieldType.precision !== back.fieldType.precision
      )
        return fail('lineStock.sendAgain');
    }
    // A2: nothing but the draft step enters the slip's or return's Ready
    // state, and nothing but a Discard leaves it by hand. A later extendLifecycle
    // adds a transitionStateEffect operation; it is refused here too.
    const returnEntity = String(returnBlock.header.entity);
    for (const owned of [slipEntity, returnEntity]) {
      const ownedMachine = machines.find(
        (m) => target(m.entity) === owned && m.lifecycle !== 'retired',
      );
      if (!ownedMachine) continue;
      // WRITTEN-AT-APPLY-1: by its ID, never by its word. The word is ours and
      // may be reworded; a live slip then keeps the old one.
      const isState = (stateRef: unknown, name: string) =>
        target(stateRef) === `${owned.replace(':entity.', ':state.')}_${name}`;
      for (const o of operations) {
        const e = record(o.effect) ? o.effect : {};
        if (o.lifecycle === 'retired' || e.kind !== 'transitionStateEffect')
          continue;
        const t = rows(ownedMachine, 'transitions').find(
          (x) => x.transitionId === target(e.transition),
        );
        if (
          t !== undefined &&
          !(isState(t.fromState, 'ready') && isState(t.toState, 'discarded'))
        )
          return fail('lineStock.handMove');
      }
    }
    // L11, L14, and the reopen moves: every active move into the record's
    // initial state, exactly (as X3 A3 binds every move into a guarded state).
    const machine = machines.find(
      (m) => target(m.entity) === b.host.entity && m.lifecycle !== 'retired',
    );
    const expected = machine
      ? operations
          .filter((o) => {
            const e = record(o.effect) ? o.effect : {};
            if (o.lifecycle === 'retired' || e.kind !== 'transitionStateEffect')
              return false;
            const transition = rows(machine, 'transitions').find(
              (t) => t.transitionId === target(e.transition),
            );
            return (
              transition !== undefined &&
              target(transition.toState) === target(machine.initialState)
            );
          })
          .map((o) => String(o.operationId))
          .sort()
      : [];
    if (machine && !guardable.has(String(machine.machineId)))
      return fail('lineStock.unguardable');
    if (
      JSON.stringify([...b.host.reopenMoves].sort()) !==
      JSON.stringify(expected)
    )
      return fail('lineStock.reopenMoves');
    // CUSTOM-RESERVATION-SOURCE-1: every hold move is a live move of this
    // record's own lifecycle. A place move never enters the initial state
    // (a reopen releases), and no move both places and releases.
    if (b.host.hold !== undefined) {
      const { placeMoves, releaseMoves } = b.host.hold;
      // SETS-1: a second lines table may hold by exactly the same moves, for
      // then the hold of the record is one question still.
      const moves = JSON.stringify([
        [...placeMoves].sort(),
        [...releaseMoves].sort(),
      ]);
      const lines = b.host.lineEntity;
      const other = holdingRecords.get(b.host.entity);
      if (
        other !== undefined &&
        (other?.moves !== moves ||
          !(partsOf(lines, other.lines) || partsOf(other.lines, lines)))
      )
        return fail(LINE_STOCK_SECOND_HOLD);
      holdingRecords.set(b.host.entity, { moves, lines });
      const moveOf = (operationId: string) => {
        const o = operations.find((x) => x.operationId === operationId);
        const e = o && record(o.effect) ? o.effect : {};
        if (
          !machine ||
          !active(o) ||
          e.kind !== 'transitionStateEffect' ||
          o.lifecycle === 'retired'
        )
          return undefined;
        return rows(machine, 'transitions').find(
          (t) => t.transitionId === target(e.transition),
        );
      };
      const all = [...placeMoves, ...releaseMoves];
      // MOVE-KIND-1: a move declared as cancelling the record releases the
      // hold, whether or not its step has a way back.
      if (
        lineStockCancellingMoves(machine, operations).some(
          (m) => !releaseMoves.includes(m),
        )
      )
        return fail(LINE_STOCK_CANCEL_KEEPS);
      // Rule B(iii): every move into a state no move leaves is declared as
      // a release; none holds.
      const ending = lineStockEndingMoves(machine, operations);
      const takeStates = b.host.takeIn?.states ?? [];
      const same = (a: readonly string[] | undefined, b: readonly string[]) =>
        JSON.stringify([...(a ?? [])].sort()) === JSON.stringify(b);
      if (
        new Set(all).size !== all.length ||
        all.some((m) => moveOf(m) === undefined) ||
        ending.some((m) => !releaseMoves.includes(m)) ||
        !same(
          b.host.hold.holdingStates,
          lineStockHoldingStates(machine, operations, placeMoves, releaseMoves),
        ) ||
        !same(
          b.host.hold.waitingStates,
          lineStockWaitingStates(
            machine,
            operations,
            placeMoves,
            releaseMoves,
            takeStates,
          ),
        ) ||
        !same(
          b.host.hold.approvedMoves,
          lineStockApprovedMoves(machine, operations, placeMoves, releaseMoves),
        ) ||
        !same(
          b.host.hold.declineMoves,
          lineStockDeclineMoves(machine, operations, releaseMoves, takeStates),
        ) ||
        // Rule B(i): no way reaches a take step holding nothing.
        lineStockUnheldTakePath(
          machine,
          operations,
          placeMoves,
          releaseMoves,
          takeStates,
        ) !== null ||
        placeMoves.some(
          (m) =>
            b.host.reopenMoves.includes(m) ||
            target(moveOf(m)!.toState) === target(machine!.initialState),
        )
      )
        return fail('lineStock.hold');
      const inFlight = lineStockInFlightProblem(
        machine,
        operations,
        b.host.hold,
        takeStates,
      );
      if (inFlight) return fail(inFlight);
    }
    // PART-FOR-JOB-1: the link comes from the lines of another company-owned
    // record type to exactly these lines, the date is that record's own, and
    // both derived lists are what the lifecycle says now.
    if (b.host.orderedOn !== undefined) {
      const on = b.host.orderedOn;
      // A hold is the record's: one lines table of a record type holds.
      if (b.host.hold === undefined) {
        if (holdingRecords.has(b.host.entity))
          return fail(LINE_STOCK_SECOND_HOLD);
        holdingRecords.set(b.host.entity, null);
      }
      const from = relation(on.relation);
      const orderLine = target(from?.sourceEntity);
      const orderLines = relations.find(
        (r) =>
          active(r) &&
          r.ownership === 'parentScopedChild' &&
          target(r.sourceEntity) === orderLine,
      );
      const order = target(orderLines?.targetEntity);
      const expected = fields.find((f) => f.fieldId === on.expected);
      const kept = on.keptReleases ?? [];
      const declared = b.host.hold?.releaseMoves ?? [];
      const derived = lineStockArrivals(machine, operations, [
        ...declared,
        ...kept,
      ]);
      if (
        orderLine === undefined ||
        order === undefined ||
        order === b.host.entity ||
        entity(order)?.companyOwnership !== 'entityOwned' ||
        !link(on.relation, orderLine, b.host.lineEntity) ||
        (on.expected !== undefined &&
          (!active(expected) ||
            target(expected.entity) !== order ||
            !record(expected.fieldType) ||
            expected.fieldType.kind !== 'dateFieldType')) ||
        JSON.stringify(kept) !==
          JSON.stringify(
            lineStockKeptReleases(machine, operations, declared, kept),
          ) ||
        JSON.stringify(on.arrivalStates) !==
          JSON.stringify(derived.arrivalStates) ||
        JSON.stringify(on.releaseMoves) !==
          JSON.stringify(derived.releaseMoves) ||
        (on.waits !== undefined &&
          (!on.waits.states.includes(on.waits.from) ||
            JSON.stringify(on.waits.states) !==
              JSON.stringify(
                lineStockWaits(machine, operations, on.waits.from, derived),
              )))
      )
        return fail('lineStock.orderedOn');
      // DROP-SHIP-1: the mark is an optional yes/no of these lines, both ends
      // of the address are the same kind of text, and the receipt counts the
      // arrival's lines in at their own cost against this very order's lines.
      if (on.direct !== undefined) {
        const { field: mark, address, arrivalLine, receive } = on.direct;
        const fieldOn = (fieldId: string, owner: unknown) => {
          const found = fields.find((f) => f.fieldId === fieldId);
          return active(found) &&
            target(found.entity) === owner &&
            record(found.fieldType)
            ? found
            : undefined;
        };
        const says = fieldOn(mark, b.host.lineEntity);
        const [from, to] = [
          fieldOn(address.from, b.host.entity),
          fieldOn(address.to, order),
        ];
        const received = operations.find((o) => o.operationId === receive);
        const posting =
          active(received) && record(received.documentPosting)
            ? received.documentPosting
            : undefined;
        const arrived = target(
          relation(
            String(record(posting?.lines) ? posting.lines.relation : undefined),
          )?.sourceEntity,
        );
        const slipLineEntity = String(target(slipLines.sourceEntity));
        if (
          (says?.fieldType as Row | undefined)?.kind !== 'booleanFieldType' ||
          says?.presence === 'required' ||
          (from?.fieldType as Row | undefined)?.kind !== 'textFieldType' ||
          (to?.fieldType as Row | undefined)?.kind !== 'textFieldType' ||
          to?.presence === 'required' ||
          posting?.effect !== 'receive' ||
          posting.costing !== 'actual' ||
          issueBlock.costing !== 'movingAverage' ||
          arrived === undefined ||
          !relations.some(
            (r) =>
              active(r) &&
              r.ownership === 'reference' &&
              target(r.sourceEntity) === arrived &&
              target(r.targetEntity) === orderLine,
          ) ||
          !link(arrivalLine, slipLineEntity, arrived)
        )
          return fail('lineStock.direct');
      }
    }
    if (
      linesFollowProblem(
        b.host,
        returnsByLine(revision, b.return.returnOperation),
      )
    )
      return fail('lineStock.linesFollow');
    // SETS-1: the lines that name a set, and how its parts name them.
    const sets = lineStockSetsProblem(revision, b.host);
    if (sets) return fail(`lineStock.sets.${sets}`);
    // MADE-PLAN-1: stages of this record's own lifecycle, never the one it
    // starts in, which no move opens.
    if (b.host.costPlan !== undefined) {
      const { state, states } = b.host.costPlan;
      const known = rows(machine, 'states').map((st) => String(st.stateId));
      if (
        !machine ||
        state !==
          String(machine.machineId).replace(':', ':derived_state_field.') ||
        new Set(states).size !== states.length ||
        states.some(
          (st) => !known.includes(st) || st === target(machine.initialState),
        )
      )
        return fail('lineStock.costPlan');
    }
    // An action of a line's own changes one link of it and asks for no other
    // right than the lines' own edit.
    const setsAsEdit = (setBy: string, names: string) => {
      const of = (kind: string) => (o: Row) => {
        const effect = o.effect as Row | undefined;
        return (
          effect?.kind === kind && target(effect.entity) === b.host.lineEntity
        );
      };
      const setter = operations.find((o) => o.operationId === setBy);
      const edit = operations.find(of('updateRecordEffect'));
      return (
        setter !== undefined &&
        edit !== undefined &&
        of('setRelationEffect')(setter) &&
        (setter.effect as Row).relationId === names &&
        target(setter.permission) === target(edit.permission)
      );
    };
    // PARTS-BY-SECTION-1: the line names a record of its own company that
    // belongs to this record, or to the one this record belongs to.
    if (b.host.costFor !== undefined) {
      const { relation: names, part, host: above, setBy } = b.host.costFor;
      const named = target(relation(names)?.targetEntity);
      const shared =
        above === undefined
          ? b.host.entity
          : target(relation(above)?.targetEntity);
      if (
        named === undefined ||
        shared === undefined ||
        named === b.host.entity ||
        entity(named)?.companyOwnership !== 'entityOwned' ||
        !link(names, b.host.lineEntity, named) ||
        // SETS-1: or it is a line of this very record, as its parent says.
        !(
          link(part, named, shared) ||
          (above === undefined &&
            active(relation(part)) &&
            relation(part)!.ownership === 'parentScopedChild' &&
            target(relation(part)!.sourceEntity) === named &&
            target(relation(part)!.targetEntity) === b.host.entity)
        ) ||
        (above !== undefined && !link(above, b.host.entity, shared))
      )
        return fail('lineStock.costFor');
      if (setBy !== undefined && !setsAsEdit(setBy, names))
        return fail('lineStock.costFor');
    }
    // LINES-FOLLOW-1: an item can be chosen later only where a line may stand
    // without one, and then by words a person reads.
    if (b.host.itemLater !== undefined) {
      const { setBy, words } = b.host.itemLater;
      const says = rows(revision, 'fields').find((f) => f.fieldId === words);
      if (
        relation(b.host.item)?.required === true ||
        !setsAsEdit(setBy, b.host.item) ||
        target(says?.entity) !== b.host.lineEntity ||
        (says?.fieldType as Row | undefined)?.kind !== 'textFieldType'
      )
        return fail('lineStock.itemLater');
    }
    // APPROVAL-COMPOSES-1: the take states are states of this record's own
    // lifecycle, and the leave moves are exactly every move out of them.
    if (b.host.takeIn !== undefined) {
      const { field, states, leaveMoves } = b.host.takeIn;
      const known = new Set(
        rows(machine, 'states').map((st) => String(st.stateId)),
      );
      if (
        !machine ||
        field !==
          String(machine.machineId).replace(':', ':derived_state_field.') ||
        new Set(states).size !== states.length ||
        states.some((st) => !known.has(st)) ||
        JSON.stringify([...leaveMoves].sort()) !==
          JSON.stringify(
            lineStockLeaveMoves(
              operations,
              machine,
              states,
              b.host.reopenMoves,
            ),
          )
      )
        return fail('lineStock.takeIn');
    }
    // APPROVAL-COMPOSES-1 (review fix): with an approval on the lifecycle,
    // the take steps and hold moves that run before it are exactly the ones
    // the owner named. A later move into a take step without an approval,
    // an approval taken off, or line stock without take steps declared
    // before the approval (Take then works in the starting state) fails here.
    {
      const gate = lineStockApprovalGate(
        operations,
        machine,
        b.host.takeIn?.states,
        // Rule B(ii): every declared hold move that can run before the
        // approval is named.
        b.host.hold?.placeMoves ?? [],
      );
      const stored = b.host.beforeApproval ?? { takeStates: [], holdMoves: [] };
      if (
        (gate.approval && b.host.takeIn === undefined) ||
        // Declared beside an approval that is no longer there: the owner
        // was told the approval gates the stock.
        (b.host.beforeApproval !== undefined && !gate.approval) ||
        JSON.stringify([...stored.takeStates].sort()) !==
          JSON.stringify(gate.takeStates) ||
        JSON.stringify([...stored.holdMoves].sort()) !==
          JSON.stringify(gate.holdMoves)
      )
        return fail('lineStock.approval');
    }
  }
  return null;
}

// ------------------------------------------------------------ arithmetic

/** Exact decimals as scaled integers (quantities carry at most 9 places). */
const SCALE = 9;
const FACTOR = 10n ** BigInt(SCALE);
export function decimalUnits(value: string): bigint {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value.trim());
  if (!match) throw new RangeError(`not a decimal: ${value}`);
  const [, sign, whole, fraction = ''] = match;
  if (fraction.length > SCALE) throw new RangeError(`too precise: ${value}`);
  const units =
    BigInt(whole!) * FACTOR + BigInt(fraction.padEnd(SCALE, '0') || '0');
  return sign === '-' ? -units : units;
}
export function unitsDecimal(units: bigint): string {
  const negative = units < 0n;
  const abs = negative ? -units : units;
  const whole = abs / FACTOR;
  const fraction = (abs % FACTOR)
    .toString()
    .padStart(SCALE, '0')
    .replace(/0+$/u, '');
  return `${negative ? '-' : ''}${whole.toString()}${fraction ? `.${fraction}` : ''}`;
}

/** Apply the line's limit only to the next draft. Its unissued balance
 * always comes from the entire request and its confirmed movements. */
export function limitedSlipQuantity(
  outstanding: string,
  limit: string | null,
): string | null {
  if (limit === null) return null;
  let cap: bigint;
  try {
    cap = decimalUnits(limit);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
  if (cap <= 0n) return null;
  const left = decimalUnits(outstanding);
  return unitsDecimal(cap < left ? cap : left);
}

/** TAKE-QUANTITY-1: the Take step's one optional input beside the record:
 * `[{lineId, quantity}]`. A runtime input, never part of a release. */
export const LINE_STOCK_QUANTITIES = 'quantities';
/** DROP-SHIP-1: the arrival whose goods leave on this slip as they come; on a
 * Put back, the document that sends them back to the supplier with it. */
export const LINE_STOCK_DELIVERED_WITH = 'deliveredWith';
/**
 * RETURN-PART-2: the Put back step's inputs beside the record and
 * `quantities` (which then name lines of the slip): whether what comes back is
 * sent again, and the place for goods that are not to be offered.
 */
export const LINE_STOCK_SEND_AGAIN = 'sendAgain';
export const LINE_STOCK_RETURN_PLACE = 'place';
export const LINE_STOCK_PUT_BACK_KEYS: readonly string[] = Object.freeze([
  LINE_STOCK_QUANTITIES,
  LINE_STOCK_SEND_AGAIN,
  LINE_STOCK_RETURN_PLACE,
]);
/** RETURN-PART-2: what part returns are, for the author and the approver. */
export const PART_RETURNS_SENTENCE =
  'Put back asks how many of each line come back, never more than is still out, and whether they are sent again: if not, that much is no longer owed, and the ordered quantity stays as it was. Goods that are not to be offered again can go to a place whose stock is not offered. Putting back credits no bill.';

/** RETURN-PART-2: the button that bills a line whole bills what is ordered,
 * whatever came back (BILL-TAKEN-1 owns another way of billing). True of a line
 * that is billed already too, so it tells nobody whether it is. */
export const billsAsOrdered = (button: string): string =>
  `\u201c${button}\u201d still bills each line as ordered, whatever came back. If less is to be billed, change the line before billing, or credit the rest afterwards.`;

export const SEND_AGAIN_UNANSWERED =
  'Say whether these goods are to be sent again.';

/** What can still come back of one slip line: the quantity it took less what
 * is back. */
export const stillOutOf = (line: {
  readonly quantity: string;
  readonly returned: boolean;
  readonly returnedQuantity?: string;
}): string =>
  line.returned
    ? '0'
    : unitsDecimal(
        decimalUnits(line.quantity) -
          decimalUnits(line.returnedQuantity ?? '0'),
      );

/**
 * A quantity a person typed for one line of a slip: that exact quantity, or
 * why not, in words. It is never shortened to what fits.
 */
export function chosenSlipQuantity(
  typed: string,
  bounds: {
    /** Still to take: the ordered quantity less what is out. */
    readonly owed: string;
    /** The line's own most per slip; blank sets no limit. */
    readonly limit: string | null;
    /** The decimals the slip stores. */
    readonly scale: number;
    /** RETURN-PART-2: the same check for what comes back. */
    readonly back?: true;
  },
): { readonly quantity: string } | { readonly problem: string } {
  if (!/^\d{1,20}(?:\.\d{1,30})?$/u.test(typed))
    return { problem: 'enter a quantity as a number above zero.' };
  const [whole, fraction = ''] = typed.split('.');
  const digits = fraction.replace(/0+$/u, '');
  if (digits.length > Math.min(bounds.scale, SCALE))
    return {
      problem:
        bounds.scale === 0
          ? 'enter a whole number.'
          : `enter at most ${String(Math.min(bounds.scale, SCALE))} decimals.`,
    };
  const units = decimalUnits(digits ? `${whole!}.${digits}` : whole!);
  if (units <= 0n)
    return { problem: 'enter a quantity as a number above zero.' };
  const owed = decimalUnits(bounds.owed);
  if (units > owed)
    return {
      problem: bounds.back
        ? owed <= 0n
          ? 'everything taken on this line is already back.'
          : `only ${unitsDecimal(owed)} is still out, not ${unitsDecimal(units)}.`
        : owed <= 0n
          ? 'nothing is left to take from stock.'
          : `only ${unitsDecimal(owed)} is left to take, not ${unitsDecimal(units)}.`,
    };
  if (bounds.limit !== null) {
    let limit = 0n;
    try {
      limit = decimalUnits(bounds.limit);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
    if (limit <= 0n)
      return { problem: 'its quantity per slip must be above zero.' };
    if (units > limit)
      return {
        problem: `at most ${unitsDecimal(limit)} per slip, not ${unitsDecimal(units)}.`,
      };
  }
  return { quantity: unitsDecimal(units) };
}

export interface LineStockHostLine {
  readonly lineId: string;
  readonly lineNumber: number;
  readonly itemId: string | null;
  /** The item's stocking policy is Stocked. */
  readonly stocked: boolean;
  /** SETS-1: its parts stand for it (`linePartsSql`), so it wants no goods of
   * its own: what is out of them is to be put back. */
  readonly inParts?: true | undefined;
  readonly quantity: string | null;
  /** DROP-SHIP-1: the supplier delivers it to the customer: nothing of it is
   * taken from a shelf or held on one. Required, so that no caller forgets it
   * and sends somebody to the shelf. */
  readonly direct: boolean;
}
export interface LineStockSlipLine {
  readonly slipId: string;
  readonly slipName: string;
  readonly slipState: 'waiting' | 'taken' | 'discarded';
  /** Everything on this line is back: the slip has a whole Returned return. */
  readonly returned: boolean;
  /** RETURN-PART-1: what its part returns put back, when it has any. */
  readonly returnedQuantity?: string;
  /** RETURN-PART-2: what "not sent again" closed of what the order owed. */
  readonly notAgain?: string;
  readonly hostLineId: string;
  readonly itemId: string;
  readonly quantity: string;
}

export type LineStockStatus =
  | { readonly kind: 'notFromStock' }
  | { readonly kind: 'waiting'; readonly slipName: string }
  | { readonly kind: 'taken'; readonly quantity: string }
  | {
      readonly kind: 'toTake';
      readonly quantity: string;
      readonly taken: string;
    }
  /** DROP-SHIP-1: still to come from the supplier, straight to the customer. */
  | {
      readonly kind: 'toDeliver';
      readonly quantity: string;
      readonly taken: string;
    }
  | { readonly kind: 'toPutBack'; readonly quantity: string };

export interface LineStockPosition {
  /** Per current line: what is out, what is still to take, its status. */
  readonly lines: readonly {
    readonly lineId: string;
    readonly itemId: string | null;
    readonly outstanding: string;
    readonly out: string;
    readonly status: LineStockStatus;
  }[];
  /** Slip lines that match no current line or not its item (A1, A2): to put back in full. */
  readonly strays: readonly LineStockSlipLine[];
  readonly waiting: readonly string[];
  readonly noneWaiting: boolean;
  readonly allBack: boolean;
  readonly settled: boolean;
}

/**
 * Outstanding per line (design §4.3, A1, A2, A9, N6). `wanted` is the
 * line's quantity when it is a stock line and above zero, else 0; a line
 * with anything out stays a stock line for its current quantity. Out is
 * what Taken slips hold for this line and its current item, less what their
 * Returned returns put back. Anything else Taken and still out is a stray,
 * to put back in full.
 */
export function lineStockPosition(
  lines: readonly LineStockHostLine[],
  slipLines: readonly LineStockSlipLine[],
): LineStockPosition {
  const out = new Map<string, bigint>();
  const strays: LineStockSlipLine[] = [];
  /** Of a taken line that is not back whole: both uses ask that first. */
  const stillOut = (s: LineStockSlipLine) =>
    decimalUnits(s.quantity) - decimalUnits(s.returnedQuantity ?? '0');
  const current = new Map(lines.map((line) => [line.lineId, line]));
  const waitingSlips = new Map<string, string>();
  // RETURN-PART-2: per line, what came back and is not sent again.
  const closed = new Map<string, bigint>();
  for (const { slipState, notAgain, hostLineId, itemId } of slipLines)
    if (
      slipState === 'taken' &&
      notAgain !== undefined &&
      current.get(hostLineId)?.itemId === itemId
    )
      closed.set(
        hostLineId,
        (closed.get(hostLineId) ?? 0n) + decimalUnits(notAgain),
      );
  for (const slipLine of slipLines) {
    if (slipLine.slipState === 'waiting') {
      waitingSlips.set(slipLine.slipId, slipLine.slipName);
      continue;
    }
    if (slipLine.slipState !== 'taken' || slipLine.returned) continue;
    const left = stillOut(slipLine);
    if (slipLine.returnedQuantity !== undefined && left <= 0n) continue;
    const line = current.get(slipLine.hostLineId);
    if (!line || line.itemId !== slipLine.itemId) {
      strays.push(
        slipLine.returnedQuantity === undefined
          ? slipLine
          : { ...slipLine, quantity: unitsDecimal(left) },
      );
      continue;
    }
    out.set(line.lineId, (out.get(line.lineId) ?? 0n) + left);
  }
  const waitingName = [...waitingSlips.values()][0];
  const strayFor = (lineId: string) =>
    strays.some((s) => s.hostLineId === lineId);
  const positions = lines.map((line) => {
    const taken = out.get(line.lineId) ?? 0n;
    const quantity = line.quantity === null ? 0n : decimalUnits(line.quantity);
    const stockLine = line.itemId !== null && (line.stocked || taken > 0n);
    const wanted = stockLine && !line.inParts && quantity > 0n ? quantity : 0n;
    // What came back and is not sent again lowers what is owed, never below
    // nothing: a line lowered afterwards does not ask for goods back.
    const owed = wanted - taken;
    const notAgain = closed.get(line.lineId) ?? 0n;
    const outstanding =
      owed > 0n ? (owed > notAgain ? owed - notAgain : 0n) : owed;
    const status: LineStockStatus =
      waitingName !== undefined && stockLine
        ? { kind: 'waiting', slipName: waitingName }
        : outstanding > 0n
          ? {
              kind: line.direct ? 'toDeliver' : 'toTake',
              quantity: unitsDecimal(outstanding),
              taken: unitsDecimal(taken),
            }
          : outstanding < 0n
            ? { kind: 'toPutBack', quantity: unitsDecimal(-outstanding) }
            : taken > 0n
              ? { kind: 'taken', quantity: unitsDecimal(taken) }
              : { kind: 'notFromStock' };
    return {
      lineId: line.lineId,
      itemId: line.itemId,
      outstanding: unitsDecimal(outstanding),
      out: unitsDecimal(taken),
      status,
      settled: outstanding === 0n && !strayFor(line.lineId),
    };
  });
  const noneWaiting = waitingSlips.size === 0;
  const allBack = slipLines.every(
    (s) =>
      s.slipState !== 'taken' ||
      s.returned ||
      (s.returnedQuantity !== undefined && stillOut(s) <= 0n),
  );
  return {
    lines: positions.map(({ settled, ...rest }) => {
      void settled;
      return rest;
    }),
    strays,
    waiting: [...waitingSlips.keys()],
    noneWaiting,
    allBack,
    settled:
      noneWaiting && strays.length === 0 && positions.every((p) => p.settled),
  };
}

/**
 * RETURN-PART-2: what "No, they are no longer owed" closes of a part that is
 * back, and what a line can keep closed once it is changed.
 *
 * Only what the order still owed is closed: 7 taken of 5 ordered with 2 back
 * owes nothing, so nothing is closed and an order raised to 7 owes 2. A line
 * lowered afterwards gives up what it had closed beyond what it still orders,
 * so a raise after a lowering counts in full. `owed` is ordered less out and
 * less what is closed already; `ordered` is 0 for another item.
 */
export const closedByReturn = (back: bigint, owed: bigint): bigint =>
  owed <= 0n ? 0n : owed < back ? owed : back;
export const closedAfterEdit = (
  closed: bigint,
  ordered: bigint,
  out: bigint,
): bigint => closedByReturn(closed, ordered - out);

/** LINE-OWED-1: one stock line of a record, as its page shows it. */
export interface LineStockFigure {
  readonly lineId: string;
  readonly lineNumber: number;
  readonly item: string | null;
  /**
   * The unit every figure here and every slip counts in: the item's base
   * unit. Null when it cannot be read, or the line names another unit.
   */
  readonly unit: string | null;
  readonly ordered: string;
  /** Everything confirmed slips took, what came back included. */
  readonly taken: string;
  readonly putBack: string;
  /** RETURN-PART-2: of what came back, how much is not sent again. */
  readonly notAgain?: string;
  /** Ordered less what is out and what is not sent again; below zero, that
   * much is to put back. */
  readonly owed: string;
  /** DROP-SHIP-1: the supplier delivers the line; Take never takes it. */
  readonly direct?: true;
  /** What Take prepares unless a person types another quantity. */
  readonly next: string;
  readonly limit: string | null;
  /**
   * What live bills drafted by a button claim; a bill typed by hand is not in
   * it. Absent when nothing bills by quantity or the person may not read it;
   * null when a bill claims the whole line, whatever was taken.
   */
  readonly billed?: string | null;
  /** QUANTITY-1: out and on no live bill; present and null as `billed` is. */
  readonly toBill?: string | null;
  /** QUANTITY-1: billed, not credited, and back in stock. */
  readonly overBilled?: string;
  /** The button refuses the rest: an issued bill charges for goods of the line
   * that came back. */
  readonly waits?: true;
  /** `toBill` in the unit it was taken in, where the line is in another one
   * now: the button refuses it, so it is no figure of the table. */
  readonly otherUnit?: {
    readonly quantity: string;
    readonly taken: string;
    readonly now: string;
  };
  /** QUANTITY-1: the same of an item this line named before: what live bills
   * charge for, what of that is back, and the credits on those bills only. */
  readonly apart?: {
    readonly billed: string;
    readonly overBilled: string;
    /** Goods of it that no live bill charges for are out as well. */
    readonly others: boolean;
    /** What of it is out, by the bill it would have to come off. */
    readonly byHand: ByHand;
    readonly credit?: LineCredits;
  };
  /** RETURN-PART-2: a live bill this person may read bills this line. */
  readonly onBill?: true;
  /** RETURN-CREDIT-1: a live credit note takes back something of that bill. */
  readonly onCredit?: true;
  /** BILL-TAKEN-1: credit notes on those bills, as `billed` counts them. */
  readonly credit?: LineCredits;
}
/**
 * One line table's figures. `withheld`: a read this person may not make, or
 * one that did not come back whole; a page then says so and never shows 0.
 */
export type LineStockFigures = {
  readonly takeOperationId: string;
  readonly noun: string;
} & (
  | { readonly status: 'withheld' }
  | {
      readonly status: 'ready';
      readonly lines: readonly LineStockFigure[];
      /** CANCELLED-ASKS-1: the record is cancelled: nothing more is to be taken
       * for it, what is out is to be put back. `billing`: a button still bills
       * it there. The lines keep the Take step's own figures. */
      readonly cancelled?: { readonly billing: boolean };
      /** RETURN-PART-2: the button that bills these lines as ordered. */
      readonly billsAsOrdered?: string;
      /** A slip or return that waits for a person to confirm it. */
      readonly waiting: string | null;
      /** Stock is out for a line that was removed or changed its item. */
      readonly strays: boolean;
      /**
       * BILL-TAKEN-1: per button that bills what this Take took, what a
       * person is told before pressing it (`taken-billing-words.ts`).
       */
      readonly billing?: readonly {
        readonly operationId: string;
        /** The design compares with no line total: said on the page too. */
        readonly unnamedTotal: string | null;
        readonly cautions: readonly string[];
      }[];
    }
);

/** RETURN-PART-2: one line of a confirmed slip, as the slip's page shows it. */
export interface SlipStockFigure {
  readonly lineId: string;
  readonly lineNumber: number;
  readonly item: string | null;
  /** LOT-SERIAL-2: the lot or serial this line took, where it names one. */
  readonly trackingNumber?: string;
  readonly unit: string | null;
  readonly taken: string;
  readonly putBack: string;
  readonly notAgain?: string;
  readonly stillOut: string;
}
export type SlipStockFigures = {
  readonly putBackOperationId: string;
  readonly noun: string;
  /** The design asks how many come back; otherwise the slip comes back whole. */
  readonly parts: boolean;
  /** The list and link of places it may offer for goods set aside. */
  readonly places: string | null;
} & (
  | { readonly status: 'withheld' }
  | {
      readonly status: 'ready';
      readonly lines: readonly SlipStockFigure[];
      readonly waiting: string | null;
    }
);

/** The figures of the stock lines: the Take step's own arithmetic. */
export function lineStockFigures(
  lines: readonly (LineStockHostLine & {
    readonly item: string | null;
    readonly baseUnit: string | null;
    /** The line's own unit, where it names one. */
    readonly lineUnit: string | null;
    readonly limit: string | null;
  })[],
  slipLines: readonly LineStockSlipLine[],
): readonly LineStockFigure[] {
  // Nothing waiting: a waiting slip is not taken, and is named apart.
  const taken = slipLines.filter((line) => line.slipState === 'taken');
  const position = lineStockPosition(lines, taken);
  return position.lines.flatMap((p) => {
    const line = lines.find((l) => l.lineId === p.lineId)!;
    const mine = taken.filter(
      (s) => s.hostLineId === p.lineId && s.itemId === p.itemId,
    );
    if (line.itemId === null || (!line.stocked && mine.length === 0)) return [];
    // RETURN-PART-1: a part return put back what it states, not the slip.
    const back = mine.reduce(
      (sum, s) =>
        sum +
        decimalUnits(s.returned ? s.quantity : (s.returnedQuantity ?? '0')),
      0n,
    );
    const notAgain = mine.reduce(
      (sum, s) => sum + decimalUnits(s.notAgain ?? '0'),
      0n,
    );
    return [
      {
        lineId: line.lineId,
        lineNumber: line.lineNumber,
        item: line.item,
        // Slips count in the base unit; Take refuses a line in another one.
        unit:
          line.lineUnit === null || line.lineUnit === line.baseUnit
            ? line.baseUnit
            : null,
        ordered: unitsDecimal(decimalUnits(line.quantity ?? '0')),
        taken: unitsDecimal(decimalUnits(p.out) + back),
        putBack: unitsDecimal(back),
        ...(notAgain > 0n && { notAgain: unitsDecimal(notAgain) }),
        owed: p.outstanding,
        next:
          p.status.kind !== 'toTake'
            ? '0'
            : line.limit === null
              ? p.status.quantity
              : (limitedSlipQuantity(p.status.quantity, line.limit) ?? '0'),
        limit: line.limit,
        ...(line.direct && { direct: true as const }),
      },
    ];
  });
}
