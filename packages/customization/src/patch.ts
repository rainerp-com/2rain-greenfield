import { receiptComparisonSchema } from '../../canonical-model/src/receipt-comparison.js';
import { NOTICE_WORDS } from '../../canonical-model/src/notice-source.js';
import { MOST_DAYS_BACK } from '../../canonical-model/src/engine-sources.js';
import { BroughtButtonSchema } from '../../canonical-model/src/popup-actions.js';
import { OpenedRecordDefinition } from '../../canonical-model/src/opened-record-schema.js';
import { LIST_FILE_DATES } from '../../canonical-model/src/list-file.js';
import { FileLayoutSchema } from '../../canonical-model/src/file-layout.js';
import {
  canonicalId,
  label,
  addRecordType,
  addField,
  addLink,
  CustomLineFieldSchema,
  lineTableKey,
  lineTableKeyProblem,
} from '../../canonical-model/src/record-members.js';
export {
  CUSTOM_FIELD_TYPES,
  type CustomFieldType,
  type CustomField,
  STORED_MONEY_CURRENCIES,
  FIXED_MONEY_CURRENCIES,
  CustomFieldSchema,
} from '../../canonical-model/src/record-members.js';

import { unsupported } from './apply/shared.js';
import {
  postingChoiceSchema,
  postingShape,
  postingPin,
  type targetPostingShape,
} from './open-item-posting.js';
import { TemplateBindingPatchSchema } from './record-template-binding.js';
import { BillingPlanSchema } from '../../canonical-model/src/billing.js';
import {
  isTaxKind,
  PRINTED_TAX_LIMIT_MAXIMUM,
  TAX_CODE_PATTERN,
  TAX_KIND_LIMIT,
} from '../../canonical-model/src/document-tax.js';
import {
  StepFieldValue,
  StepLine,
} from '../../canonical-model/src/linked-step.js';
import { MAXIMUM_VIEW_TOTALS } from '../../canonical-model/src/list-conditions.js';
import { MAXIMUM_LINKED_VALUES } from '../../canonical-model/src/linked-view-filter.js';
import { MAXIMUM_LIFECYCLE_STATES } from '../../canonical-model/src/line-rows.js';
import { MapViewRevisionSchema } from './map-revision.js';
import { AddReportRevisionSchema } from './report-revision.js';
import { AddMeasureRevisionSchema } from './measure-revision.js';
import {
  EngineActionTarget,
  PopupRevisionSchema,
} from '../../canonical-model/src/popup-actions.js';
import { PresentationRevisionPatchSchema } from './presentation-revision.js';
import { BoardViewRevisionSchema } from './board-revision.js';
import { CalendarViewRevisionSchema } from './calendar-revision.js';
import { CalendarResourceRowsRevisionSchema } from './resource-rows-revision.js';
import { TimelineViewRevisionSchema } from './timeline-view-revision.js';
import { BookingSetPatch } from './booking-set.js';
import { MenuPatch } from './change-kinds/declare-menu.js';
import { LiveChangePatch } from './change-kinds/declare-live-change.js';
import { RecordTreePatch } from './change-kinds/declare-record-tree.js';
import { OddRulePatch } from './change-kinds/declare-odd-rule.js';
import { ExpectedNeedPatch } from './change-kinds/declare-expected-need.js';
import { RecordCopyPatch } from './change-kinds/declare-record-copy.js';
import { TakenLimitPatch } from './change-kinds/declare-taken-limit.js';
import { NewBesidePatch } from './change-kinds/declare-new-beside.js';
import { MenuCountPatch } from './change-kinds/declare-menu-count.js';
import { ReadySetPatch } from './change-kinds/declare-ready-set.js';
import { EnginePartPatch } from './change-kinds/declare-engine-part.js';
import { ReadyBeforePatch } from './change-kinds/declare-ready-before.js';
import { MatchingPatch } from './change-kinds/declare-matching.js';
import { RowRulePatch } from './change-kinds/declare-row-rule.js';
import { LoadLimitsPatch } from './change-kinds/declare-load-limits.js';
import { PlacePlanPatch } from './change-kinds/declare-place-plan.js';
import { FarDatesPatch } from './change-kinds/declare-far-dates.js';
import { CompanyLookPatch } from './change-kinds/declare-company-look.js';
import { OwnCompanyBillsPatch } from './change-kinds/declare-own-company-bills.js';
import { ClockAsksPatch } from './change-kinds/declare-clock-asks.js';
import { CostLinesPatch } from './change-kinds/declare-cost-lines.js';
import { ClockStartPatch } from './change-kinds/declare-clock-start.js';
import { DueTermsPatch } from './change-kinds/declare-due-terms.js';
import { FollowerPatch } from './change-kinds/declare-follower.js';
import { ResultMarkPatch } from './change-kinds/declare-result-mark.js';
import { JournalTaxPatch } from './change-kinds/declare-journal-tax.js';
import { BudgetPatch } from './change-kinds/declare-budget.js';
import { OrderedCostPatch } from './change-kinds/declare-ordered-cost.js';
import { FirstPagePatch } from './change-kinds/declare-first-page.js';
import { OutsideFormPatch } from './change-kinds/declare-outside-form.js';
import { ErasingPatch } from './change-kinds/declare-erasing.js';
import { OutsidePagePatch } from './change-kinds/declare-outside-page.js';
import { OutsideViewPatch } from './change-kinds/declare-outside-view.js';
import { StepDeadlinePatch } from './change-kinds/declare-step-deadline.js';
import { HeldMoneyPatch } from './change-kinds/declare-held-money.js';
import { ChangeHistoryPatch } from './change-kinds/declare-change-history.js';
import { FileImportPatch } from './change-kinds/declare-file-import.js';
import { OtherNamesPatch } from './change-kinds/declare-other-names.js';
import { PartnerCodesPatch } from './change-kinds/declare-partner-codes.js';
import { RecordCodesPatch } from './change-kinds/declare-record-codes.js';
import { BuyingOrdersPatch } from './change-kinds/declare-buying-orders.js';
import { CostPlanPatch } from './change-kinds/declare-cost-plan.js';
import { MadePlanPatch } from './change-kinds/declare-made-plan.js';
import { NumberingPatch } from './change-kinds/declare-numbering.js';
import { DayClockPatch, TimeCorrectionsPatch } from './clock-patches.js';
import { ClockStagesPatch } from './change-kinds/declare-clock-stages.js';
import { PreparedBillsPatch } from './change-kinds/declare-prepared-bills.js';
import { NoBillYetPatch } from './change-kinds/declare-no-bill-yet.js';
import { MonthlyBooksPatch } from './change-kinds/declare-monthly-books.js';
import { StartingValuePatch } from './change-kinds/declare-starting-value.js';
import { KeptWhilePatch } from './change-kinds/declare-kept-while.js';
import { KeptLinksPatch } from './change-kinds/declare-kept-links.js';
import { LinkLaterPatch } from './change-kinds/declare-link-later.js';
import { DocumentEmailPatch } from './change-kinds/declare-document-email.js';
import { WorkPlanPatch } from './work-plan-revision.js';
import { MeterReadingPatch } from './change-kinds/add-meter-reading.js';
import { DuePatch } from './change-kinds/declare-due.js';
import { StockCostsPatch } from './change-kinds/declare-stock-costs.js';
import { LabourCostPatch } from './change-kinds/declare-labour-cost.js';
import { RoleReadsPatch } from './change-kinds/declare-role-reads.js';
import { PermissionByNamePatch } from './change-kinds/declare-permission-by-name.js';
import { LayoutRevisionSchema } from './layout-revision.js';
import { AddDerivedValueSchema } from './derived-value.js';
import {
  COMPANY_ACCESS_INDEX,
  DATE_TIME_PATCH_VERSION,
  DateTimeZoneSourceSchema,
  CalculatedDisplayFieldDefinitionSchema,
  ConditionSchema,
  FormulaValidationRuleDefinitionSchema,
  canonicalize,
  OperationRoleKeySchema,
  ApprovalAmountSchema,
  ApprovalInOrderSchema,
  ApprovalApproverSchema,
  ApprovalLinesSchema,
  ApprovalStepSchema,
  type CalculatedDisplayField,
  type FormulaValidationRule,
} from '@north-star/canonical-model';
import { postingRuleLegSchema } from '../../canonical-model/src/posting-rule-schema.js';
import { z } from 'zod';
import { CHANGE_KINDS, changeKindNames } from './change-kinds/index.js';
import {
  ResourceBlockPatch,
  ResourceEligibilityPatch,
} from './booking-rules.js';
import { BookingClassPatch } from './booking-class.js';
import {
  BookableResourcePatch,
  BookingSlotPatch,
  BookingSlotTasksPatch,
} from './booking-slot.js';
import { BookingStatesPatch } from './booking-states.js';
import {
  CustomerLinkDefinitionSchema,
  DocumentTemplateRevisionSchema,
} from '../../canonical-model/src/document-template-schema.js';
import {
  DeclareOpenItemApplicationSchema,
  DeclareOpenItemCarryInSchema,
  DeclareOpenItemSchema,
} from './open-item-role.js';
import { BindRatePlanSchema, recordBindingIds } from './billing-binding.js';
import { DeclareLineStockSchema, recordLineStockIds } from './line-stock.js';
import { DeclareLineFillSchema, recordLineFillIds } from './line-fill.js';
import { DeclareStructureSchema } from './structure.js';
import { DeclareItemFlowSchema } from './item-flow.js';
import { TimeClockRulesPatch, TimeEntriesPatch } from './time-clock.js';
import { WorkLogPatch } from './work-log.js';
import { TickedRowsTarget } from '../../canonical-model/src/tick-actions.js';
import { GuardMovePatch, SignedMoveMember } from './guard-move.js';
import {
  asksFactElsewhere,
  RECORD_FACT_ELSEWHERE,
} from './record-fact-draft.js';
import {
  DeclareDocumentGenerationSchema,
  recordGenerationIds,
} from './document-generation.js';
import {
  DocumentCategoryDefinitionSchema,
  DocumentFilesFieldDefinitionSchema,
  DocumentSignatureFieldDefinitionSchema,
  ConsentLocaleSchema,
  ConsentRevisionSchema,
  ConsentTextSchema,
  ConsentTitleSchema,
  RoleChoicesSchema,
  SurfaceListSchema,
  WorkflowDefinitionSchema,
  WorkflowTakenOffSchema,
} from '../../canonical-model/src/schemas.js';
import { LogicBlockDefinitionSchema } from '../../canonical-model/src/logic-block.js';
import { changeMemberTitle } from './change-member.js';
import {
  RecordTypeReuseListSchema,
  ReuseReportListSchema,
} from './record-type-reuse-schema.js';
import { withoutReturning } from './returning.js';

