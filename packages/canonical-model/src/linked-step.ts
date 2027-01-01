import { taxedBy, taxFieldOf } from './document-tax-schema.js';
import { ratePlansOf } from './rate-plans-of.js';
import { z } from 'zod';

import {
  billStagesOf,
  chosenBillStages,
  isCancelledEnd,
} from './bill-stages.js';
import {
  stepsOfMove,
  type MergedDesign,
  type MergedStep,
} from './merged-steps.js';
import { blockedStatesOf } from './record-hold.js';

import slipRoute from './line-stock-route.json' with { type: 'json' };

import { goodsSourceOf, linkSource, type GoodsDesign } from './goods-source.js';
import {
  entryOfOutcome,
  stepFamily,
  stepPosts,
  type StepActionKind,
  type StepFamily,
} from './step-catalog.js';

/**
 * LINKED-STEP slice 1 (`docs/design-notes/LINKED-STEP.md`, Status AMENDED 2):
 * a person's confirmed move on record A also does one linkable operation on
 * the record B that A's stored link names, in the same transaction, under the
 * same confirmation. S1 admits exactly one step per move, the confirmation
 * moment as its time, *Stop* on an empty link, and Hand over (`start`) on a
 * unit or pool `booking.fulfilment/v1` role as the only linkable operation.
 *
 * Reader rung 103 (operation family; next above the base's top, renumbered at
 * merge). A runtime that cannot read `linkedSteps` would run the move alone,
 * so a release declaring one is refused below it.
 */
export const LINKED_STEP_OPERATION_READER = 103;

/**
 * LINKED-STEP-MOVE slice 1a (`docs/design-notes/LINKED-STEP-MOVE.md`, Status
 * AMENDED): a step whose "then do" is a lifecycle move a person confirms on
 * the linked record (`operationKind: 'move'`). A runtime below this rung would
 * read the step as a hand-over, so a release declaring one is refused below
 * it. Operation family; next above the base's top, renumbered at merge.
 */
export const LINKED_STEP_MOVE_OPERATION_READER = 127;

/**
 * LINKED-STEP slice 2 (note §11 S2): Return is the second linkable operation.
 * A runtime at rung 103 would refuse a Return step at review (its state read
 * reads Hand over only), so a release declaring one asks for this rung.
 * Operation family; next above the base's top, renumbered at merge.
 */
export const LINKED_STEP_RETURN_OPERATION_READER = 108;

/**
 * ONE-DOOR-1 (b): a move that needs an approval may also do a linked step; the
 * step is part of what is approved. A runtime below this rung would refuse the
 * catalog, or bind an approval that says nothing of the step, so a release
 * declaring both is refused below it. Operation family; provisional, renumbered
 * at merge.
 */
export const LINKED_STEP_APPROVAL_OPERATION_READER = 173;

/**
 * BOOKING-EDGES-1, round 5: a step between two stages that stop bookings says
 * whether its record still has the other one afterwards (`keeps`). A lower
 * runtime would let the other record be booked again too early. Operation
 * family; next above the base's top, renumbered at merge.
 */
export const LINKED_STEP_KEEPS_OPERATION_READER = 187;

/**
 * STEPS-1: an action carries a short list of steps, all of them or none, or a
 * step that may stay undone. A runtime below this rung reads one step only and
 * would drop the rest, or stop the action, so a release declaring either is
 * refused below it. Operation family; provisional, renumbered at merge.
 */
export const LINKED_STEP_LIST_OPERATION_READER = 191;

/**
 * STEPS-2: a step sets a field the owner chose, or posts what an earlier step
 * made. A runtime below this rung knows neither: it would press Edit without a
 * value, or look for a link that is not there, so a release declaring one is
 * refused below it. Operation family; provisional, renumbered at merge.
 */
export const LINKED_STEP_FIELD_OPERATION_READER = 193;

/**
 * DELIVER-UNIT-1: a step hands over or takes back a unit whose stock moves with
 * it, or a Return that opens a record. A runtime below this rung would press
 * the booking alone: the database then refuses every press (0221), or the
 * record would not be opened. So a release declaring either is refused below
 * it. Operation family; provisional, renumbered at merge.
 */
export const LINKED_STEP_STOCK_OPERATION_READER = 197;

/**
 * LOST-UNIT-1B: a step acts on the one the record has booked, ends its booking
 * as lost, generates its charges, adds a line, may find nothing to do, or takes
 * an earlier press back. A runtime below this rung knows none of them, so a
 * release declaring one is refused below it. Operation family; provisional,
 * renumbered at merge.
 */
export const LINKED_STEP_PRESS_OPERATION_READER = 255;

/**
 * STAGE-BILLS-1: a step bills what was taken from stock, or clocked time. A
 * runtime below this rung takes no key for either before its rows, so a release
 * declaring one is refused below it. Operation family; provisional.
 */
export const LINKED_STEP_BILL_OPERATION_READER = 267;

/**
 * BILL-FIRST-1: a step moves, dates or goes on from what an earlier step made,
 * receives or sends back goods, or issues a record that is there already. A
 * runtime below this rung knows none of them, so a release declaring one is
 * refused below it. Operation family; provisional, renumbered at merge.
 */
export const LINKED_STEP_GOODS_OPERATION_READER = 288;

/** How many steps one action does at most: STEPS-1 allowed four, STEPS-2 six.
 * LOST-UNIT-1B: ten, for a unit that is ended, moved, taken out at cost, and
 * billed with its rent on one dated and issued invoice. */
export const LINKED_STEP_LIMIT = 10;
const STEPS_1_LIMIT = 4;
const STEPS_2_LIMIT = 6;

/** The one refusal code family a step raises (`linkedStep.<reason>`). */
export const LINKED_STEP_REFUSALS = [
  'linkEmpty',
  'noBooking',
  'notConfirmed',
  // In use with no hand-over row (an imported booking): nobody recorded who
  // handed it over or when, so the step cannot record "already out" either.
  'notRecorded',
  'notStarted',
  'ended',
  // S2 Return: the booking in that role is not out (held or confirmed).
  'notOut',
  'stale',
  'permission',
  'unavailable',
  'tryAgain',
  'refused',
  // LINKED-STEP-MOVE (amendment 11): B is in neither the move's from-state
  // nor its to-state; a rule bound to B's move refused (its own sentence is
  // carried in the refusal's `message`).
  'wrongState',
  'rule',
  // LINKED-STEP-MOVE-2: B's move declares an approval, and no standing
  // decision covers B exactly as it is now.
  'needsApproval',
  // BATCH-262: A's move needs an approval, which covers this step as designed;
  // as B stands, the step would leave B there or move it another way.
  'notAsApproved',
  // STEPS-1: two links of the record name one record, and the list would do
  // the same action on it twice.
  'sameTwice',
  // STEPS-1: two links of the record name one record; the list moves it
  // through one, and a later step takes it as it was before that move.
  'sameRecord',
] as const;
export type LinkedStepRefusal = (typeof LINKED_STEP_REFUSALS)[number];

// The language schemas import this file, so it declares its own ID shape
// (as line-stock.ts does) instead of importing schemas.ts.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

/**
 * STEPS-2 (a): the field a step writes, and what it writes there: the day the
 * person reads the review, in the company's own calendar, or a value the owner
 * chose once, in the design.
 */
export const StepFieldValue = z.strictObject({
  fieldId: id,
  value: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('today') }),
    z.strictObject({
      kind: z.literal('fixed'),
      value: z.union([z.string().min(1).max(240), z.boolean()]),
    }),
    /** BILL-FIRST-1: the day a date of the pressed record says, into a date of
     * what an earlier step made. Into one with a time: that day, as early as
     * the goods of it can stand (`copyDay`). */
    z.strictObject({ kind: z.literal('field'), fieldId: id }),
  ]),
});
export type StepFieldValue = z.infer<typeof StepFieldValue>;

/**
 * LOST-UNIT-1B: what one column of a line a step adds is filled with: a field
 * or a link of the one the record has booked, one
 * piece where that one is in stock (else none), or the place it stands at: where
 * its hand-over took it, or, when none moved stock, the place its own link names.
 */
export const StepLineValue = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('bookedField'), fieldId: id }),
  z.strictObject({ kind: z.literal('bookedLink'), relationId: id }),
  z.strictObject({ kind: z.literal('pieceInStock') }),
  /** The base unit of its stock item. */
  z.strictObject({ kind: z.literal('itemUnit') }),
  z.strictObject({ kind: z.literal('placeItStands'), relationId: id }),
]);
export type StepLineValue = z.infer<typeof StepLineValue>;
/** The columns and links of the line, each by its ID. */
export const StepLine = z.strictObject({
  /** The role whose booked one the line is about. */
  slotId: id,
  values: z.record(id, StepLineValue),
  relations: z.record(id, StepLineValue),
  /** What its price is in: the record's own currency field, and the currency of
   * the booked one's price, fixed or in a field there. They have to be the same. */
  currency: z
    .strictObject({
      recordFieldId: id,
      priceIn: z.union([
        z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
        z.strictObject({ fieldId: id }),
      ]),
    })
    .optional(),
  /** The link of the line to its record, and its number. */
  parentRelationId: id,
  numberFieldId: id.optional(),
});
export type StepLine = z.infer<typeof StepLine>;

/** LOST-UNIT-1B: how a step finds what it acts on, or when. */
const pressParts = {
  /** The step acts on the one the record has booked in this role. */
  booked: id.optional(),
  /** `endLost`: the date field of the record that says on which day. */
  onDay: id.optional(),
  /** `addLine`: what the line is filled with. */
  addLine: StepLine.optional(),
  /** On a step that makes a slip or drafts charges: with nothing to do it is
   * passed over, and so is the step that would post what it makes. */
  whenNothing: z.literal('goOn').optional(),
  /** `takeBack`: the action of this record whose last press is taken back. */
  undoes: id.optional(),
} as const;
type PressParts = {
  readonly booked?: string | undefined;
  readonly onDay?: string | undefined;
  readonly addLine?: StepLine | undefined;
  readonly whenNothing?: 'goOn' | undefined;
  readonly undoes?: string | undefined;
};
const PRESS_PARTS = Object.keys(pressParts) as (keyof PressParts)[];
/** The parts a step has, in one order, for the compiled step. */
const pressPartsOf = (step: PressParts): PressParts =>
  Object.fromEntries(
    PRESS_PARTS.flatMap((part) =>
      step[part] === undefined ? [] : [[part, step[part]]],
    ),
  );

/** The authored step, on a state-machine transition (S1: at most one). */
export const LinkedStepDefinition = z.strictObject({
  kind: z.literal('linkedStep'),
  /**
   * A single stored link on the move's record type. STEPS-1 (c): absent only
   * on an `action` step, which then acts on the pressed record itself.
   */
  relationId: id.optional(),
  /** The linkable operation on the linked record type. */
  operationId: id,
  /** S1: the engine records its own confirmation instant (no `effectiveAt`). */
  time: z.literal('confirmation'),
  /** S1: an empty link stops the move. */
  whenLinkEmpty: z.literal('stop'),
  schemaVersion: z.string().min(1).max(40),
  stepId: id,
  /**
   * LINKED-STEP-MOVE: `move` = the operation is a move on the linked record
   * type; absent = Hand over (every S1 step keeps its bytes). STEPS-1 (c):
   * `action` = an engine action of the catalogue that a button of the record
   * starts (a slip, a record, an invoice draft, the person's own clock).
   */
  operationKind: z.enum(['move', 'action']).optional(),
  /**
   * BOOKING-EDGES-1, on a move between two stages of the linked type that stop
   * bookings: after it, this record still has the linked one. Absent: it
   * passes it on.
   */
  keeps: z.literal(true).optional(),
  /**
   * STEPS-1 (d): the action goes on when the linked record's own rules refuse
   * this move. Only on a move step; absent = a refusal stops the action. A
   * missing right always stops it.
   */
  whenRefused: z.literal('goOn').optional(),
  /** STEPS-2 (a): only on an `action` step whose operation is the type's Edit. */
  setField: StepFieldValue.optional(),
  /**
   * STEPS-2 (b), (c): only on an `action` step that posts: the earlier step of
   * this list whose slip or invoice it takes or issues. It follows no link.
   */
  madeBy: id.optional(),
  ...pressParts,
});
export type LinkedStepDefinition = z.infer<typeof LinkedStepDefinition>;