/**
 * The typed semantic patch a tenant customization is made of (ADR-0013). Every
 * channel -- the command line, the Customize screen and the model -- emits one
 * typed change. A request outside the supported kinds is a typed
 * `unsupported` result naming the missing capability, never partial output.
 *
 * Targets are canonical ids, never labels, so re-applying a recorded patch to
 * the base it was authored against is deterministic interpretation.
 */
export const MAXIMUM_LIFECYCLE_TRANSITIONS = 24;

export const CUSTOMIZATION_PATCH_VERSION =
  'northstar.customization-patch/v1' as const;

const addChoice = z.strictObject({
  kind: z.literal('addChoice'),
  enumField: canonicalId,
  option: label,
});

const declareLifecycle = z.strictObject({
  kind: z.literal('declareLifecycle'),
  // The engine alone can make the terminal stock move.
  receiveStock: z
    .strictObject({
      lines: canonicalId,
      effectiveAt: canonicalId,
      quantity: canonicalId,
      unit: canonicalId,
      item: canonicalId,
      location: canonicalId,
      costObject: canonicalId,
      unitCost: canonicalId.optional(),
      currency: canonicalId.optional(),
      /** LOT-SERIAL-2: the line's text field for a lot or serial number. */
      trackingNumber: canonicalId.optional(),
      /** MAKE-STOCK-1: the goods were made on the record `costObject` names,
       * and take their cost from it: its link to what it makes, and how many. */
      gathers: z
        .strictObject({
          item: canonicalId,
          quantity: canonicalId,
          /** The document's own number: for how many the cost so far was. */
          usedFor: canonicalId,
          /** The "Add cost to stock" whose right a finish asks for too. */
          addCost: canonicalId,
        })
        .optional(),
      /** INVENTORY-FOR-CUSTOM-APPS-1: the clerk enters quantity, unit and
       * price per that unit here; quantity, unit and unitCost above become
       * the stock figures only the conversion writes. */
      enteredUnits: z
        .strictObject({
          quantity: canonicalId,
          unit: canonicalId,
          unitCost: canonicalId.optional(),
        })
        .optional(),
    })
    .refine(
      (roles) =>
        (roles.unitCost === undefined) === (roles.currency === undefined),
    )
    .refine(
      (roles) =>
        roles.gathers === undefined ||
        (roles.unitCost === undefined && roles.enteredUnits === undefined),
    )
    .refine(
      (roles) =>
        roles.enteredUnits === undefined ||
        (roles.enteredUnits.unitCost === undefined) ===
          (roles.unitCost === undefined),
    )
    .optional(),
  // SUPPLIER-CREDIT-1: goods go back out of an arrival, or come in again out of
  // such a return. Only the stock engine can make that last move.
  sendStockBack: z
    .strictObject({
      direction: z.enum(['out', 'in']),
      /** The arrival's Receive stock (out), or the return's Send back (in). */
      operation: canonicalId,
      /** The document's own link to that arrival or return. */
      document: canonicalId,
      lines: canonicalId,
      originalLine: canonicalId,
      quantity: canonicalId,
      effectiveAt: canonicalId,
    })
    .optional(),
  // One counted line table per header, selected by its required source link.
  // A cap refers to the record types that count the same source line.
  progress: z
    .strictObject({
      sourceLink: canonicalId,
      referenceMatch: z
        .strictObject({
          headerRelation: canonicalId,
          sourceReference: canonicalId,
          targetReference: canonicalId,
        })
        .optional(),
      quantity: canonicalId,
      unit: canonicalId,
      apply: label,
      undo: label,
      cap: z.discriminatedUnion('kind', [
        z.strictObject({
          kind: z.literal('stored'),
          quantity: canonicalId,
          unit: canonicalId,
        }),
        z.strictObject({
          kind: z.literal('net'),
          from: canonicalId,
          minus: canonicalId.optional(),
        }),
        z.strictObject({ kind: z.literal('reduce'), of: canonicalId }),
        // Goods that come in again count as the first time did.
        z.strictObject({ kind: z.literal('again'), of: canonicalId }),
      ]),
    })
    .optional(),
  entity: canonicalId,
  initial: label,
  states: z
    .array(
      z.strictObject({
        label,
        role: z
          .enum(['success', 'attention', 'blocked', 'inProgress'])
          .optional(),
        // BOOKED-STAGES-1: records cannot be edited in this state.
        locked: z.literal(true).optional(),
      }),
    )
    .min(2)
    // LINE-ROWS-1 (G6; owner ruling 2026-11-28): up to twelve states. A
    // twelve-state process needs more than twelve moves, so 24.
    .max(MAXIMUM_LIFECYCLE_STATES),
  transitions: z
    .array(
      z.strictObject({
        label,
        from: label,
        to: label,
        // MOVE-KIND-1: the owner says the move cancels the record.
        cancels: z.literal(true).optional(),
      }),
    )
    .min(1)
    .max(MAXIMUM_LIFECYCLE_TRANSITIONS),
});

/** HOLD-EDIT-1: what one move does to the stock a record holds. */
export const LINE_STOCK_MOVE_ROLES = ['holds', 'releases', 'leaves'] as const;
export type LineStockMoveRole = (typeof LINE_STOCK_MOVE_ROLES)[number];

/**
 * LINE-ROWS-1 (G6; owner ruling 2026-11-28): a declared lifecycle grows
 * add-only after publish. New states append after the existing ones and new
 * actions join existing or new states; nothing existing is renamed, removed,
 * reordered or re-pointed, and the initial state stays. At most twelve
 * states in all.
 */
const extendLifecycle = z
  .strictObject({
    kind: z.literal('extendLifecycle'),
    entity: canonicalId,
    states: z
      .array(
        z.strictObject({
          label,
          role: z
            .enum(['success', 'attention', 'blocked', 'inProgress'])
            .optional(),
        }),
      )
      .max(MAXIMUM_LIFECYCLE_STATES - 2),
    transitions: z
      .array(
        z.strictObject({
          label,
          from: label,
          to: label,
          cancels: z.literal(true).optional(),
          /** LOST-UNIT-1B: fields of the record the person fills in for it. */
          asks: z.array(canonicalId).min(1).max(8).optional(),
          /** CHANGE-ACT: of these, what has to be filled in. */
          mustFill: z.array(canonicalId).min(1).max(8).optional(),
          /** LOST-UNIT-1B: the right it asks, one the record type has already;
           * absent, it gets one of its own, as every action does. */
          right: canonicalId.optional(),
        }),
      )
      .max(MAXIMUM_LIFECYCLE_TRANSITIONS),
    /**
     * MOVE-KIND-1: say (or take back, `cancels: false`) that an existing
     * action, by its label, cancels the record. The only change an
     * extension makes to an existing action.
     */
    meanings: z
      .array(z.strictObject({ action: label, cancels: z.boolean() }))
      .min(1)
      .max(MAXIMUM_LIFECYCLE_TRANSITIONS)
      .optional(),
    /**
     * CHANGE-ACT: all that an existing action, by its label, asks for from
     * today: fields and links of its record, and which of them have to be
     * filled in. What is not named is asked for no more; what was filled in
     * stays on the records.
     */
    asking: z
      .array(
        z.strictObject({
          action: label,
          asks: z.array(canonicalId).max(8),
          mustFill: z.array(canonicalId).min(1).max(8).optional(),
        }),
      )
      .min(1)
      .max(MAXIMUM_LIFECYCLE_TRANSITIONS)
      .optional(),
    /**
     * HOLD-EDIT-1: change how the record's existing "Lines take stock"
     * setting (`lines`, the lines table's parent relation) takes and holds
     * stock, move by move: each named action (an existing one or one this
     * change adds, by label) now holds, releases or leaves the stock as it
     * is. `takeIn` replaces the steps where Take works (state labels);
     * `beforeApproval` replaces the take steps and hold moves allowed before
     * the approval (labels). Whatever is not named keeps what it does now.
     */
    stock: z
      .strictObject({
        lines: canonicalId,
        moves: z
          .array(
            z.strictObject({
              action: label,
              does: z.enum(LINE_STOCK_MOVE_ROLES),
            }),
          )
          .min(1)
          .max(MAXIMUM_LIFECYCLE_TRANSITIONS)
          .optional(),
        takeIn: z.array(label).min(1).max(MAXIMUM_LIFECYCLE_STATES).optional(),
        beforeApproval: z
          .strictObject({
            take: z.array(label).max(MAXIMUM_LIFECYCLE_STATES).optional(),
            hold: z.array(label).max(MAXIMUM_LIFECYCLE_TRANSITIONS).optional(),
          })
          .optional(),
        /**
         * WAITING-STOCK-1: the step (its label) from which the lines wait for
         * stock nobody ordered for them; null takes it back, so that they wait
         * only where a move holds.
         */
        waitsFrom: label.nullable().optional(),
        /**
         * LINES-FOLLOW-1: what happens when a line changes after its stock was
         * held or taken. All three answers at once; three times no takes the
         * choice off.
         */
        linesFollow: z
          .strictObject({
            held: z.boolean(),
            putBack: z.boolean(),
            help: z.boolean(),
          })
          .optional(),
        /**
         * LINES-FOLLOW-1: a line may be written in words alone, and a person
         * chooses its item later. Said once; it is not taken back.
         */
        itemLater: z.literal(true).optional(),
        /**
         * SETS-1: these lines are also made by another lines table of the same
         * record: `thing` is the link there to a parts list, or to an item,
         * and `quantity` how many. The link back and "how many for one" are
         * added with it. null takes the choice off.
         */
        sets: z
          .strictObject({
            thing: canonicalId,
            quantity: canonicalId,
            // What the line is sold for, for a report of its margin.
            amount: canonicalId.optional(),
          })
          .nullable()
          .optional(),
      })
      .refine(
        (value) =>
          value.moves !== undefined ||
          value.takeIn !== undefined ||
          value.beforeApproval !== undefined ||
          value.waitsFrom !== undefined ||
          value.linesFollow !== undefined ||
          value.itemLater !== undefined ||
          value.sets !== undefined,
        { message: 'a stock change names moves, take steps or both' },
      )
      .optional(),
    /**
     * GREEN-TAG-1: further stages (labels) in which the record and its lines
     * can be edited, beside its first stage. A repair is planned while its
     * unit is already in.
     */
    editableIn: z
      .array(label)
      .min(1)
      .max(MAXIMUM_LIFECYCLE_STATES - 1)
      .optional(),
  })
  .refine(
    (value) =>
      value.states.length +
        value.transitions.length +
        (value.meanings?.length ?? 0) +
        (value.asking?.length ?? 0) +
        (value.stock ? 1 : 0) +
        (value.editableIn ? 1 : 0) >
      0,
    {
      message:
        'an extension adds at least one state or action, says what an action means or asks for, says where the record can be edited, or changes how stock is held',
    },
  );

/**
 * X30-APPROVAL-BLOCK (X11): put the approval block on, or take it off
 * (`required: false`): one lifecycle `action` of a record type, or the record
 * type's edits (`changes: true`) while its lifecycle (or its header's, for a
 * line table) is in one of `whileIn`. The requester may not decide unless
 * requesterMayDecide is true. First-party record types are included.
 */
const requireApproval = z
  .strictObject({
    kind: z.literal('requireApproval'),
    entity: canonicalId,
    action: label.optional(),
    argumentFields: z.array(canonicalId).min(1).max(32).optional(),
    changes: z.literal(true).optional(),
    whileIn: z.array(label).min(1).max(12).optional(),
    requesterMayDecide: z.boolean().optional(),
    // OWNER-APPROVER-1: the approver the owner names (a staff role of this
    // application). Given on an approval that already exists, it changes who
    // approves and nothing else.
    approver: ApprovalApproverSchema.optional(),
    // APPROVE-BY-AMOUNT-1: what the record adds up to, and who approves from
    // which amount, in this order. On an approval that exists, it replaces who
    // approves.
    amount: ApprovalAmountSchema.optional(),
    steps: z.array(ApprovalStepSchema).min(1).max(3).optional(),
    // BILL-CONTROL-1: asked while a line is over a limit, and who lets it
    // through. Alone, or before the steps by amount.
    lines: ApprovalLinesSchema.optional(),
    // APPROVAL-STEPS-1: up to five steps, each asked by any condition of the
    // record, one after the other or some at the same time. In the place of
    // everything else that says who approves.
    inOrder: ApprovalInOrderSchema.optional(),
    required: z.boolean().optional(),
  })
  .refine(
    (patch) =>
      !patch.inOrder ||
      (patch.action !== undefined &&
        patch.required !== false &&
        !patch.steps &&
        !patch.lines &&
        !patch.approver &&
        !patch.argumentFields &&
        patch.requesterMayDecide !== true),
    {
      message:
        'an approval in steps is put on one action, says who approves and from which amount in its steps only, and the person who asks does not decide',
    },
  )
  .refine(
    (patch) => (patch.amount === undefined) === (patch.steps === undefined),
    {
      message: 'an approval by amount names the amount and who approves',
    },
  )
  .refine(
    (patch) =>
      (!patch.steps && !patch.lines) ||
      (patch.action !== undefined &&
        patch.required !== false &&
        !patch.approver &&
        !patch.argumentFields &&
        patch.requesterMayDecide !== true),
    {
      message:
        'an approval by amount or by its lines is put on one action, names who approves in its steps only, and the person who asks does not decide',
    },
  )
  .refine((patch) => !patch.approver || patch.required !== false, {
    message: 'an approver belongs to an approval that is put on',
  })
  .refine(
    (patch) =>
      !patch.argumentFields ||
      (patch.action !== undefined && patch.required !== false),
    { message: 'argument fields belong to an approved move' },
  )
  .refine(
    (patch) => (patch.action === undefined) !== (patch.changes === undefined),
    {
      message: 'an approval names one action, or changes',
    },
  )
  .refine(
    (patch) =>
      patch.changes === undefined
        ? patch.whileIn === undefined
        : patch.required === false || patch.whileIn !== undefined,
    { message: 'an approval of changes names the states it applies in' },
  );

/**
 * LINKED-STEP S1 (note §2): when a person confirms `action` on a record of
 * `entity`, the same confirmation also does `operation` on the record the
 * stored link `link` names. S1: the confirmation moment and *Stop* on an empty
 * link are the only choices. STEPS-1: an action does up to four steps, in the
 * order they were added; `whenRefused: 'goOn'` lets the action go on when the
 * linked record's own rules refuse the move; an engine action (a slip, a
 * record, an invoice draft, the person's own clock) may name no link and then
 * acts on the record itself. `remove: true` takes a step off,
 * and names it when the action does more than one.
 */