/**
 * STEPS-2 (c): where the customer, the document date and the due date of an
 * issued type stand, from its own declaration: a person who reads only the
 * total does not know which day it is posted on, or for whom.
 */
const IssuedFacts = z.strictObject({
  customerRelationId: id,
  customerEntityId: id,
  documentDateFieldId: id.optional(),
  dueDateFieldId: id.optional(),
  /** BILL-FIRST-1: it is owed to them: a supplier, not a customer. */
  supplier: z.literal(true).optional(),
});
export type IssuedFacts = z.infer<typeof IssuedFacts>;

/** The compiled step a move's catalog effect carries (`effect.linkedSteps`). */
export const CompiledLinkedStep = z.strictObject({
  operationId: id,
  /** Absent only on an action step on the pressed record itself. */
  relationId: id.optional(),
  stepId: id,
  targetEntityId: id,
  time: z.literal('confirmation'),
  whenLinkEmpty: z.literal('stop'),
  /** LINKED-STEP-MOVE: present only on a move step (rung 109), or `action`. */
  operationKind: z.enum(['move', 'action']).optional(),
  /** STEPS-1: present only on a move that may stay undone. */
  whenRefused: z.literal('goOn').optional(),
  /** BOOKING-EDGES-1: the owner's word (rung 187). */
  keeps: z.literal(true).optional(),
  /** STEPS-2 (a): present only on a step that sets a field. */
  setField: StepFieldValue.optional(),
  /** STEPS-2 (b), (c): present only on a step that posts what a step made. */
  madeBy: id.optional(),
  ...pressParts,
  /** LOST-UNIT-1B (rung 241): which of its kinds the step is, and what type of
   * record it drafts, since a catalog alone does not say so. */
  acts: z
    .enum([
      'billTime',
      'endLost',
      'collect',
      'moveBooked',
      'addLine',
      'takeBack',
      // BILL-FIRST-1 (rung 284).
      'moveMade',
      'copyDay',
      'makeRecord',
      'moveGoods',
      'issueBill',
    ])
    .optional(),
  makes: id.optional(),
  /** STEPS-2 (c): present only on a step that issues: what the review tells of
   * the invoice beside its total. */
  tells: IssuedFacts.optional(),
  /** COMPANY-RULES-1 (rung 208): present only on a step a company rule may
   * propose: the rule, and which of its answers says yes to it. */
  rule: z
    .strictObject({
      logicBlockId: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
      port: z.string().regex(/^[a-z][a-zA-Z0-9]{0,39}$/u),
    })
    .optional(),
});
export type CompiledLinkedStep = z.infer<typeof CompiledLinkedStep>;
export const CompiledLinkedSteps = z
  .array(CompiledLinkedStep)
  .min(1)
  .max(LINKED_STEP_LIMIT);

/** The reviewed step inside a reviewed grant (no labels, no sentences). */
export const ReviewedLinkedStep = z.strictObject({
  stepId: id,
  targetRecordId: z.uuid(),
  targetRevision: z.int().min(1),
  bookingId: z.uuid(),
  bookingRevision: z.int().min(1),
  expect: z.enum(['handOver', 'alreadyOut', 'return', 'alreadyReturned']),
  /**
   * DELIVER-UNIT-1: what leaves or comes back in stock with it, as the person
   * read it: the unit, its item, both places, and its own number when the item
   * is followed by one. Absent: this step moves no stock.
   */
  stock: z
    .strictObject({
      unitId: z.uuid(),
      itemId: z.uuid(),
      fromLocationId: z.uuid(),
      toLocationId: z.uuid(),
      number: z.string().min(1).max(240).optional(),
    })
    .optional(),
  /** DELIVER-UNIT-1: when it really happened, as the person stated it and read
   * it back, and why it is recorded late. Absent: the moment of the yes. */
  stated: z
    .strictObject({
      at: z.iso.datetime({ precision: 3 }),
      reason: z.string().min(1).max(1000).nullable(),
    })
    .optional(),
});
export type ReviewedLinkedStep = z.infer<typeof ReviewedLinkedStep>;

/**
 * LINKED-STEP-MOVE: a reviewed move step — ids, a revision and an outcome
 * only; the from/to states come from the pinned release, never the token.
 */
export const ReviewedLinkedMove = z.strictObject({
  stepId: id,
  targetRecordId: z.uuid(),
  targetRevision: z.int().min(1),
  // BOOKING-EDGES-1: `stillHeld` = another record keeps B where it is, so A
  // lets go of its own hold and B does not move. `letGo` = nobody else holds
  // B, and it stays where it is for a press by hand. `goesOn` = A still has
  // B, which somebody moved elsewhere meanwhile, and B stays there.
  // `notMoved` (STEPS-1 (d)): the person was told that it would not move.
  expect: z.enum([
    'move',
    'alreadyMoved',
    'notMoved',
    'stillHeld',
    'letGo',
    'goesOn',
  ]),
  /** BOOKING-EDGES-1: `move` by B's own move from where it stands now, when
   * that is not the step's; absent, the step's move. */
  operationId: id.optional(),
  /** BOOKING-EDGES-1: the review named other records that have B. */
  shared: z.literal(true).optional(),
});
export type ReviewedLinkedMove = z.infer<typeof ReviewedLinkedMove>;

/** STEPS-2 (c): what is told of an invoice a list issues, part by part. */
export const ISSUED_PARTS = [
  'customer',
  'documentDate',
  'dueDate',
  'total',
  'accounts',
  'day',
] as const;
export type IssuedPart = (typeof ISSUED_PARTS)[number];

/**
 * STEPS-1 (c): a reviewed action step -- the record it acts on as reviewed,
 * and the digest of the draft the person was shown. For clocking out, the
 * person's own open entry.
 */
export const ReviewedLinkedAction = z.strictObject({
  stepId: id,
  targetRecordId: z.uuid(),
  targetRevision: z.int().min(1),
  expect: z.literal('run'),
  shown: z
    .string()
    .regex(/^[0-9a-f]{64}$/u)
    .optional(),
  entryId: z.uuid().optional(),
  entryRevision: z.int().min(1).optional(),
  /** STEPS-2 (a): what the step writes, as the person read it. */
  value: z.union([z.string().min(1).max(240), z.boolean()]).optional(),
  /** STEPS-2 (c): a short digest of each thing told of an issued invoice, so a
   * refusal names the one that moved. `shown` decides; these only explain. */
  parts: z
    .partialRecord(z.enum(ISSUED_PARTS), z.string().regex(/^[0-9a-f]{12}$/u))
    .optional(),
});
export type ReviewedLinkedAction = z.infer<typeof ReviewedLinkedAction>;
export type ReviewedStep =
  ReviewedLinkedStep | ReviewedLinkedMove | ReviewedLinkedAction;

/**
 * COMPANY-RULES-1: a rule's step that this press does not do. It names no
 * record, revision or link: a step nobody asks for asks for nothing.
 */
export const ReviewedNotProposed = z.strictObject({
  stepId: id,
  expect: z.literal('notProposed'),
  /** The rule could not be worked out, and the person goes on without it. */
  failed: z.literal(true).optional(),
});
/**
 * COMPANY-RULES-1: a rule asks for a record its button made at an earlier
 * press, and which still stands. None is added; it must still stand, as the
 * person read it, at the yes.
 */
export const ReviewedRaisedBefore = z.strictObject({
  stepId: id,
  expect: z.literal('raisedBefore'),
  raisedRecordId: z.uuid(),
  raisedRevision: z.int().min(1),
});
export type ReviewedNotProposed = z.infer<typeof ReviewedNotProposed>;
export type ReviewedRaisedBefore = z.infer<typeof ReviewedRaisedBefore>;
/** What a yes says of one step of the list: every step has its entry. */
export type ReviewedEntry =
  ReviewedStep | ReviewedNotProposed | ReviewedRaisedBefore;
/** Whether this press runs the step. */
export const runsStep = (entry: ReviewedEntry): entry is ReviewedStep =>
  entry.expect !== 'notProposed' && entry.expect !== 'raisedBefore';

export const ReviewedLinkedSteps = z
  .array(
    z.union([
      ReviewedLinkedStep,
      ReviewedLinkedMove,
      ReviewedLinkedAction,
      ReviewedNotProposed,
      ReviewedRaisedBefore,
    ]),
  )
  .min(1)
  .max(LINKED_STEP_LIMIT);

/** COMPANY-RULES-1: by rule and input, a digest of each value the rules read. */
export const RuleInputDigests = z.record(
  z.string().max(64),
  z.record(z.string().max(40), z.string().regex(/^[0-9a-f]{16}$/u)),
);
export type RuleInputDigests = z.infer<typeof RuleInputDigests>;

/** Is this reviewed entry a move step's? */
export function isReviewedLinkedMove(
  step: ReviewedStep,
): step is ReviewedLinkedMove {
  return (
    entryOfOutcome(step.expect)?.family === 'move' ||
    staysWhereItIs(step.expect)
  );
}

/** BOOKING-EDGES-1: outcomes that leave the linked record where it stands. */
export function staysWhereItIs(
  outcome: string,
): outcome is 'stillHeld' | 'letGo' | 'goesOn' {
  return outcome === 'stillHeld' || outcome === 'letGo' || outcome === 'goesOn';
}

/** STEPS-1 (c): is this reviewed entry an engine action's? */
export function isReviewedLinkedAction(
  step: ReviewedStep,
): step is ReviewedLinkedAction {
  return entryOfOutcome(step.expect)?.family === 'action';
}

/**
 * The family of the step a review promised this of. Asked of the reviewed
 * step, not of the catalogue: BOOKING-EDGES-1's outcomes that leave the linked
 * record where it is are a move's too.
 */
export const reviewedFamily = (step: ReviewedStep): StepFamily =>
  isReviewedLinkedMove(step)
    ? 'move'
    : isReviewedLinkedAction(step)
      ? 'action'
      : 'booking';

type Ref = { readonly targetId: string };
/** What the rules of a step read of a design. */
export interface StepSource {
  readonly stateMachines: readonly {
    readonly lifecycle?: string;
    readonly machineId?: string;
    readonly stateField?: { readonly fieldId?: string } | undefined;
    readonly entity: Ref;
    readonly transitions: readonly {
      readonly transitionId: string;
      readonly fromState?: Ref;
      readonly toState?: Ref;
      readonly approval?: unknown;
      readonly argumentFields?: readonly Ref[] | undefined;
      readonly linkedSteps?: readonly LinkedStepDefinition[] | undefined;
    }[];
  }[];
  readonly operations: readonly {
    readonly operationId: string;
    readonly lifecycle?: string;
    readonly confirmation: string;
    readonly effect: {
      readonly kind: string;
      readonly transition?: Ref;
      readonly capability?: Ref;
    };
    readonly booking?: unknown;
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly lifecycle?: string;
    readonly ownership: string;
    readonly sourceEntity: Ref;
    readonly targetEntity: Ref;
  }[];
}

/** The whole list of each active action, its own steps and its rules'. A
 * stored release may hold no design at all: then there is none. */