const addLinkedStep = z
  .strictObject({
    kind: z.literal('addLinkedStep'),
    entity: canonicalId,
    action: label,
    link: canonicalId.optional(),
    operation: canonicalId.optional(),
    time: z.literal('confirmation').optional(),
    whenLinkEmpty: z.literal('stop').optional(),
    /** BOOKING-EDGES-1: after it, this record still has the linked one. */
    keeps: z.literal(true).optional(),
    whenRefused: z.literal('goOn').optional(),
    /** STEPS-2 (a): the field the step sets, with the type's Edit operation. */
    setField: StepFieldValue.optional(),
    /**
     * STEPS-2 (b), (c): the operation posts what an earlier step of this action
     * makes: that step's operation; `link` is then that step's link.
     */
    madeBy: canonicalId.optional(),
    /** LOST-UNIT-1B: what a step of its kinds acts on, says or fills in. */
    booked: canonicalId.optional(),
    onDay: canonicalId.optional(),
    addLine: StepLine.optional(),
    undoes: canonicalId.optional(),
    whenNothing: z.literal('goOn').optional(),
    /** LOST-UNIT-2: `link` leads to the record this line belongs to. */
    above: z.literal(true).optional(),
    /** BILL-FIRST-1: it receives, sends back or issues a record that is there. */
    posts: z.literal(true).optional(),
    remove: z.literal(true).optional(),
    /** GREEN-TAG-1: the step (`operation`) opens this record instead of
     * doing a step on a linked one; `remove` with `operation` takes it off. */
    opens: OpenedRecordDefinition.optional(),
    /** Taking off a step that sets a field: which field. */
    fieldId: canonicalId.optional(),
  })
  .refine(
    (patch) =>
      patch.remove === true
        ? (patch.link === undefined || patch.operation !== undefined) &&
          (patch.fieldId === undefined || patch.operation !== undefined) &&
          (patch.madeBy === undefined || patch.operation !== undefined) &&
          patch.setField === undefined &&
          patch.whenRefused === undefined &&
          patch.opens === undefined &&
          patch.keeps === undefined
        : patch.operation !== undefined &&
          patch.fieldId === undefined &&
          // STEPS-1: a step without a link is one on the record itself.
          (patch.link === undefined || patch.opens === undefined) &&
          (patch.whenRefused === undefined || patch.opens === undefined) &&
          (patch.opens === undefined ||
            (patch.booked ??
              patch.onDay ??
              patch.addLine ??
              patch.undoes ??
              patch.above ??
              patch.posts ??
              patch.whenNothing) === undefined) &&
          // STEPS-2: a record that a step opens sets no field and posts nothing.
          (patch.setField === undefined || patch.opens === undefined) &&
          (patch.madeBy === undefined || patch.opens === undefined) &&
          // Only a step on a linked record can leave this one with it.
          (patch.keeps === undefined || patch.link !== undefined),
    {
      message:
        'a linked step names its link and operation, or the record its own operation opens, or is removed',
    },
  );

const addLineTable = z
  .strictObject({
    kind: z.literal('addLineTable'),
    entity: canonicalId,
    label,
    key: lineTableKey,
    fields: z.array(CustomLineFieldSchema).min(1).max(15),
  })
  .superRefine((patch, context) => {
    const problem = lineTableKeyProblem(patch.label, patch.key);
    if (problem)
      context.addIssue({ code: 'custom', path: ['key'], message: problem });
  });

/**
 * SMART-LIST-1: what a change takes over from an engine's declaration, settled
 * once when it is drafted (`settleEngineParts`) and never taken from a change
 * that is sent in. Applying copies it: today's catalogue is not asked again, so
 * a label we change later changes no design that a company has.
 */
const EngineWrittenSchema = z.strictObject({
  /** Of a new list over a source: the query that says in which company it is. */
  query: canonicalId.optional(),
  /** The columns the list gains, in this order. */
  columns: z
    .array(
      z.strictObject({
        columnId: canonicalId,
        label: z.string().min(1).max(240),
        title: z.literal(true).optional(),
        sortable: z.boolean(),
        format: z.enum(['date', 'money']).optional(),
      }),
    )
    .max(16)
    .optional(),
  /** How many days back a new list goes, where nobody said. */
  days: z.int().min(1).max(MOST_DAYS_BACK).optional(),
  /** The most rows a page may have, where a figure costs a read for each. */
  page: z.int().min(1).max(100).optional(),
  /** The column that holds the currency of a compared amount. */
  currencies: z
    .array(z.strictObject({ of: canonicalId, by: canonicalId }))
    .max(20)
    .optional(),
});
export type EngineWritten = z.infer<typeof EngineWrittenSchema>;

const arrangeLayoutFields = z.strictObject({
  kind: z.literal('arrangeLayout'),
  surface: canonicalId,
  upFront: z.array(canonicalId).max(30).optional(),
  order: z.array(canonicalId).max(16).optional(),
  hide: z.array(canonicalId).max(16).optional(),
  relabel: z
    .array(z.strictObject({ field: canonicalId, label }))
    .max(16)
    .optional(),
  written: EngineWrittenSchema.optional(),
});
const arrangesSomething = (
  patch: Omit<z.infer<typeof arrangeLayoutFields>, 'written'>,
  context: z.RefinementCtx,
) => {
  if (!patch.order && !patch.hide && !patch.relabel && !patch.upFront) {
    context.addIssue({
      code: 'custom',
      message: 'a layout change orders, hides or relabels at least one field',
    });
  }
};
const arrangeLayout = arrangeLayoutFields.superRefine(arrangesSomething);

const saveListView = z.strictObject({
  kind: z.literal('saveListView'),
  surface: canonicalId,
  label,
  columns: z.array(canonicalId).min(1).max(16),
  sort: z
    .array(
      z.strictObject({
        column: canonicalId,
        direction: z.enum(['ascending', 'descending']),
      }),
    )
    .max(3),
  // LIST-FILTERS: pin a value (a declared filter value, a choice option or a
  // status of the record type), or say 'mine' through a link to the workers.
  // The reserved operand never appears here: apply writes it into the view.
  filters: z
    .array(
      z.union([
        z.strictObject({
          field: canonicalId,
          value: z.string().min(1).max(240),
        }),
        z.strictObject({
          field: canonicalId,
          viewer: z.literal('linkedRecord'),
        }),
        // SMALL-GAPS-271: the stage or a choice of the record a link names;
        // `except` leaves those rows out, without it only they are kept.
        z.strictObject({
          field: canonicalId,
          link: canonicalId,
          values: z
            .array(z.string().min(1).max(240))
            .min(1)
            .max(MAXIMUM_LINKED_VALUES),
          except: z.literal(true).optional(),
        }),
      ]),
    )
    .max(3),
  // SMART-LIST-1: a condition in the one language (`condition.ts`): days
  // against the company's own day, numbers, amounts, choices, what is filled
  // in, and values of the record a link names. Apply adds what it rests on.
  conditions: ConditionSchema.optional(),
  // RUNNING-CHARGE-2: the view also shows "Charge so far (before tax)" per
  // row: what the record type's price rules have billed and would bill now.
  // The record type needs a price rule that drafts onto an invoice; apply
  // adds the column and writes nothing else.
  chargeSoFar: z.literal(true).optional(),
  // SMART-LIST-1: `surface` may name a source of the catalogue
  // (`engine-sources.ts`): a list of its own whose rows that engine gives, with
  // this view as its first. `listLabel` names it, and later renames it.
  listLabel: label.optional(),
  // How many days back the rows of such a list go, where its source grows for
  // good; said with the list's name, for it is of the list and not of a view.
  days: z.int().min(1).max(MOST_DAYS_BACK).optional(),
  // A saved view that is changed: everything said here takes its place.
  view: canonicalId.optional(),
  // It is taken off instead; with its last view a source's list goes too.
  off: z.literal(true).optional(),
  // Columns that are added up under the rows, each currency on its own.
  totals: z.array(canonicalId).min(1).max(MAXIMUM_VIEW_TOTALS).optional(),
  // FIND-AND-NOTICE-1: the view also tells: the person its 'mine' link names is
  // told these words about each record it keeps, for as long as it keeps it.
  tells: z.string().trim().min(1).max(NOTICE_WORDS).optional(),
  // BILL-CONTROL-1: this view is a file for another program: how it writes a day.
  fileDates: z.enum(LIST_FILE_DATES).optional(),
  // PAY-FILE-1: how the rows of that file are written, where not as a CSV, and
  // that each record stands in one file at a time. Both only beside `fileDates`.
  fileLayout: FileLayoutSchema.optional(),
  fileOnce: z.literal(true).optional(),
  written: EngineWrittenSchema.optional(),
});

/** SMART-LIST-1: the two as they are drafted: `written` is ours to write. */
const DRAFTED_LIST_SCHEMAS = {
  arrangeLayout: arrangeLayoutFields
    .omit({ written: true })
    .superRefine(arrangesSomething),
  saveListView: saveListView.omit({ written: true }),
} as const;

// ADR-0087: a versioned add-only member with a discriminated target that a
// later schema version may widen. Its logical type is `dateTime`.
export const AddDateTimeFieldSchema = z.strictObject({
  kind: z.literal('addDateTimeField'),
  schemaVersion: z.literal(DATE_TIME_PATCH_VERSION),
  target: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('tenantRecordType'),
      recordTypeId: canonicalId,
    }),
  ]),
  fieldId: canonicalId,
  label,
  required: z.boolean(),
  zoneSource: DateTimeZoneSourceSchema,
});