const activeLists = (
  design: MergedDesign,
): readonly {
  readonly approval: unknown;
  readonly steps: readonly MergedStep[];
}[] => {
  const machines = (design as Partial<StepSource> | null)?.stateMachines;
  return Array.isArray(machines)
    ? (machines as StepSource['stateMachines'])
        .filter((machine) => machine.lifecycle !== 'retired')
        .flatMap((machine) =>
          (machine.transitions ?? []).map((transition) => ({
            approval: transition.approval,
            steps: stepsOfMove(design, transition),
          })),
        )
    : [];
};

/** LINKED-STEP-MOVE: does any active move declare a move step (rung 109)? */
export const declaresLinkedMove = (design: MergedDesign): boolean =>
  activeLists(design).some(({ steps }) =>
    steps.some((step) => stepFamily(step) === 'move'),
  );

/**
 * STEPS-1: does any active move do a list, a step that may stay undone, or an
 * engine action?
 */
export const declaresStepList = (design: MergedDesign): boolean =>
  activeLists(design).some(
    ({ steps }) =>
      steps.length > 1 ||
      steps.some(
        (step) =>
          step.whenRefused !== undefined || stepFamily(step) === 'action',
      ),
  );

/** STEPS-2: does any active move set a field, post what a step made, or do more
 * steps than an older runtime reads? */
export const declaresFieldStep = (design: MergedDesign): boolean =>
  activeLists(design).some(
    ({ steps }) =>
      steps.length > STEPS_1_LIMIT ||
      steps.some(
        (step) => step.setField !== undefined || step.madeBy !== undefined,
      ),
  );

const BILLING_GENERATE = 'northstar.billing:capability.generate';
const DOCGEN = 'northstar.docgen:capability.generate';
/** `OPEN_ITEM_ISSUE_CAPABILITY`; the open-item model imports this file's users. */
const ISSUE = 'northstar.openitem:capability.open_item_issue';

/** BILL-FIRST-1: the record type whose goods a document's own button moves:
 * in, back to who sent them, or in again. Never a slip that goes out: that one
 * is taken only by the list that makes it (`takeStock`). Nor goods that a record
 * finished, or a finish that is taken back: that is one entry, confirmed by
 * itself (MAKE-STOCK-1). */
const goodsFrom = (operation: unknown): readonly string[] => [
  (
    operation as {
      readonly documentPosting: { readonly state: { readonly from: string } };
    }
  ).documentPosting.state.from,
];
interface MovesGoods {
  readonly documentPosting?: {
    readonly effect?: unknown;
    readonly header?: { readonly entity?: string };
    readonly gathers?: unknown;
    readonly receiveOperation?: string;
  };
}
const goodsMoved = (
  operation: unknown,
  among: readonly { readonly operationId: string }[] | undefined,
): string | undefined => {
  const block = (operation as MovesGoods | undefined)?.documentPosting;
  const undoes = among?.find(
    ({ operationId }) => operationId === block?.receiveOperation,
  ) as MovesGoods | undefined;
  return block &&
    !block.gathers &&
    !undoes?.documentPosting?.gathers &&
    ['receive', 'sendBack', 'takeBack', 'return'].includes(String(block.effect))
    ? block.header?.entity
    : undefined;
};
/** LOST-UNIT-1B: does any active move do one of its steps, or more steps than
 * an older runtime reads? */
export function declaresPressStep(design: MergedDesign): boolean {
  const source = design as Partial<StepSource> | null;
  const own = new Set(
    (Array.isArray(source?.operations) ? source.operations : [])
      .filter(
        ({ effect, booking }) =>
          effect?.capability?.targetId === BILLING_GENERATE ||
          (record(booking) && booking.records === 'losses'),
      )
      .map(({ operationId }) => operationId),
  );
  // LOST-UNIT-2: and a step of a line on the record it belongs to.
  const above = new Set(
    (Array.isArray(source?.relations) ? source.relations : []).flatMap(
      ({ ownership, relationId }) =>
        ownership === 'parentScopedChild' ? [relationId] : [],
    ),
  );
  return activeLists(design).some(
    ({ steps }) =>
      steps.length > STEPS_2_LIMIT ||
      steps.some(
        (step) =>
          own.has(step.operationId) ||
          (step.relationId !== undefined && above.has(step.relationId)) ||
          PRESS_PARTS.some((part) => step[part] !== undefined),
      ),
  );
}

/** STAGE-BILLS-1: the buttons that bill what was taken or clocked. */
function measuredButtons(design: unknown): ReadonlySet<string> {
  const { documentGenerations } = (design ?? {}) as {
    readonly documentGenerations?: readonly {
      readonly operationId: string;
      readonly target: {
        readonly kind: string;
        readonly lines?: { readonly kind?: string };
      };
    }[];
  };
  return new Set(
    (documentGenerations ?? [])
      .filter(
        ({ target }) =>
          target.kind === 'bill' && target.lines?.kind !== 'relation',
      )
      .map(({ operationId }) => operationId),
  );
}
/** Such a step is always one that may find nothing: a record without parts or
 * hours is billed for what it has. */
export const billsMeasured = (design: unknown, operationId: string): boolean =>
  measuredButtons(design).has(operationId);
/** Does any active move bill taken parts or clocked time? */
export function declaresBillStep(design: MergedDesign): boolean {
  const buttons = measuredButtons(design);
  return (
    buttons.size > 0 &&
    activeLists(design).some(({ steps }) =>
      steps.some(({ operationId }) => buttons.has(operationId)),
    )
  );
}

/** BILL-FIRST-1: does any active move do one of its steps (rung 284)? */
export function declaresGoodsStep(design: MergedDesign): boolean {
  const source = design as Partial<StepSource> | null;
  const operations = new Map(
    (Array.isArray(source?.operations) ? source.operations : []).map(
      (operation) => [operation.operationId, operation],
    ),
  );
  return activeLists(design).some(({ steps }) =>
    steps.some((step) => {
      if (stepFamily(step) !== 'action') return false;
      const operation = operations.get(step.operationId);
      const made = step.madeBy !== undefined && step.setField === undefined;
      const capability = operation?.effect?.capability?.targetId;
      return (
        step.setField?.value.kind === 'field' ||
        (made &&
          (operation?.effect?.kind === 'transitionStateEffect' ||
            capability === DOCGEN)) ||
        (!made && capability === ISSUE) ||
        goodsMoved(operation, source?.operations) !== undefined
      );
    }),
  );
}

/** ONE-DOOR-1 (b): does any active move need an approval and do a step? */
export const declaresApprovedLinkedStep = (design: MergedDesign): boolean =>
  activeLists(design).some(
    ({ approval, steps }) => approval !== undefined && steps.length > 0,
  );

/** BOOKING-EDGES-1: does any active move's step keep the linked record? */
export const declaresKeptLink = (design: MergedDesign): boolean =>
  activeLists(design).some(({ steps }) =>
    steps.some((step) => step.keeps === true),
  );

/** DELIVER-UNIT-1: does any active move hand over or take back a unit that is
 * stock, or make a booking step that opens a record? */
export function declaresStockStep(design: MergedDesign): boolean {
  const source = design as Partial<StepSource> | null;
  const more = new Set(
    (Array.isArray(source?.operations) ? source.operations : [])
      .filter(
        (op) =>
          (record(op.booking) && op.booking.stock !== undefined) ||
          (op as { readonly opens?: unknown }).opens !== undefined,
      )
      .map(({ operationId }) => operationId),
  );
  return (
    more.size > 0 &&
    activeLists(design).some(({ steps }) =>
      steps.some(
        (step) => stepFamily(step) === 'booking' && more.has(step.operationId),
      ),
    )
  );
}

/** Presence is decided from the declaration, never from a floor. */
export function declaresLinkedSteps(design: MergedDesign): boolean {
  const machines = (design as Partial<StepSource> | null)?.stateMachines;
  return (
    Array.isArray(machines) &&
    (machines as StepSource['stateMachines']).some((machine) =>
      machine.transitions?.some(
        (transition) => stepsOfMove(design, transition).length > 0,
      ),
    )
  );
}

const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The booking binding of a linkable operation, or null. S1: Hand over
 * (`start`); S2: Return (`return`); each on a unit or pool
 * `booking.fulfilment/v1` role, confirmed by a person. A class role is
 * refused (it consumes grants through `booking_apply_class` and refuses any
 * time).
 */
export function linkableBooking(operation: {
  readonly confirmation: string;
  readonly lifecycle?: string;
  readonly effect: { readonly kind: string };
  readonly booking?: unknown;
}): {
  readonly ownerEntity: string;
  readonly resourceEntity: string;
  readonly slotId: string;
  readonly kind: 'unit' | 'pool';
  readonly operation: 'start' | 'return';
  /** DELIVER-UNIT-1: the stock operation the unit moves with, if it is stock. */
  readonly stockOperationId?: string;
} | null {
  const b = operation.booking;
  if (
    operation.lifecycle === 'retired' ||
    operation.confirmation !== 'humanRequired' ||
    operation.effect.kind !== 'registeredCapabilityEffect' ||
    !record(b) ||
    b.bindingVersion !== 'booking.fulfilment/v1' ||
    (b.operation !== 'start' && b.operation !== 'return') ||
    // LOST-UNIT-1B: that is no Return; a step of its own does it (`endLost`).
    b.records !== undefined ||
    (b.kind !== 'unit' && b.kind !== 'pool') ||
    typeof b.ownerEntity !== 'string' ||
    typeof b.resourceEntity !== 'string' ||
    typeof b.slotId !== 'string'
  )
    return null;
  return {
    ownerEntity: b.ownerEntity,
    resourceEntity: b.resourceEntity,
    slotId: b.slotId,
    kind: b.kind,
    operation: b.operation,
    ...(record(b.stock) && typeof b.stock.operationId === 'string'
      ? { stockOperationId: b.stock.operationId }
      : {}),
  };
}

/**
 * LINKED-STEP-MOVE (note §2, M1-M4): the target transition of a move a linked
 * step may do, or null. Definition-level only: active, a person confirms it,
 * a state move of the linked type, no argument fields (M3), no linked step of
 * its own (M4). A move that declares an approval qualifies (M2 lifted,
 * LINKED-STEP-MOVE-2): B's by-hand body consumes the decision on B's current
 * image in A's transaction, and without one the whole confirmation refuses. The compiler adds the rules that need the
 * whole revision or the storage plan (parent states, progress, the 0127 keys,
 * customer links; `linkedStepProblem`).
 */