// TAX-2: declare document tax on a document type that already carries an
// issuing role with lines (an open item). The member adds the fields the tax
// block names, by IDs generated from the entity and fixed labels, and appends
// the `documentTaxes` entry; the platform assesses tax at issue.
export const OpenItemPostingChoiceSchema = postingChoiceSchema(canonicalId);
// POSTING-RULES-1 (ADR-0093 §2): a declarative posting rule on an
// owner-built record type. Legs name account ROLES, never accounts; amounts
// are stored exact numbers of the type or its own lines, or one balance leg.
export const AddPostingRuleSchema = z.strictObject({
  kind: z.literal('addPostingRule'),
  schemaVersion: z.literal('v6'),
  entity: canonicalId.describe('The record type the rule posts, by its ID.'),
  lineRelation: canonicalId
    .optional()
    .describe('Its line table relation, when a leg reads lines.'),
  postStep: canonicalId.describe(
    'The transition ID of the named step that posts the legs.',
  ),
  reverseStep: canonicalId
    .optional()
    .describe(
      'The transition ID of the named step that posts the exact mirror of what the rule posted.',
    ),
  dateField: canonicalId.describe(
    'A required date field: the accounting date.',
  ),
  currencyField: canonicalId.describe('A required currency field of the type.'),
  replace: z
    .literal(true)
    .optional()
    .describe(
      "Replace the type's existing rule (a new version of the same rule).",
    ),
  switchedOn: z
    .literal(true)
    .optional()
    .describe(
      'Written by the platform when the change is drafted; leave it out. A change that was saved without it makes a rule that stays still.',
    ),
  legs: z.array(postingRuleLegSchema(canonicalId)).min(2).max(32),
});
// POSTING-RULES-1: end a type's posting rule through the same approval path.
// Its post step stops posting; its reverse step still mirrors what it posted.
export const EndPostingRuleSchema = z.strictObject({
  kind: z.literal('endPostingRule'),
  schemaVersion: z.literal('v6'),
  entity: canonicalId.describe('The record type whose posting rule ends.'),
});
export const DeclareDocumentTaxSchema = z.strictObject({
  kind: z.literal('declareDocumentTax'),
  schemaVersion: z.literal('v6'),
  entity: canonicalId.describe('A listed taxable document type, by its ID.'),
  taxPoint: z
    .boolean()
    .optional()
    .describe(
      'Add an optional "Tax point" date on the document: the date tax is assessed at, else the document date. Required for a credit-side document, which carries the original document\'s date.',
    ),
  lineExemptions: z
    .boolean()
    .optional()
    .describe(
      'Add optional "Exemption reason" and "Exempt components" text fields on each line.',
    ),
  printedTax: z
    .strictObject({
      limitCents: z
        .int()
        .min(0)
        .max(PRINTED_TAX_LIMIT_MAXIMUM)
        .describe(
          'How far a printed tax may differ, in cents, as the person said.',
        ),
    })
    .optional()
    .describe(
      'Only for a supplier\'s bill (input tax): add an optional "Tax as printed" text on the document, where a person types each tax as the paper prints it.',
    ),
  rules: z
    .strictObject({
      places: z
        .array(
          z.strictObject({
            entity: canonicalId.describe(
              'A record type that lines of this document are drafted from.',
            ),
            field: canonicalId.describe(
              'Its own text field that says the place, such as where it is handed over.',
            ),
          }),
        )
        .max(16)
        .describe(
          'Where the place of a line comes from, for each record type the person named; empty when the place is only typed on the document.',
        ),
    })
    .optional()
    .describe(
      'Let the company\'s own tax rules name the code of each line, by its kind and its place. Adds a "Kind of line" and a "Reason for another tax code" on each line and a "Place" on the document. Only for an invoice to a customer, and only when the person asked for tax rules. The rules themselves are entered on the Sales tax page, never here.',
    ),
  lineCodes: z
    .array(
      z.strictObject({
        maker: z
          .string()
          .min(1)
          .max(600)
          .describe('A listed charge or button that drafts lines, by its key.'),
        code: z
          .string()
          .regex(TAX_CODE_PATTERN)
          .optional()
          .describe('The tax catalog code the person named for its lines.'),
        kind: z
          .string()
          .min(1)
          .max(TAX_KIND_LIMIT)
          .refine(isTaxKind)
          .optional()
          .describe(
            'Instead of a code, on a document with tax rules: what kind of line it drafts, in the word the rules use.',
          ),
      }),
    )
    .min(1)
    .max(64)
    .optional()
    .describe(
      'The tax code of each listed charge or button that already drafts lines of this type. Leave out every one whose code the person did not name; its lines are then stopped at Issue until somebody types one.',
    ),
});
export type DocumentTaxLineCode = NonNullable<
  z.infer<typeof DeclareDocumentTaxSchema>['lineCodes']
>[number];

// P2P-1: declare how an issued document's lines match the order line each
// names and, for goods, the delivery line it consumes. The member names
// existing fields and links by ID (listed in the match targets); the rule ID,
// its version and the tolerance setting are derived from the document type.
const matchFieldIds = z.strictObject({
  quantityFieldId: canonicalId,
  unitPriceFieldId: canonicalId,
  discountFieldId: canonicalId.optional(),
  classFieldId: canonicalId.optional(),
  unitFieldId: canonicalId.optional(),
});
export const DeclareDocumentMatchSchema = z.strictObject({
  kind: z.literal('declareDocumentMatch'),
  schemaVersion: z.literal('v6'),
  entity: canonicalId.describe('A listed matchable document type, by its ID.'),
  line: matchFieldIds.describe(
    "Fields of the document's line type: quantity, unit price, optional discount percent, optional class (with twoWayClasses) and optional unit (with order.unitFieldId).",
  ),
  order: z
    .strictObject({
      relationId: canonicalId,
      unitPriceFieldId: canonicalId,
      discountFieldId: canonicalId.optional(),
      quantityFieldId: canonicalId,
      unitFieldId: canonicalId.optional(),
      parentRelationId: canonicalId,
      currencyFieldId: canonicalId,
    })
    .describe(
      "The line's link to its order line, that line's price, discount, quantity and unit fields, its parent relation and the order header's currency field.",
    ),
  delivery: z
    .strictObject({
      progressLinkId: canonicalId,
      unitCostFieldId: canonicalId.optional(),
      currencyFieldId: canonicalId,
    })
    .optional()
    .describe(
      "Goods lines: the listed progress link they consume a delivery line through, the delivery line's unit cost and the delivery header's currency field.",
    ),
  priceBasis: z
    .enum(['deliveryCostElseOrder', 'order'])
    .describe(
      "deliveryCostElseOrder: expect the delivery's unit cost when it has one, else the order's net price. order: always the order's net price.",
    ),
  twoWayClasses: z
    .array(z.string().min(1).max(180))
    .min(1)
    .max(16)
    .optional()
    .describe(
      'Line classes matched to the order only (services, freight); needs line.classFieldId.',
    ),
  deciderPermissionId: canonicalId.describe(
    "A listed transition permission on the document type: who approves a price difference beyond the owner's tolerance.",
  ),
});

// Price publication and source attachment have separate authority. This
// authored member carries structural choices only.
const rateStructure = z
  .strictObject(BillingPlanSchema.shape)
  .omit({ bindings: true });
const addRatePlanVersion = z.strictObject({
  kind: z.literal('addRatePlanVersion'),
  schemaVersion: z.literal('v6'),
  ratePlan: rateStructure.pipe(BillingPlanSchema),
});