export function linkableMove(
  revision: MergedDesign<Pick<StepSource, 'stateMachines' | 'operations'>>,
  operationId: string,
  targetEntityId: string,
): {
  readonly transitionId: string;
  /** Where it leaves the record; absent when it may leave it elsewhere. */
  readonly toStateId?: string | undefined;
  readonly problem: string | null;
  /** B's move runs only with a standing approval of B as it is. */
  readonly needsApproval: boolean;
} | null {
  const operation = revision.operations.find(
    (op) => op.operationId === operationId,
  );
  if (
    !operation ||
    operation.lifecycle === 'retired' ||
    operation.confirmation !== 'humanRequired' ||
    operation.effect.kind !== 'transitionStateEffect' ||
    !operation.effect.transition
  )
    return null;
  const transitionId = operation.effect.transition.targetId;
  const machine = revision.stateMachines.find(
    (m) =>
      m.lifecycle !== 'retired' &&
      m.entity.targetId === targetEntityId &&
      m.transitions.some((t) => t.transitionId === transitionId),
  );
  const transition = machine?.transitions.find(
    (t) => t.transitionId === transitionId,
  );
  if (!transition) return null;
  const needsApproval = transition.approval !== undefined;
  // BOOKING-EDGES-1: around the stages that stop bookings the record may stay
  // where it is, because another one has it or somebody moved it elsewhere.
  const stopped = blockedStatesOf(
    revision.operations,
    targetEntityId,
    machine!.stateField?.fieldId ??
      String(machine!.machineId).replace(':', ':derived_state_field.'),
  );
  const between = [
    transition.fromState?.targetId,
    transition.toState?.targetId,
  ];
  const toStateId = between.some((id) => id && stopped.has(id))
    ? undefined
    : transition.toState?.targetId;
  if (
    transition.argumentFields !== undefined ||
    // CHANGE-ACT: a link is asked for on the page of the record alone.
    (
      transition as { conditions?: readonly { readonly asks?: unknown }[] }
    ).conditions?.some(({ asks }) => asks === true)
  )
    return {
      transitionId,
      toStateId,
      needsApproval,
      problem: 'A move that asks for values cannot be a linked step yet.',
    };
  if (stepsOfMove(revision, transition).length > 0)
    return {
      transitionId,
      toStateId,
      needsApproval,
      problem: 'A linked step cannot do a move that has a linked step itself.',
    };
  return { transitionId, toStateId, needsApproval, problem: null };
}

/** STEPS-2 (a): the kinds of field a step may set: never one that counts,
 * measures or is money. */
const SETTABLE: Readonly<Record<string, 'date' | 'yesNo' | 'choice' | 'text'>> =
  {
    dateFieldType: 'date',
    booleanFieldType: 'yesNo',
    enumFieldType: 'choice',
    textFieldType: 'text',
  };

export { ratePlansOf };
export interface SettableField {
  readonly fieldId: string;
  readonly label: string;
  readonly kind: 'date' | 'yesNo' | 'choice' | 'text';
  readonly options?: readonly {
    readonly optionId: string;
    readonly label: string;
  }[];
  readonly maximumLength?: number;
}

/**
 * STEPS-2 (a): the fields that say what a figure means, though they are texts
 * or choices: the currency it is in, its tax code or exemption, the account it
 * goes to, its unit or lot, its price terms; and the numbers the server gives. "Currency = USD" on an
 * invoice of CAD lines would issue the same digits as other money. The company
 * and the customer are links, which no step writes.
 */
export function fieldsWithMeaning(revision: unknown): ReadonlySet<string> {
  const source = revision as Readonly<
    Record<string, readonly Readonly<Record<string, unknown>>[] | undefined>
  > | null;
  const found = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === 'string') found.add(value);
  };
  for (const field of source?.logicalFields ?? [])
    if (field.logicalType === 'currencyCode') add(field.fieldId);
  for (const item of source?.openItems ?? []) {
    add(item.currencyFieldId);
    add(item.numberFieldId);
  }
  for (const tax of source?.documentTaxes ?? []) {
    add(taxFieldOf(tax));
    add(tax.lineExemptionReasonFieldId);
    add(tax.lineExemptComponentsFieldId);
    if (record(tax.rules)) {
      add(tax.rules.lineKindFieldId);
      add(tax.rules.lineReasonFieldId);
      add(tax.rules.placeFieldId);
      // The place on a billed record decides the tax as well.
      if (Array.isArray(tax.rules.sources))
        for (const source of tax.rules.sources as readonly unknown[])
          if (record(source)) add(source.fieldId);
    }
  }
  for (const { counterRole } of source?.openItemPostings ?? [])
    if (record(counterRole)) {
      add(counterRole.lineRoleFieldId);
      add(counterRole.lineAccountFieldId);
    }
  for (const { target, rules } of source?.documentGenerations ?? []) {
    // And a line that is worked out from the others.
    if (record(rules) && Array.isArray(rules.workedOut))
      for (const line of rules.workedOut as readonly unknown[])
        if (record(line)) {
          const code = taxedBy(line);
          if (record(code)) add(code.fieldId);
        }
    if (!record(target)) continue;
    const lines = record(target.lines) ? target.lines : {};
    // What a bill reads its currency, account or tax code from.
    for (const read of [target.currency, lines.role, taxedBy(lines)])
      if (record(read)) add(read.fieldId);
  }
  for (const { lineStock, documentPosting } of source?.operations ?? []) {
    if (record(lineStock) && record(lineStock.host)) add(lineStock.host.unit);
    // BATCH-263: what a posted line's quantity is counted in, and which numbered
    // piece it moves.
    if (record(documentPosting) && record(documentPosting.roles)) {
      add(documentPosting.roles.unit);
      add(documentPosting.roles.trackingNumber);
    }
  }
  // Quantities counted against an order are compared unit by unit.
  for (const counted of [
    ...(source?.progressMeasures ?? []),
    ...(source?.progressLinks ?? []),
  ])
    add(counted.unitField);
  // The price terms of a record, stored as one text.
  for (const { bindings } of source?.billingPlans ?? [])
    if (record(bindings)) add(bindings.termsFieldId);
  return found;
}

/** The fields of a record type a step may set, from the authored design. */
export const settableFields = (
  revision: unknown,
  entityId: string,
): readonly SettableField[] =>
  allSettableFields(revision).flatMap(({ entityId: own, field }) =>
    own === entityId ? [field] : [],
  );
/** TICK-ACT-1: of every record type, in one walk of the design. */
export function allSettableFields(revision: unknown): readonly {
  readonly entityId: string;
  readonly field: SettableField;
}[] {
  const source = revision as {
    readonly fields?: readonly {
      readonly fieldId: string;
      readonly label?: string;
      readonly lifecycle?: string;
      readonly entity?: Ref;
      readonly numbering?: unknown;
      readonly fieldType?: {
        readonly kind: string;
        readonly maximumLength?: number;
        readonly options?: SettableField['options'];
      };
    }[];
  } | null;
  const meaning = fieldsWithMeaning(revision);
  return (source?.fields ?? []).flatMap((field) => {
    const kind =
      field.numbering !== undefined || meaning.has(field.fieldId)
        ? undefined
        : SETTABLE[field.fieldType?.kind ?? ''];
    return kind && field.lifecycle !== 'retired' && field.entity
      ? [
          {
            entityId: field.entity.targetId,
            field: {
              fieldId: field.fieldId,
              label: field.label ?? field.fieldId,
              kind,
              ...(field.fieldType!.options
                ? { options: field.fieldType!.options }
                : {}),
              ...(field.fieldType!.maximumLength
                ? { maximumLength: field.fieldType!.maximumLength }
                : {}),
            },
          },
        ]
      : [];
  });
}

/** Why a step cannot write this value into this field, or null. */
export function stepFieldProblem(
  fields: readonly SettableField[],
  { fieldId, value }: StepFieldValue,
): string | null {
  const field = fields.find((one) => one.fieldId === fieldId);
  if (!field)
    return 'A step sets a date, a choice, a yes or no, or a text of the record; never an amount, a quantity, a calculated value, a currency, a tax code, the place that decides a tax, an account, a unit or a number the application gives.';
  const wrong = `A step cannot set ${field.label} to this value.`;
  if (value.kind === 'today')
    return field.kind === 'date'
      ? null
      : `Only a date can be set to today; ${field.label} is not a date.`;
  if (value.kind === 'field')
    return field.kind === 'date'
      ? null
      : `Only a date takes the day of another one; ${field.label} is not a date.`;
  switch (field.kind) {
    case 'date':
      return typeof value.value === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/u.test(value.value) &&
        !Number.isNaN(Date.parse(`${value.value}T00:00:00Z`)) &&
        new Date(`${value.value}T00:00:00Z`).toISOString().slice(0, 10) ===
          value.value
        ? null
        : wrong;
    case 'yesNo':
      return typeof value.value === 'boolean' ? null : wrong;
    case 'choice':
      return field.options?.some(({ optionId }) => optionId === value.value)
        ? null
        : wrong;
    case 'text':
      return typeof value.value === 'string' &&
        value.value.trim() === value.value &&
        value.value.length <= (field.maximumLength ?? 240)
        ? null
        : wrong;
  }
}

const TIME = 'northstar.time:capability.entries';
const SLIP = slipRoute.capabilityId;

/**
 * STEPS-1 (c): the catalogue entry an engine action is, on this record type,
 * or null when it is none. `problem` is the sentence for an action that is
 * one by kind but whose button asks or shows what a step cannot yet.
 */
export function linkableAction(
  revision: {
    readonly operations: readonly {
      readonly operationId: string;
      readonly lifecycle?: string;
      readonly effect: { readonly kind: string };
    }[];
  },
  operationId: string,
  targetEntityId: string,
  /** LOST-UNIT-1B: the step itself, where an operation is a step only so. */
  step?: PressParts & {
    readonly madeBy?: string | undefined;
    readonly setField?: StepFieldValue | undefined;
  },
): {
  readonly kind: StepActionKind | null;
  readonly problem: string | null;
  /** The stages its button works in; absent, all of them. */
  readonly stateIds?: readonly string[];
} | null {
  const operation = revision.operations.find(
    (op) => op.operationId === operationId && op.lifecycle !== 'retired',
  ) as
    | {
        readonly effect: {
          readonly kind: string;
          readonly capability?: Ref;
        };
        readonly timeClock?: {
          readonly operation?: string;
          readonly entityId?: string;
          readonly stages?: readonly {
            readonly entityId: string;
            readonly stateIds: readonly string[];
          }[];
        };
        readonly lineStock?: {
          readonly host?: {
            readonly entity?: string;
            readonly takeIn?: { readonly states?: readonly string[] };
          };
        };
      }
    | undefined;
  const effect = operation?.effect as
    | {
        readonly kind: string;
        readonly entity?: Ref;
        readonly transition?: Ref;
        readonly capability?: Ref;
      }
    | undefined;
  if (step?.undoes !== undefined)
    return effect?.kind === 'transitionStateEffect' &&
      effect.transition?.targetId === step.undoes
      ? { kind: 'takeBack', problem: null }
      : null;
  if (step?.addLine !== undefined)
    return effect?.kind === 'createRecordEffect' &&
      effect.entity?.targetId === targetEntityId
      ? { kind: 'addLine', problem: null }
      : null;
  if (step?.booked !== undefined)
    return effect?.kind === 'transitionStateEffect'
      ? { kind: 'moveBooked', problem: null }
      : null;
  // BILL-FIRST-1: of what an earlier step made, by its own button.
  if (step?.madeBy !== undefined && effect?.kind === 'transitionStateEffect')
    return { kind: 'moveMade', problem: null };
  const booking = (operation as { readonly booking?: unknown } | undefined)
    ?.booking;
  if (record(booking) && booking.records === 'losses')
    return booking.operation === 'return' &&
      booking.ownerEntity === targetEntityId
      ? { kind: 'endLost', problem: null }
      : null;
  if (record(booking) && booking.records === 'moments')
    return booking.operation === 'pause' &&
      booking.ownerEntity === targetEntityId
      ? { kind: 'collect', problem: null }
      : null;
  if (effect?.capability?.targetId === BILLING_GENERATE) {
    const plan = ratePlansOf(revision).find(
      (one) => one.generateOperationId === operationId,
    );
    return plan?.billedEntityId === targetEntityId
      ? // Generate charges asks its own stages at the press.
        { kind: 'billTime', problem: null }
      : null;
  }
  // STEPS-2 (a): the type's own Edit, for the one field the step names.
  if (operation?.effect.kind === 'updateRecordEffect')
    return (operation.effect as { readonly entity?: Ref }).entity?.targetId ===
      targetEntityId
      ? {
          kind: step?.setField?.value.kind === 'field' ? 'copyDay' : 'setField',
          problem: null,
        }
      : null;
  if (operation?.effect.kind !== 'registeredCapabilityEffect') return null;
  const states = (ids: readonly string[] | undefined) =>
    ids?.length ? { stateIds: ids } : {};
  switch (operation.effect.capability?.targetId) {
    case ISSUE:
      return issuedType(revision, operationId) === targetEntityId
        ? { kind: 'issueBill', problem: null }
        : null;
    case TIME: {
      const clock = operation.timeClock;
      return clock?.entityId === targetEntityId &&
        (clock.operation === 'clockIn' || clock.operation === 'clockOut')
        ? {
            kind: clock.operation,
            problem: null,
            // CLOCK-FIX-1: the stages of the record itself; what the record
            // of a line is in, the press finds out.
            ...states(
              clock.stages?.find((one) => one.entityId === targetEntityId)
                ?.stateIds,
            ),
          }
        : null;
    }
    case SLIP:
      // Take only: Put back starts from a slip and asks what comes back.
      return operation.lineStock?.host?.entity === targetEntityId
        ? {
            kind: 'makeSlip',
            problem: null,
            ...states(operation.lineStock.host.takeIn?.states),
          }
        : null;
    case DOCGEN: {
      const generation = (
        (
          revision as {
            readonly documentGenerations?: readonly {
              readonly operationId: string;
              readonly sourceEntityId: string;
              readonly gateStateIds?: readonly string[];
              readonly target: {
                readonly kind: string;
                readonly lines?: { readonly kind?: string };
                readonly perLinked?: unknown;
              };
            }[];
          }
        ).documentGenerations ?? []
      ).find((one) => one.operationId === operationId);
      if (!generation || generation.sourceEntityId !== targetEntityId)
        return null;
      const { kind, perLinked } = generation.target;
      if (kind === 'create' && perLinked)
        return {
          kind: null,
          problem:
            'Making one record for each linked record cannot be a step: a person reads which ones first. Use its own button.',
        };
      if (kind === 'create')
        return {
          kind: 'makeRecord',
          problem: null,
          ...states(generation.gateStateIds),
        };
      // BILL-LINES-STAGE-1: a button that names no stages bills nothing on a
      // cancelled record, so "Cancel, then bill" could never work.
      if (kind === 'bill')
        return {
          kind: 'billLines',
          problem: null,
          ...states(
            chosenBillStages(generation) ??
              billStagesOf(revision, targetEntityId, isCancelledEnd)
                .filter((stage) => !stage.cancelled)
                .map((stage) => stage.id),
          ),
        };
      if (kind === 'takeBack')
        return {
          kind: null,
          problem:
            'Undoing a press cannot be a step: a person reads first what it takes back. Use its own button.',
        };
      if (kind === 'moveLines')
        return {
          kind: null,
          problem:
            'Moving lines cannot be a step: a person ticks which ones and where to. Use its own button.',
        };
      return {
        kind: null,
        problem:
          'Crediting, and collecting records onto an invoice, cannot be a step yet. Use their own button.',
      };
    }
    default:
      if (goodsMoved(operation, revision.operations) === targetEntityId)
        return {
          kind: 'moveGoods',
          problem: null,
          ...states(goodsFrom(operation)),
        };
      // Only a slip's own confirmation, never a count.
      return madeTypes(revision).some(
        ({ takes, entityId }) =>
          takes === operationId && (!entityId || entityId === targetEntityId),
      )
        ? { kind: 'takeStock', problem: null }
        : null;
  }
}