const ChangeMemberSchema = z.discriminatedUnion('kind', [
  // COST-MANY-1: the three journal choices together, or none of them: the
  // record type then collects costs without a manual journal naming it.
  z
    .strictObject({
      kind: z.literal('declareJournalCostObject'),
      operationId: canonicalId.optional(),
      entityId: canonicalId,
      scope: z.enum(['header', 'line']).optional(),
      relationId: canonicalId.optional(),
    })
    .refine(
      ({ operationId, scope, relationId }) =>
        (operationId === undefined) === (scope === undefined) &&
        (scope === undefined) === (relationId === undefined),
      'Name the journal, where it names the record, and its link together, or none of them.',
    ),
  ResourceBlockPatch,
  ResourceEligibilityPatch,
  BookingClassPatch,
  BookableResourcePatch,
  BookingSlotPatch,
  BookingSlotTasksPatch,
  // BOOKING-SLOT-UI slice 3: when each role may be booked.
  BookingStatesPatch,
  addRatePlanVersion,
  // BILLING-BINDINGS 1a: usually rides with addRatePlanVersion.
  BindRatePlanSchema,
  DeclareLineStockSchema,
  // BOM-1: fill lines from a linked record.
  DeclareLineFillSchema,
  // BOM-3a: lines can contain another list of the same record type.
  DeclareStructureSchema,
  // BOM-5: lines count toward stock planning.
  DeclareItemFlowSchema,
  // TIME-CLOCK slice 1: a time block and the business's time rules.
  TimeEntriesPatch,
  TimeClockRulesPatch,
  // WORK-LOG slice 1: a work log on a record type.
  WorkLogPatch,
  // X5-DOCGEN: one record raises another.
  DeclareDocumentGenerationSchema,
  DeclareOpenItemSchema,
  DeclareOpenItemApplicationSchema,
  // OO-2a: a declared open-item type's carry-in at cut-over.
  DeclareOpenItemCarryInSchema,
  AddDateTimeFieldSchema,
  z.strictObject({
    kind: z.literal('addAddressField'),
    schemaVersion: z.literal('v6'),
    entity: canonicalId,
    fieldId: canonicalId,
    label,
    required: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('addMapPlacement'),
    schemaVersion: z.literal('v6'),
    placementId: canonicalId,
    surfaceId: canonicalId,
    fieldId: canonicalId,
    sectionId: z.string().min(1).max(512),
  }),
  MapViewRevisionSchema,
  BoardViewRevisionSchema,
  CalendarViewRevisionSchema,
  CalendarResourceRowsRevisionSchema,
  TimelineViewRevisionSchema,
  PermissionByNamePatch,
  RoleReadsPatch,
  LabourCostPatch,
  MeterReadingPatch,
  DuePatch,
  BookingSetPatch,
  KeptWhilePatch,
  KeptLinksPatch,
  LinkLaterPatch,
  DocumentEmailPatch,
  WorkPlanPatch,
  StockCostsPatch,
  ChangeHistoryPatch,
  FileImportPatch,
  RecordCodesPatch,
  PartnerCodesPatch,
  OtherNamesPatch,
  StartingValuePatch,
  PreparedBillsPatch,
  BuyingOrdersPatch,
  MonthlyBooksPatch,
  NoBillYetPatch,
  MadePlanPatch,
  CostPlanPatch,
  NumberingPatch,
  ClockStagesPatch,
  TimeCorrectionsPatch,
  DayClockPatch,
  JournalTaxPatch,
  BudgetPatch,
  OrderedCostPatch,
  FirstPagePatch,
  OutsideViewPatch,
  OutsidePagePatch,
  OutsideFormPatch,
  ErasingPatch,
  HeldMoneyPatch,
  StepDeadlinePatch,
  CompanyLookPatch,
  DueTermsPatch,
  FollowerPatch,
  ClockStartPatch,
  ClockAsksPatch,
  CostLinesPatch,
  OwnCompanyBillsPatch,
  ResultMarkPatch,
  ExpectedNeedPatch,
  MenuCountPatch,
  MatchingPatch,
  RowRulePatch,
  FarDatesPatch,
  RecordCopyPatch,
  TakenLimitPatch,
  NewBesidePatch,
  OddRulePatch,
  EnginePartPatch,
  ReadyBeforePatch,
  PlacePlanPatch,
  LoadLimitsPatch,
  RecordTreePatch,
  MenuPatch,
  ReadySetPatch,
  TemplateBindingPatchSchema,
  AddReportRevisionSchema,
  AddMeasureRevisionSchema,
  AddDerivedValueSchema,
  addRecordType,
  addField,
  addChoice,
  addLink,
  addLineTable,
  declareLifecycle,
  extendLifecycle,
  requireApproval,
  addLinkedStep,
  DeclareDocumentTaxSchema,
  DeclareDocumentMatchSchema,
  AddPostingRuleSchema,
  EndPostingRuleSchema,
  OpenItemPostingChoiceSchema.extend({
    // Available to structured authoring only. The assistant's role chooser
    // has no catalogue of eligible receipt lines.
    stockLines: z
      .strictObject({
        itemFieldId: canonicalId,
        quantityFieldId: canonicalId,
        receiptLink: canonicalId,
      })
      .optional(),
    receiptComparison: receiptComparisonSchema(canonicalId).optional(),
    shape: postingShape
      .extend({ ruleId: canonicalId, lineRoleFieldId: canonicalId.nullable() })
      .optional(),
  }),
  arrangeLayout,
  saveListView,
  CustomerLinkDefinitionSchema.extend({
    kind: z.literal('declareCustomerLink'),
    schemaVersion: z.literal('northstar.customer-link/v1'),
    /** Written when the change is drafted, never by its author: the buttons it
     * brings (BUTTON-ACTS-1). None stored, none written. */
    buttons: z.array(BroughtButtonSchema).max(24).optional(),
  }),
  DocumentTemplateRevisionSchema.extend({
    kind: z.literal('addDocumentTemplateRevision'),
    retireCustomerLinks: z.array(canonicalId).min(1).optional(),
    schemaVersion: z.literal('northstar.document-template-revision/v1'),
    previousRevisionId: canonicalId.nullable(),
  }),
  z.strictObject({
    kind: z.literal('retireDocumentTemplate'),
    retireCustomerLinks: z.array(canonicalId).min(1).optional(),
    schemaVersion: z.literal('northstar.document-template-retire/v1'),
    templateId: canonicalId,
    previousRevisionId: canonicalId,
  }),
  // X14 4a-1: a files field or a signature slot, one strict arm per type.
  z.discriminatedUnion('type', [
    DocumentFilesFieldDefinitionSchema.extend({
      kind: z.literal('addDocumentField'),
      schemaVersion: z.literal('northstar.document-field/v1'),
    }),
    // A slot is added active; only retireSignatureSlot retires it.
    DocumentSignatureFieldDefinitionSchema.omit({ lifecycle: true }).extend({
      kind: z.literal('addDocumentField'),
      schemaVersion: z.literal('northstar.document-field/v1'),
    }),
  ]),
  // SIGN-SLOT-CUSTOMIZE S1: new consent words under a higher revision, guarded
  // by the revision the form was opened at (design note section 3.2).
  z.strictObject({
    kind: z.literal('amendSignatureConsent'),
    schemaVersion: z.literal('northstar.signature-consent-amend/v1'),
    fieldId: canonicalId,
    fromRevision: ConsentRevisionSchema,
    revision: ConsentRevisionSchema,
    locale: ConsentLocaleSchema,
    title: ConsentTitleSchema,
    text: ConsentTextSchema,
  }),
  // SIGN-SLOT-CUSTOMIZE S1: a slot is retired, never removed (section 3.3).
  z.strictObject({
    kind: z.literal('retireSignatureSlot'),
    schemaVersion: z.literal('northstar.signature-slot-retire/v1'),
    fieldId: canonicalId,
    retireCustomerLinks: z.array(canonicalId).min(1).optional(),
    /** SIGNED-MOVE-1: the rules on an action that wait for this slot. */
    retireRules: z.array(canonicalId).min(1).max(128).optional(),
  }),
  DocumentCategoryDefinitionSchema.extend({
    kind: z.literal('addUploadCategory'),
    schemaVersion: z.literal('northstar.document-category/v1'),
  }),
  z.strictObject({
    kind: z.literal('addMetricCard'),
    surface: canonicalId,
    label,
    view: canonicalId.optional(),
    sumField: canonicalId.optional(),
  }),
]);

/** The kind of a member schema; a member split by `type` is a nested union. */
export function customizationMemberKind(
  schema:
    | { shape: { kind: { value: string } } }
    | { options: readonly { shape: { kind: { value: string } } }[] },
): string {
  return 'shape' in schema
    ? schema.shape.kind.value
    : schema.options[0]!.shape.kind.value;
}

export const CUSTOMIZATION_CHANGE_MEMBER_KINDS = Object.freeze(
  ChangeMemberSchema.options.map(customizationMemberKind),
);