interface MadeType {
  /** The operation that makes it. */
  readonly operationId: string;
  /** What it makes; unknown in a catalog alone, where the slip has no link. */
  readonly entityId?: string | undefined;
  /** For a slip: the operation that takes it. */
  readonly takes?: string;
}

/**
 * STEPS-2 (b), (c): what each maker of the catalogue makes, from the design or
 * from the compiled catalog with its generations: the slip of a line table that
 * takes stock, and the record or invoice of a button.
 */
export function madeTypes(revision: unknown): readonly MadeType[] {
  const source = revision as {
    readonly operations?: readonly {
      readonly operationId: string;
      readonly lifecycle?: string;
      readonly lineStock?: {
        readonly slip?: {
          readonly issueOperation?: string;
          readonly host?: string;
        };
      };
    }[];
    readonly relations?: readonly {
      readonly relationId: string;
      readonly sourceEntity: Ref;
    }[];
    readonly documentGenerations?: readonly {
      readonly operationId: string;
      readonly target: {
        readonly kind: string;
        readonly entityId?: string;
        readonly documentEntityId?: string;
      };
    }[];
  } | null;
  return [
    ...(source?.operations ?? []).flatMap((operation) => {
      const slip = operation.lineStock?.slip;
      return slip?.issueOperation && operation.lifecycle !== 'retired'
        ? [
            {
              operationId: operation.operationId,
              entityId: source?.relations?.find(
                ({ relationId }) => relationId === slip.host,
              )?.sourceEntity.targetId,
              takes: slip.issueOperation,
            },
          ]
        : [];
    }),
    ...(source?.documentGenerations ?? []).map(({ operationId, target }) => ({
      operationId,
      entityId:
        target.kind === 'create' ? target.entityId : target.documentEntityId,
    })),
    ...new Map(
      ratePlansOf(revision).map((plan) => [
        plan.generateOperationId,
        {
          operationId: plan.generateOperationId,
          entityId: plan.documentEntityId,
        },
      ]),
    ).values(),
  ];
}

/** The invoice type an Issue operation issues, from the design (`openItems`)
 * or from the compiled binding. */
function issuedType(
  revision: unknown,
  operationId: string,
): string | undefined {
  const source = revision as {
    readonly operations?: readonly {
      readonly operationId: string;
      readonly openItem?: {
        readonly bindingVersion?: string;
        readonly item?: { readonly entityId?: string };
      };
    }[];
    readonly openItems?: readonly {
      readonly entityId: string;
      readonly issue?: { readonly operationId?: string };
    }[];
  } | null;
  return (
    source?.openItems?.find((item) => item.issue?.operationId === operationId)
      ?.entityId ??
    source?.operations?.find((one) => one.operationId === operationId)?.openItem
      ?.item?.entityId
  );
}

/**
 * STEPS-2 (c): what the review of an issue step tells of the invoice, and
 * whether the books or its tax need the document date: the type's own
 * declarations, read from the design.
 */
export function issuedFacts(
  revision: unknown,
  operationId: string,
): (IssuedFacts & { readonly needsDate: boolean }) | null {
  const source = revision as {
    readonly openItems?: readonly {
      readonly entityId: string;
      readonly direction?: string;
      readonly counterpartyRelationId: string;
      readonly documentDateFieldId?: string;
      readonly dueDateFieldId?: string;
      readonly issue?: { readonly operationId?: string };
    }[];
    readonly openItemPostings?: readonly {
      readonly openItemEntityId: string;
    }[];
    readonly documentTaxes?: readonly { readonly entityId: string }[];
    readonly relations?: StepSource['relations'];
  } | null;
  const item = source?.openItems?.find(
    ({ issue }) => issue?.operationId === operationId,
  );
  const customer = source?.relations?.find(
    ({ relationId }) => relationId === item?.counterpartyRelationId,
  );
  if (!item || !customer) return null;
  return {
    customerRelationId: item.counterpartyRelationId,
    customerEntityId: customer.targetEntity.targetId,
    ...(item.documentDateFieldId
      ? { documentDateFieldId: item.documentDateFieldId }
      : {}),
    ...(item.dueDateFieldId ? { dueDateFieldId: item.dueDateFieldId } : {}),
    ...(item.direction === 'payable' ? { supplier: true as const } : {}),
    needsDate:
      !!source?.openItemPostings?.some(
        ({ openItemEntityId }) => openItemEntityId === item.entityId,
      ) ||
      !!source?.documentTaxes?.some(
        ({ entityId }) => entityId === item.entityId,
      ),
  };
}

/**
 * STEPS-2: whether a posting step writes a journal entry where the company
 * keeps books: a slip at its cost, an invoice of a type that posts. A list is
 * one transaction; `stepEntryPlanned` says which entries go together in one.
 */
export function stepWritesEntry(
  revision: unknown,
  operationId: string,
): boolean {
  const source = revision as {
    readonly operations?: readonly {
      readonly operationId: string;
      readonly documentPosting?: { readonly costing?: unknown };
    }[];
    readonly openItems?: readonly {
      readonly entityId: string;
      readonly issue?: { readonly operationId?: string };
    }[];
    readonly openItemPostings?: readonly {
      readonly openItemEntityId: string;
    }[];
  } | null;
  const issued = source?.openItems?.find(
    ({ issue }) => issue?.operationId === operationId,
  );
  return issued
    ? !!source?.openItemPostings?.some(
        ({ openItemEntityId }) => openItemEntityId === issued.entityId,
      )
    : source?.operations?.find((one) => one.operationId === operationId)
        ?.documentPosting?.costing !== 'quantityOnly' &&
        source?.operations?.find((one) => one.operationId === operationId)
          ?.documentPosting?.costing !== undefined;
}

/**
 * LEDGER-ENTRIES-1: the invoices whose journal entry may stand beside another
 * one in a confirmation: what a customer owes, and no credit. Issue of any
 * other type locks more rows than the plan of locks names (migration
 * `ledger_entry_plans`, which decides it again from what is stored).
 */
export const issuePlanned = (
  item: {
    readonly direction?: string | undefined;
    readonly side?: string | undefined;
    readonly credits?: unknown;
  },
  /** BILL-FIRST-1: a supplier's bill of goods this very list takes in. */
  ofItsArrival = false,
): boolean =>
  (item.direction === 'receivable' ||
    (item.direction === 'payable' && ofItsArrival)) &&
  item.side === 'debit' &&
  item.credits === undefined;

/** BILL-FIRST-1: whether what this step issues was made from a record whose
 * goods the same list moves: a supplier's bill beside its own arrival. */
export function billsItsArrival(
  steps: readonly {
    readonly stepId?: string | undefined;
    readonly madeBy?: string | undefined;
    readonly acts?: string | null | undefined;
  }[],
  issuing: { readonly madeBy?: string | undefined },
): boolean {
  const arrival = steps.find(({ stepId }) => stepId === issuing.madeBy)?.madeBy;
  return (
    arrival !== undefined &&
    steps.some(({ acts, madeBy }) => acts === 'moveGoods' && madeBy === arrival)
  );
}

/** Whether the entry of this posting step may stand beside another one. */
export function stepEntryPlanned(
  revision: unknown,
  operationId: string,
  ofItsArrival = false,
): boolean {
  const issued = (
    revision as {
      readonly openItems?: readonly (Parameters<typeof issuePlanned>[0] & {
        readonly issue?: { readonly operationId?: string };
      })[];
    } | null
  )?.openItems?.find(({ issue }) => issue?.operationId === operationId);
  return issued === undefined || issuePlanned(issued, ofItsArrival);
}

/** Whether the action itself posts its record, by the type's posting rule: an
 * entry before those of its steps, and one that stands alone. */
export const actionWritesEntry = (
  revision: unknown,
  transitionId: string,
): boolean =>
  !!(
    revision as {
      readonly postingRules?: readonly {
        readonly postStepId: string;
        readonly reverseStepId?: string;
        readonly retired?: boolean;
      }[];
    } | null
  )?.postingRules?.some(
    ({ postStepId, reverseStepId, retired }) =>
      (postStepId === transitionId && !retired) ||
      reverseStepId === transitionId,
  );

/** S2: does any active move step into a Return (rung 108)? */
export function declaresLinkedReturn(design: MergedDesign): boolean {
  const returns = new Set(
    ((design as Partial<StepSource> | null)?.operations ?? [])
      .filter((op) => linkableBooking(op)?.operation === 'return')
      .map((op) => op.operationId),
  );
  return activeLists(design).some(({ steps }) =>
    steps.some((step) => returns.has(step.operationId)),
  );
}