const singlePatchKinds = [
  PresentationRevisionPatchSchema,
  PopupRevisionSchema.extend({ kind: z.literal('addPopupActionRevision') }),
  LayoutRevisionSchema,
  // CHANGE-1: never in a set until slice 4: each difference is worked out by the
  // server on the live design, and a set would change that under it.
  LiveChangePatch,
  ...ChangeMemberSchema.options,
  z.strictObject({
    kind: z.literal('saveWorkflow'),
    // CODE-FLOW-1: or the workflow of this name is taken off.
    workflow: z.union([WorkflowDefinitionSchema, WorkflowTakenOffSchema]),
  }),
  // SANDBOXED-LOGIC-1: a pure calculation with its own examples. Saving the
  // same ID again is its next version in this lineage.
  z.strictObject({
    kind: z.literal('saveLogicBlock'),
    block: LogicBlockDefinitionSchema,
    /** CODE-SCREEN-1: the columns of a drawn list nobody arranged before,
     * written when it is drafted (`drawing-draft.ts`); applying copies them. */
    arranged: SurfaceListSchema.pick({
      columns: true,
      pageSize: true,
    }).optional(),
  }),
  // COMPANY-RULES-1: takes one company rule off, and with it the steps it may
  // propose. What it asked for before stays as it is.
  z.strictObject({
    kind: z.literal('removeCompanyRule'),
    logicBlockId: LogicBlockDefinitionSchema.shape.logicBlockId,
  }),
  // CROSS-RECORD-RULES S1: a move that waits for a linked record (its own draft).
  GuardMovePatch,
  z.strictObject({
    kind: z.literal('narrowPermission'),
    target: z.strictObject({
      kind: z.literal('operation'),
      id: canonicalId,
    }),
    roleKey: OperationRoleKeySchema,
    /** LINES-FOLLOW-1: the action that edits lines; the role keeps it for the
     * lines it made itself, with everything else that touches such a line. */
    own: z.literal(true).optional(),
  }),
  // ROLE-PUBLISH-SIGNED-1: compose a company staff role from permissions the
  // definition declares. A new role key adds a role; an existing selectable
  // role key replaces its selection. Either way it is a reviewed release, and
  // a changed selection is a new role version that no one holds until an
  // owner assigns it again.
  z.strictObject({
    kind: z.literal('saveStaffRole'),
    role: z.strictObject({
      roleKey: z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u),
      label,
      applicationPermissions: z
        .array(canonicalId)
        .min(1)
        .max(2048)
        .refine((ids) => new Set(ids).size === ids.length, {
          message: 'Each permission is selected once',
        }),
      // SHARED-NAMES-1: sees the names every company shares. Absent, never
      // false: the same role is one change on every channel.
      sharedNames: z.literal(true).optional(),
      // ROLE-CHOICES-1: what the company ticks for the role. Absent, never [].
      choices: RoleChoicesSchema.optional(),
    }),
  }),
  z.strictObject({
    kind: z.literal('unNarrowPermission'),
    target: z.strictObject({
      kind: z.literal('operation'),
      id: canonicalId,
    }),
    roleKey: OperationRoleKeySchema,
  }),
] as const;

/**
 * The schema of each change member and single patch, by kind. The AI drafter
 * generates its description of a kind from these (MIGRATION-RULE rule 12);
 * parsing still goes through `parseCustomizationPatch` only.
 */
export const CUSTOMIZATION_MEMBER_SCHEMAS: Readonly<Record<string, z.ZodType>> =
  Object.freeze({
    ...Object.fromEntries(
      [...singlePatchKinds, ...ChangeMemberSchema.options].map((schema) => [
        customizationMemberKind(schema),
        schema as z.ZodType,
      ]),
    ),
    ...DRAFTED_LIST_SCHEMAS,
  });

const validationPatch: z.ZodObject<
  {
    kind: z.ZodLiteral<'addValidation'>;
    rule: z.ZodType<FormulaValidationRule>;
    whenThen: z.ZodOptional<z.ZodLiteral<true>>;
  },
  z.core.$strict
> = z.strictObject({
  kind: z.literal('addValidation'),
  // TOTALS-RULE-1: a limit on what is taken is a kind of its own.
  rule: FormulaValidationRuleDefinitionSchema.omit({
    taken: true,
    // OUTSIDE-1-A1: said by the rule on an action alone.
    askedWhen: true,
  }),
  /** FACTS-OF-DATES-1: said where the rule asks about a choice, a link or the
   * record behind one, so whoever admits a change sees it without reading it. */
  whenThen: z.literal(true).optional(),
});
const calculatedDisplayPatch: z.ZodObject<
  {
    kind: z.ZodLiteral<'addCalculatedDisplayField'>;
    field: z.ZodType<CalculatedDisplayField>;
  },
  z.core.$strict
> = z.strictObject({
  kind: z.literal('addCalculatedDisplayField'),
  field: CalculatedDisplayFieldDefinitionSchema,
});
const SinglePatchSchema: z.ZodDiscriminatedUnion<
  [
    ...typeof singlePatchKinds,
    typeof validationPatch,
    typeof calculatedDisplayPatch,
  ],
  'kind'
> = z.discriminatedUnion('kind', [
  ...singlePatchKinds,
  validationPatch,
  calculatedDisplayPatch,
]);
type ParsedPatch = z.infer<typeof SinglePatchSchema>;
export type SingleCustomizationPatch =
  ParsedPatch | (Extract<ParsedPatch, { kind: 'addField' }> & { legacy: true });

/**
 * PUBLISH-SET-1 (owner ruling): one reviewed set holds at most 100 members.
 * The one constant the schema, the visual builder, imports and the AI
 * drafter's schema all read. A set is still recorded as one patch, so its
 * payload stays under the 64 KiB record limit (refused plainly before it).
 */
export const MAX_CUSTOMIZATION_CHANGE_PATCHES = 100;
/** TICK-ACT-1: the buttons a set may hold, so that a ready-made list comes with
 * them: over its ticked rows, and an engine's act on the whole list. */
const ListButtonMember = PopupRevisionSchema.extend({
  kind: z.literal('addPopupActionRevision'),
  target: z.discriminatedUnion('kind', [TickedRowsTarget, EngineActionTarget]),
});
/** NEXT-STEP-1: what comes next on a page that has no look of its own yet, so a
 * ready-made set says it of its own record types. Colours, sizes and rules are
 * read by themselves. */
const NextStepMember = PresentationRevisionPatchSchema.refine(
  (look) =>
    look.predecessor === null &&
    look.status === 'active' &&
    !look.toneRules.length &&
    !look.sizing.length &&
    !look.viewDensity.length &&
    look.density === null &&
    look.labels === undefined &&
    look.menus === undefined &&
    look.states === undefined &&
    look.nextSteps !== undefined &&
    (look.buttons ?? []).every(
      (one) => !one.purpose && !one.icon && !one.place && !one.onForm,
    ),
  'In a set a page says only what comes next, and only one without a look of its own.',
);
const ChangeSetMemberSchema = z.discriminatedUnion('kind', [
  ...ChangeMemberSchema.options,
  SignedMoveMember,
  ListButtonMember,
  NextStepMember,
]);
const changeSet = z
  .strictObject({
    kind: z.literal('changeSet'),
    patches: z
      .array(ChangeSetMemberSchema)
      .min(1)
      .max(MAX_CUSTOMIZATION_CHANGE_PATCHES),
    // SHARED-RECORD-TYPE-1: the owner's "use an existing record type" choice,
    // resolved into ordinary members before drafting (record-type-reuse.ts).
    reuse: RecordTypeReuseListSchema.optional(),
    // SHARED-RECORD-TYPE-1: the resolution's report, recorded with the
    // resolved change so every approver sees it; never applied.
    reuseReport: ReuseReportListSchema.optional(),
  })
  .superRefine((set, context) => {
    // Two or more members; a sharing choice (resolved before drafting) or
    // a resolved sharing change carrying its report may have one. So may the
    // one addition "Add to a record type" sends by itself (RETURN-PART-2).
    const [only] = set.patches;
    if (
      set.patches.length < 2 &&
      !set.reuseReport &&
      !set.reuse &&
      !(
        only?.kind === 'declareLineStock' &&
        (only.partReturns || only.orderedOn || only.direct)
      )
    )
      context.addIssue({
        code: 'too_small',
        origin: 'array',
        minimum: 2,
        inclusive: true,
        path: ['patches'],
        message: 'Too small: expected array to have >=2 items',
      });
    if (set.reuse && set.reuseReport)
      context.addIssue({
        code: 'custom',
        path: ['reuseReport'],
        message: 'a sharing choice and its report never travel together',
      });
  });
export const CustomizationPatchSchema: z.ZodDiscriminatedUnion<
  [typeof SinglePatchSchema, typeof changeSet],
  'kind'
> = z.discriminatedUnion('kind', [SinglePatchSchema, changeSet]);
export type CustomizationPatch =
  SingleCustomizationPatch | z.infer<typeof changeSet>;
export type CustomizationPatchKind = CustomizationPatch['kind'];
export const CUSTOMIZATION_PATCH_KINDS = Object.freeze([
  'declareResourceBlock',
  'declareResourceEligibility',
  'declareBookingClass',
  'declareBookableResource',
  'declareBookingSlot',
  'addBookingSlotTasks',
  'limitBookingStates',
  'addRatePlanVersion',
  'bindRatePlan',
  'declareLineStock',
  'declareLineFill',
  'declareStructure',
  'declareItemFlow',
  'addTimeEntries',
  'setTimeClockRules',
  'addWorkLog',
  'declareDocumentGeneration',
  'addDateTimeField',
  'addAddressField',
  'addMapPlacement',
  'addRecordType',
  'addField',
  'addChoice',
  'addLink',
  'addLineTable',
  'declareLifecycle',
  'extendLifecycle',
  'requireApproval',
  'addLinkedStep',
  'declareDocumentTax',
  'declareDocumentMatch',
  'declareJournalCostObject',
  'declareOpenItemPosting',
  'addPostingRule',
  'endPostingRule',
  'arrangeLayout',
  'addLayoutRevision',
  'addMapViewRevision',
  'addPopupActionRevision',
  'addPresentationRevision',
  // CHANGE-KIND-SCAFFOLD-1: every kind declared by a descriptor.
  ...changeKindNames(CHANGE_KINDS),
  'addRecordTemplateBindingRevision',
  'addReportRevision',
  'addMeasureRevision',
  'saveListView',
  'addValidation',
  'guardMove',
  'addCalculatedDisplayField',
  'addDerivedValue',
  'addMetricCard',
  'addDocumentField',
  'amendSignatureConsent',
  'retireSignatureSlot',
  'addUploadCategory',
  'declareOpenItem',
  'declareOpenItemApplication',
  'declareCustomerLink',
  'addDocumentTemplateRevision',
  'retireDocumentTemplate',
  'narrowPermission',
  'unNarrowPermission',
  'saveStaffRole',
  'saveWorkflow',
  'saveLogicBlock',
  'removeCompanyRule',
  'changeSet',
] as const satisfies readonly CustomizationPatchKind[]);