export type LinkedStepProblem = {
  readonly subject: string;
  readonly rule: string;
} | null;

/** One step of one move: A's type, B's type and the booked resource's. */
export interface LinkedStepEndpoint {
  readonly sourceEntityId: string;
  readonly targetEntityId: string;
  readonly resourceEntityId: string;
  /** LOST-UNIT-2: the record the moved line belongs to, and that alone. */
  readonly above?: true;
  /** Absent on an action step on the moved record itself. */
  readonly relationId?: string;
  /** The move's own argument fields (rule 1: none may write the link). */
  readonly argumentFieldIds: readonly string[];
  /** LINKED-STEP-MOVE: present on a move step; STEPS-1: or on an action's. */
  readonly operationKind?: 'move' | 'action';
  /** LINKED-STEP-MOVE: the step's operation on the linked type. */
  readonly stepOperationId: string;
  /** The move's own transition (A's edge). */
  readonly transitionId: string;
}

/** What the rules of a list ask of one step, whoever knows it: a compiled
 * design, or a choice of the form and the assistant. */
export interface ListedStepFacts {
  readonly link?: string | undefined;
  readonly operation: string;
  readonly family: StepFamily;
  /** Which engine action it is, when it is one. */
  readonly acts?: StepActionKind | null | undefined;
  /** The stages its button works in; absent, all of them. */
  readonly stateIds?: readonly string[] | undefined;
  /** The stage a move leads to. */
  readonly leadsTo?: string | undefined;
  /** STEPS-2 (a): the field a step sets. */
  readonly field?: string | undefined;
  /** The move runs only with an approval of the linked record. */
  readonly needsApproval?: boolean | undefined;
  /** STEPS-2 (b), (c): its own ID, and of the step whose record it posts. */
  readonly stepId?: string | undefined;
  readonly madeBy?: string | undefined;
}

/**
 * STEPS-1: what a list says about itself, whatever each step is. The steps run
 * in the owner's order, so a list that could never finish is refused here, in
 * the design, by one rule for the compiler, the form and the assistant.
 * `ownStage`: the stage the action itself leads to.
 */
export function stepListProblem(
  steps: readonly ListedStepFacts[],
  ownStage: string | undefined,
): string | undefined {
  if (steps.length < 1 || steps.length > LINKED_STEP_LIMIT)
    return `A move does up to ${String(LINKED_STEP_LIMIT)} linked steps.`;
  const said = new Set<string>();
  const moved = new Map<string, string | undefined>();
  const clocked = new Set<'clockIn' | 'clockOut'>();
  // Of a linked record that the list does not move: the stages left in which
  // every button asked of it works.
  const open = new Map<string, readonly string[]>();
  let acted = false;
  let begun = false;
  // STEPS-2 (a): the linked records whose field the list has set by then.
  const written = new Set<string>();
  // STEPS-2 (b), (c): the steps before that make something, and of those the
  // ones whose record a step has posted.
  const before = new Set<string>();
  const posted = new Set<string>();
  // BILL-FIRST-1: the stage each made record is in by then.
  const stands = new Map<string, string | undefined>();
  for (const {
    link,
    operation,
    family,
    acts,
    stateIds,
    leadsTo,
    field,
    needsApproval,
    stepId,
    madeBy,
  } of steps) {
    const act = `${link ?? ''}\u0000${operation}\u0000${field ?? ''}\u0000${madeBy ?? ''}`;
    if (said.has(act))
      return field
        ? 'A list of steps sets the same field of the same record only once.'
        : 'A list of steps does the same action on the same record only once.';
    said.add(act);
    if (acts === 'moveMade' && madeBy !== undefined) {
      if (!before.has(madeBy) || posted.has(madeBy))
        return 'A step moves a record the list makes after the step that makes it, and before the step that posts it.';
      begun = true;
      acted = true;
      stands.set(madeBy, leadsTo);
      continue;
    }
    if ((acts === 'setField' || acts === 'copyDay') && madeBy !== undefined) {
      if (!before.has(madeBy) || posted.has(madeBy))
        return 'A step sets a field of a record the list makes after the step that makes it, and before the step that posts it.';
      continue;
    }
    if (acts === 'setField') {
      if (begun)
        return 'A list of steps sets fields first, before the action and every other step.';
      if (link !== undefined) written.add(link);
      continue;
    }
    if (acts === 'endLost') {
      if (begun)
        return 'A list of steps ends the booking of a lost one first, before the action and every step but the fields it sets.';
      continue;
    }
    begun = true;
    if (link !== undefined && written.has(link)) {
      // Both are bound to the record as it was reviewed (0062).
      if (family === 'booking')
        return 'A list of steps cannot set a field of a linked record and also hand it over or take it back. Set the field from another action.';
      if (needsApproval)
        return 'A list of steps cannot set a field of a linked record and then do a move of it that needs its own approval: the approval would no longer fit. Set the field from another action.';
    }
    if (family === 'action') {
      acted = true;
      if (stepPosts(acts)) {
        // BILL-FIRST-1: or on a record that is there: the pressed one, or one
        // it links to. A slip is taken only by the list that makes it.
        const on = madeBy ?? `\u0000${link ?? ''}`;
        if (madeBy === undefined ? acts === 'takeStock' : !before.has(madeBy))
          return acts === 'takeStock'
            ? 'A step takes from stock the slip that an earlier step of the same list makes.'
            : acts === 'moveGoods'
              ? 'A step receives or sends back the goods of a record that an earlier step of the same list makes, or of one that is there.'
              : 'A step issues the invoice that an earlier step of the same list makes or bills onto.';
        if (posted.has(on)) return 'A list of steps posts a record only once.';
        // The stage it is in by then, where the list or its own action moved it.
        const at = madeBy
          ? stands.get(madeBy)
          : link === undefined
            ? ownStage
            : moved.get(link);
        if (stateIds && at && !stateIds.includes(at))
          return 'This step’s button does not work in the stage the record is in by then. Move it to that stage first, or take this step off the list.';
        posted.add(on);
        continue;
      }
      if (madeBy !== undefined && !before.has(madeBy))
        return 'A step goes on from a record the list makes after the step that makes it.';
      if (stepId !== undefined) before.add(stepId);
      // The stage the record is in by then: where the list, or for the record
      // itself its own action, has moved it.
      const stage =
        madeBy !== undefined
          ? stands.get(madeBy)
          : link === undefined
            ? ownStage
            : moved.get(link);
      if (stateIds && stage && !stateIds.includes(stage) && madeBy)
        return 'This step’s button does not work in the stage this list moves the new record to. Take that move or this step off the list.';
      if (stateIds && stage && !stateIds.includes(stage))
        return link === undefined
          ? 'This step’s button does not work in the stage the action leads to.'
          : 'This step’s button does not work in the stage this list moves the linked record to. Take that move or this step off the list, or do this step from an action of the linked record.';
      if (stateIds && !stage && link !== undefined) {
        const left = (open.get(link) ?? stateIds).filter((id) =>
          stateIds.includes(id),
        );
        if (!left.length)
          return 'Two steps of this list never work in the same stage of the linked record. Take one of them off, or do it from another action.';
        open.set(link, left);
      }
      // One person has one open entry at most (0256).
      if (acts === 'clockIn' || acts === 'clockOut') {
        if (clocked.has(acts))
          return `A list of steps clocks the person ${acts === 'clockIn' ? 'in' : 'out'} only once: nobody is clocked in on two records at the same time.`;
        if (acts === 'clockOut' && clocked.has('clockIn'))
          return 'A list of steps clocks the person out before it clocks them in, not after.';
        clocked.add(acts);
      }
      continue;
    }
    // The order that runs is the order that is read: a draft is made from the
    // records as the moves before it leave them.
    if (acted)
      return 'A list of steps hands over, takes back and moves records first; then it makes drafts or uses the clock.';
    if (family === 'move') {
      if (moved.has(link!))
        return 'A list of steps moves a linked record only once.';
      moved.set(link!, leadsTo);
    } else if (moved.has(link!))
      return 'A list of steps hands over or takes back before it moves the same linked record.';
  }
  return undefined;
}

/**
 * COMPANY-RULES-1: `stepListProblem` for every combination of answers a rule
 * can give. The action's own steps are always in the list; each step of a rule
 * may be left out, and what is left must be a list that can finish as well.
 */
function everyAnswerProblem(
  steps: readonly MergedStep[],
  facts: readonly ListedStepFacts[],
  ownStage: string | undefined,
): string | undefined {
  const asked = steps.flatMap((step, at) => (step.rule ? [at] : []));
  const whole = stepListProblem(facts, ownStage);
  if (whole || !asked.length) return whole;
  for (let left = 1; left < 2 ** asked.length; left += 1) {
    const list = facts.filter((_, at) => {
      const answer = asked.indexOf(at);
      return answer < 0 || !(left & (1 << answer));
    });
    const problem = list.length ? stepListProblem(list, ownStage) : undefined;
    if (problem) return problem;
  }
  return undefined;
}

/** STEPS-2 (b), (c): whether a list posts to the books or the stock. */
export const postsWhatItMakes = (
  steps: readonly MadeStep[] | undefined,
): boolean => !!steps?.some(postsItsRecord);

interface MadeStep {
  readonly madeBy?: string | undefined;
  readonly setField?: unknown;
  readonly acts?: StepActionKind | undefined;
}

/** STEPS-2: the step posts what another makes; it does not only set a field
 * of it. BILL-FIRST-1: or it says itself that it posts, or that it does not. */
export const postsItsRecord = ({
  madeBy,
  setField,
  acts,
}: MadeStep): boolean =>
  acts === undefined
    ? madeBy !== undefined && setField === undefined
    : stepPosts(acts);

/** STEPS-2: a field is set only of a record or an invoice a button makes,
 * never of a slip: its lines and its stage are the stock engine's. */
const setsMadeField = (
  revision: unknown,
  step: { readonly madeBy?: string | undefined },
  list: readonly { readonly stepId: string; readonly operationId: string }[],
): boolean => {
  const maker = list.find(({ stepId }) => stepId === step.madeBy);
  return madeTypes(revision).some(
    ({ operationId, takes }) => operationId === maker?.operationId && !takes,
  );
};

/** What a step does to a record or an invoice an earlier step made, beside
 * posting it. BILL-FIRST-1: it moves it, dates it, or makes the next one of it. */
const ON_MADE: ReadonlySet<StepActionKind | null | undefined> = new Set([
  'setField',
  'copyDay',
  'moveMade',
  'makeRecord',
]);

/** LOST-UNIT-1B: what a record type books, one named unit at a time, in a role
 * that can be lost. */
export function bookedEntityOf(
  revision: unknown,
  ownEntityId: string,
  slotId: string,
): string | undefined {
  const { operations } = revision as Pick<StepSource, 'operations'>;
  for (const { booking, lifecycle } of operations)
    if (
      lifecycle !== 'retired' &&
      record(booking) &&
      booking.records === 'losses' &&
      booking.slotId === slotId &&
      booking.ownerEntity === ownEntityId
    )
      return String(booking.resourceEntity);
  return undefined;
}

/** LOST-UNIT-2: the kinds of step that a line does on the record it belongs to:
 * one unit of several ends its own booking, and what it cost and owes stands
 * with its record. Nothing else of that record is touched from a line. */
const ON_RECORD_ABOVE: ReadonlySet<StepActionKind | null | undefined> = new Set(
  ['addLine', 'makeSlip', 'billLines', 'billTime'],
);
/** The record type a line belongs to by this link; undefined for any other. */
export const belongsTo = (
  revision: unknown,
  entityId: string,
  relationId: string | undefined,
): string | undefined =>
  (revision as { readonly relations: StepSource['relations'] }).relations.find(
    (one) =>
      one.relationId === relationId &&
      one.lifecycle !== 'retired' &&
      one.ownership === 'parentScopedChild' &&
      one.sourceEntity.targetId === entityId,
  )?.targetEntity.targetId;
/** Whether a line may do this kind of step on its record. */
export const reachesRecordAbove = (
  kind: StepActionKind | null | undefined,
): boolean => ON_RECORD_ABOVE.has(kind);

/** STEPS-2: the record type a step acts on: the linked one, the action's own,
 * or what the step it names makes. */
export function stepTargetOf(
  revision: unknown,
  ownEntityId: string,
  step: {
    readonly relationId?: string | undefined;
    readonly madeBy?: string | undefined;
    readonly operationId?: string | undefined;
  } & PressParts,
  list: readonly { readonly stepId: string; readonly operationId: string }[],
): string | undefined {
  if (step.booked !== undefined)
    return bookedEntityOf(revision, ownEntityId, step.booked);
  if (step.addLine !== undefined)
    return (
      revision as { readonly relations: StepSource['relations'] }
    ).relations.find(
      ({ relationId, ownership, targetEntity }) =>
        relationId === step.addLine!.parentRelationId &&
        ownership === 'parentScopedChild' &&
        targetEntity.targetId ===
          (step.relationId === undefined
            ? ownEntityId
            : belongsTo(revision, ownEntityId, step.relationId)),
    )?.sourceEntity.targetId;
  if (step.madeBy !== undefined) {
    const maker = list.find(({ stepId }) => stepId === step.madeBy);
    return madeTypes(revision).find(
      ({ operationId }) => operationId === maker?.operationId,
    )?.entityId;
  }
  return step.relationId === undefined
    ? ownEntityId
    : (
        revision as { readonly relations: StepSource['relations'] }
      ).relations.find((r) => r.relationId === step.relationId)?.targetEntity
        .targetId;
}

/** LOST-UNIT-1B: what the compiled step says of itself (`acts`, `makes`). */
function pressFactsOf(
  revision: MergedDesign<StepSource>,
  step: LinkedStepDefinition,
  target: string,
): Pick<CompiledLinkedStep, 'acts' | 'makes'> {
  if (stepFamily(step) !== 'action') return {};
  const kind = linkableAction(revision, step.operationId, target, step)?.kind;
  const made = step.madeBy !== undefined;
  switch (kind) {
    case 'moveMade':
    case 'copyDay':
    case 'moveGoods':
      return { acts: kind };
    // Those of today keep their bytes: one on the record, one on what is made.
    case 'makeRecord':
      return made ? { acts: kind } : {};
    case 'issueBill':
      return made ? {} : { acts: kind };
    case 'billTime': {
      const makes = madeTypes(revision).find(
        ({ operationId }) => operationId === step.operationId,
      )?.entityId;
      return { acts: kind, ...(makes ? { makes } : {}) };
    }
    case 'endLost':
    case 'collect':
    case 'moveBooked':
    case 'addLine':
    case 'takeBack':
      return { acts: kind };
    default:
      return {};
  }
}

/** The amounts of a record type that have a currency. */
const amountsOf = (revision: unknown, entityId: string): readonly string[] =>
  (
    revision as {
      readonly entities?: readonly {
        readonly entityId: string;
        readonly reportSource?: {
          readonly amounts?: readonly { readonly fieldId: string }[];
        };
      }[];
    }
  ).entities
    ?.find((entity) => entity.entityId === entityId)
    ?.reportSource?.amounts?.map(({ fieldId }) => fieldId) ?? [];

/** BILL-FIRST-1: the dates of a record type; `timed`, also those with a time,
 * which a step sets only from a day of the pressed record. */
export const dateFields = (
  revision: unknown,
  entityId: string,
  timed = false,
): readonly SettableField[] => [
  ...settableFields(revision, entityId).filter(({ kind }) => kind === 'date'),
  ...(timed
    ? (
        (revision as { readonly fields?: readonly StepFieldSource[] }).fields ??
        []
      ).flatMap((field) =>
        field.entity?.targetId === entityId &&
        field.lifecycle !== 'retired' &&
        field.fieldType?.kind === 'dateTimeFieldType'
          ? [
              {
                fieldId: field.fieldId,
                label: field.label ?? field.fieldId,
                kind: 'date' as const,
              },
            ]
          : [],
      )
    : []),
];
interface StepFieldSource {
  readonly fieldId: string;
  readonly label?: string;
  readonly lifecycle?: string;
  readonly entity?: Ref;
  readonly fieldType?: { readonly kind: string };
}
function copiedDayProblem(
  revision: MergedDesign<StepSource>,
  { setField, madeBy }: LinkedStepDefinition,
  target: string,
  ownEntityId: string,
): string | undefined {
  const { value } = setField!;
  const own = (
    revision as unknown as { readonly fields?: readonly StepFieldSource[] }
  ).fields?.find(
    ({ fieldId }) => value.kind === 'field' && fieldId === value.fieldId,
  );
  return madeBy === undefined
    ? 'A step copies a day only into a record that an earlier step of the same list makes.'
    : own?.fieldType?.kind !== 'dateFieldType' ||
        own.lifecycle === 'retired' ||
        own.entity?.targetId !== ownEntityId
      ? 'A step copies a date of the record the action is on.'
      : dateFields(revision, target, true).some(
            ({ fieldId }) => fieldId === setField!.fieldId,
          )
        ? undefined
        : 'A step copies a day into a date of the new record.';
}

/** BILL-FIRST-1: a list that moves goods by a document, or goes on with a record
 * it makes. No action takes it back: a movement and an issued bill are undone on
 * their own records, each by a document of its own. */
export const undoneOnItsRecords = (
  revision: MergedDesign<StepSource>,
  ownEntityId: string,
  steps: readonly MergedStep[],
): boolean =>
  steps.some((done) => {
    const on = stepTargetOf(revision, ownEntityId, done, steps);
    const does =
      on &&
      stepFamily(done) === 'action' &&
      linkableAction(revision, done.operationId, on, done)?.kind;
    return (
      does === 'moveGoods' ||
      does === 'moveMade' ||
      does === 'copyDay' ||
      (does === 'makeRecord' && done.madeBy !== undefined)
    );
  });

/** LOST-UNIT-1B: what is wrong with a step of its kinds, or undefined. */
function pressStepProblem(
  revision: MergedDesign<StepSource>,
  transition: StepSource['stateMachines'][number]['transitions'][number],
  step: LinkedStepDefinition,
  kind: StepActionKind | null | undefined,
  target: string,
  ownEntityId: string,
): string | undefined {
  const fields = (
    revision as unknown as {
      readonly fields?: readonly {
        readonly fieldId: string;
        readonly lifecycle?: string;
        readonly entity?: Ref;
        readonly fieldType?: { readonly kind: string };
      }[];
    }
  ).fields;
  if ((step.onDay !== undefined) !== (kind === 'endLost'))
    return 'A step that ends a booking because the booked one is lost names the date of the record that says when, and no other step does.';
  if (
    step.onDay !== undefined &&
    (!fields?.some(
      ({ fieldId, entity, fieldType, lifecycle }) =>
        fieldId === step.onDay &&
        lifecycle !== 'retired' &&
        entity?.targetId === target &&
        fieldType?.kind === 'dateFieldType',
    ) ||
      !transition.argumentFields?.some(
        ({ targetId }) => targetId === step.onDay,
      ))
  )
    return 'The day a booked one was lost is a date of the record that the action asks for.';
  if (
    step.whenNothing !== undefined &&
    kind !== 'makeSlip' &&
    kind !== 'billLines' &&
    kind !== 'billTime'
  )
    return 'Only a step that makes a slip, bills lines or drafts charges may find nothing to do.';
  if (
    step.whenNothing === undefined &&
    billsMeasured(revision, step.operationId)
  )
    return 'A step that bills what was taken or clocked goes on when there is nothing of it.';
  if (
    kind === 'takeBack' &&
    !revision.stateMachines.some(
      (machine) =>
        machine.lifecycle !== 'retired' &&
        machine.entity.targetId === target &&
        machine.transitions.some(
          (one) =>
            one.transitionId === step.undoes &&
            one.toState?.targetId === transition.fromState?.targetId &&
            one.fromState?.targetId === transition.toState?.targetId &&
            stepsOfMove(revision, one).length > 0 &&
            stepsOfMove(revision, one).every(({ undoes }) => !undoes),
        ),
    )
  )
    return 'An action takes back an action of the same record that does steps, and leads back to where that one began.';
  if (
    kind === 'takeBack' &&
    revision.stateMachines.some(({ transitions }) =>
      transitions.some(
        (one) =>
          one.transitionId === step.undoes &&
          undoneOnItsRecords(revision, ownEntityId, stepsOfMove(revision, one)),
      ),
    )
  )
    return 'An action does not take back one that moves goods by a document or goes on with a record it makes. Undo it on those records: void the bill, then send the goods back.';
  if (
    step.addLine &&
    !step.addLine.currency &&
    amountsOf(revision, target).some(
      (fieldId) => step.addLine!.values[fieldId]?.kind === 'bookedField',
    )
  )
    return 'A line charged at a price of the booked one says which currency that price is in.';
  if (kind === 'copyDay')
    return copiedDayProblem(revision, step, target, ownEntityId);
  if (kind === 'moveMade') {
    const move = linkableMove(revision, step.operationId, target);
    return move
      ? (move.problem ?? undefined)
      : 'A step moves what an earlier step made by a move of its own that a person confirms.';
  }
  if (kind === 'moveBooked') {
    const move = linkableMove(revision, step.operationId, target);
    if (!move)
      return 'A step moves the booked one by a move of its own that a person confirms.';
    if (move.problem) return move.problem;
    if (move.needsApproval)
      return 'A step cannot move the booked one by a move that needs an approval.';
  }
  return undefined;
}

/** What each declared step may say by itself, before its operation is known. */
function declaredStepRule(steps: readonly MergedStep[]): string | undefined {
  for (const step of steps) {
    const family = stepFamily(step);
    if (family !== 'action' && step.relationId === undefined)
      return 'A linked step follows a single stored link on the moved record type.';
    if (step.whenRefused !== undefined && family !== 'move')
      return 'Only a move of a linked record may stay undone when it is refused.';
    if (step.setField !== undefined && family !== 'action')
      return 'Only a step that edits a record sets a field.';
    if (
      PRESS_PARTS.some((part) => step[part] !== undefined) &&
      (family !== 'action' ||
        (step.relationId !== undefined &&
          PRESS_PARTS.some(
            (part) =>
              part !== 'addLine' &&
              part !== 'whenNothing' &&
              step[part] !== undefined,
          )) ||
        step.madeBy !== undefined)
    )
      return 'Only a step on the record itself, or on the one it has booked, says that one, a day, a line or an action to take back.';
    if (step.undoes !== undefined && steps.length > 1)
      return 'An action that takes back what another action did does nothing else.';
    if (
      step.madeBy !== undefined &&
      (family !== 'action' || step.relationId !== undefined)
    )
      return 'Only a step that posts what an earlier step made, or sets a field of it, names that step, and it follows no link.';
  }
  return undefined;
}

/**
 * Every active move's compiled steps, derived from the stored definition
 * (definition-level rules 1, 2, 4, 6, 7 of note §2). The storage-level rules
 * (3 company, 5 ownership trees) are the compiler's
 * (`linkedStepStorageProblem`), because only the storage plan knows which
 * record types are company-owned and which links own a child. The compiler
 * emits exactly these and release admission compares the catalog with them
 * both ways, so catalog bytes can neither drop nor widen a step.
 */