export interface UnsupportedCustomization {
  readonly status: 'unsupported';
  /** The capability the request needs and v1 does not have. */
  readonly missingCapability: string;
  readonly message: string;
  /** PUBLISH-SET-1: inside a change set, the member refused and its title. */
  readonly memberIndex?: number;
  readonly memberTitle?: string;
}

export type ParsedCustomizationPatch =
  | { readonly patch: CustomizationPatch; readonly status: 'parsed' }
  | UnsupportedCustomization
  | {
      readonly issues: readonly string[];
      /** PUBLISH-SET-1: the first member of a change set an issue names. */
      readonly memberIndex?: number;
      readonly memberTitle?: string;
      readonly status: 'invalid';
    };

/**
 * Reads one patch. A `kind` this version does not know is `unsupported` with
 * that kind named; a known kind with a malformed body is `invalid` with every
 * issue listed. Nothing is ever approximated.
 */
export function parseCustomizationPatch(
  sent: unknown,
): ParsedCustomizationPatch {
  const input = withoutReturning(sent);
  const kind = patchKind(input);
  if (
    typeof kind !== 'string' ||
    !(CUSTOMIZATION_PATCH_KINDS as readonly string[]).includes(kind)
  ) {
    return unsupportedKind(kind);
  }
  if (kind === 'changeSet') {
    const patches = (input as { patches?: unknown }).patches;
    if (
      Array.isArray(patches) &&
      patches.length <= MAX_CUSTOMIZATION_CHANGE_PATCHES
    ) {
      for (const [memberIndex, patch] of patches.entries()) {
        const refused = waitsForSignature(patch)
          ? null
          : unsupportedMember(patchKind(patch));
        if (refused)
          return Object.freeze({
            ...refused,
            memberIndex,
            memberTitle: changeMemberTitle(patch as { kind: string }),
          });
      }
    }
  }
  const parsed = CustomizationPatchSchema.safeParse(input);
  if (!parsed.success) {
    const member = parsed.error.issues
      .map((issue) =>
        kind === 'changeSet' &&
        issue.path[0] === 'patches' &&
        typeof issue.path[1] === 'number'
          ? issue.path[1]
          : undefined,
      )
      .find((index) => index !== undefined);
    const memberInput =
      member === undefined
        ? undefined
        : (input as { patches: unknown[] }).patches[member];
    return Object.freeze({
      ...(member !== undefined && {
        memberIndex: member,
        memberTitle: changeMemberTitle(
          typeof memberInput === 'object' && memberInput !== null
            ? (memberInput as { kind: string })
            : { kind: String(memberInput) },
        ),
      }),
      issues: Object.freeze([
        // FACTS-1: in words before the schema's own.
        ...(asksFactElsewhere(input) ? [RECORD_FACT_ELSEWHERE] : []),
        ...parsed.error.issues.map(
          (issue) =>
            `${issue.path.length > 0 ? `${issue.path.join('.')}: ` : ''}${issue.message}`,
        ),
      ]),
      status: 'invalid' as const,
    });
  }
  return Object.freeze({ patch: parsed.data, status: 'parsed' as const });
}

/** SIGNED-MOVE-1: the one guard a change set may hold (`SignedMoveMember`). */
function waitsForSignature(patch: unknown): boolean {
  return (
    patchKind(patch) === 'guardMove' &&
    patchKind((patch as { requires?: unknown }).requires) === 'signed'
  );
}

/** The kinds a change set cannot hold in this version, and unknown kinds. */
function unsupportedMember(
  memberKind: unknown,
): UnsupportedCustomization | null {
  if (memberKind === 'addCalculatedDisplayField')
    return unsupported(
      'calculated displays in a grouped draft',
      'A calculated display needs its own draft.',
    );
  if (memberKind === 'addValidation')
    return unsupported(
      'validation in a grouped draft',
      'Validation needs its own draft.',
    );
  if (memberKind === 'guardMove')
    return unsupported(
      'move rules in a grouped draft',
      'A rule on an action needs its own draft.',
    );
  if (memberKind === 'declareLiveChange')
    return unsupported(
      'endings in a grouped draft',
      'To end or change an earlier change needs its own draft.',
    );
  if (memberKind === 'narrowPermission' || memberKind === 'unNarrowPermission')
    return unsupported(
      'action permission changes in a grouped draft',
      'Action permission changes need their own draft.',
    );
  if (
    typeof memberKind === 'string' &&
    !(CUSTOMIZATION_PATCH_KINDS as readonly string[]).includes(memberKind)
  )
    return unsupportedKind(memberKind);
  return null;
}

function patchKind(input: unknown): unknown {
  return typeof input === 'object' && input !== null && 'kind' in input
    ? input.kind
    : undefined;
}

function unsupportedKind(kind: unknown): UnsupportedCustomization {
  const name =
    typeof kind === 'string' && kind.trim() !== '' ? kind : 'unnamed';
  return unsupported(
    name,
    `This version does not support patch kind "${name}".`,
  );
}

export { unsupported };

/** Bind new authoring choices once, before persistence. Replay parses the stored member verbatim. */
export function preparePatchForRecording(
  patch: CustomizationPatch,
  definition?: Parameters<typeof targetPostingShape>[0] & {
    readonly operations?: readonly { readonly operationId: string }[];
  },
): CustomizationPatch {
  // MANY-MAKERS-1: a second button between two types gets an ID of its own,
  // also when both are in one change.
  const taken = new Set<string>(
    definition?.operations?.map(({ operationId }) => operationId),
  );
  const bindButton = (
    member: Extract<
      SingleCustomizationPatch,
      { kind: 'declareDocumentGeneration' }
    >,
  ) => {
    const bound = recordGenerationIds(member, (id) => taken.has(id));
    if (bound.ids) taken.add(bound.ids.operationId);
    return bound;
  };
  const bindNewMember = <
    T extends Exclude<CustomizationPatch, { kind: 'changeSet' }>,
  >(
    member: T,
  ): T => {
    if (member.kind === 'declareOpenItemPosting' && definition) {
      // A target declared earlier in the same change does not exist on the
      // parent. Its shape must come from the successfully compiled change.
      const shape = postingPin(definition, member);
      return shape ? { ...member, shape } : member;
    }
    return member.kind === 'bindRatePlan'
      ? (recordBindingIds(member) as T)
      : member.kind === 'declareLineStock'
        ? (recordLineStockIds(member) as T)
        : member.kind === 'declareLineFill'
          ? (recordLineFillIds(member) as T)
          : member.kind === 'declareDocumentGeneration'
            ? (bindButton(member) as T)
            : member.kind === 'addField'
              ? { ...member, screens: 'record' as const }
              : member.kind === 'addRecordType' &&
                  member.companyOwnership === 'entityOwned'
                ? { ...member, companyAccessIndex: COMPANY_ACCESS_INDEX }
                : member;
  };
  return patch.kind === 'changeSet'
    ? { ...patch, patches: patch.patches.map(bindNewMember) }
    : bindNewMember(patch);
}

/** Resolve new posting targets on the compiled candidate before persistence.
 * An existing target must still have exactly its parent shape. Replay consumes
 * the recorded pins verbatim and never calls this authoring step. */
export function pinCompiledPostings(
  patch: CustomizationPatch,
  candidate: Parameters<typeof targetPostingShape>[0],
): CustomizationPatch | null {
  const pin = (
    member: Extract<
      SingleCustomizationPatch,
      { kind: 'declareOpenItemPosting' }
    >,
  ) => {
    const shape = postingPin(candidate, member);
    if (
      !shape ||
      (member.shape && canonicalize(member.shape) !== canonicalize(shape))
    )
      return null;
    return { ...member, shape };
  };
  if (patch.kind !== 'changeSet')
    return patch.kind === 'declareOpenItemPosting' ? pin(patch) : patch;
  const patches: typeof patch.patches = [];
  for (const member of patch.patches) {
    const recorded =
      member.kind === 'declareOpenItemPosting' ? pin(member) : member;
    if (!recorded) return null;
    patches.push(recorded);
  }
  return { ...patch, patches };
}