export function compiledLinkedSteps(revision: MergedDesign<StepSource>): {
  readonly moves: ReadonlyMap<string, readonly CompiledLinkedStep[]>;
  /** Per step, by its move: the types it joins, for the storage rules. */
  readonly endpoints: readonly (readonly [string, LinkedStepEndpoint])[];
  readonly problem: LinkedStepProblem;
} {
  const moves = new Map<string, readonly CompiledLinkedStep[]>();
  const endpoints: (readonly [string, LinkedStepEndpoint])[] = [];
  let problem: LinkedStepProblem = null;
  const refuse = (subject: string, rule: string) => {
    problem ??= { subject, rule };
  };
  const steps = new Set<string>();
  const pairs = new Set<string>();
  for (const machine of revision.stateMachines) {
    if (machine.lifecycle === 'retired') continue;
    for (const transition of machine.transitions) {
      const declared = stepsOfMove(revision, transition);
      if (!declared.length) continue;
      const subject = transition.transitionId;
      const listRule =
        declaredStepRule(declared) ??
        everyAnswerProblem(
          declared,
          declared.map((step): ListedStepFacts => {
            const family = stepFamily(step);
            const on = stepTargetOf(
              revision,
              machine.entity.targetId,
              step,
              declared,
            );
            const act =
              family === 'action' && on
                ? linkableAction(revision, step.operationId, on, step)
                : null;
            return {
              link: step.relationId,
              operation: step.operationId,
              family,
              acts: act?.kind,
              stateIds: act?.stateIds,
              leadsTo:
                (family === 'move' || act?.kind === 'moveMade') && on
                  ? linkableMove(revision, step.operationId, on)?.toStateId
                  : undefined,
              field: step.setField?.fieldId,
              stepId: step.stepId,
              madeBy: step.madeBy,
              needsApproval:
                family === 'move' && on
                  ? linkableMove(revision, step.operationId, on)?.needsApproval
                  : undefined,
            };
          }),
          transition.toState?.targetId,
        );
      if (listRule) {
        refuse(subject, listRule);
        continue;
      }
      // ONE-DOOR-1 (b): an approval covers the record and the step. Values the
      // asker enters are a third thing to approve: still refused with a step.
      if (
        transition.approval !== undefined &&
        (transition.argumentFields !== undefined ||
          (record(transition.approval) &&
            transition.approval.argumentFields !== undefined))
      ) {
        refuse(
          subject,
          'A move that needs an approval and asks for values cannot also do a linked step yet.',
        );
        continue;
      }
      // LOST-UNIT-1B: what they do is worked out at the press and read there.
      if (
        transition.approval !== undefined &&
        declared.some((step) => step.undoes || step.onDay || step.booked)
      ) {
        refuse(
          subject,
          'An action that says a booked one is lost, or takes that back, cannot need an approval yet.',
        );
        continue;
      }
      // BILL-FIRST-1: what these do is worked out at the press as well.
      if (
        transition.approval !== undefined &&
        declared.some(
          (step) =>
            step.setField?.value.kind === 'field' ||
            (step.madeBy !== undefined &&
              ['moveMade', 'makeRecord'].includes(
                String(
                  linkableAction(
                    revision,
                    step.operationId,
                    stepTargetOf(
                      revision,
                      machine.entity.targetId,
                      step,
                      declared,
                    ) ?? '',
                    step,
                  )?.kind,
                ),
              )),
        )
      ) {
        refuse(
          subject,
          'An action that goes on with the records it makes cannot need an approval yet.',
        );
        continue;
      }
      // STEPS-2 (a): an approval is bound to the record as it is; a field the
      // list sets on that very record would end it before the action runs.
      if (
        transition.approval !== undefined &&
        declared.some(
          (step) => step.setField && !step.relationId && !step.madeBy,
        )
      ) {
        refuse(
          subject,
          'An action that needs an approval cannot also set a field of its own record: the approval covers the record as it is. Set the field on the action that comes before.',
        );
        continue;
      }
      const moveOps = revision.operations.filter(
        (op) =>
          op.lifecycle !== 'retired' &&
          op.effect.kind === 'transitionStateEffect' &&
          op.effect.transition?.targetId === transition.transitionId,
      );
      if (
        moveOps.length !== 1 ||
        moveOps[0]!.confirmation !== 'humanRequired'
      ) {
        refuse(
          subject,
          'A linked step rides one active move that a person confirms.',
        );
        continue;
      }
      const operationId = moveOps[0]!.operationId;
      const compiled: CompiledLinkedStep[] = [];
      for (const step of declared) {
        if (steps.has(step.stepId)) {
          refuse(step.stepId, 'A linked step is declared once.');
          continue;
        }
        steps.add(step.stepId);
        const source = machine.entity.targetId;
        const family = stepFamily(step);
        const own = family === 'action' && step.relationId === undefined;
        const made = step.madeBy !== undefined;
        const apart = step.booked !== undefined || step.addLine !== undefined;
        const above = belongsTo(revision, source, step.relationId);
        const relation = revision.relations.find(
          (r) => r.relationId === step.relationId && r.lifecycle !== 'retired',
        );
        if (
          !own &&
          (!relation ||
            relation.sourceEntity.targetId !== source ||
            (relation.ownership !== 'reference' && !above) ||
            (!above && PRESS_PARTS.some((part) => step[part] !== undefined)))
        ) {
          refuse(
            step.stepId,
            'A linked step follows a single stored link on the moved record type.',
          );
          continue;
        }
        const target =
          made || apart
            ? stepTargetOf(revision, source, step, declared)
            : own
              ? source
              : relation!.targetEntity.targetId;
        if (target === undefined) {
          refuse(
            step.stepId,
            'A step posts what an earlier step of the same list makes.',
          );
          continue;
        }
        const operation = revision.operations.find(
          (op) => op.operationId === step.operationId,
        );
        if (step.keeps && family !== 'move') {
          refuse(
            step.stepId,
            'Only a step that moves the linked record says whether this one still has it.',
          );
          continue;
        }
        if (family === 'action') {
          const act = linkableAction(revision, step.operationId, target, step);
          const rule =
            (above && (!reachesRecordAbove(act?.kind) || step.rule)
              ? 'On the record it belongs to, a line only adds a line, makes a slip, bills lines or generates charges.'
              : undefined) ??
            pressStepProblem(
              revision,
              transition,
              step,
              act?.kind,
              target,
              source,
            ) ??
            (made &&
            act?.kind === 'moveGoods' &&
            !goodsSourceOf(
              {
                ...(revision as unknown as GoodsDesign),
                sourceOf: linkSource(revision.relations),
              },
              declared,
              step,
            )
              ? 'A step moves the goods of a new record only when their item and place were copied, button by button, from the lines of the record the action is on, or of one it links to.'
              : undefined) ??
            (stepPosts(act?.kind) !== made &&
            act?.kind !== 'moveGoods' &&
            act?.kind !== 'issueBill' &&
            !(
              made &&
              ON_MADE.has(act?.kind) &&
              setsMadeField(revision, step, declared)
            )
              ? made
                ? 'A step posts the slip or the invoice that the step it names makes, with that record’s own action.'
                : 'A step takes a slip or issues an invoice only when an earlier step of the same list makes it.'
              : !act
                ? 'A step makes a slip, a record or an invoice draft with a button of the record, sets a field, or clocks the person in or out.'
                : act.kind === 'copyDay'
                  ? // Asked above, with the field it is copied from.
                    null
                  : act.kind === 'setField'
                    ? step.setField
                      ? stepFieldProblem(
                          settableFields(revision, target),
                          step.setField,
                        )
                      : 'A step that edits a record names the field and its value.'
                    : step.setField
                      ? 'Only a step that edits a record sets a field.'
                      : act.problem);
          if (rule) {
            refuse(step.stepId, rule);
            continue;
          }
        }
        if (above && family !== 'action') {
          refuse(
            step.stepId,
            'A linked step follows a single stored link on the moved record type.',
          );
          continue;
        }
        if (family === 'move') {
          // LINKED-STEP-MOVE M1-M4: a move a person confirms on the linked type.
          const move = linkableMove(revision, step.operationId, target);
          if (!move || move.problem) {
            refuse(
              step.stepId,
              move?.problem ??
                'A linked step does a move a person confirms on the linked record type.',
            );
            continue;
          }
        }
        const booking =
          family !== 'booking' || !operation
            ? null
            : linkableBooking(operation);
        if (
          family === 'booking' &&
          (!booking || booking.ownerEntity !== target)
        ) {
          refuse(
            step.stepId,
            operation &&
              record(operation.booking) &&
              operation.booking.kind === 'class'
              ? 'A linked step cannot hand over or return a class booking.'
              : 'A linked step does Hand over or Return on a unit or pool booking of the linked record type.',
          );
          continue;
        }
        if (target === source && !own) {
          refuse(step.stepId, 'A linked step names another record type.');
          continue;
        }
        if (pairs.has(`${target}\u0000${source}`)) {
          refuse(step.stepId, 'Two record types cannot step into each other.');
          continue;
        }
        if (!own) pairs.add(`${source}\u0000${target}`);
        // LOST-UNIT-1B: it names no link; the booking says which one it is.
        const facts =
          !step.setField && family === 'action'
            ? issuedFacts(revision, step.operationId)
            : null;
        const { needsDate, ...tells } = facts ?? { needsDate: false };
        void needsDate;
        compiled.push({
          operationId: step.operationId,
          ...(own ? {} : { relationId: step.relationId! }),
          stepId: step.stepId,
          targetEntityId: target,
          time: 'confirmation',
          whenLinkEmpty: 'stop',
          ...(step.operationKind ? { operationKind: step.operationKind } : {}),
          ...(step.whenRefused ? { whenRefused: step.whenRefused } : {}),
          ...(step.keeps ? { keeps: true as const } : {}),
          ...(step.setField ? { setField: step.setField } : {}),
          ...(step.madeBy ? { madeBy: step.madeBy } : {}),
          ...pressPartsOf(step),
          ...pressFactsOf(revision, step, target),
          ...(facts ? { tells: tells as IssuedFacts } : {}),
          ...(step.rule ? { rule: step.rule } : {}),
        });
        // It follows no link and joins no two records: nothing to admit.
        if (made) continue;
        endpoints.push([
          operationId,
          {
            sourceEntityId: source,
            targetEntityId: target,
            // A move step books nothing: its "resource" tree is B's own.
            resourceEntityId: booking ? booking.resourceEntity : target,
            ...(own ? {} : { relationId: step.relationId! }),
            ...(above ? { above: true as const } : {}),
            argumentFieldIds: (transition.argumentFields ?? []).map(
              (field) => field.targetId,
            ),
            ...(step.operationKind
              ? { operationKind: step.operationKind }
              : {}),
            stepOperationId: step.operationId,
            transitionId: transition.transitionId,
          },
        ]);
      }
      moves.set(operationId, compiled);
    }
  }
  return { moves, endpoints, problem };
}

/** BOOKING-EDGES-1: what still holds a record, in words: named only where the person may read. */
export function stillHeldBy(
  /** Each holder's type and title, or null where it may not be named. */
  holders: readonly (string | null)[],
): string {
  const named = holders.filter((name): name is string => name !== null);
  const others = holders.length - named.length;
  const parts = [
    ...named.slice(0, 3),
    ...(others || named.length > 3
      ? [named.length ? 'another record' : 'another record you cannot see']
      : []),
  ];
  const many = parts.length > 1;
  return `${parts.join(' and ')} still ${many ? 'hold' : 'holds'} it`;
}
